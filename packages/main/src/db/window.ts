import {db} from '.';
import type {DB, SafeAny} from '../../../shared/types/db';
import type {FingerprintConfig, WindowPreferences} from '../../../shared/types/common';
import type {IWindowTemplate} from '../types/window-template';
import {GroupDB} from './group';
import {randomUniqueProfileId} from '../../../shared/utils/random';
import {generateRandomFingerprint, getDefaultWindowPreferences} from '../fingerprint/generator';

const WINDOW_SELECT_COLUMNS = [
  'window.id',
  'window.seq',
  'window.group_id',
  'window.proxy_id',
  'window.tags',
  'window.name',
  'window.remark',
  'window.port',
  'window.pid',
  'window.local_proxy_port',
  'window.created_at',
  'window.updated_at',
  'window.profile_id',
  'window.opened_at',
  'window.closed_at',
  'window.deleted_at',
  'window.ua',
  'window.fingerprint',
  'window.preferences',
  'window.is_commonly',
  'window.status',
  'group.name as group_name',
  'proxy.ip',
  'proxy.proxy',
  'proxy.proxy_type',
  'proxy.proxy_method',
  'proxy.ip_country',
  'proxy.ip_checker',
];

const all = async () => {
  return await db('window')
    .select(...WINDOW_SELECT_COLUMNS)
    .leftJoin('group', 'window.group_id', '=', 'group.id')
    .leftJoin('proxy', 'window.proxy_id', '=', 'proxy.id')
    .where('window.status', '>', 0)
    .orderBy('window.is_commonly', 'desc')
    .orderBy('window.created_at', 'desc');
};

const getRecycleBin = async () => {
  return await db('window')
    .select(...WINDOW_SELECT_COLUMNS)
    .leftJoin('group', 'window.group_id', '=', 'group.id')
    .leftJoin('proxy', 'window.proxy_id', '=', 'proxy.id')
    .where('window.status', '=', 0)
    .orderBy('window.deleted_at', 'desc')
    .orderBy('window.updated_at', 'desc');
};

const getOpenedWindows = async () => {
  return await db('window')
    .select(...WINDOW_SELECT_COLUMNS)
    .leftJoin('group', 'window.group_id', '=', 'group.id')
    .leftJoin('proxy', 'window.proxy_id', '=', 'proxy.id')
    .where('window.status', '>', 1)
    .orderBy('window.created_at', 'desc');
};

const find = async (params: DB.Window) => {
  return await db('window').where(params);
};

const getById = async (id: number) => {
  const windowData = await db('window')
    .select(
      'window.*',
      'group.name as group_name',
      'proxy.ip',
      'proxy.proxy',
      'proxy.proxy_type',
      'proxy.proxy_method',
      'proxy.ip_country',
      'proxy.ip_checker',
    )
    .where('window.id', '=', id)
    .leftJoin('group', 'window.group_id', '=', 'group.id')
    .leftJoin('proxy', 'window.proxy_id', '=', 'proxy.id')
    .first();

  if (windowData && windowData.tags) {
    const tagIds = windowData.tags
      .toString()
      .split(',')
      .map(Number)
      .filter((n: number) => !Number.isNaN(n) && n > 0);
    if (tagIds.length > 0) {
      const tags = await db('tag').select('name').whereIn('id', tagIds);
      windowData.tags_name = tags.map(tag => tag.name);
    } else {
      windowData.tags_name = [];
    }
  }

  return windowData;
};

const getByPid = async (pid: number) => {
  const windowData = await db('window')
    .select(
      'window.*',
      'group.name as group_name',
      'proxy.ip',
      'proxy.proxy',
      'proxy.proxy_type',
      'proxy.ip_country',
      'proxy.ip_checker',
    )
    .where('window.pid', '=', pid)
    .leftJoin('group', 'window.group_id', '=', 'group.id')
    .leftJoin('proxy', 'window.proxy_id', '=', 'proxy.id')
    .first();

  if (windowData && windowData.tags) {
    const tagIds = windowData.tags
      .toString()
      .split(',')
      .map(Number)
      .filter((n: number) => !Number.isNaN(n) && n > 0);
    if (tagIds.length > 0) {
      const tags = await db('tag').select('name').whereIn('id', tagIds);
      windowData.tags_name = tags.map(tag => tag.name);
    }
  }

  return windowData;
};

const update = async (id: number, updatedData: DB.Window) => {
  const payload: SafeAny = {...updatedData};
  delete payload.id;
  delete payload.created_at;
  delete payload.updated_at;
  delete payload.group_name;
  delete payload.proxy;
  delete payload.proxy_type;
  delete payload.proxy_method;
  delete payload.ip_country;
  delete payload.ip_checker;
  delete payload.ip;
  delete payload.tags_name;

  if (!payload.group_id) payload.group_id = null;
  if (!payload.proxy_id) payload.proxy_id = null;
  if (payload.tags === undefined) {
    payload.tags = null;
  } else if (Array.isArray(payload.tags)) {
    payload.tags = payload.tags.join(',');
  }
  if (payload.fingerprint && typeof payload.fingerprint === 'object') {
    payload.ua = payload.fingerprint.ua || payload.ua;
    payload.fingerprint = JSON.stringify(payload.fingerprint);
  }
  if (payload.preferences && typeof payload.preferences === 'object') {
    payload.preferences = JSON.stringify(payload.preferences);
  }

  try {
    await db('window')
      .where({id})
      .update({...payload, updated_at: db.fn.now()});
    return {success: true, message: 'Window updated successfully.'};
  } catch (error) {
    return {success: false, message: 'Failed to update window.' + error};
  }
};

async function nextSeq(): Promise<number> {
  const row = await db('window').max('seq as maxSeq').first();
  return Number(row?.maxSeq || 0) + 1;
}

const create = async (windowData: DB.Window, fingerprint?: FingerprintConfig) => {
  const payload: SafeAny = {...windowData};
  if (payload.id && typeof payload.id === 'string') {
    payload.profile_id = payload.id;
    delete payload.id;
  }
  if (!payload.profile_id) {
    payload.profile_id = randomUniqueProfileId();
    while (await db('window').where({profile_id: payload.profile_id}).first()) {
      payload.profile_id = randomUniqueProfileId();
    }
  }
  if (!payload.seq) {
    payload.seq = await nextSeq();
  }
  if (Array.isArray(payload.tags)) {
    payload.tags = payload.tags.join(',');
  }

  const fp = fingerprint && Object.keys(fingerprint).length > 0
    ? generateRandomFingerprint(fingerprint)
    : typeof payload.fingerprint === 'string'
      ? JSON.parse(payload.fingerprint)
      : generateRandomFingerprint(payload.fingerprint || {});

  payload.ua = fp.ua || payload.ua;
  payload.fingerprint = JSON.stringify(fp);

  const prefs =
    typeof payload.preferences === 'string'
      ? JSON.parse(payload.preferences)
      : getDefaultWindowPreferences(payload.preferences || {});
  payload.preferences = JSON.stringify(prefs);

  const [id] = await db('window').insert(payload);
  return {
    success: true,
    message: 'Window created successfully.',
    data: {...payload, id},
  };
};

const cloneWindow = async (sourceId: number, count = 1) => {
  const src = await db('window').where({id: sourceId}).first();
  if (!src) return {success: false, message: '源窗口不存在'};
  const safeCount = Math.min(100, Math.max(1, Number(count || 1)));
  const createdIds: number[] = [];
  const srcFp = src.fingerprint ? JSON.parse(src.fingerprint) : {};
  const srcPrefs = src.preferences ? JSON.parse(src.preferences) : {};

  let seq = await nextSeq();
  for (let i = 0; i < safeCount; i++) {
    let profileId = randomUniqueProfileId();
    while (await db('window').where({profile_id: profileId}).first()) {
      profileId = randomUniqueProfileId();
    }
    const newFp = generateRandomFingerprint({
      ...srcFp,
      seed: undefined,
      macAddr: undefined,
      deviceName: undefined,
    });
    const [newId] = await db('window').insert({
      seq: seq++,
      profile_id: profileId,
      name: `${src.name || '窗口'} (副本${safeCount > 1 ? ` ${i + 1}` : ''})`,
      group_id: src.group_id,
      proxy_id: src.proxy_id,
      tags: src.tags,
      remark: src.remark,
      ua: newFp.ua,
      fingerprint: JSON.stringify(newFp),
      preferences: JSON.stringify({...srcPrefs, lastOpenIp: undefined, lastOpenCountry: undefined}),
      status: 1,
    });
    createdIds.push(newId);
  }
  return {
    success: true,
    message: `已克隆 ${createdIds.length} 个窗口`,
    data: createdIds,
  };
};

const batchCreate = async (params: {
  count: number;
  namePrefix?: string;
  startIndex?: number;
  group_id?: number | null;
  tags?: number[];
  proxy_ids?: number[];
  remark?: string;
  fingerprint?: Partial<FingerprintConfig>;
  preferences?: Partial<WindowPreferences>;
}) => {
  const total = Math.min(1000, Math.max(1, Number(params.count || 1)));
  const prefix = params.namePrefix || '窗口';
  const startIdx = Number(params.startIndex ?? 1);
  let seq = await nextSeq();
  const createdIds: number[] = [];

  await db.transaction(async trx => {
    for (let i = 0; i < total; i++) {
      const profileId = `${randomUniqueProfileId(6)}${i.toString(36).slice(-2)}`;
      const fp = generateRandomFingerprint({
        ...(params.fingerprint || {}),
        seed: undefined,
        macAddr: undefined,
        deviceName: undefined,
      });
      const prefs = getDefaultWindowPreferences(params.preferences || {});
      const proxyId =
        params.proxy_ids && params.proxy_ids.length > 0
          ? params.proxy_ids[i % params.proxy_ids.length]
          : null;

      const [id] = await trx('window').insert({
        seq: seq++,
        profile_id: profileId,
        name: `${prefix}-${startIdx + i}`,
        group_id: params.group_id ?? null,
        tags: params.tags?.length ? params.tags.join(',') : null,
        proxy_id: proxyId,
        remark: params.remark || '',
        ua: fp.ua,
        fingerprint: JSON.stringify(fp),
        preferences: JSON.stringify(prefs),
        status: 1,
      });
      createdIds.push(id);
    }
  });

  return {
    success: true,
    message: `成功批量创建 ${createdIds.length} 个指纹窗口`,
    data: createdIds,
  };
};

const remove = async (id: number) => {
  return await db('window').update({status: 0, deleted_at: db.fn.now()}).where({id});
};

const restore = async (ids: number[]) => {
  await db('window')
    .update({status: 1, deleted_at: null, updated_at: db.fn.now()})
    .whereIn('id', ids);
  return {success: true, message: `已恢复 ${ids.length} 个窗口`};
};

const emptyRecycleBin = async () => {
  const count = await db('window').where({status: 0}).delete();
  return {success: true, message: `已彻底清理 ${count} 个回收站窗口`};
};

const toggleCommonly = async (id: number, isCommonly: boolean) => {
  await db('window').where({id}).update({is_commonly: isCommonly ? 1 : 0});
  return {success: true};
};

const deleteAll = async () => {
  return await db('window').delete();
};

const batchRemove = async (ids: number[]) => {
  try {
    await db('window').update({status: 0, deleted_at: db.fn.now()}).whereIn('id', ids);
    return {success: true, message: 'Windows moved to recycle bin.'};
  } catch {
    return {success: false, message: 'Failed to delete window.'};
  }
};

const batchClear = async (ids: number[]) => {
  try {
    await db('window').delete().whereIn('id', ids);
    return {success: true, message: 'Windows deleted permanently.'};
  } catch {
    return {success: false, message: 'Failed to delete window.'};
  }
};

const externalImport = async (fileData: IWindowTemplate[]) => {
  const newWindowAdded = [];
  for (let index = 0; index < fileData.length; index++) {
    const row: IWindowTemplate = fileData[index];
    let newGroupId;
    if (row.group) {
      const existGroup = await GroupDB.getByName(row.group);
      if (existGroup) {
        newGroupId = existGroup.id;
      } else {
        const [id] = await GroupDB.create({name: row.group});
        newGroupId = id;
      }
    }
    const window: DB.Window = {
      name: row.name || `Imported-${index + 1}`,
      group_id: newGroupId,
      profile_id: row.id as string,
      proxy_id: row.proxyid ? Number(row.proxyid) : null,
      ua: row.ua,
      remark: row.remark,
      cookie: row.cookie,
    };
    const result = await WindowDB.create(window, row.ua ? {ua: row.ua} : undefined);
    if (result.data?.id) {
      newWindowAdded.push(result.data?.id);
    }
  }
  return {
    success: newWindowAdded.length > 0,
    message: `${newWindowAdded.length} windows imported successfully.`,
    data: newWindowAdded,
  };
};

export const WindowDB = {
  all,
  find,
  getById,
  getByPid,
  getOpenedWindows,
  getRecycleBin,
  update,
  create,
  cloneWindow,
  batchCreate,
  restore,
  emptyRecycleBin,
  toggleCommonly,
  remove,
  deleteAll,
  batchRemove,
  batchClear,
  externalImport,
};
