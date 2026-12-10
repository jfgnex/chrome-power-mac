import axios from 'axios';
import type {DB, SafeAny} from '../../../shared/types/db';
import type {WindowPreferences} from '../../../shared/types/common';
import type {AxiosError, AxiosProxyConfig} from 'axios';
import {createLogger, getRequestProxy} from '../../../shared/utils/index';
import api from '../../../shared/api/api';
import {PROXY_LOGGER_LABEL} from '../constants';
import {HttpProxyAgent} from 'http-proxy-agent';
import {HttpsProxyAgent} from 'https-proxy-agent';
import {SocksProxyAgent} from 'socks-proxy-agent';
import {ProxyDB} from '../db/proxy';
import {PIN_URL} from '../../../shared/constants';
import {db} from '../db';
import {getOrigin} from '../server';
import {bridgeMessageToUI} from '../mainWindow';
import {
  extractProxyFromApi,
  parseProxyParts,
  startWindowProxyBridge,
  stopWindowProxyBridge,
} from '../proxy-server/proxy-manager';

const logger = createLogger(PROXY_LOGGER_LABEL);

export interface ResolvedIpInfo {
  ip?: string;
  country?: string;
  state?: string;
  city?: string;
  ll?: number[];
  timeZone?: string;
  org?: string;
}

export interface LeakGuardResult {
  allowed: boolean;
  reason?: string;
  duplicateWarning?: boolean;
  resolvedProxy?: DB.Proxy;
  ipInfo: ResolvedIpInfo;
}

export function getAgent(proxy: DB.Proxy) {
  let agent;
  let agentField = 'httpsAgent';
  const {host, port, username, password} = parseProxyParts(proxy);
  if (host && port) {
    const auth = username
      ? `${encodeURIComponent(username)}:${encodeURIComponent(password || '')}@`
      : '';
    switch (proxy.proxy_type?.toLowerCase()) {
      case 'socks5':
        agent = new SocksProxyAgent(`socks5://${auth}${host}:${port}`);
        agentField = 'httpsAgent';
        break;
      case 'http':
        agent = new HttpProxyAgent(`http://${auth}${host}:${port}`);
        agentField = 'httpAgent';
        break;
      case 'https':
        agent = new HttpsProxyAgent(`https://${auth}${host}:${port}`);
        agentField = 'httpsAgent';
        break;
      default:
        break;
    }
  }
  return {agent, agentField};
}

const getRealIP = async (proxy: DB.Proxy): Promise<string> => {
  let agent:
    | SocksProxyAgent
    | HttpProxyAgent<string>
    | HttpsProxyAgent<string>
    | undefined = undefined;
  let requestProxy: AxiosProxyConfig | undefined = undefined;
  let tempWindowId: number | null = null;

  const pType = proxy.proxy_type?.toLowerCase() || '';
  if (pType === 'noproxy' || proxy.proxy_method === 'noproxy' || !proxy.proxy) {
    // Direct connection check
  } else if (pType === 'ssh') {
    tempWindowId = -Math.floor(Math.random() * 1000000) - 1;
    const bridge = await startWindowProxyBridge(tempWindowId, proxy);
    if (bridge) {
      agent = new SocksProxyAgent(bridge.proxyUrl);
    }
  } else if (pType === 'socks5' || pType === 'https') {
    agent = getAgent(proxy).agent;
  } else {
    requestProxy = getRequestProxy(proxy.proxy!, proxy.proxy_type || 'http');
  }

  const makeRequest = async (url: string) => {
    const {data} = await axios.get(url, {
      proxy: agent ? false : requestProxy,
      timeout: 7_000,
      httpAgent: agent,
      httpsAgent: agent,
      validateStatus: status => status >= 200 && status < 300,
      maxRedirects: 5,
    });
    return typeof data === 'string' ? data.trim() : data.ip || data.query || '';
  };

  try {
    return await Promise.race([
      makeRequest('https://ipinfo.io/json'),
      makeRequest('https://api.ipify.org?format=json'),
    ]);
  } catch (error) {
    logger.error(`| Prepare | getRealIP | error: ${(error as Error).message}`);
    return '';
  } finally {
    if (tempWindowId !== null) {
      await stopWindowProxyBridge(tempWindowId);
    }
  }
};

export const getProxyInfo = async (proxy: DB.Proxy): Promise<ResolvedIpInfo> => {
  const realIP = await getRealIP(proxy);
  if (!realIP) return {};

  const checker = (proxy.ip_checker || 'ip2location').toLowerCase();
  let attempts = 0;
  const maxAttempts = 3;
  while (attempts < maxAttempts) {
    try {
      const res = await api.get(`${getOrigin()}/ip/${checker}`, {
        params: {ip: realIP},
        timeout: 4000,
      });
      if (res.data && res.data.ip) {
        return res.data;
      }
      return {ip: realIP};
    } catch (error) {
      attempts++;
      logger.error('| Prepare | getProxyInfo | error:', (error as Error).message);
    }
  }
  return {ip: realIP};
};

export async function refreshProxyUrl(
  refreshUrl: string,
): Promise<{success: boolean; message: string}> {
  if (!refreshUrl) return {success: false, message: '未配置刷新链接'};
  try {
    const res = await axios.get(refreshUrl, {timeout: 8000});
    return {
      success: res.status >= 200 && res.status < 300,
      message: typeof res.data === 'string' ? res.data : JSON.stringify(res.data),
    };
  } catch (err) {
    return {success: false, message: (err as Error).message};
  }
}

export async function runLeakGuardCheck(
  proxyData: DB.Proxy | undefined,
  prefs: WindowPreferences,
  windowId: number,
): Promise<LeakGuardResult> {
  const hasProxy =
    proxyData &&
    proxyData.proxy_method !== 'noproxy' &&
    proxyData.proxy_type?.toLowerCase() !== 'noproxy' &&
    (!!proxyData.proxy || !!proxyData.extract_url);

  if (!hasProxy) {
    const ipInfo = await getProxyInfo({proxy_type: 'noproxy', ip_checker: 'ip2location'});
    return {allowed: true, ipInfo};
  }

  let effectiveProxy: DB.Proxy = {...proxyData!};

  if (effectiveProxy.proxy_method === 'extract' && effectiveProxy.extract_url) {
    const shouldExtract = effectiveProxy.extract_mode !== 'on_fail' || !effectiveProxy.proxy;
    if (shouldExtract) {
      const maxRetries = Math.max(1, Number(effectiveProxy.duplicate_max_retries || 3));
      let extractedOk = false;
      for (let i = 0; i < maxRetries; i++) {
        const extracted = await extractProxyFromApi(
          effectiveProxy.extract_url!,
          effectiveProxy.proxy_type,
        );
        effectiveProxy = {
          ...effectiveProxy,
          host: extracted.host,
          proxy_port: extracted.port,
          username: extracted.username,
          password: extracted.password,
          proxy_type: extracted.proxyType,
          proxy: extracted.proxy,
        };
        const ipInfo = await getProxyInfo(effectiveProxy);
        if (!ipInfo.ip) continue;
        const usedBefore = effectiveProxy.duplicate_check
          ? await ProxyDB.isIpUsedBefore(ipInfo.ip)
          : false;
        if (!usedBefore || i === maxRetries - 1) {
          extractedOk = true;
          if (effectiveProxy.id) {
            await ProxyDB.update(effectiveProxy.id, {
              ...effectiveProxy,
              ip: ipInfo.ip,
              ip_country: ipInfo.country,
              ip_state: ipInfo.state,
              ip_city: ipInfo.city,
            });
          }
          break;
        }
      }
      if (!extractedOk) {
        return {
          allowed: false,
          reason: '动态提取代理连续校验失败，已阻止启动防泄漏',
          ipInfo: {},
        };
      }
    }
  }

  const ipInfo = await getProxyInfo(effectiveProxy);

  if (prefs.stopWhileNetError && !ipInfo.ip) {
    return {
      allowed: false,
      reason: '代理网络异常（无法获取出口 IP），已触发“断网禁止打开”保护',
      resolvedProxy: effectiveProxy,
      ipInfo,
    };
  }

  if (prefs.stopWhileIpChange && prefs.lastOpenIp && ipInfo.ip && ipInfo.ip !== prefs.lastOpenIp) {
    return {
      allowed: false,
      reason: `出口 IP 已变化 (${prefs.lastOpenIp} → ${ipInfo.ip})，已触发防关联保护阻止打开`,
      resolvedProxy: effectiveProxy,
      ipInfo,
    };
  }

  if (
    prefs.stopWhileCountryChange &&
    prefs.lastOpenCountry &&
    ipInfo.country &&
    ipInfo.country !== prefs.lastOpenCountry
  ) {
    return {
      allowed: false,
      reason: `出口国家/地区已变化 (${prefs.lastOpenCountry} → ${ipInfo.country})，已阻止打开`,
      resolvedProxy: effectiveProxy,
      ipInfo,
    };
  }

  let duplicateWarning = false;
  if (ipInfo.ip) {
    duplicateWarning = await ProxyDB.isIpUsedBefore(ipInfo.ip);
    await ProxyDB.recordUsedIp(ipInfo.ip, effectiveProxy.id, windowId);
    if (effectiveProxy.id) {
      await ProxyDB.update(effectiveProxy.id, {
        ip: ipInfo.ip,
        ip_country: ipInfo.country,
        ip_state: ipInfo.state,
        ip_city: ipInfo.city,
      });
    }
  }

  return {
    allowed: true,
    duplicateWarning,
    resolvedProxy: effectiveProxy,
    ipInfo,
  };
}

export async function testProxy(proxy: DB.Proxy) {
  const result: {
    ipInfo?: ResolvedIpInfo;
    usedBefore?: boolean;
    connectivity: {name: string; elapsedTime: number; status: string; reason?: string}[];
  } = {connectivity: []};

  let targetProxy = {...proxy};
  if (targetProxy.proxy_method === 'extract' && targetProxy.extract_url) {
    try {
      const extracted = await extractProxyFromApi(
        targetProxy.extract_url,
        targetProxy.proxy_type,
      );
      targetProxy = {
        ...targetProxy,
        ...extracted,
        proxy_port: extracted.port,
        proxy_type: extracted.proxyType,
      };
    } catch (err) {
      bridgeMessageToUI({
        type: 'error',
        text: `API 提取失败: ${(err as Error).message}`,
      });
      return result;
    }
  }

  let agent:
    | SocksProxyAgent
    | HttpProxyAgent<string>
    | HttpsProxyAgent<string>
    | undefined = undefined;
  let requestProxy: AxiosProxyConfig | undefined = undefined;
  let tempWindowId: number | null = null;
  const pType = targetProxy.proxy_type?.toLowerCase() || '';

  if (pType === 'ssh') {
    tempWindowId = -Math.floor(Math.random() * 1000000) - 1;
    try {
      const bridge = await startWindowProxyBridge(tempWindowId, targetProxy);
      if (bridge) agent = new SocksProxyAgent(bridge.proxyUrl);
    } catch (err) {
      logger.error('SSH test bridge failed:', (err as Error).message);
    }
  } else if (pType === 'socks5' || pType === 'https') {
    agent = getAgent(targetProxy).agent;
  } else if (pType !== 'noproxy' && targetProxy.proxy) {
    requestProxy = getRequestProxy(targetProxy.proxy!, targetProxy.proxy_type || 'http');
  }

  try {
    try {
      const ipInfo = await getProxyInfo(targetProxy);
      result.ipInfo = ipInfo || {};
      if (ipInfo.ip) {
        result.usedBefore = await ProxyDB.isIpUsedBefore(ipInfo.ip);
      }
    } catch (error) {
      logger.error(error);
    }

    for (const pin of PIN_URL) {
      const startTime = Date.now();
      try {
        const response = await axios.get(pin.url, {
          proxy: agent ? false : requestProxy,
          timeout: 6_000,
          httpAgent: agent,
          httpsAgent: agent,
        });
        const elapsedTime = Date.now() - startTime;
        if (response.status >= 200 && response.status < 400) {
          result.connectivity.push({name: pin.n, status: 'connected', elapsedTime});
        } else {
          result.connectivity.push({
            name: pin.n,
            status: 'failed',
            reason: `Status code: ${response.status}`,
            elapsedTime,
          });
        }
      } catch (error) {
        const elapsedTime = Date.now() - startTime;
        if (pin.n === 'X' && (error as AxiosError)?.response?.status === 400) {
          result.connectivity.push({name: pin.n, status: 'connected', elapsedTime});
        } else {
          result.connectivity.push({
            name: pin.n,
            status: 'failed',
            reason: (error as AxiosError)?.message,
            elapsedTime,
          });
        }
      }
    }
  } finally {
    if (tempWindowId !== null) {
      await stopWindowProxyBridge(tempWindowId);
    }
  }

  if (proxy.id) {
    await ProxyDB.update(proxy.id, {
      ip: result?.ipInfo?.ip,
      ip_country: result?.ipInfo?.country,
      ip_state: result?.ipInfo?.state,
      ip_city: result?.ipInfo?.city,
      check_result: JSON.stringify(result),
      checked_at: db.fn.now() as unknown as string,
    } as SafeAny);
  }

  return result;
}
