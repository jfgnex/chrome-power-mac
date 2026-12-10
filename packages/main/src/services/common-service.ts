import {app, BrowserWindow, ipcMain, dialog, shell, nativeTheme} from 'electron';
import {createLogger} from '../../../shared/utils/logger';
import {LOGS_PATH, SERVICE_LOGGER_LABEL} from '../constants';
import {join} from 'path';
import {copyFileSync, readFileSync, readdir, existsSync, mkdirSync, rmSync} from 'fs';
import crypto from 'crypto';
import type {SettingOptions} from '../../../shared/types/common';
import {getSettings, saveSettings} from '../utils/get-settings';
import {getOrigin} from '../server';
import axios from 'axios';
import {writeFile} from 'fs/promises';
import {cleanupExpiredProfileCaches} from '../sync/cloud-sync';
import {startProcessProtector} from '../fingerprint';

const logger = createLogger(SERVICE_LOGGER_LABEL);

export const initCommonService = () => {
  const initialSettings = getSettings();
  if (initialSettings.processProtectIntervalMin && initialSettings.processProtectIntervalMin > 0) {
    startProcessProtector(initialSettings.processProtectIntervalMin);
  }

  ipcMain.handle('common-download', async (_, filePath: string) => {
    const win = BrowserWindow.getAllWindows()[0];
    const defaultPath = join(app.getPath('downloads'), 'template.xlsx');

    const {filePath: savePath} = await dialog.showSaveDialog(win, {
      title: '保存模板',
      defaultPath,
      buttonLabel: '保存',
    });

    if (savePath) {
      copyFileSync(join(__dirname, '../..', filePath), savePath);
      shell.showItemInFolder(savePath);
      return savePath;
    }
    return null;
  });

  ipcMain.handle('common-save-dialog', async (_, options) => {
    const win = BrowserWindow.getFocusedWindow();
    if (!win) return {canceled: true};
    return dialog.showSaveDialog(win, options);
  });

  ipcMain.handle('common-save-file', async (_, {filePath, buffer}) => {
    await writeFile(filePath, buffer);
  });

  ipcMain.handle('common-fetch-settings', async () => {
    return getSettings();
  });

  ipcMain.handle('common-get-theme', async () => {
    return {
      shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
      themeSource: nativeTheme.themeSource,
    };
  });

  ipcMain.handle(
    'common-fetch-logs',
    async (_, module: 'Main' | 'Windows' | 'Window' | 'Proxy' | 'Services' | 'Service' | 'Api' = 'Main') => {
      const logDir = join(LOGS_PATH, module);
      if (!existsSync(logDir)) {
        mkdirSync(logDir, {recursive: true});
      }
      const logFiles = await new Promise<string[]>((resolve, reject) => {
        readdir(logDir, (err, files) => (err ? reject(err) : resolve(files)));
      });
      return logFiles.slice(-10).map(file => {
        const logFile = join(logDir, file);
        const content = readFileSync(logFile, 'utf8');
        const formatContent = content
          .split('\n')
          .map(line => {
            const match = line.match(/-\s*(info|warn|error):/);
            return {
              message: line,
              level: match ? match[1] : 'info',
            };
          })
          .filter(line => line.message);
        return {name: file, content: formatContent};
      });
    },
  );

  ipcMain.handle('common-save-settings', async (_, values: Partial<SettingOptions>) => {
    const next = saveSettings(values);
    if (values.appearance === 'dark' || values.appearance === 'light' || values.appearance === 'system') {
      nativeTheme.themeSource = values.appearance;
    }
    if (values.processProtectIntervalMin !== undefined) {
      startProcessProtector(values.processProtectIntervalMin);
    }
    return next;
  });

  ipcMain.handle('common-cleanup-cache', async (_, days?: number) => {
    const settings = getSettings();
    const count = await cleanupExpiredProfileCaches(days ?? settings.autoDeleteCacheDays ?? 7);
    return {success: true, cleanedCount: count};
  });

  ipcMain.handle('common-open-path', async (_, targetPath: string) => {
    if (targetPath && existsSync(targetPath)) {
      await shell.openPath(targetPath);
      return true;
    }
    return false;
  });

  ipcMain.handle(
    'common-choose-path',
    async (_, type: 'openFile' | 'openDirectory' = 'openDirectory') => {
      const result = await dialog.showOpenDialog({properties: [type]});
      return result.filePaths[0];
    },
  );

  ipcMain.handle('common-api', async () => {
    const apiUrl = getOrigin();
    try {
      const res = await axios.get(`${apiUrl}/status`);
      return {url: apiUrl, ...(res?.data || {})};
    } catch (err) {
      logger.warn('common-api status check failed:', (err as Error).message);
      return {url: apiUrl, status: 'starting'};
    }
  });

  ipcMain.handle('common-regenerate-token', async () => {
    const apiToken = crypto.randomBytes(24).toString('hex');
    saveSettings({apiToken});
    return apiToken;
  });

  ipcMain.handle(
    'common-clear-logs',
    async (_, module: 'Main' | 'Windows' | 'Window' | 'Proxy' | 'Services' | 'Service' | 'Api' = 'Main') => {
      const logDir = join(LOGS_PATH, module);
      if (existsSync(logDir)) {
        rmSync(logDir, {recursive: true, force: true});
      }
      mkdirSync(logDir, {recursive: true});
      return true;
    },
  );
};
