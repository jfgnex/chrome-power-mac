import {ipcMain} from 'electron';
import {
  deleteInstalledKernel,
  downloadAndInstallKernel,
  fetchKernelCatalog,
  importLocalKernel,
  listInstalledKernels,
} from '../kernel/kernel-manager';
import {saveSettings} from '../utils/get-settings';

export const initKernelService = () => {
  ipcMain.handle('kernel-list-installed', async () => {
    return listInstalledKernels();
  });

  ipcMain.handle('kernel-fetch-catalog', async () => {
    return await fetchKernelCatalog();
  });

  ipcMain.handle('kernel-download-install', async (_, tag: string, downloadUrl?: string) => {
    return await downloadAndInstallKernel(tag, downloadUrl);
  });

  ipcMain.handle('kernel-import-local', async (_, filePath: string) => {
    return await importLocalKernel(filePath);
  });

  ipcMain.handle('kernel-delete', async (_, version: string) => {
    return deleteInstalledKernel(version);
  });

  ipcMain.handle(
    'kernel-set-active',
    async (_, payload: {mode: 'fingerprint-chromium' | 'local-chrome' | 'custom'; version?: string; executablePath?: string}) => {
      return saveSettings({
        kernelMode: payload.mode,
        kernelVersion: payload.version || '148',
        chromiumBinPath: payload.executablePath || undefined,
        useLocalChrome: payload.mode === 'local-chrome',
      });
    },
  );
};
