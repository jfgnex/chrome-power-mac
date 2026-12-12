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
  let agent:
    | SocksProxyAgent
    | HttpProxyAgent<string>
    | HttpsProxyAgent<string>
    | undefined;
  let httpAgent: SocksProxyAgent | HttpProxyAgent<string> | undefined;
  let httpsAgent: SocksProxyAgent | HttpsProxyAgent<string> | undefined;
  let agentField = 'httpsAgent';
  const {host, port, username, password} = parseProxyParts(proxy);
  if (host && port) {
    const auth = username
      ? `${encodeURIComponent(username)}:${encodeURIComponent(password || '')}@`
      : '';
    switch (proxy.proxy_type?.toLowerCase()) {
      case 'socks5': {
        // Use socks5h:// so target hostnames are resolved by the remote SOCKS5 server (avoids local Fake-IP/DNS poisoning)
        const socksAgent = new SocksProxyAgent(`socks5h://${auth}${host}:${port}`);
        agent = socksAgent;
        httpAgent = socksAgent;
        httpsAgent = socksAgent;
        agentField = 'httpsAgent';
        break;
      }
      case 'http': {
        const proxyUrl = `http://${auth}${host}:${port}`;
        httpAgent = new HttpProxyAgent(proxyUrl);
        httpsAgent = new HttpsProxyAgent(proxyUrl);
        agent = httpsAgent;
        agentField = 'httpsAgent';
        break;
      }
      case 'https': {
        const proxyUrl = `https://${auth}${host}:${port}`;
        httpAgent = new HttpProxyAgent(proxyUrl);
        httpsAgent = new HttpsProxyAgent(proxyUrl);
        agent = httpsAgent;
        agentField = 'httpsAgent';
        break;
      }
      default:
        break;
    }
  }
  return {agent, httpAgent, httpsAgent, agentField};
}

interface ProxyAgentContext {
  httpAgent?: SocksProxyAgent | HttpProxyAgent<string>;
  httpsAgent?: SocksProxyAgent | HttpsProxyAgent<string>;
  requestProxy?: AxiosProxyConfig;
}

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const getRealIP = async (
  proxy: DB.Proxy,
  existingContext?: ProxyAgentContext,
): Promise<{ip: string; ipinfoHint?: ResolvedIpInfo}> => {
  let httpAgent = existingContext?.httpAgent;
  let httpsAgent = existingContext?.httpsAgent;
  let requestProxy = existingContext?.requestProxy;
  let tempWindowId: number | null = null;

  if (!existingContext) {
    const pType = proxy.proxy_type?.toLowerCase() || '';
    if (pType === 'noproxy' || proxy.proxy_method === 'noproxy' || !proxy.proxy) {
      // Direct connection check
    } else if (pType === 'ssh') {
      tempWindowId = -Math.floor(Math.random() * 1000000) - 1;
      const bridge = await startWindowProxyBridge(tempWindowId, proxy);
      if (bridge) {
        const socksUrl = bridge.proxyUrl.replace(/^socks5:\/\//i, 'socks5h://');
        const socksAgent = new SocksProxyAgent(socksUrl);
        httpAgent = socksAgent;
        httpsAgent = socksAgent;
      }
    } else {
      const agents = getAgent(proxy);
      httpAgent = agents.httpAgent;
      httpsAgent = agents.httpsAgent;
      if (!httpAgent && !httpsAgent) {
        requestProxy = getRequestProxy(proxy.proxy!, proxy.proxy_type || 'http');
      }
    }
  }

  const hasAgent = !!(httpAgent || httpsAgent);
  const makeRequest = async (url: string): Promise<{ip: string; ipinfoHint?: ResolvedIpInfo}> => {
    const {data} = await axios.get(url, {
      proxy: hasAgent ? false : requestProxy,
      timeout: 5_000,
      httpAgent,
      httpsAgent,
      headers: {
        Accept: 'application/json, text/plain, */*',
      },
      validateStatus: status => status >= 200 && status < 300,
      maxRedirects: 5,
    });
    if (typeof data === 'string') {
      const ip = data.trim();
      if (!ip) throw new Error('Empty IP response');
      return {ip};
    }
    const ip = data?.ip || data?.query || '';
    if (!ip) throw new Error('Missing IP field');
    if (url.includes('ipinfo.io') && (data.country || data.city || data.region)) {
      const loc = typeof data.loc === 'string' ? data.loc.split(',').map(Number) : [];
      return {
        ip,
        ipinfoHint: {
          ip,
          country: data.country || '',
          state: data.region || '',
          city: data.city || '',
          ll: loc.length === 2 && !loc.some(Number.isNaN) ? loc : [],
          timeZone: data.timezone || '',
          org: data.org || '',
        },
      };
    }
    return {ip};
  };

  try {
    return await Promise.any([
      makeRequest('https://api.ipify.org?format=json'),
      makeRequest('https://ipinfo.io/json'),
      makeRequest('https://ifconfig.me/ip'),
      makeRequest('https://icanhazip.com'),
    ]);
  } catch (error) {
    const firstErr =
      error instanceof AggregateError && error.errors?.length
        ? (error.errors[0] as Error).message
        : (error as Error).message;
    logger.error(`| Prepare | getRealIP | error: ${firstErr}`);
    return {ip: ''};
  } finally {
    if (tempWindowId !== null) {
      await stopWindowProxyBridge(tempWindowId);
    }
  }
};

export const getProxyInfo = async (
  proxy: DB.Proxy,
  existingContext?: ProxyAgentContext,
): Promise<ResolvedIpInfo> => {
  const {ip: realIP, ipinfoHint} = await getRealIP(proxy, existingContext);
  if (!realIP) return {};

  const checker = (proxy.ip_checker || 'ip2location').toLowerCase();
  if (checker === 'ipinfo' && ipinfoHint?.country) {
    return ipinfoHint;
  }

  let attempts = 0;
  const maxAttempts = 2;
  while (attempts < maxAttempts) {
    try {
      const res = await api.get(`${getOrigin()}/ip/${checker}`, {
        params: {ip: realIP},
        proxy: false,
        timeout: 3000,
      });
      if (res.data && res.data.ip) {
        if (ipinfoHint) {
          return {
            ...ipinfoHint,
            ...res.data,
            country: res.data.country || ipinfoHint.country,
            state: res.data.state || ipinfoHint.state,
            city: res.data.city || ipinfoHint.city,
            ll: Array.isArray(res.data.ll) && res.data.ll.length ? res.data.ll : ipinfoHint.ll,
            timeZone: res.data.timeZone || ipinfoHint.timeZone,
            org: res.data.org || ipinfoHint.org,
          };
        }
        return res.data;
      }
      return ipinfoHint || {ip: realIP};
    } catch (error) {
      attempts++;
      logger.error('| Prepare | getProxyInfo | error:', (error as Error).message);
    }
  }
  return ipinfoHint || {ip: realIP};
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

  let httpAgent: SocksProxyAgent | HttpProxyAgent<string> | undefined = undefined;
  let httpsAgent: SocksProxyAgent | HttpsProxyAgent<string> | undefined = undefined;
  let requestProxy: AxiosProxyConfig | undefined = undefined;
  let tempWindowId: number | null = null;
  const pType = targetProxy.proxy_type?.toLowerCase() || '';

  if (pType === 'ssh') {
    tempWindowId = -Math.floor(Math.random() * 1000000) - 1;
    try {
      const bridge = await startWindowProxyBridge(tempWindowId, targetProxy);
      if (bridge) {
        const socksUrl = bridge.proxyUrl.replace(/^socks5:\/\//i, 'socks5h://');
        const socksAgent = new SocksProxyAgent(socksUrl);
        httpAgent = socksAgent;
        httpsAgent = socksAgent;
      }
    } catch (err) {
      logger.error('SSH test bridge failed:', (err as Error).message);
    }
  } else if (pType !== 'noproxy' && targetProxy.proxy) {
    const agents = getAgent(targetProxy);
    httpAgent = agents.httpAgent;
    httpsAgent = agents.httpsAgent;
    if (!httpAgent && !httpsAgent) {
      requestProxy = getRequestProxy(targetProxy.proxy!, targetProxy.proxy_type || 'http');
    }
  }

  const hasAgent = !!(httpAgent || httpsAgent);
  const agentContext: ProxyAgentContext = {httpAgent, httpsAgent, requestProxy};

  try {
    const ipPromise = (async () => {
      try {
        const ipInfo = await getProxyInfo(targetProxy, agentContext);
        result.ipInfo = ipInfo || {};
        if (ipInfo.ip) {
          result.usedBefore = await ProxyDB.isIpUsedBefore(ipInfo.ip);
        }
      } catch (error) {
        logger.error(error);
      }
    })();

    const pinPromises = PIN_URL.map(async pin => {
      const startTime = Date.now();
      try {
        const response = await axios.get(pin.url, {
          proxy: hasAgent ? false : requestProxy,
          timeout: 5_000,
          httpAgent,
          httpsAgent,
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
          maxRedirects: 3,
        });
        const elapsedTime = Date.now() - startTime;
        if (response.status >= 200 && response.status < 400) {
          return {name: pin.n, status: 'connected', elapsedTime};
        }
        return {
          name: pin.n,
          status: 'failed',
          reason: `Status code: ${response.status}`,
          elapsedTime,
        };
      } catch (error) {
        const elapsedTime = Date.now() - startTime;
        const status = (error as AxiosError)?.response?.status;
        if (pin.n === 'X' && status === 400) {
          return {name: pin.n, status: 'connected', elapsedTime};
        }
        return {
          name: pin.n,
          status: 'failed',
          reason: status ? `HTTP ${status}: ${(error as AxiosError)?.message}` : (error as AxiosError)?.message,
          elapsedTime,
        };
      }
    });

    const [, connectivityResults] = await Promise.all([ipPromise, Promise.all(pinPromises)]);
    result.connectivity = connectivityResults;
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
