import {ipcRenderer} from 'electron';
import type {DB} from '../../../shared/types/db';

export const ProxyBridge = {
  async getAll() {
    return await ipcRenderer.invoke('proxy-getAll');
  },
  async create(proxy: DB.Proxy) {
    return await ipcRenderer.invoke('proxy-create', proxy);
  },
  async import(proxies: DB.Proxy[]) {
    return await ipcRenderer.invoke('proxy-import', proxies);
  },
  async update(id: number, proxy: DB.Proxy) {
    return await ipcRenderer.invoke('proxy-update', id, proxy);
  },
  async delete(proxy: DB.Proxy) {
    return await ipcRenderer.invoke('proxy-delete', proxy);
  },
  async batchDelete(ids: number[]) {
    return await ipcRenderer.invoke('proxy-batchDelete', ids);
  },
  async checkProxy(params: number | DB.Proxy) {
    return await ipcRenderer.invoke('proxy-test', params);
  },
  async refreshUrl(url: string) {
    return await ipcRenderer.invoke('proxy-refresh-url', url);
  },
  async testExtract(extractUrl: string, preferredType?: string) {
    return await ipcRenderer.invoke('proxy-extract-test', extractUrl, preferredType);
  },
  async checkDuplicate(ip: string) {
    return await ipcRenderer.invoke('proxy-check-duplicate', ip);
  },
  async clearHistory() {
    return await ipcRenderer.invoke('proxy-clear-history');
  },
};
