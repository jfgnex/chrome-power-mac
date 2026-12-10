import {existsSync, readFileSync, writeFileSync, mkdirSync} from 'fs';
import {join} from 'path';
import crypto from 'crypto';
import type {SettingOptions} from '../../../shared/types/common';
import {getChromePath, getManagedKernelPath, resolveAppExecutable} from '../fingerprint/device';
import {app} from 'electron';
import {CONFIG_FILE_PATH, SNAPSHOTS_PATH} from '../constants';

export const DEFAULT_SOURCE_NO_PROXY_RULES = [
  {
    id: 'preset-fb-static',
    host: '*.fbcdn.net,static.xx.fbcdn.net',
    resourceTypes: ['image', 'font', 'stylesheet'] as const,
    enabled: false,
  },
  {
    id: 'preset-x-static',
    host: 'abs.twimg.com,pbs.twimg.com',
    resourceTypes: ['image', 'font', 'stylesheet', 'script'] as const,
    enabled: false,
  },
  {
    id: 'preset-google-static',
    host: 'fonts.gstatic.com,fonts.googleapis.com,www.gstatic.com',
    resourceTypes: ['image', 'font', 'stylesheet'] as const,
    enabled: false,
  },
];

export const getDefaultSettings = (): SettingOptions => {
  const userData = app.getPath('userData');
  const defaultCachePath = join(userData, 'profiles');
  const managedKernel = getManagedKernelPath();
  const localChrome = getChromePath();

  return {
    profileCachePath: defaultCachePath,
    kernelMode: managedKernel ? 'fingerprint-chromium' : 'local-chrome',
    kernelVersion: '148',
    useLocalChrome: !managedKernel,
    localChromePath: localChrome,
    chromiumBinPath: managedKernel,
    automationConnect: false,
    downloadDir: join(app.getPath('downloads'), 'ChromePower'),
    uploadDir: app.getPath('documents'),
    pageZoom: 100,
    autoDeleteCacheDays: 0,
    processProtectIntervalMin: 0,
    workbenchMode: 'local',
    sysProxyMode: 'direct',
    sysProxyUrl: '',
    sourceNoProxyRules: [],
    quickBypassPresets: {
      facebook: false,
      twitter: false,
      google: false,
    },
    abortImageWhitelist: [],
    autoPasteDelayMs: 60,
    batchOpenIntervalMs: 300,
    apiAuthEnabled: false,
    apiToken: crypto.randomBytes(24).toString('hex'),
    apiAllowedOrigins: ['http://localhost:*', 'http://127.0.0.1:*'],
    syncStorage: {
      provider: 'local',
    },
    appearance: 'system',
  };
};

export const getSettings = (): SettingOptions => {
  const defaults = getDefaultSettings();
  let settings: SettingOptions = {...defaults};

  try {
    if (existsSync(CONFIG_FILE_PATH)) {
      const fileContent = readFileSync(CONFIG_FILE_PATH, 'utf8');
      const parsed = JSON.parse(fileContent) as Partial<SettingOptions>;
      settings = {
        ...defaults,
        ...parsed,
        quickBypassPresets: {
          ...defaults.quickBypassPresets!,
          ...(parsed.quickBypassPresets || {}),
        },
        syncStorage: {
          ...defaults.syncStorage!,
          ...(parsed.syncStorage || {}),
        },
      };
    } else {
      mkdirSync(defaults.profileCachePath, {recursive: true, mode: 0o755});
      writeFileSync(CONFIG_FILE_PATH, JSON.stringify(settings, null, 2), 'utf8');
    }

    if (!existsSync(settings.profileCachePath)) {
      mkdirSync(settings.profileCachePath, {recursive: true, mode: 0o755});
    }
    if (!existsSync(SNAPSHOTS_PATH)) {
      mkdirSync(SNAPSHOTS_PATH, {recursive: true, mode: 0o755});
    }
    if (settings.downloadDir && !existsSync(settings.downloadDir)) {
      mkdirSync(settings.downloadDir, {recursive: true, mode: 0o755});
    }
  } catch (error) {
    console.error('Error handling settings file:', error);
  }

  if (!settings.localChromePath) {
    settings.localChromePath = getChromePath();
  }

  const managed = getManagedKernelPath(settings.kernelVersion);
  if (managed && (!settings.chromiumBinPath || !existsSync(resolveAppExecutable(settings.chromiumBinPath)))) {
    settings.chromiumBinPath = managed;
    if (!settings.kernelMode) {
      settings.kernelMode = 'fingerprint-chromium';
      settings.useLocalChrome = false;
    }
  }

  if (!settings.apiToken) {
    settings.apiToken = crypto.randomBytes(24).toString('hex');
  }

  return settings;
};

export const saveSettings = (partial: Partial<SettingOptions>): SettingOptions => {
  const current = getSettings();
  const next: SettingOptions = {
    ...current,
    ...partial,
  };
  if (next.localChromePath === '/Applications/Google Chrome.app') {
    next.localChromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  }
  if (next.chromiumBinPath && next.chromiumBinPath.endsWith('.app')) {
    const resolved = resolveAppExecutable(next.chromiumBinPath);
    if (resolved) next.chromiumBinPath = resolved;
  }
  next.useLocalChrome = next.kernelMode === 'local-chrome';
  writeFileSync(CONFIG_FILE_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
};
