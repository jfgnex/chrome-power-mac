import type {MenuItemConstructorOptions} from 'electron';
import {app, BrowserWindow, ipcMain, Menu, nativeImage, nativeTheme, shell} from 'electron';
import {join, resolve} from 'node:path';
import express from 'express';
import * as portscanner from 'portscanner';
import type {BridgeMessage} from '../../shared/types/common';
import {createLogger} from '../../shared/utils/logger';
import {MAIN_LOGGER_LABEL} from './constants';
import {existsSync} from 'fs';
import {getSettings} from './utils/get-settings';

const logger = createLogger(MAIN_LOGGER_LABEL);
const server = express();
const isDev = import.meta.env.DEV;
let serverStarted = false;
let PORT = 5173;

async function findAvailablePortAndStartServer() {
  if (!isDev) {
    PORT = await portscanner.findAPortNotInUse(5173, 8000);
    server.get('/favicon.ico', (_req, res) => res.status(204).end());
    server.use(express.static(resolve(__dirname, '../../renderer/dist')));
    await new Promise<void>(resolveListen => {
      server.listen(PORT, '127.0.0.1', () => {
        console.log(`Renderer server running on http://127.0.0.1:${PORT}`);
        serverStarted = true;
        resolveListen();
      });
    });
  } else if (import.meta.env.VITE_DEV_SERVER_URL) {
    try {
      const parsed = new URL(import.meta.env.VITE_DEV_SERVER_URL);
      if (parsed.port) PORT = Number(parsed.port);
    } catch {
      // keep default 5173
    }
  }
}

function getMacIconPath() {
  if (app.isPackaged) {
    const paths = [
      join(process.resourcesPath, 'buildResources', 'icon.icns'),
      join(process.resourcesPath, 'buildResources', 'icon.png'),
      join(app.getAppPath(), 'buildResources', 'icon.icns'),
    ];
    for (const p of paths) {
      if (existsSync(p)) return p;
    }
  }
  const devIcns = join(process.cwd(), 'buildResources', 'icon.icns');
  if (existsSync(devIcns)) return devIcns;
  return join(process.cwd(), 'buildResources', 'icon.png');
}

function buildMacMenu(mainWin: BrowserWindow) {
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        {role: 'about', label: '关于 ChromePower'},
        {type: 'separator'},
        {
          label: '设置…',
          accelerator: 'CmdOrCtrl+,',
          click: () => mainWin.webContents.send('navigate-route', '/settings'),
        },
        {type: 'separator'},
        {role: 'services'},
        {type: 'separator'},
        {role: 'hide', label: '隐藏 ChromePower'},
        {role: 'hideOthers'},
        {role: 'unhide'},
        {type: 'separator'},
        {role: 'quit', label: '退出 ChromePower'},
      ],
    },
    {
      label: '文件',
      submenu: [
        {
          label: '新建浏览器窗口',
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWin.webContents.send('navigate-route', '/window/create'),
        },
        {role: 'close', label: '关闭窗口'},
      ],
    },
    {
      label: '编辑',
      submenu: [
        {role: 'undo', label: '撤销'},
        {role: 'redo', label: '重做'},
        {type: 'separator'},
        {role: 'cut', label: '剪切'},
        {role: 'copy', label: '复制'},
        {role: 'paste', label: '粘贴'},
        {role: 'selectAll', label: '全选'},
      ],
    },
    {
      label: '视图',
      submenu: [
        {role: 'reload', label: '重新加载'},
        {role: 'toggleDevTools', label: '开发者工具'},
        {type: 'separator'},
        {role: 'resetZoom'},
        {role: 'zoomIn'},
        {role: 'zoomOut'},
        {type: 'separator'},
        {role: 'togglefullscreen', label: '全屏'},
      ],
    },
    {
      label: '窗口',
      submenu: [
        {role: 'minimize', label: '最小化'},
        {role: 'zoom', label: '缩放'},
        {type: 'separator'},
        {role: 'front', label: '前置全部窗口'},
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow() {
  const iconPath = getMacIconPath();
  if (!existsSync(iconPath)) {
    logger.warn('Icon file not found:', iconPath);
  }

  const icon = nativeImage.createFromPath(iconPath);
  const settings = getSettings();
  if (settings.appearance === 'dark' || settings.appearance === 'light') {
    nativeTheme.themeSource = settings.appearance;
  } else {
    nativeTheme.themeSource = 'system';
  }

  const browserWindow = new BrowserWindow({
    width: import.meta.env.DEV ? 1560 : 1420,
    height: 920,
    minWidth: 1020,
    minHeight: 700,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: {x: 18, y: 18},
    vibrancy: 'sidebar',
    visualEffectState: 'followWindow',
    backgroundColor: '#00000000',
    hasShadow: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webviewTag: false,
      preload: join(app.getAppPath(), 'packages/preload/dist/index.cjs'),
    },
  });

  if (app.dock && !icon.isEmpty()) {
    app.dock.setIcon(icon);
  }

  buildMacMenu(browserWindow);

  nativeTheme.on('updated', () => {
    browserWindow.webContents.send('theme-updated', {
      shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
      themeSource: nativeTheme.themeSource,
    });
  });

  browserWindow.on('ready-to-show', () => {
    browserWindow.show();
    if (import.meta.env.DEV) {
      browserWindow.webContents.openDevTools({mode: 'detach'});
    }
  });

  browserWindow.webContents?.on('will-navigate', (event, url) => {
    if (url !== browserWindow.webContents.getURL()) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  ipcMain.removeHandler('close');
  ipcMain.removeHandler('minimize');
  ipcMain.removeHandler('maximize');
  ipcMain.removeHandler('isMaximized');

  ipcMain.handle('close', () => {
    browserWindow.close();
  });
  ipcMain.handle('minimize', () => {
    browserWindow.minimize();
  });
  ipcMain.handle('maximize', () => {
    if (browserWindow.isMaximized()) {
      browserWindow.unmaximize();
    } else {
      browserWindow.maximize();
    }
  });
  ipcMain.handle('isMaximized', () => browserWindow.isMaximized());

  if (import.meta.env.DEV && import.meta.env.VITE_DEV_SERVER_URL !== undefined) {
    await browserWindow.loadURL(import.meta.env.VITE_DEV_SERVER_URL);
  } else if (serverStarted) {
    await browserWindow.loadURL(`http://127.0.0.1:${PORT}/index.html`);
  } else {
    await browserWindow.loadFile(resolve(__dirname, '../../renderer/dist/index.html'));
  }

  return browserWindow;
}

export async function initApp() {
  await findAvailablePortAndStartServer();
  return await createWindow();
}

export function getClientPort() {
  return PORT;
}

export function getMainWindow() {
  return BrowserWindow.getAllWindows()[0];
}

export function bridgeMessageToUI(msg: BridgeMessage) {
  const mainWindow = getMainWindow();
  mainWindow?.webContents.send('bridge-msg', msg);
}

export async function restoreOrCreateWindow() {
  let window = BrowserWindow.getAllWindows().find(w => !w.isDestroyed());

  if (window === undefined) {
    window = await initApp();
  }

  if (window.isMinimized()) {
    window.restore();
  }

  window.focus();
}
