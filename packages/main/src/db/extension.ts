import {db} from '.';
import type {DB} from '../../../shared/types/db';

const getAllExtensions = async () => {
  return await db('extension').select('*').orderBy('pinned', 'desc').orderBy('id', 'desc');
};

const getExtensionById = async (id: number) => {
  return await db('extension').where({id}).first();
};

const createExtension = async (extension: DB.Extension) => {
  return await db('extension').insert({
    enabled: 1,
    apply_mode: 'selected',
    pinned: 0,
    source_type: 'local',
    ...extension,
  });
};

const updateExtension = async (id: number, extension: Partial<DB.Extension>) => {
  const extensionData = await getExtensionById(id);
  if (!extensionData) {
    throw new Error('Extension not found');
  }

  return await db('extension')
    .where({id})
    .update({
      ...extension,
      updated_at: db.fn.now(),
    });
};

const insertExtensionWindows = async (id: number, windows: number[]) => {
  for (const windowId of windows) {
    const exists = await db('window_extension').where({extension_id: id, window_id: windowId}).first();
    if (!exists) {
      await db('window_extension').insert({extension_id: id, window_id: windowId});
    }
  }
};

const getExtensionsByWindowId = async (windowId: number) => {
  const globalExts = await db('extension').where({enabled: 1, apply_mode: 'all'});
  const rows = await db('window_extension').where({window_id: windowId}).select('extension_id');
  const selectedIds = rows.map(e => e.extension_id);
  const selectedExts = selectedIds.length
    ? await db('extension').where({enabled: 1}).whereIn('id', selectedIds)
    : [];

  const merged = new Map<number, DB.Extension>();
  for (const ext of [...globalExts, ...selectedExts]) {
    if (ext.id) merged.set(ext.id, ext);
  }
  return Array.from(merged.values());
};

const deleteExtensionWindows = async (id: number, windowIds: number[]) => {
  return await db('window_extension')
    .where({extension_id: id})
    .whereIn('window_id', windowIds)
    .delete();
};

const deleteWindowReleted = async (windowIds: number | number[]) => {
  return await db('window_extension')
    .whereIn('window_id', Array.isArray(windowIds) ? windowIds : [windowIds])
    .delete();
};

const getExtensionWindows = async (id: number) => {
  return await db('window_extension').where({extension_id: id});
};

const deleteExtension = async (id: number) => {
  await db('window_extension').where({extension_id: id}).delete();
  return await db('extension').where({id}).delete();
};

export const ExtensionDB = {
  getAllExtensions,
  getExtensionById,
  createExtension,
  updateExtension,
  deleteExtension,
  deleteWindowReleted,
  insertExtensionWindows,
  deleteExtensionWindows,
  getExtensionWindows,
  getExtensionsByWindowId,
};
