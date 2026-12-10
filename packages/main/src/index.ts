import {BrowserWindow, app, globalShortcut} from 'electron';
import './security-restrictions';
import {restoreOrCreateWindow} from '/@/mainWindow';
import {db, initializeDatabase} from './db';
import {initServices} from './services';
import {createLogger} from '../../shared/utils/logger';
import {MAIN_LOGGER_LABEL} from './constants';
import {stopAllProxyBridges} from './proxy-server/proxy-manager';
import './server/index';

const logger = createLogger(MAIN_LOGGER_LABEL);

const isSingleInstance = app.requestSingleInstanceLock();
if (!isSingleInstance) {
  app.quit();
  process.exit(0);
}
app.on('second-instance', restoreOrCreateWindow);

// macOS Apple Silicon benefits from hardware-accelerated metal rendering for Vibrancy UI.
app.on('window-all-closed', () => {
  // Keep standard macOS Dock lifecycle; quit explicitly via Cmd+Q.
});

app.on('activate', restoreOrCreateWindow);

app
  .whenReady()
  .then(async () => {
    globalShortcut.register('CommandOrControl+Shift+I', () => {
      const win = BrowserWindow.getFocusedWindow();
      if (win) {
        win.webContents.toggleDevTools();
      }
    });

    try {
      await initializeDatabase();
    } catch (error) {
      const errorString = error && typeof error === 'string' ? error : JSON.stringify(error);
      logger.error(`Failed initialize database: ${errorString}`);
    }
    await initServices();
    await restoreOrCreateWindow();
  })
  .catch(e => logger.error('Failed create window:', e));

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('before-quit', async () => {
  await stopAllProxyBridges();
  await db.destroy();
});

process.on('uncaughtException', error => {
  logger.error('Uncaught exception:', error);
});

process.on('unhandledRejection', reason => {
  logger.error('Unhandled rejection:', reason);
});
