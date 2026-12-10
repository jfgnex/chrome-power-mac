import {join, resolve} from 'path';
import {app, BrowserWindow} from 'electron';
import puppeteer from 'puppeteer-core';
import {execSync, spawn} from 'child_process';
import * as portscanner from 'portscanner';
import {sleep} from '../utils/sleep';
import type {FingerprintConfig, WindowPreferences} from '../../../shared/types/common';
import {createLogger} from '../../../shared/utils/logger';
import {WINDOW_LOGGER_LABEL} from '../constants';
import {db} from '../db';
import {ProxyDB} from '../db/proxy';
import {WindowDB} from '../db/window';
import {ExtensionDB} from '../db/extension';
import {runLeakGuardCheck} from './prepare';
import {getSettings} from '../utils/get-settings';
import {getChromePath, getManagedKernelPath, resolveAppExecutable} from './device';
import {generateRandomFingerprint, getDefaultWindowPreferences} from './generator';
import {
  startWindowProxyBridge,
  stopWindowProxyBridge,
} from '../proxy-server/proxy-manager';
import {buildChromiumBypassArg} from '../proxy-server/traffic-rules';
import {bridgeMessageToUI, getClientPort, getMainWindow} from '../mainWindow';
import {Mutex} from 'async-mutex';
import {existsSync, mkdirSync, rmSync} from 'fs';
import api from '../../../shared/api/api';
import {getPort} from '../server';
import {generateChromeIcon} from '../utils/chrome-icon';
import {presetCookie} from '../puppeteer/helpers';

const mutex = new Mutex();
const logger = createLogger(WINDOW_LOGGER_LABEL);
const HOST = '127.0.0.1';

let protectorTimer: NodeJS.Timeout | null = null;

function getCompanionExtensionPath(): string {
  const candidates = app.isPackaged
    ? [
        join(process.resourcesPath, 'app/companion-extension'),
        join(app.getAppPath(), 'packages/companion-extension'),
      ]
    : [
        resolve(process.cwd(), 'packages/companion-extension'),
        resolve(__dirname, '../../../companion-extension'),
      ];
  for (const p of candidates) {
    if (existsSync(join(p, 'manifest.json'))) return p;
  }
  return '';
}

function getDriverPath(fp?: FingerprintConfig): string {
  const settings = getSettings();
  const mode = fp?.kernelType || settings.kernelMode;

  if (mode === 'local-chrome') {
    return resolveAppExecutable(settings.localChromePath) || getChromePath();
  }

  if (mode === 'custom' && settings.chromiumBinPath) {
    const exe = resolveAppExecutable(settings.chromiumBinPath);
    if (exe) return exe;
  }

  const managed = getManagedKernelPath(fp?.kernelVersion || settings.kernelVersion);
  if (managed) return managed;

  if (settings.chromiumBinPath) {
    const exe = resolveAppExecutable(settings.chromiumBinPath);
    if (exe) return exe;
  }

  return resolveAppExecutable(settings.localChromePath) || getChromePath();
}

const getAvailablePort = async () => {
  for (let attempts = 0; attempts < 10; attempts++) {
    try {
      return await portscanner.findAPortNotInUse(9222, 40222);
    } catch {
      // retry
    }
  }
  throw new Error('Failed to find a free port after multiple attempts');
};

const waitForChromeReady = async (chromePort: number, maxAttempts = 30) => {
  let attempts = 0;
  while (attempts < maxAttempts) {
    try {
      const response = await api.get(`http://${HOST}:${chromePort}/json/version`, {
        timeout: 1000,
      });
      if (response.status === 200) return true;
    } catch {
      // keep waiting
    }
    attempts++;
    await sleep(0.5);
  }
  throw new Error('Chrome instance failed to start within the timeout period');
};

function cleanProfileBeforeLaunch(windowDataDir: string, prefs: WindowPreferences) {
  const defaultDir = join(windowDataDir, 'Default');
  if (!existsSync(defaultDir)) return;

  if (prefs.clearCacheFilesBeforeLaunch) {
    for (const sub of ['Cache', 'Code Cache', 'GPUCache', 'Service Worker']) {
      const p = join(defaultDir, sub);
      if (existsSync(p)) {
        rmSync(p, {recursive: true, force: true});
      }
    }
    if (!prefs.clearCacheWithoutExtensions) {
      const extDir = join(defaultDir, 'Extensions');
      if (existsSync(extDir)) {
        rmSync(extDir, {recursive: true, force: true});
      }
    }
  }

  if (prefs.clearCookiesBeforeLaunch) {
    for (const f of ['Cookies', 'Cookies-journal']) {
      const p = join(defaultDir, f);
      if (existsSync(p)) rmSync(p, {force: true});
    }
  }

  if (prefs.clearHistoriesBeforeLaunch) {
    for (const f of ['History', 'History-journal']) {
      const p = join(defaultDir, f);
      if (existsSync(p)) rmSync(p, {force: true});
    }
  }
}

export async function openFingerprintWindow(id: number, headless = false) {
  const release = await mutex.acquire();
  try {
    const windowData = await WindowDB.getById(id);
    if (!windowData) {
      return {success: false, blockedReason: '窗口不存在'};
    }

    if (windowData.status === 2 && windowData.port) {
      try {
        const browserURL = `http://${HOST}:${windowData.port}`;
        const {data} = await api.get(browserURL + '/json/version', {timeout: 1500});
        if (data?.webSocketDebuggerUrl) {
          const browser = await puppeteer.connect({
            browserWSEndpoint: data.webSocketDebuggerUrl,
            defaultViewport: null,
          });
          const pages = await browser.pages();
          if (pages.length > 0) {
            await pages[0].bringToFront();
          }
          await browser.disconnect();
          return {...data};
        }
      } catch {
        await WindowDB.update(id, {status: 1, port: null, pid: null});
      }
    }

    let fp: FingerprintConfig =
      windowData.fingerprint && windowData.fingerprint !== '{}'
        ? JSON.parse(windowData.fingerprint)
        : generateRandomFingerprint();

    const prefs: WindowPreferences = getDefaultWindowPreferences(
      windowData.preferences ? JSON.parse(windowData.preferences) : {},
    );

    if (prefs.randomFingerprintOnLaunch) {
      fp = generateRandomFingerprint({
        ...fp,
        seed: undefined,
        macAddr: undefined,
        deviceName: undefined,
      });
      await WindowDB.update(id, {fingerprint: fp});
    }

    const proxyData = windowData.proxy_id ? await ProxyDB.getById(windowData.proxy_id) : undefined;
    const guard = await runLeakGuardCheck(proxyData, prefs, id);
    if (!guard.allowed) {
      bridgeMessageToUI({type: 'error', text: guard.reason || '防泄漏检查未通过'});
      return {success: false, blockedReason: guard.reason};
    }
    if (guard.duplicateWarning) {
      bridgeMessageToUI({
        type: 'warning',
        text: `提示：出口 IP ${guard.ipInfo.ip} 曾在历史记录中使用过`,
      });
    }

    const ipInfo = guard.ipInfo || {};
    const effectiveProxy = guard.resolvedProxy || proxyData;
    const settings = getSettings();
    const driverPath = getDriverPath(fp);

    if (!driverPath) {
      const msg = '未检测到可用的 Chromium / Google Chrome 内核，请先在设置中下载或指定内核';
      bridgeMessageToUI({type: 'error', text: msg});
      return {success: false, blockedReason: msg};
    }

    const isManagedFingerprint = !driverPath.includes('Google Chrome.app');
    const windowDataDir = join(
      settings.profileCachePath,
      isManagedFingerprint ? 'chromium' : 'chrome',
      windowData.profile_id,
    );

    mkdirSync(windowDataDir, {recursive: true, mode: 0o755});
    try {
      execSync(`chmod -R 755 "${windowDataDir}"`, {stdio: 'ignore'});
    } catch {
      // ignore
    }

    cleanProfileBeforeLaunch(windowDataDir, prefs);

    let localProxyPort: number | undefined;
    let finalProxyUrl = '';
    if (effectiveProxy && effectiveProxy.proxy_type?.toLowerCase() !== 'noproxy') {
      const bridge = await startWindowProxyBridge(id, effectiveProxy);
      if (bridge) {
        finalProxyUrl = bridge.proxyUrl;
        localProxyPort = bridge.localPort;
      }
    }

    const chromePort = await getAvailablePort();
    const extensionData = await ExtensionDB.getExtensionsByWindowId(id);
    const extPaths = extensionData.map(e => e.path).filter(p => p && existsSync(p));
    const companionPath = getCompanionExtensionPath();
    if (companionPath) {
      extPaths.unshift(companionPath);
    }

    const resolvedTimezone =
      (fp.isIpCreateTimeZone !== false && ipInfo.timeZone) || fp.timeZone || 'America/Los_Angeles';
    const resolvedLanguage =
      (fp.isIpCreateLanguage !== false && fp.languages) || fp.languages || 'en-US,en';
    const resolvedUa = fp.ua || windowData.ua;

    const launchArgs: string[] = [
      `--remote-debugging-port=${chromePort}`,
      `--user-data-dir=${windowDataDir}`,
      '--force-color-profile=srgb',
      '--no-first-run',
      '--no-default-browser-check',
      '--metrics-recording-only',
      '--disable-background-mode',
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ];

    if (isManagedFingerprint) {
      if (fp.seed) launchArgs.push(`--fingerprint=${fp.seed}`);
      if (fp.osPlatform) launchArgs.push(`--fingerprint-platform=${fp.osPlatform}`);
      if (fp.osVersion) launchArgs.push(`--fingerprint-platform-version=${fp.osVersion}`);
      if (fp.browserBrand) launchArgs.push(`--fingerprint-brand=${fp.browserBrand}`);
      if (fp.browserVersion) launchArgs.push(`--fingerprint-brand-version=${fp.browserVersion}`);
      if (fp.hardwareConcurrency) {
        launchArgs.push(`--fingerprint-hardware-concurrency=${fp.hardwareConcurrency}`);
      }
      if (fp.disableSpoofing?.length) {
        launchArgs.push(`--disable-spoofing=${fp.disableSpoofing.join(',')}`);
      }
      if (resolvedTimezone) launchArgs.push(`--timezone=${resolvedTimezone}`);
    }

    if (resolvedLanguage) {
      const primaryLang = resolvedLanguage.split(',')[0]?.trim();
      if (primaryLang) launchArgs.push(`--lang=${primaryLang}`);
    }
    if (resolvedUa) {
      launchArgs.push(`--user-agent=${resolvedUa}`);
    }
    if (fp.webRTC === 0 || fp.webRTC === 2 || fp.webRTC === 3) {
      launchArgs.push('--webrtc-ip-handling-policy=disable_non_proxied_udp');
      launchArgs.push('--force-webrtc-ip-handling-policy');
    }
    if (fp.ignoreHttpsErrors) {
      launchArgs.push('--ignore-certificate-errors');
    }

    if (finalProxyUrl) {
      launchArgs.push(`--proxy-server=${finalProxyUrl}`);
      launchArgs.push(buildChromiumBypassArg(settings, prefs));
    } else if (settings.sysProxyMode === 'direct') {
      launchArgs.push('--no-proxy-server');
    } else if (settings.sysProxyMode === 'custom' && settings.sysProxyUrl) {
      launchArgs.push(`--proxy-server=${settings.sysProxyUrl}`);
    }

    if (fp.openWidth && fp.openHeight) {
      launchArgs.push(`--window-size=${fp.openWidth},${fp.openHeight}`);
    }
    if (prefs.muteAudio) launchArgs.push('--mute-audio');
    if (prefs.disableGpu) launchArgs.push('--disable-gpu');
    if (prefs.disableTranslatePopup !== false) launchArgs.push('--disable-features=Translate');
    if (prefs.disableNotifications !== false) launchArgs.push('--disable-notifications');
    if (extPaths.length > 0) {
      launchArgs.push(`--load-extension=${extPaths.join(',')}`);
    }
    if (fp.launchArgs?.length) {
      launchArgs.push(...fp.launchArgs.filter(Boolean));
    }

    if (headless) {
      launchArgs.push('--headless=new');
    } else {
      launchArgs.push('--new-window');
      if (prefs.workbenchMode !== 'disabled') {
        launchArgs.push(
          `http://127.0.0.1:${getClientPort()}/#/start?windowId=${id}&serverPort=${getPort()}`,
        );
      }
      if (prefs.platformUrl) {
        launchArgs.push(prefs.platformUrl);
      }
      if (prefs.extraUrls?.length) {
        launchArgs.push(...prefs.extraUrls.filter(u => u && u.startsWith('http')));
      }
      if (prefs.syncTabs && windowData.tabs_snapshot) {
        try {
          const savedTabs = JSON.parse(windowData.tabs_snapshot);
          if (Array.isArray(savedTabs)) {
            for (const tab of savedTabs) {
              if (tab?.url && String(tab.url).startsWith('http')) {
                launchArgs.push(tab.url);
              }
            }
          }
        } catch {
          // ignore
        }
      }
    }

    await generateChromeIcon(windowDataDir, id).catch(() => {});

    const chromeInstance = spawn(driverPath, launchArgs, {detached: false});
    const mainWin = BrowserWindow.getAllWindows()[0];

    chromeInstance.stdout?.on('data', () => {});
    chromeInstance.stderr?.on('data', () => {});

    chromeInstance.on('close', async () => {
      logger.info(`Chrome process exited for window ${id} (port ${chromePort})`);
      await stopWindowProxyBridge(id);
      await closeFingerprintWindow(id, false);
    });

    await waitForChromeReady(chromePort, 30);

    try {
      const browserURL = `http://${HOST}:${chromePort}`;
      const {data} = await api.get(browserURL + '/json/version');

      try {
        const browser = await puppeteer.connect({
          browserWSEndpoint: data.webSocketDebuggerUrl,
          defaultViewport: null,
        });
        const pages = await browser.pages();
        const firstPage = pages[0];
        if (firstPage) {
          const client = await firstPage.target().createCDPSession();
          if (settings.downloadDir) {
            mkdirSync(settings.downloadDir, {recursive: true});
            await client
              .send('Browser.setDownloadBehavior', {
                behavior: 'allow',
                downloadPath: settings.downloadDir,
              })
              .catch(() => {});
          }
          if (resolvedTimezone) {
            await firstPage.emulateTimezone(resolvedTimezone).catch(() => {});
          }
          if (ipInfo.ll?.length === 2 || (fp.lat && fp.lng)) {
            const lat = Number(ipInfo.ll?.[0] ?? fp.lat);
            const lng = Number(ipInfo.ll?.[1] ?? fp.lng);
            if (!Number.isNaN(lat) && !Number.isNaN(lng) && fp.position !== 2) {
              await firstPage
                .setGeolocation({latitude: lat, longitude: lng, accuracy: fp.precisionData || 100})
                .catch(() => {});
            }
          }
        }
        if (windowData.cookie && !prefs.clearCookiesBeforeLaunch) {
          await presetCookie(id, browser).catch(() => {});
        }
        await browser.disconnect();
      } catch (cdpErr) {
        logger.warn('Post-launch CDP setup warning:', (cdpErr as Error).message);
      }

      const nextPrefs: WindowPreferences = {
        ...prefs,
        lastOpenIp: ipInfo.ip || prefs.lastOpenIp,
        lastOpenCountry: ipInfo.country || prefs.lastOpenCountry,
      };

      await WindowDB.update(id, {
        status: 2,
        pid: chromeInstance.pid,
        port: chromePort,
        local_proxy_port: localProxyPort || null,
        preferences: nextPrefs,
        opened_at: db.fn.now() as unknown as string,
      });

      mainWin?.webContents.send('window-opened', id);

      return {
        ...data,
        port: chromePort,
        pid: chromeInstance.pid,
        ipInfo,
      };
    } catch (error) {
      logger.error('open window failed:', error);
      if (chromeInstance.pid) {
        try {
          process.kill(chromeInstance.pid, 'SIGKILL');
        } catch {
          // ignore
        }
      }
      await stopWindowProxyBridge(id);
      await closeFingerprintWindow(id, true);
      return {success: false, blockedReason: (error as Error).message};
    }
  } finally {
    release();
  }
}

export async function resetWindowStatus(id: number) {
  await stopWindowProxyBridge(id);
  await WindowDB.update(id, {status: 1, port: null, pid: null, local_proxy_port: null});
}

export async function closeFingerprintWindow(id: number, force = false) {
  const window = await WindowDB.getById(id);
  const port = window?.port;
  if (force && port) {
    try {
      const browserURL = `http://${HOST}:${port}`;
      const {data} = await api.get(browserURL + '/json/version', {timeout: 1500});
      const browser = await puppeteer.connect({
        browserWSEndpoint: data.webSocketDebuggerUrl,
        defaultViewport: null,
      });
      await browser?.close();
    } catch {
      if (window?.pid) {
        try {
          process.kill(window.pid, 'SIGTERM');
        } catch {
          // ignore
        }
      }
    }
  }
  await stopWindowProxyBridge(id);
  await WindowDB.update(id, {
    status: 1,
    port: null,
    pid: null,
    local_proxy_port: null,
    closed_at: db.fn.now() as unknown as string,
  });
  const win = getMainWindow();
  win?.webContents.send('window-closed', id);
}

export function startProcessProtector(intervalMin: number) {
  if (protectorTimer) {
    clearInterval(protectorTimer);
    protectorTimer = null;
  }
  if (!intervalMin || intervalMin <= 0) return;

  protectorTimer = setInterval(async () => {
    try {
      const opened = await WindowDB.getOpenedWindows();
      for (const w of opened) {
        if (!w.pid) continue;
        try {
          process.kill(w.pid, 0);
        } catch {
          logger.warn(`Process protector detected dead browser PID ${w.pid} for window ${w.id}`);
          await closeFingerprintWindow(w.id!, false);
        }
      }
    } catch {
      // ignore
    }
  }, intervalMin * 60 * 1000);
}

export default {
  openFingerprintWindow,
  closeFingerprintWindow,
};
