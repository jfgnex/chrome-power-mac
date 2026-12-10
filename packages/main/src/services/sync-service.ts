import {app, ipcMain, systemPreferences} from 'electron';
import path from 'path';
import type {SafeAny} from '../../../shared/types/db';
import { createLogger } from '../../../shared/utils/logger';
import { MAIN_LOGGER_LABEL } from '../constants';
const logger = createLogger(MAIN_LOGGER_LABEL);
let addon: unknown;
if (!app.isPackaged) {
  const devCandidates = [
    path.join(__dirname, '../src/native-addon/build/Release/darwin-arm64/window-addon.node'),
    path.join(__dirname, '../src/native-addon/build/Release/window-addon.node'),
  ];
  for (const p of devCandidates) {
    try {
      if (require('fs').existsSync(p)) {
        addon = require(p);
        break;
      }
    } catch {
      // try next
    }
  }
} else {
  // 生产环境：根据平台和架构选择正确路径
  // const addonDir = `${process.platform}-${process.arch}`;
  
  const addonPath = path.join(
    process.resourcesPath,
    'app.asar.unpacked/node_modules/window-addon/',
    'window-addon.node',
  );

  try {
    addon = require(addonPath);
  } catch (error) {
    logger.error('Failed to load addon:', error);
    logger.error('Attempted path:', addonPath);
    logger.error('Platform and arch:', process.platform, process.arch);
  }
}

export const initSyncService = () => {
  if (!addon) {
    logger.error('Window addon not loaded properly', process.resourcesPath);
    return;
  }
  
  // 检查辅助功能权限（仅macOS），非阻塞记录状态（仅在实际排列窗口失败时提示，避免启动时阻塞主线程弹窗）
  if (process.platform === 'darwin') {
    const hasPermission = systemPreferences.isTrustedAccessibilityClient(false);
    logger.info(`Accessibility permission: ${hasPermission ? 'granted' : 'denied'}`);
    if (!hasPermission) {
      logger.warn('应用暂未授予辅助功能权限（可在需要窗口排列时到系统设置开启）');
    }
  }
  
  const windowManager = new (addon as SafeAny).WindowManager();

  logger.info('WindowManager initialized');

  ipcMain.handle('window-arrange', async (_, args) => {
    const {mainPid, childPids, columns, size, spacing, monitorIndex} = args;
    logger.info('Arranging windows', {mainPid, childPids, columns, size, spacing, monitorIndex});
    try {
      if (!windowManager) {
        logger.error('WindowManager not initialized');
        throw new Error('WindowManager not initialized');
      }
      logger.info('arrangeWindows', windowManager.arrangeWindows.toString());
      try {
        // Pass monitorIndex if provided, otherwise let native addon use default (0)
        if (monitorIndex !== undefined) {
          windowManager.arrangeWindows(mainPid, childPids, columns, size, spacing, monitorIndex);
        } else {
          windowManager.arrangeWindows(mainPid, childPids, columns, size, spacing);
        }
      } catch (e) {
        logger.error('Native function execution error:', e);
        throw e;
      }

      return {success: true};
    } catch (error) {
      logger.error('Window arrangement failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  ipcMain.handle('window-get-monitors', async () => {
    logger.info('Getting available monitors');
    try {
      if (!windowManager) {
        logger.error('WindowManager not initialized');
        throw new Error('WindowManager not initialized');
      }

      const monitors = windowManager.getMonitors();
      logger.info('Available monitors:', monitors);
      return {success: true, monitors};
    } catch (error) {
      logger.error('Failed to get monitors:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        monitors: [],
      };
    }
  });
};
