import {dialog, ipcMain} from 'electron';
import type {DB} from '../../../shared/types/db';
import {ExtensionDB} from '../db/extension';
import {WindowDB} from '../db/window';
import {
  copyFileSync,
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  cpSync,
  rmSync,
} from 'fs';
import extract from 'extract-zip';
import {join, basename} from 'path';
import axios from 'axios';
import {getSettings} from '../utils/get-settings';
import {db} from '../db';
import {readdir, rename} from 'fs/promises';

function extractCrxBufferToZip(crxBuf: Buffer): Buffer {
  // CRX2 / CRX3 files begin with magic 'Cr24' (0x43, 0x72, 0x32, 0x34)
  if (crxBuf.subarray(0, 4).toString('ascii') !== 'Cr24') {
    throw new Error('不是有效的 CRX 扩展包格式');
  }
  const version = crxBuf.readUInt32LE(4);
  let zipOffset = 0;
  if (version === 2) {
    const pubKeyLen = crxBuf.readUInt32LE(8);
    const sigLen = crxBuf.readUInt32LE(12);
    zipOffset = 16 + pubKeyLen + sigLen;
  } else if (version === 3) {
    const headerSize = crxBuf.readUInt32LE(8);
    zipOffset = 12 + headerSize;
  } else {
    throw new Error(`不支持的 CRX 版本: ${version}`);
  }
  return crxBuf.subarray(zipOffset);
}

function findManifestDir(rootDir: string): string {
  if (existsSync(join(rootDir, 'manifest.json'))) return rootDir;
  const entries = require('fs').readdirSync(rootDir, {withFileTypes: true});
  for (const e of entries) {
    if (e.isDirectory() && e.name !== '__MACOSX') {
      const sub = join(rootDir, e.name);
      if (existsSync(join(sub, 'manifest.json'))) return sub;
    }
  }
  throw new Error('压缩包中未找到 manifest.json');
}

async function unpackArchiveToExtensionDir(archivePath: string, existingExtensionId?: number) {
  const settings = getSettings();
  const extensionsPath = join(settings.profileCachePath, 'extensions');
  mkdirSync(extensionsPath, {recursive: true});

  const extensionId = existingExtensionId || Date.now();
  const extensionDir = join(extensionsPath, String(extensionId));
  mkdirSync(extensionDir, {recursive: true});

  const tempExtractDir = join(extensionDir, 'temp');
  if (existsSync(tempExtractDir)) {
    rmSync(tempExtractDir, {recursive: true, force: true});
  }
  mkdirSync(tempExtractDir, {recursive: true});

  const destZipPath = join(extensionDir, 'extension.zip');
  if (archivePath.toLowerCase().endsWith('.crx')) {
    const crxBuf = readFileSync(archivePath);
    writeFileSync(destZipPath, extractCrxBufferToZip(crxBuf));
  } else {
    copyFileSync(archivePath, destZipPath);
  }

  await extract(destZipPath, {dir: tempExtractDir});
  const manifestRoot = findManifestDir(tempExtractDir);
  const manifest = JSON.parse(readFileSync(join(manifestRoot, 'manifest.json'), 'utf8'));

  const versionDir = join(extensionDir, String(manifest.version || '1.0.0'));
  if (existsSync(versionDir)) {
    rmSync(versionDir, {recursive: true, force: true});
  }
  mkdirSync(versionDir, {recursive: true});

  const files = await readdir(manifestRoot);
  for (const file of files) {
    await rename(join(manifestRoot, file), join(versionDir, file));
  }

  rmSync(destZipPath, {force: true});
  rmSync(tempExtractDir, {recursive: true, force: true});

  let iconDataUrl = '';
  if (manifest.icons && typeof manifest.icons === 'object') {
    const iconKey = ['128', '64', '48', '32', '16'].find(k => manifest.icons[k]);
    if (iconKey) {
      const iconPath = join(versionDir, manifest.icons[iconKey]);
      if (existsSync(iconPath)) {
        const ext = iconPath.endsWith('.svg') ? 'svg+xml' : 'png';
        iconDataUrl = `data:image/${ext};base64,${readFileSync(iconPath).toString('base64')}`;
      }
    }
  }

  return {
    success: true,
    path: versionDir,
    version: manifest.version || '1.0.0',
    manifestName: manifest.name && !String(manifest.name).startsWith('__MSG_') ? manifest.name : '',
    description:
      manifest.description && !String(manifest.description).startsWith('__MSG_')
        ? manifest.description
        : '',
    icon: iconDataUrl,
    extensionId,
  };
}

function parseChromeStoreId(input: string): string {
  const trimmed = input.trim();
  if (/^[a-p]{32}$/i.test(trimmed)) return trimmed.toLowerCase();
  const match = trimmed.match(/\/([a-p]{32})(?:[/?#]|$)/i);
  if (match) return match[1].toLowerCase();
  throw new Error('请输入有效的 Chrome 应用商店扩展链接或 32 位扩展 ID');
}

export const initExtensionService = () => {
  ipcMain.handle('extension-create', async (_, extension: DB.Extension) => {
    return await ExtensionDB.createExtension({
      ...extension,
      updated_at: db.fn.now() as unknown as string,
    });
  });

  ipcMain.handle('extension-get-all', async () => {
    return await ExtensionDB.getAllExtensions();
  });

  ipcMain.handle(
    'extension-apply-to-windows',
    async (_, extensionId: number, windowIds: number[]) => {
      return await ExtensionDB.insertExtensionWindows(extensionId, windowIds);
    },
  );

  ipcMain.handle(
    'extension-apply-to-group',
    async (_, extensionId: number, groupId: number) => {
      const wins = await WindowDB.find({group_id: groupId});
      const activeIds = wins.filter(w => (w.status || 0) > 0 && w.id).map(w => w.id!);
      await ExtensionDB.insertExtensionWindows(extensionId, activeIds);
      return {success: true, count: activeIds.length};
    },
  );

  ipcMain.handle('extension-get-windows', async (_, extensionId: number) => {
    return await ExtensionDB.getExtensionWindows(extensionId);
  });

  ipcMain.handle(
    'delete-extension-windows',
    async (_, extensionId: number, windowIds: number[]) => {
      return await ExtensionDB.deleteExtensionWindows(extensionId, windowIds);
    },
  );

  ipcMain.handle('extension-delete', async (_, extensionId: number) => {
    return await ExtensionDB.deleteExtension(extensionId);
  });

  ipcMain.handle(
    'extension-update',
    async (_, extensionId: number, extension: Partial<DB.Extension>) => {
      return await ExtensionDB.updateExtension(extensionId, extension);
    },
  );

  ipcMain.handle(
    'extension-upload-package',
    async (_, filePath: string, existingExtensionId?: number) => {
      try {
        return await unpackArchiveToExtensionDir(filePath, existingExtensionId);
      } catch (error) {
        return {success: false, error: (error as Error).message};
      }
    },
  );

  ipcMain.handle('extension-import-directory', async () => {
    const picked = await dialog.showOpenDialog({
      title: '选择已解压的 Chrome 扩展目录 (包含 manifest.json)',
      properties: ['openDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) {
      return {success: false, canceled: true};
    }
    const dirPath = picked.filePaths[0];
    const manifestPath = join(dirPath, 'manifest.json');
    if (!existsSync(manifestPath)) {
      return {success: false, error: '所选目录中未找到 manifest.json'};
    }

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const settings = getSettings();
    const extId = Date.now();
    const targetDir = join(settings.profileCachePath, 'extensions', String(extId), String(manifest.version || '1.0.0'));
    mkdirSync(targetDir, {recursive: true});
    cpSync(dirPath, targetDir, {recursive: true});

    const name =
      manifest.name && !String(manifest.name).startsWith('__MSG_')
        ? manifest.name
        : basename(dirPath);
    const description =
      manifest.description && !String(manifest.description).startsWith('__MSG_')
        ? manifest.description
        : '';

    const [id] = await ExtensionDB.createExtension({
      name,
      version: manifest.version || '1.0.0',
      description,
      path: targetDir,
      source_type: 'local',
      enabled: 1,
      apply_mode: 'selected',
      updated_at: db.fn.now() as unknown as string,
    });
    return {success: true, id, name, path: targetDir};
  });

  ipcMain.handle('extension-install-from-store', async (_, storeUrlOrId: string, customName?: string) => {
    try {
      const storeId = parseChromeStoreId(storeUrlOrId);
      const crxUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=148.0.0.0&acceptformat=crx2,crx3&x=id%3D${storeId}%26uc`;
      const response = await axios.get(crxUrl, {
        responseType: 'arraybuffer',
        timeout: 25000,
        maxRedirects: 5,
      });
      const settings = getSettings();
      const tmpCrx = join(settings.profileCachePath, `tmp-${storeId}-${Date.now()}.crx`);
      mkdirSync(settings.profileCachePath, {recursive: true});
      writeFileSync(tmpCrx, Buffer.from(response.data));

      const unpacked = await unpackArchiveToExtensionDir(tmpCrx);
      rmSync(tmpCrx, {force: true});

      const [id] = await ExtensionDB.createExtension({
        name: customName || unpacked.manifestName || storeId,
        version: unpacked.version,
        description: unpacked.description,
        icon: unpacked.icon,
        path: unpacked.path,
        store_url: storeUrlOrId,
        extension_id: storeId,
        source_type: 'store',
        enabled: 1,
        apply_mode: 'selected',
        updated_at: db.fn.now() as unknown as string,
      });

      return {id, ...unpacked};
    } catch (error) {
      return {success: false, error: (error as Error).message};
    }
  });

  ipcMain.handle('extension-sync-windows', async (_, extensionId: number, windowIds: number[]) => {
    try {
      const currentWindows = await ExtensionDB.getExtensionWindows(extensionId);
      const currentWindowIds = currentWindows.map(w => w.window_id);

      const toDelete = currentWindowIds.filter(id => !windowIds.includes(id));
      if (toDelete.length > 0) {
        await ExtensionDB.deleteExtensionWindows(extensionId, toDelete);
      }

      const toAdd = windowIds.filter(id => !currentWindowIds.includes(id));
      if (toAdd.length > 0) {
        await ExtensionDB.insertExtensionWindows(extensionId, toAdd);
      }

      return {success: true, message: '同步成功'};
    } catch {
      return {success: false, message: '同步失败'};
    }
  });
};
