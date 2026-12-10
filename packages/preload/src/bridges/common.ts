import type {IpcRendererEvent} from 'electron';
import {ipcRenderer, webUtils} from 'electron';
import type {BridgeMessage, SettingOptions} from '../../../shared/types/common';

export const CommonBridge = {
  getPathForFile(file: File) {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return (file as File & {path?: string}).path || '';
    }
  },
  async download(path: string) {
    const result = await ipcRenderer.invoke('common-download', path);
    return result;
  },
  async choosePath(type: 'openFile' | 'openDirectory') {
    const result = await ipcRenderer.invoke('common-choose-path', type);
    return result;
  },
  async share(key: string, value?: unknown) {
    const result = await ipcRenderer.invoke('data-share', key, value);
    return result;
  },
  async saveDialog(options: Electron.SaveDialogOptions) {
    const result = await ipcRenderer.invoke('common-save-dialog', options);
    return result;
  },
  async saveFile(filePath: string, buffer: Uint8Array | ArrayBuffer) {
    const result = await ipcRenderer.invoke('common-save-file', {filePath, buffer});
    return result;
  },
  async getSettings() {
    const result = await ipcRenderer.invoke('common-fetch-settings');
    return result;
  },
  async getTheme() {
    return await ipcRenderer.invoke('common-get-theme');
  },
  async saveSettings(settings: Partial<SettingOptions>) {
    const result = await ipcRenderer.invoke('common-save-settings', settings);
    return result;
  },
  async cleanupCache(days?: number) {
    return await ipcRenderer.invoke('common-cleanup-cache', days);
  },
  async openPath(targetPath: string) {
    return await ipcRenderer.invoke('common-open-path', targetPath);
  },
  async getLogs(logModule: 'Main' | 'Windows' | 'Proxy' | 'Services' | 'Api') {
    const result = await ipcRenderer.invoke('common-fetch-logs', logModule);
    return result;
  },
  async getApi() {
    const result = await ipcRenderer.invoke('common-api');
    return result;
  },
  async regenerateApiToken(): Promise<string> {
    return await ipcRenderer.invoke('common-regenerate-token');
  },
  async clearLogs(logModule: 'Main' | 'Windows' | 'Proxy' | 'Services' | 'Api') {
    return await ipcRenderer.invoke('common-clear-logs', logModule);
  },

  onThemeUpdated: (
    callback: (
      event: IpcRendererEvent,
      theme: {shouldUseDarkColors: boolean; themeSource: string},
    ) => void,
  ) => ipcRenderer.on('theme-updated', callback),

  offThemeUpdated: (
    callback: (
      event: IpcRendererEvent,
      theme: {shouldUseDarkColors: boolean; themeSource: string},
    ) => void,
  ) => ipcRenderer.off('theme-updated', callback),

  onNavigateRoute: (callback: (event: IpcRendererEvent, route: string) => void) =>
    ipcRenderer.on('navigate-route', callback),

  offNavigateRoute: (callback: (event: IpcRendererEvent, route: string) => void) =>
    ipcRenderer.off('navigate-route', callback),

  onMessaged: (callback: (event: IpcRendererEvent, msg: BridgeMessage) => void) =>
    ipcRenderer.on('bridge-msg', callback),

  offMessaged: (callback: (event: IpcRendererEvent, msg: BridgeMessage) => void) =>
    ipcRenderer.off('bridge-msg', callback),
};
