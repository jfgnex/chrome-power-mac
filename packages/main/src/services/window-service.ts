import {app, ipcMain} from 'electron';
import {readFileSync} from 'fs';
import {txtToJSON} from '../utils/txt-to-json';
import * as XLSX from 'xlsx';
import type {IWindowTemplate} from '../types/window-template';
import type {DB, SafeAny} from '../../../shared/types/db';
import type {FingerprintConfig, WindowPreferences} from '../../../shared/types/common';
import {WindowDB} from '../db/window';
import {closeFingerprintWindow, openFingerprintWindow} from '../fingerprint/index';
import {generateRandomFingerprint, generateTotpCode} from '../fingerprint/generator';
import {createLogger} from '../../../shared/utils/logger';
import {SERVICE_LOGGER_LABEL} from '../constants';
import path from 'path';
import puppeteer from 'puppeteer-core';
import {presetCookie} from '../puppeteer/helpers';
import {ExtensionDB} from '../db/extension';
import {runCookieRobot} from '../puppeteer/cookie-robot';
import {
  createLocalSnapshot,
  deleteSnapshot,
  listSnapshots,
  restoreSnapshotToWindow,
  uploadSnapshotS3,
  uploadSnapshotWebDAV,
} from '../sync/cloud-sync';

const logger = createLogger(SERVICE_LOGGER_LABEL);

export const initWindowService = () => {
  logger.info('init window service...');

  ipcMain.handle('window-import', async (_, filePath: string) => {
    let fileData: IWindowTemplate[] = [];
    if (filePath.endsWith('xlsx') || filePath.endsWith('xls')) {
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      fileData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]);
    } else if (filePath.endsWith('json')) {
      const jsonArr = JSON.parse(readFileSync(filePath, 'utf-8'));
      fileData = Array.isArray(jsonArr) ? jsonArr : [jsonArr];
    } else {
      const fileContent = readFileSync(filePath, 'utf-8');
      const data = txtToJSON(fileContent);
      fileData = data.filter(f => f.id || f.name);
    }
    return await WindowDB.externalImport(fileData);
  });

  ipcMain.handle('window-create', async (_, window: DB.Window, fingerprint: SafeAny) => {
    return await WindowDB.create(window, fingerprint);
  });

  ipcMain.handle(
    'window-batch-create',
    async (
      _,
      params: {
        count: number;
        namePrefix?: string;
        startIndex?: number;
        group_id?: number | null;
        tags?: number[];
        proxy_ids?: number[];
        remark?: string;
        fingerprint?: Partial<FingerprintConfig>;
        preferences?: Partial<WindowPreferences>;
      },
    ) => {
      return await WindowDB.batchCreate(params);
    },
  );

  ipcMain.handle('window-clone', async (_, id: number, count = 1) => {
    return await WindowDB.cloneWindow(id, count);
  });

  ipcMain.handle('window-update', async (_, id: number, window: DB.Window) => {
    return await WindowDB.update(id, window);
  });

  ipcMain.handle('window-delete', async (_, id: number) => {
    await ExtensionDB.deleteWindowReleted(id);
    return await WindowDB.remove(id);
  });

  ipcMain.handle('window-batchClear', async (_, ids: number[]) => {
    await ExtensionDB.deleteWindowReleted(ids);
    return await WindowDB.batchClear(ids);
  });

  ipcMain.handle('window-batchDelete', async (_, ids: number[]) => {
    await ExtensionDB.deleteWindowReleted(ids);
    return await WindowDB.batchRemove(ids);
  });

  ipcMain.handle('window-recycle-list', async () => {
    return await WindowDB.getRecycleBin();
  });

  ipcMain.handle('window-restore', async (_, ids: number[]) => {
    return await WindowDB.restore(ids);
  });

  ipcMain.handle('window-empty-recycle', async () => {
    return await WindowDB.emptyRecycleBin();
  });

  ipcMain.handle('window-toggle-commonly', async (_, id: number, isCommonly: boolean) => {
    return await WindowDB.toggleCommonly(id, isCommonly);
  });

  ipcMain.handle('window-getAll', async () => {
    return await WindowDB.all();
  });

  ipcMain.handle('window-getOpened', async () => {
    return await WindowDB.getOpenedWindows();
  });

  ipcMain.handle('window-random-fingerprint', async (_, overrides?: Partial<FingerprintConfig>) => {
    return generateRandomFingerprint(overrides);
  });

  ipcMain.handle('window-totp', async (_, secret: string) => {
    return generateTotpCode(secret);
  });

  ipcMain.handle('window-fingerprint', async (_, windowId: number) => {
    if (windowId) {
      const window = await WindowDB.getById(windowId);
      if (window?.fingerprint) {
        return JSON.parse(window.fingerprint);
      }
    }
    return generateRandomFingerprint();
  });

  ipcMain.handle('window-getById', async (_, id: number) => {
    return await WindowDB.getById(id);
  });

  ipcMain.handle('window-open', async (_, id: number) => {
    return await openFingerprintWindow(id);
  });

  ipcMain.handle('window-close', async (_, id: number, force = true) => {
    return await closeFingerprintWindow(id, force);
  });

  ipcMain.handle('window-set-cookie', async (_, id: number) => {
    const window = await WindowDB.getById(id);
    await WindowDB.update(id, {...window, status: 3});
    const res = await openFingerprintWindow(id, true);
    if (!res?.webSocketDebuggerUrl) {
      return {success: false, message: res?.blockedReason || '启动浏览器失败'};
    }
    const browser = await puppeteer.connect({
      browserWSEndpoint: res.webSocketDebuggerUrl,
      defaultViewport: null,
    });
    await presetCookie(id, browser);
    await browser.close();
    return {success: true, message: '预设 Cookie 完成'};
  });

  ipcMain.handle(
    'window-cookie-robot',
    async (_, windowId: number, options?: {urls?: string[]; headless?: boolean; closeAfterDone?: boolean}) => {
      return await runCookieRobot(windowId, options);
    },
  );

  ipcMain.handle('snapshot-create', async (_, windowId: number) => {
    return await createLocalSnapshot(windowId);
  });

  ipcMain.handle('snapshot-list', async (_, windowId?: number) => {
    return await listSnapshots(windowId);
  });

  ipcMain.handle(
    'snapshot-restore',
    async (_, snapshotIdOrPath: number | string, targetWindowId: number) => {
      return await restoreSnapshotToWindow(snapshotIdOrPath, targetWindowId);
    },
  );

  ipcMain.handle('snapshot-delete', async (_, id: number) => {
    return await deleteSnapshot(id);
  });

  ipcMain.handle('snapshot-upload-webdav', async (_, snapshotId: number) => {
    return await uploadSnapshotWebDAV(snapshotId);
  });

  ipcMain.handle('snapshot-upload-s3', async (_, snapshotId: number) => {
    return await uploadSnapshotS3(snapshotId);
  });
};

export const randomFingerprint = () => {
  const uaPath = path.join(
    app.isPackaged ? path.join(process.resourcesPath, 'app/assets') : 'assets',
    'ua.txt',
  );
  const uaFile = readFileSync(uaPath, 'utf-8');
  const uaList = uaFile.split('\n').filter(Boolean);
  const ua = uaList[Math.floor(Math.random() * uaList.length)] || '';
  return generateRandomFingerprint({ua});
};
