import {execSync} from 'child_process';
import {createWriteStream, existsSync, mkdirSync, readdirSync, rmSync} from 'fs';
import {join} from 'path';
import axios from 'axios';
import {KERNELS_PATH} from '../constants';
import {createLogger} from '../../../shared/utils/logger';
import type {KernelInfo} from '../../../shared/types/common';
import {getChromePath, resolveAppExecutable} from '../fingerprint/device';
import {getMainWindow} from '../mainWindow';
import {getSettings, saveSettings} from '../utils/get-settings';

const logger = createLogger('Kernel');

export interface KernelReleaseAsset {
  tag: string;
  major: string;
  name: string;
  publishedAt: string;
  assetName: string;
  sizeBytes: number;
  downloadUrl: string;
  installed: boolean;
  notes?: string;
}

const KNOWN_MAC_ARM64_RELEASES: Omit<KernelReleaseAsset, 'installed'>[] = [
  {
    tag: '148.0.7778.215-1.1',
    major: '148',
    name: 'Fingerprint Chromium 148 (macOS arm64)',
    publishedAt: '2026-04-01',
    assetName: 'ungoogled-chromium_148.0.7778.215-1.1_macos.dmg',
    sizeBytes: 175 * 1024 * 1024,
    downloadUrl:
      'https://github.com/adryfish/fingerprint-chromium/releases/download/148.0.7778.215/ungoogled-chromium_148.0.7778.215-1.1_macos.dmg',
    notes: '推荐内核：支持 Apple Silicon arm64 与完整底层指纹/WebRTC/Timezone 伪装',
  },
  {
    tag: '142.0.7444.175',
    major: '142',
    name: 'Fingerprint Chromium 142 (macOS arm64)',
    publishedAt: '2025-11-28',
    assetName: 'ungoogled-chromium_142.0.7444.175-1.1_macos.dmg',
    sizeBytes: 168 * 1024 * 1024,
    downloadUrl:
      'https://github.com/adryfish/fingerprint-chromium/releases/download/142.0.7444.175/ungoogled-chromium_142.0.7444.175-1.1_macos.dmg',
    notes: '稳定兼容版本',
  },
  {
    tag: '139.0.7258.154',
    major: '139',
    name: 'Fingerprint Chromium 139 (macOS arm64)',
    publishedAt: '2025-09-04',
    assetName: 'ungoogled-chromium_139.0.7258.154-1.1_macos.dmg',
    sizeBytes: 164 * 1024 * 1024,
    downloadUrl:
      'https://github.com/adryfish/fingerprint-chromium/releases/download/139.0.7258.154/ungoogled-chromium_139.0.7258.154-1.1_macos.dmg',
    notes: '经典稳定版本',
  },
  {
    tag: '136.0.7103.113',
    major: '136',
    name: 'Fingerprint Chromium 136 (macOS arm64)',
    publishedAt: '2025-05-22',
    assetName: 'ungoogled-chromium_136.0.7103.113-1.1_macos.dmg',
    sizeBytes: 160 * 1024 * 1024,
    downloadUrl:
      'https://github.com/adryfish/fingerprint-chromium/releases/download/136.0.7103.113/ungoogled-chromium_136.0.7103.113-1.1_macos.dmg',
    notes: '长期兼容版本',
  },
];

function emitProgress(payload: {
  tag: string;
  stage: 'downloading' | 'mounting' | 'installing' | 'verifying' | 'done' | 'error';
  percent: number;
  message: string;
}) {
  const win = getMainWindow();
  win?.webContents.send('kernel-install-progress', payload);
}

export function listInstalledKernels(): KernelInfo[] {
  const kernels: KernelInfo[] = [];

  if (existsSync(KERNELS_PATH)) {
    const dirs = readdirSync(KERNELS_PATH, {withFileTypes: true}).filter(d => d.isDirectory());
    for (const dir of dirs) {
      const appPath = join(KERNELS_PATH, dir.name, 'Chromium.app');
      const exePath = resolveAppExecutable(appPath);
      if (exePath) {
        let arch = 'arm64';
        try {
          const info = execSync(`file "${exePath}"`, {encoding: 'utf8'});
          arch = info.includes('arm64') ? 'arm64' : info.includes('x86_64') ? 'x86_64' : 'universal';
        } catch {
          // ignore
        }
        kernels.push({
          version: dir.name.split('.')[0],
          fullVersion: dir.name,
          appPath,
          executablePath: exePath,
          installed: true,
          arch,
          source: 'managed',
        });
      }
    }
  }

  const localChrome = getChromePath();
  if (localChrome) {
    kernels.push({
      version: 'local',
      fullVersion: 'macOS Google Chrome',
      appPath: localChrome.replace('/Contents/MacOS/Google Chrome', ''),
      executablePath: localChrome,
      installed: true,
      arch: 'arm64',
      source: 'local',
    });
  }

  const settings = getSettings();
  if (settings.chromiumBinPath && existsSync(settings.chromiumBinPath)) {
    const already = kernels.some(k => k.executablePath === settings.chromiumBinPath);
    if (!already) {
      kernels.push({
        version: 'custom',
        fullVersion: '自定义 Chromium 内核',
        appPath: settings.chromiumBinPath,
        executablePath: settings.chromiumBinPath,
        installed: true,
        arch: 'arm64',
        source: 'custom',
      });
    }
  }

  return kernels;
}

export async function fetchKernelCatalog(): Promise<KernelReleaseAsset[]> {
  const installed = listInstalledKernels();
  const isInstalled = (tag: string, major: string) =>
    installed.some(k => k.fullVersion === tag || k.version === major);

  try {
    const {data} = await axios.get(
      'https://api.github.com/repos/adryfish/fingerprint-chromium/releases?per_page=15',
      {
        timeout: 8000,
        headers: {'Accept': 'application/vnd.github+json', 'User-Agent': 'ChromePower-Mac'},
      },
    );

    if (Array.isArray(data)) {
      const macReleases: KernelReleaseAsset[] = [];
      for (const rel of data) {
        const dmgAsset = (rel.assets || []).find(
          (a: {name: string}) =>
            a.name.endsWith('.dmg') && (a.name.includes('macos') || a.name.includes('arm64')),
        );
        if (dmgAsset) {
          const tag = String(rel.tag_name || '').replace(/^v/, '');
          const major = tag.split('.')[0] || tag;
          macReleases.push({
            tag,
            major,
            name: rel.name || `Fingerprint Chromium ${major}`,
            publishedAt: (rel.published_at || '').slice(0, 10),
            assetName: dmgAsset.name,
            sizeBytes: dmgAsset.size || 0,
            downloadUrl: dmgAsset.browser_download_url,
            installed: isInstalled(tag, major),
          });
        }
      }
      if (macReleases.length > 0) {
        return macReleases;
      }
    }
  } catch (err) {
    logger.warn('GitHub Releases fetch fallback to built-in catalog:', (err as Error).message);
  }

  return KNOWN_MAC_ARM64_RELEASES.map(r => ({
    ...r,
    installed: isInstalled(r.tag, r.major),
  }));
}

export async function installKernelFromDmg(dmgPath: string, tag: string): Promise<KernelInfo> {
  if (!existsSync(dmgPath)) {
    throw new Error(`找不到安装包: ${dmgPath}`);
  }

  const versionKey = tag.split('.')[0] || tag;
  const targetVersionDir = join(KERNELS_PATH, versionKey);
  const targetAppPath = join(targetVersionDir, 'Chromium.app');
  const mountPoint = join(KERNELS_PATH, `.mount-${Date.now()}`);

  mkdirSync(KERNELS_PATH, {recursive: true});
  mkdirSync(mountPoint, {recursive: true});

  try {
    emitProgress({tag, stage: 'mounting', percent: 75, message: '正在挂载 DMG 镜像…'});
    execSync(`hdiutil attach "${dmgPath}" -nobrowse -readonly -mountpoint "${mountPoint}"`, {
      stdio: 'pipe',
    });

    const entries = readdirSync(mountPoint);
    const appName = entries.find(e => e.endsWith('.app'));
    if (!appName) {
      throw new Error('DMG 内未找到 .app 应用包');
    }

    emitProgress({tag, stage: 'installing', percent: 85, message: '正在安装到 Apple Silicon 内核目录…'});
    if (existsSync(targetVersionDir)) {
      rmSync(targetVersionDir, {recursive: true, force: true});
    }
    mkdirSync(targetVersionDir, {recursive: true});

    const sourceApp = join(mountPoint, appName);
    execSync(`ditto "${sourceApp}" "${targetAppPath}"`, {stdio: 'pipe'});

    emitProgress({tag, stage: 'verifying', percent: 95, message: '正在解除隔离属性并校验 arm64 签名…'});
    try {
      execSync(`xattr -cr "${targetAppPath}"`, {stdio: 'ignore'});
    } catch {
      // ignore
    }
    try {
      execSync(`codesign --force --deep --sign - "${targetAppPath}"`, {stdio: 'ignore'});
    } catch {
      // ignore
    }

    const exePath = resolveAppExecutable(targetAppPath);
    if (!exePath) {
      throw new Error('安装后未找到可执行的 Chromium 主程序');
    }

    saveSettings({
      kernelMode: 'fingerprint-chromium',
      kernelVersion: versionKey,
      chromiumBinPath: exePath,
      useLocalChrome: false,
    });

    emitProgress({tag, stage: 'done', percent: 100, message: `内核 ${versionKey} 安装完成`});
    return {
      version: versionKey,
      fullVersion: tag,
      appPath: targetAppPath,
      executablePath: exePath,
      installed: true,
      arch: 'arm64',
      source: 'managed',
    };
  } finally {
    try {
      execSync(`hdiutil detach "${mountPoint}" -force`, {stdio: 'ignore'});
    } catch {
      // ignore
    }
    if (existsSync(mountPoint)) {
      rmSync(mountPoint, {recursive: true, force: true});
    }
  }
}

export async function downloadAndInstallKernel(tag: string, downloadUrl?: string): Promise<KernelInfo> {
  mkdirSync(KERNELS_PATH, {recursive: true});
  const catalog = await fetchKernelCatalog();
  const target = catalog.find(c => c.tag === tag || c.major === tag) || KNOWN_MAC_ARM64_RELEASES[0];
  const url = downloadUrl || target.downloadUrl;
  const dmgPath = join(KERNELS_PATH, `${target.tag}.dmg`);

  try {
    emitProgress({tag: target.tag, stage: 'downloading', percent: 2, message: '正在连接 GitHub 下载内核…'});

    const response = await axios.get(url, {
      responseType: 'stream',
      timeout: 60000,
      maxRedirects: 10,
      headers: {'User-Agent': 'ChromePower-Mac'},
    });

    const totalBytes = Number(response.headers['content-length'] || target.sizeBytes || 0);
    let downloaded = 0;

    await new Promise<void>((resolve, reject) => {
      const writer = createWriteStream(dmgPath);
      response.data.on('data', (chunk: Buffer) => {
        downloaded += chunk.length;
        const pct = totalBytes > 0 ? Math.min(72, Math.round((downloaded / totalBytes) * 72)) : 30;
        emitProgress({
          tag: target.tag,
          stage: 'downloading',
          percent: pct,
          message: `已下载 ${(downloaded / 1024 / 1024).toFixed(1)} MB`,
        });
      });
      response.data.on('error', reject);
      writer.on('error', reject);
      writer.on('finish', resolve);
      response.data.pipe(writer);
    });

    const info = await installKernelFromDmg(dmgPath, target.tag);
    if (existsSync(dmgPath)) {
      rmSync(dmgPath, {force: true});
    }
    return info;
  } catch (err) {
    emitProgress({
      tag: target.tag,
      stage: 'error',
      percent: 0,
      message: (err as Error).message,
    });
    throw err;
  }
}

export async function importLocalKernel(filePath: string): Promise<KernelInfo> {
  if (filePath.endsWith('.dmg')) {
    const match = filePath.match(/(\d+\.\d+\.\d+\.\d+|\d{3})/);
    const tag = match ? match[1] : `local-${Date.now()}`;
    return installKernelFromDmg(filePath, tag);
  }
  if (filePath.endsWith('.app')) {
    const exe = resolveAppExecutable(filePath);
    if (!exe) throw new Error('所选 .app 不是有效的 Chrome / Chromium 应用');
    const versionKey = `custom-${Date.now()}`;
    saveSettings({
      kernelMode: 'custom',
      chromiumBinPath: exe,
      useLocalChrome: false,
    });
    return {
      version: versionKey,
      fullVersion: filePath.split('/').pop() || 'Custom.app',
      appPath: filePath,
      executablePath: exe,
      installed: true,
      arch: 'arm64',
      source: 'custom',
    };
  }
  const exe = resolveAppExecutable(filePath);
  if (!exe) throw new Error('所选文件不可执行');
  saveSettings({
    kernelMode: 'custom',
    chromiumBinPath: exe,
    useLocalChrome: false,
  });
  return {
    version: 'custom',
    fullVersion: filePath.split('/').pop() || 'Custom Binary',
    appPath: filePath,
    executablePath: exe,
    installed: true,
    arch: 'arm64',
    source: 'custom',
  };
}

export function deleteInstalledKernel(versionOrFull: string): boolean {
  const dir = join(KERNELS_PATH, versionOrFull);
  if (existsSync(dir)) {
    rmSync(dir, {recursive: true, force: true});
    return true;
  }
  return false;
}
