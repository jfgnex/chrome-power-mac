import {db} from '.';
import type {DB, SafeAny} from '../../../shared/types/db';
import {formatProxyString, parseProxyParts} from '../proxy-server/proxy-manager';

function normalizeProxyRecord(proxyData: DB.Proxy): DB.Proxy {
  const normalized: DB.Proxy = {...proxyData};
  if (normalized.proxy_type) {
    normalized.proxy_type = normalized.proxy_type.toLowerCase();
  }
  if (!normalized.proxy_method) {
    normalized.proxy_method = normalized.proxy_type === 'noproxy' ? 'noproxy' : 'custom';
  }
  const parts = parseProxyParts(normalized);
  if (parts.host) normalized.host = parts.host;
  if (parts.port) normalized.proxy_port = parts.port;
  if (parts.username) normalized.username = parts.username;
  if (parts.password) normalized.password = parts.password;
  if (!normalized.proxy && parts.host && parts.port) {
    normalized.proxy = formatProxyString(normalized);
  }
  if (typeof normalized.enable_socks5_udp === 'boolean') {
    normalized.enable_socks5_udp = normalized.enable_socks5_udp ? 1 : 0;
  }
  if (typeof normalized.duplicate_check === 'boolean') {
    normalized.duplicate_check = normalized.duplicate_check ? 1 : 0;
  }
  return normalized;
}

const all = async () => {
  return await db('proxy')
    .leftJoin('window', function () {
      this.on('window.proxy_id', '=', 'proxy.id').andOn('window.status', '>', 0 as SafeAny);
    })
    .select('proxy.*')
    .count('window.id as usageCount')
    .groupBy('proxy.id')
    .orderBy('proxy.created_at', 'desc');
};

const getById = async (id: number) => {
  return await db('proxy').where({id}).first();
};

const getByProxy = async (proxy_type?: string, proxy?: string) => {
  return await db('proxy').where({proxy_type, proxy}).first();
};

const update = async (id: number, updatedData: DB.Proxy) => {
  const payload = normalizeProxyRecord(updatedData);
  delete (payload as SafeAny).usageCount;
  delete (payload as SafeAny).checking;
  return await db('proxy').where({id}).update(payload);
};

const create = async (proxyData: DB.Proxy) => {
  return await db('proxy').insert(normalizeProxyRecord(proxyData));
};

const importProxies = async (proxies: DB.Proxy[]) => {
  return await db('proxy').insert(proxies.map(normalizeProxyRecord));
};

const remove = async (id: number) => {
  const referenced = await db('window')
    .where('proxy_id', id)
    .where('status', '>', 0)
    .count('id as cnt')
    .first();
  if (Number(referenced?.cnt || 0) > 0) {
    return {success: false, message: '该代理正在被窗口使用，请先解除绑定'};
  }
  await db('proxy').where({id}).delete();
  return {success: true};
};

const deleteAll = async () => {
  return await db('proxy').delete();
};

const batchDelete = async (ids: number[]) => {
  const referencedIds = await db('window')
    .select('proxy_id')
    .where('status', '>', 0)
    .whereIn('proxy_id', ids)
    .then(rows => rows.map(row => row.proxy_id));

  if (referencedIds.length > 0) {
    return {success: false, message: '部分代理已被浏览器窗口使用，无法删除', referencedIds};
  }
  try {
    await db('proxy').delete().whereIn('id', ids);
    return {success: true};
  } catch {
    return {success: false, message: '删除代理失败'};
  }
};

const isIpUsedBefore = async (ip: string): Promise<boolean> => {
  if (!ip) return false;
  const hit = await db('used_proxy_history').where({ip}).first();
  return !!hit;
};

const recordUsedIp = async (ip: string, proxyId?: number | null, windowId?: number | null) => {
  if (!ip) return;
  await db('used_proxy_history').insert({
    ip,
    proxy_id: proxyId ?? null,
    window_id: windowId ?? null,
  });
  if (proxyId) {
    await db('proxy').where({id: proxyId}).update({last_used_at: db.fn.now()});
  }
};

const clearUsedHistory = async () => {
  return await db('used_proxy_history').delete();
};

export const ProxyDB = {
  all,
  getById,
  getByProxy,
  batchDelete,
  importProxies,
  update,
  create,
  remove,
  deleteAll,
  isIpUsedBefore,
  recordUsedIp,
  clearUsedHistory,
};
