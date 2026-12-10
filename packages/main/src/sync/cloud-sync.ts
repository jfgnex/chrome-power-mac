import AdmZip from 'adm-zip';
import crypto from 'crypto';
import axios from 'axios';
import {existsSync, mkdirSync, readFileSync, rmSync, statSync, readdirSync} from 'fs';
import {join} from 'path';
import {SNAPSHOTS_PATH} from '../constants';
import {db} from '../db';
import {WindowDB} from '../db/window';
import {getSettings} from '../utils/get-settings';
import type {WindowPreferences} from '../../../shared/types/common';

function sha256File(filePath: string): string {
  const buf = readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function getProfileDir(profileId: string): string {
  const settings = getSettings();
  const candidates = [
    join(settings.profileCachePath, 'chromium', profileId),
    join(settings.profileCachePath, 'chrome', profileId),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}

export async function createLocalSnapshot(windowId: number) {
  const win = await WindowDB.getById(windowId);
  if (!win) throw new Error('窗口不存在');

  const prefs: WindowPreferences = win.preferences ? JSON.parse(win.preferences) : {};
  const profileDir = getProfileDir(win.profile_id);
  const defaultDir = join(profileDir, 'Default');

  mkdirSync(SNAPSHOTS_PATH, {recursive: true});
  const zip = new AdmZip();

  const meta = {
    profile_id: win.profile_id,
    name: win.name,
    ua: win.ua,
    fingerprint: win.fingerprint,
    preferences: win.preferences,
    cookie: win.cookie,
    bookmarks: win.bookmarks,
    tabs_snapshot: win.tabs_snapshot,
    exportedAt: new Date().toISOString(),
  };
  zip.addFile('chromepower-meta.json', Buffer.from(JSON.stringify(meta, null, 2), 'utf8'));

  const included: string[] = ['meta'];
  if (existsSync(defaultDir)) {
    const addIf = (enabled: boolean | undefined, relPath: string, zipFolder: string) => {
      if (enabled === false) return;
      const full = join(defaultDir, relPath);
      if (!existsSync(full)) return;
      const st = statSync(full);
      if (st.isDirectory()) {
        zip.addLocalFolder(full, zipFolder);
      } else {
        zip.addLocalFile(full, zipFolder);
      }
      included.push(relPath);
    };

    addIf(prefs.syncCookies ?? true, 'Cookies', 'Default');
    addIf(prefs.syncLocalStorage, 'Local Storage', 'Default/Local Storage');
    addIf(prefs.syncIndexedDb, 'IndexedDB', 'Default/IndexedDB');
    addIf(prefs.syncBookmarks ?? true, 'Bookmarks', 'Default');
    addIf(prefs.syncHistory, 'History', 'Default');
    addIf(prefs.syncTabs, 'Sessions', 'Default/Sessions');
    addIf(prefs.syncUserExtensions, 'Extensions', 'Default/Extensions');
    addIf(prefs.syncUserExtensions, 'Local Extension Settings', 'Default/Local Extension Settings');
  }

  const fileName = `${win.profile_id}-${Date.now()}.zip`;
  const filePath = join(SNAPSHOTS_PATH, fileName);
  zip.writeZip(filePath);

  const sizeBytes = statSync(filePath).size;
  const checksum = sha256File(filePath);

  const [id] = await db('sync_snapshot').insert({
    window_id: windowId,
    profile_id: win.profile_id,
    snapshot_type: 'local',
    file_path: filePath,
    size_bytes: sizeBytes,
    checksum,
    includes: included.join(','),
  });

  return {id, filePath, sizeBytes, checksum, includes: included};
}

export async function listSnapshots(windowId?: number) {
  const query = db('sync_snapshot').select('*').orderBy('created_at', 'desc');
  if (windowId) query.where({window_id: windowId});
  return await query;
}

export async function restoreSnapshotToWindow(snapshotIdOrPath: number | string, targetWindowId: number) {
  const target = await WindowDB.getById(targetWindowId);
  if (!target) throw new Error('目标窗口不存在');
  if (target.status === 2) throw new Error('请先关闭目标窗口后再恢复快照');

  let filePath = '';
  if (typeof snapshotIdOrPath === 'number') {
    const snap = await db('sync_snapshot').where({id: snapshotIdOrPath}).first();
    if (!snap) throw new Error('快照记录不存在');
    filePath = snap.file_path;
  } else {
    filePath = snapshotIdOrPath;
  }

  if (!existsSync(filePath)) throw new Error(`找不到快照文件: ${filePath}`);

  const profileDir = getProfileDir(target.profile_id);
  mkdirSync(profileDir, {recursive: true});

  const zip = new AdmZip(filePath);
  zip.extractAllTo(profileDir, true);

  const metaEntry = zip.getEntry('chromepower-meta.json');
  if (metaEntry) {
    const meta = JSON.parse(metaEntry.getData().toString('utf8'));
    await WindowDB.update(targetWindowId, {
      cookie: meta.cookie ?? target.cookie,
      bookmarks: meta.bookmarks ?? target.bookmarks,
      tabs_snapshot: meta.tabs_snapshot ?? target.tabs_snapshot,
    });
  }

  return {success: true, message: '快照恢复完成'};
}

export async function deleteSnapshot(id: number) {
  const snap = await db('sync_snapshot').where({id}).first();
  if (snap?.file_path && existsSync(snap.file_path)) {
    rmSync(snap.file_path, {force: true});
  }
  await db('sync_snapshot').where({id}).delete();
  return {success: true};
}

// --- WebDAV Sync ---
export async function uploadSnapshotWebDAV(snapshotId: number) {
  const settings = getSettings();
  const cfg = settings.syncStorage?.webdav;
  if (!cfg?.url) throw new Error('请先在设置中配置 WebDAV 地址与凭据');

  const snap = await db('sync_snapshot').where({id: snapshotId}).first();
  if (!snap || !existsSync(snap.file_path)) throw new Error('本地快照文件不存在');

  const baseUrl = cfg.url.replace(/\/+$/, '');
  const basePath = (cfg.basePath || '/ChromePower').replace(/^\/+|\/+$/g, '');
  const fileName = snap.file_path.split('/').pop()!;
  const remoteUrl = `${baseUrl}/${basePath}/${fileName}`;

  const authHeader =
    'Basic ' + Buffer.from(`${cfg.username || ''}:${cfg.password || ''}`).toString('base64');

  // Ensure remote folder exists (ignore 405 if already exists)
  try {
    await axios.request({
      method: 'MKCOL',
      url: `${baseUrl}/${basePath}/`,
      headers: {Authorization: authHeader},
      timeout: 8000,
    });
  } catch {
    // ignore
  }

  const fileBuf = readFileSync(snap.file_path);
  await axios.put(remoteUrl, fileBuf, {
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/zip',
    },
    timeout: 60000,
    maxBodyLength: Infinity,
  });

  await db('sync_snapshot').where({id: snapshotId}).update({
    snapshot_type: 'webdav',
    remote_key: remoteUrl,
  });

  return {success: true, remoteUrl};
}

// --- S3 / Cloudflare R2 / Aliyun OSS Signature V4 ---
function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export async function uploadSnapshotS3(snapshotId: number) {
  const settings = getSettings();
  const s3 = settings.syncStorage?.s3;
  if (!s3?.endpoint || !s3?.bucket || !s3?.accessKeyId || !s3?.secretAccessKey) {
    throw new Error('请先在设置中完整填写 S3 / R2 / OSS 参数');
  }

  const snap = await db('sync_snapshot').where({id: snapshotId}).first();
  if (!snap || !existsSync(snap.file_path)) throw new Error('本地快照文件不存在');

  const fileBuf = readFileSync(snap.file_path);
  const fileName = snap.file_path.split('/').pop()!;
  const prefix = (s3.prefix || 'chromepower').replace(/^\/+|\/+$/g, '');
  const objectKey = `${prefix}/${fileName}`;
  const region = s3.region || 'auto';

  const endpointUrl = new URL(s3.endpoint.replace(/\/+$/, ''));
  const canonicalUri = `/${s3.bucket}/${objectKey}`;
  const fullUrl = `${endpointUrl.origin}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(fileBuf);

  const canonicalHeaders =
    `host:${endpointUrl.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${s3.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign)
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${s3.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  await axios.put(fullUrl, fileBuf, {
    headers: {
      Host: endpointUrl.host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: authorization,
      'Content-Type': 'application/zip',
    },
    timeout: 60000,
    maxBodyLength: Infinity,
  });

  await db('sync_snapshot').where({id: snapshotId}).update({
    snapshot_type: 's3',
    remote_key: fullUrl,
  });

  return {success: true, remoteUrl: fullUrl};
}

export async function cleanupExpiredProfileCaches(maxAgeDays: number): Promise<number> {
  if (!maxAgeDays || maxAgeDays <= 0) return 0;
  const settings = getSettings();
  const base = join(settings.profileCachePath, 'chromium');
  if (!existsSync(base)) return 0;

  const cutoffMs = Date.now() - maxAgeDays * 86400 * 1000;
  const dirs = readdirSync(base, {withFileTypes: true}).filter(d => d.isDirectory());
  let cleaned = 0;

  for (const dir of dirs) {
    const cacheDir = join(base, dir.name, 'Default', 'Cache');
    if (existsSync(cacheDir)) {
      const mtime = statSync(cacheDir).mtimeMs;
      if (mtime < cutoffMs) {
        rmSync(cacheDir, {recursive: true, force: true});
        cleaned++;
      }
    }
  }
  return cleaned;
}
