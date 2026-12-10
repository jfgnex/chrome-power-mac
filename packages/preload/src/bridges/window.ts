import type {IpcRendererEvent} from 'electron';
import {ipcRenderer} from 'electron';
import type {FingerprintConfig, WindowPreferences} from '../../../shared/types/common';
import type {DB, SafeAny} from '../../../shared/types/db';

export const WindowBridge = {
  async import(file: string) {
    return await ipcRenderer.invoke('window-import', file);
  },
  async create(window: DB.Window, fingerprints: SafeAny) {
    return await ipcRenderer.invoke('window-create', window, fingerprints);
  },
  async batchCreate(params: {
    count: number;
    namePrefix?: string;
    startIndex?: number;
    group_id?: number | null;
    tags?: number[];
    proxy_ids?: number[];
    remark?: string;
    fingerprint?: Partial<FingerprintConfig>;
    preferences?: Partial<WindowPreferences>;
  }) {
    return await ipcRenderer.invoke('window-batch-create', params);
  },
  async clone(id: number, count = 1) {
    return await ipcRenderer.invoke('window-clone', id, count);
  },
  async update(id: number, window: DB.Window) {
    return await ipcRenderer.invoke('window-update', id, window);
  },
  async delete(id: number) {
    return await ipcRenderer.invoke('window-delete', id);
  },
  async batchClear(ids: number[]) {
    return await ipcRenderer.invoke('window-batchClear', ids);
  },
  async batchDelete(ids: number[]) {
    return await ipcRenderer.invoke('window-batchDelete', ids);
  },
  async getRecycleBin() {
    return await ipcRenderer.invoke('window-recycle-list');
  },
  async restore(ids: number[]) {
    return await ipcRenderer.invoke('window-restore', ids);
  },
  async emptyRecycleBin() {
    return await ipcRenderer.invoke('window-empty-recycle');
  },
  async toggleCommonly(id: number, isCommonly: boolean) {
    return await ipcRenderer.invoke('window-toggle-commonly', id, isCommonly);
  },
  async getAll() {
    return await ipcRenderer.invoke('window-getAll');
  },
  async getOpenedWindows() {
    return await ipcRenderer.invoke('window-getOpened');
  },
  async randomFingerprint(overrides?: Partial<FingerprintConfig>) {
    return await ipcRenderer.invoke('window-random-fingerprint', overrides);
  },
  async generateTotp(secret: string) {
    return await ipcRenderer.invoke('window-totp', secret);
  },
  async getFingerprint(windowId?: number) {
    return await ipcRenderer.invoke('window-fingerprint', windowId);
  },
  async getById(id: number) {
    return await ipcRenderer.invoke('window-getById', id);
  },
  async open(id: number) {
    return await ipcRenderer.invoke('window-open', id);
  },
  async close(id: number) {
    return await ipcRenderer.invoke('window-close', id, true);
  },
  async toogleSetCookie(id: number) {
    return await ipcRenderer.invoke('window-set-cookie', id);
  },
  async runCookieRobot(
    windowId: number,
    options?: {urls?: string[]; headless?: boolean; closeAfterDone?: boolean},
  ) {
    return await ipcRenderer.invoke('window-cookie-robot', windowId, options);
  },
  async createSnapshot(windowId: number) {
    return await ipcRenderer.invoke('snapshot-create', windowId);
  },
  async listSnapshots(windowId?: number) {
    return await ipcRenderer.invoke('snapshot-list', windowId);
  },
  async restoreSnapshot(snapshotIdOrPath: number | string, targetWindowId: number) {
    return await ipcRenderer.invoke('snapshot-restore', snapshotIdOrPath, targetWindowId);
  },
  async deleteSnapshot(id: number) {
    return await ipcRenderer.invoke('snapshot-delete', id);
  },
  async uploadSnapshotWebDAV(snapshotId: number) {
    return await ipcRenderer.invoke('snapshot-upload-webdav', snapshotId);
  },
  async uploadSnapshotS3(snapshotId: number) {
    return await ipcRenderer.invoke('snapshot-upload-s3', snapshotId);
  },

  onWindowClosed: (callback: (event: IpcRendererEvent, id: number) => void) =>
    ipcRenderer.on('window-closed', callback),
  onWindowOpened: (callback: (event: IpcRendererEvent, id: number) => void) =>
    ipcRenderer.on('window-opened', callback),
  offWindowClosed: (callback: (event: IpcRendererEvent, id: number) => void) =>
    ipcRenderer.off('window-closed', callback),
  offWindowOpened: (callback: (event: IpcRendererEvent, id: number) => void) =>
    ipcRenderer.off('window-opened', callback),
  onRobotProgress: (callback: (event: IpcRendererEvent, payload: SafeAny) => void) =>
    ipcRenderer.on('cookie-robot-progress', callback),
  offRobotProgress: (callback: (event: IpcRendererEvent, payload: SafeAny) => void) =>
    ipcRenderer.off('cookie-robot-progress', callback),
};
