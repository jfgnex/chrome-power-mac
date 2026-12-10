import {execSync} from 'child_process';
import {existsSync, readdirSync} from 'fs';
import {join} from 'path';
import {app} from 'electron';
import {createLogger} from '../../../shared/utils/logger';
import {APP_LOGGER_LABEL, KERNELS_PATH} from '../constants';

const logger = createLogger(APP_LOGGER_LABEL);

export function getOperatingSystem() {
  return 'Mac';
}

export function resolveAppExecutable(appOrBinPath: string): string {
  if (!appOrBinPath) return '';
  if (appOrBinPath.endsWith('.app')) {
    const candidates = [
      join(appOrBinPath, 'Contents/MacOS/Chromium'),
      join(appOrBinPath, 'Contents/MacOS/Google Chrome'),
    ];
    for (const c of candidates) {
      if (existsSync(c)) return c;
    }
  }
  return existsSync(appOrBinPath) ? appOrBinPath : '';
}

export function getManagedKernelPath(preferredVersion?: string): string {
  if (!existsSync(KERNELS_PATH)) return '';
  const dirs = readdirSync(KERNELS_PATH, {withFileTypes: true})
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort((a, b) => Number(b) - Number(a));

  if (preferredVersion) {
    const candidate = resolveAppExecutable(join(KERNELS_PATH, preferredVersion, 'Chromium.app'));
    if (candidate) return candidate;
  }

  for (const dir of dirs) {
    const candidate = resolveAppExecutable(join(KERNELS_PATH, dir, 'Chromium.app'));
    if (candidate) return candidate;
  }
  return '';
}

export function getChromePath(): string {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    `${process.env.HOME}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    `${process.env.HOME}/Applications/Chromium.app/Contents/MacOS/Chromium`,
  ];

  for (const p of candidates) {
    if (existsSync(p)) {
      return p;
    }
  }

  try {
    const stdout = execSync('mdfind "kMDItemCFBundleIdentifier == \'com.google.Chrome\'"', {
      encoding: 'utf8',
    });
    const found = stdout
      .split('\n')
      .map(s => s.trim())
      .find(p => p.endsWith('/Google Chrome.app'));
    if (found) {
      const bin = `${found}/Contents/MacOS/Google Chrome`;
      if (existsSync(bin)) return bin;
    }
  } catch (error) {
    logger.warn(`mdfind Chrome lookup failed: ${String(error)}`);
  }

  return '';
}

export function getRootDir() {
  return app.getPath('userData');
}
