import {ipcRenderer} from 'electron';
import type {DB} from '../../../shared/types/db';

export const ExtensionBridge = {
  import: (filePath: string) => ipcRenderer.invoke('extension-import', filePath),
  importDirectory: () => ipcRenderer.invoke('extension-import-directory'),
  installFromStore: (storeUrlOrId: string, customName?: string) =>
    ipcRenderer.invoke('extension-install-from-store', storeUrlOrId, customName),
  getAll: () => ipcRenderer.invoke('extension-get-all'),
  applyToWindows: (extensionId: number, windowIds: number[]) =>
    ipcRenderer.invoke('extension-apply-to-windows', extensionId, windowIds),
  applyToGroup: (extensionId: number, groupId: number) =>
    ipcRenderer.invoke('extension-apply-to-group', extensionId, groupId),
  deleteExtensionWindows: (extensionId: number, windowIds: number[]) =>
    ipcRenderer.invoke('delete-extension-windows', extensionId, windowIds),
  getExtensionWindows: (extensionId: number) =>
    ipcRenderer.invoke('extension-get-windows', extensionId),
  createExtension: (extension: DB.Extension) => ipcRenderer.invoke('extension-create', extension),
  uploadPackage: (filePath: string, extensionId?: number) =>
    ipcRenderer.invoke('extension-upload-package', filePath, extensionId),
  updateExtension: (extensionId: number, extension: Partial<DB.Extension>) =>
    ipcRenderer.invoke('extension-update', extensionId, extension),
  deleteExtension: (extensionId: number) => ipcRenderer.invoke('extension-delete', extensionId),
  syncWindowExtensions: (extensionId: number, windowIds: number[]) =>
    ipcRenderer.invoke('extension-sync-windows', extensionId, windowIds),
};
