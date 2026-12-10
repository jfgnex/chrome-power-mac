import {ipcMain} from 'electron';
import type {DB} from '../../../shared/types/db';
import {ProxyDB} from '../db/proxy';
import {refreshProxyUrl, testProxy} from '../fingerprint/prepare';
import {extractProxyFromApi} from '../proxy-server/proxy-manager';

export const initProxyService = () => {
  ipcMain.handle('proxy-create', async (_, proxy: DB.Proxy) => {
    const ids = await ProxyDB.create(proxy);
    return {success: ids.length > 0, id: ids[0]};
  });

  ipcMain.handle('proxy-import', async (_, proxies: DB.Proxy[]) => {
    return await ProxyDB.importProxies(proxies);
  });

  ipcMain.handle('proxy-update', async (_, id: number, proxy: DB.Proxy) => {
    return await ProxyDB.update(id, proxy);
  });

  ipcMain.handle('proxy-delete', async (_, proxy: DB.Proxy) => {
    return await ProxyDB.remove(proxy.id!);
  });

  ipcMain.handle('proxy-getAll', async () => {
    return await ProxyDB.all();
  });

  ipcMain.handle('proxy-batchDelete', async (_, ids: number[]) => {
    return await ProxyDB.batchDelete(ids);
  });

  ipcMain.handle('proxy-getById', async (_, id: number) => {
    return await ProxyDB.getById(id);
  });

  ipcMain.handle('proxy-test', async (_, testParams: number | DB.Proxy) => {
    if (typeof testParams === 'number') {
      const proxy = await ProxyDB.getById(testParams);
      return await testProxy(proxy);
    }
    return await testProxy(testParams);
  });

  ipcMain.handle('proxy-refresh-url', async (_, refreshUrl: string) => {
    return await refreshProxyUrl(refreshUrl);
  });

  ipcMain.handle('proxy-extract-test', async (_, extractUrl: string, preferredType?: string) => {
    try {
      const data = await extractProxyFromApi(extractUrl, preferredType);
      const usedBefore = await ProxyDB.isIpUsedBefore(data.host);
      return {success: true, data, usedBefore};
    } catch (err) {
      return {success: false, message: (err as Error).message};
    }
  });

  ipcMain.handle('proxy-check-duplicate', async (_, ip: string) => {
    return await ProxyDB.isIpUsedBefore(ip);
  });

  ipcMain.handle('proxy-clear-history', async () => {
    await ProxyDB.clearUsedHistory();
    return {success: true};
  });
};
