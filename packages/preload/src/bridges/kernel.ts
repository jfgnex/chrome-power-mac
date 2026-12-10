import type {IpcRendererEvent} from 'electron';
import {ipcRenderer} from 'electron';
import type {KernelInfo, SettingOptions} from '../../../shared/types/common';

export interface KernelProgressEvent {
  tag: string;
  stage: 'downloading' | 'mounting' | 'installing' | 'verifying' | 'done' | 'error';
  percent: number;
  message: string;
}

export const KernelBridge = {
  listInstalled: (): Promise<KernelInfo[]> => ipcRenderer.invoke('kernel-list-installed'),
  fetchCatalog: () => ipcRenderer.invoke('kernel-fetch-catalog'),
  downloadAndInstall: (tag: string, downloadUrl?: string): Promise<KernelInfo> =>
    ipcRenderer.invoke('kernel-download-install', tag, downloadUrl),
  importLocal: (filePath: string): Promise<KernelInfo> =>
    ipcRenderer.invoke('kernel-import-local', filePath),
  deleteKernel: (version: string): Promise<boolean> => ipcRenderer.invoke('kernel-delete', version),
  setActive: (payload: {
    mode: 'fingerprint-chromium' | 'local-chrome' | 'custom';
    version?: string;
    executablePath?: string;
  }): Promise<SettingOptions> => ipcRenderer.invoke('kernel-set-active', payload),
  onProgress: (cb: (event: IpcRendererEvent, data: KernelProgressEvent) => void) =>
    ipcRenderer.on('kernel-install-progress', cb),
  offProgress: (cb: (event: IpcRendererEvent, data: KernelProgressEvent) => void) =>
    ipcRenderer.off('kernel-install-progress', cb),
};
