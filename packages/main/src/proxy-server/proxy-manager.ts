import {createServer, type Server as NetServer, type Socket} from 'net';
import type {Server as HttpServer} from 'http';
import * as ProxyChain from 'proxy-chain';
import * as portscanner from 'portscanner';
import {Client as SSHClient} from 'ssh2';
import axios from 'axios';
import type {DB} from '../../../shared/types/db';
import {createLogger} from '../../../shared/utils/logger';
import {PROXY_LOGGER_LABEL} from '../constants';
import SocksServer from './socks-server';

const logger = createLogger(PROXY_LOGGER_LABEL);

export interface ActiveProxyBridge {
  proxyUrl: string;
  localPort: number;
  close: () => Promise<void>;
}

const activeBridges = new Map<number, ActiveProxyBridge>();

export function parseProxyParts(proxyData: DB.Proxy) {
  let host = proxyData.host || '';
  let port = proxyData.proxy_port ? String(proxyData.proxy_port) : '';
  let username = proxyData.username || '';
  let password = proxyData.password || '';

  if (proxyData.proxy) {
    const raw = proxyData.proxy.trim();
    const cleaned = raw.replace(/^(http|https|socks5|ssh):\/\//i, '');
    if (cleaned.includes('@')) {
      const [auth, hp] = cleaned.split('@');
      const [u, ...pParts] = auth.split(':');
      const [h, po] = hp.split(':');
      if (!host) host = h || '';
      if (!port) port = po || '';
      if (!username) username = u || '';
      if (!password) password = pParts.join(':') || '';
    } else {
      const parts = cleaned.split(':');
      if (!host) host = parts[0] || '';
      if (!port) port = parts[1] || '';
      if (!username) username = parts[2] || '';
      if (!password) password = parts.slice(3).join(':') || '';
    }
  }

  return {host, port: Number(port || 0), username, password};
}

export function formatProxyString(proxyData: DB.Proxy): string {
  const {host, port, username, password} = parseProxyParts(proxyData);
  if (!host || !port) return proxyData.proxy || '';
  return username ? `${host}:${port}:${username}:${password}` : `${host}:${port}`;
}

async function createSshSocks5Bridge(proxyData: DB.Proxy): Promise<ActiveProxyBridge> {
  const {host, port, username, password} = parseProxyParts(proxyData);
  const listenPort = await portscanner.findAPortNotInUse(30000, 40000);
  const ssh = new SSHClient();

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SSH tunnel connection timeout')), 12000);
    ssh
      .on('ready', () => {
        clearTimeout(timer);
        resolve();
      })
      .on('error', err => {
        clearTimeout(timer);
        reject(err);
      })
      .connect({
        host,
        port: port || 22,
        username: username || 'root',
        password: password || undefined,
        readyTimeout: 10000,
      });
  });

  // Minimal SOCKS5 server forwarding TCP over SSH forwardOut
  const socksNetServer: NetServer = createServer((clientSocket: Socket) => {
    clientSocket.once('data', greeting => {
      if (greeting[0] !== 0x05) {
        clientSocket.destroy();
        return;
      }
      clientSocket.write(Buffer.from([0x05, 0x00]));
      clientSocket.once('data', req => {
        if (req.length < 7 || req[0] !== 0x05 || req[1] !== 0x01) {
          clientSocket.write(Buffer.from([0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          clientSocket.destroy();
          return;
        }
        let destHost = '';
        let offset = 4;
        const atyp = req[3];
        if (atyp === 0x01) {
          destHost = `${req[4]}.${req[5]}.${req[6]}.${req[7]}`;
          offset = 8;
        } else if (atyp === 0x03) {
          const len = req[4];
          destHost = req.subarray(5, 5 + len).toString('utf8');
          offset = 5 + len;
        } else if (atyp === 0x04) {
          clientSocket.write(Buffer.from([0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          clientSocket.destroy();
          return;
        }
        const destPort = req.readUInt16BE(offset);

        ssh.forwardOut('127.0.0.1', 0, destHost, destPort, (err, stream) => {
          if (err || !stream) {
            clientSocket.write(Buffer.from([0x05, 0x05, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
            clientSocket.destroy();
            return;
          }
          clientSocket.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          clientSocket.pipe(stream);
          stream.pipe(clientSocket);
          stream.on('error', () => clientSocket.destroy());
          clientSocket.on('error', () => stream.destroy());
        });
      });
    });
    clientSocket.on('error', () => {});
  });

  await new Promise<void>(resolve => {
    socksNetServer.listen(listenPort, '127.0.0.1', resolve);
  });

  return {
    proxyUrl: `socks5://127.0.0.1:${listenPort}`,
    localPort: listenPort,
    close: async () => {
      await new Promise<void>(res => socksNetServer.close(() => res()));
      ssh.end();
    },
  };
}

export async function startWindowProxyBridge(
  windowId: number,
  proxyData: DB.Proxy,
): Promise<ActiveProxyBridge | null> {
  await stopWindowProxyBridge(windowId);

  const type = (proxyData.proxy_type || 'http').toLowerCase();
  if (type === 'noproxy' || proxyData.proxy_method === 'noproxy') {
    return null;
  }

  const {host, port, username, password} = parseProxyParts(proxyData);
  if (!host || !port) {
    throw new Error('代理地址或端口为空');
  }

  let bridge: ActiveProxyBridge;

  if (type === 'socks5') {
    if (proxyData.enable_socks5_udp && !username) {
      // Direct socks5:// passes UDP cleanly to Chromium when unauthenticated
      bridge = {
        proxyUrl: `socks5://${host}:${port}`,
        localPort: port,
        close: async () => {},
      };
    } else {
      const listenPort = await portscanner.findAPortNotInUse(30000, 40000);
      const httpServer: HttpServer = SocksServer({
        listenHost: '127.0.0.1',
        listenPort,
        socksHost: host,
        socksPort: port,
        socksUsername: username,
        socksPassword: password,
      });
      bridge = {
        proxyUrl: `http://127.0.0.1:${listenPort}`,
        localPort: listenPort,
        close: async () => {
          await new Promise<void>(res => httpServer.close(() => res()));
        },
      };
    }
  } else if (type === 'ssh') {
    bridge = await createSshSocks5Bridge(proxyData);
  } else {
    // http / https via ProxyChain (cleanly handles auth & TLS upstream without leaks)
    const scheme = type === 'https' ? 'https' : 'http';
    const upstreamUrl = username
      ? `${scheme}://${encodeURIComponent(username)}:${encodeURIComponent(password || '')}@${host}:${port}`
      : `${scheme}://${host}:${port}`;

    const listenPort = await portscanner.findAPortNotInUse(30000, 40000);
    const localProxyUrl = await ProxyChain.anonymizeProxy({
      url: upstreamUrl,
      port: listenPort,
    });

    bridge = {
      proxyUrl: localProxyUrl,
      localPort: listenPort,
      close: async () => {
        try {
          await ProxyChain.closeAnonymizedProxy(localProxyUrl, true);
        } catch (err) {
          logger.warn('Failed to close ProxyChain anonymized proxy:', (err as Error).message);
        }
      },
    };
  }

  activeBridges.set(windowId, bridge);
  return bridge;
}

export async function stopWindowProxyBridge(windowId: number): Promise<void> {
  const existing = activeBridges.get(windowId);
  if (existing) {
    activeBridges.delete(windowId);
    try {
      await existing.close();
      logger.info(`Proxy bridge closed for window ${windowId}`);
    } catch (err) {
      logger.warn(`Error closing proxy bridge for window ${windowId}:`, (err as Error).message);
    }
  }
}

export async function stopAllProxyBridges(): Promise<void> {
  const ids = Array.from(activeBridges.keys());
  for (const id of ids) {
    await stopWindowProxyBridge(id);
  }
}

export async function extractProxyFromApi(
  extractUrl: string,
  preferredType?: string,
): Promise<{host: string; port: number; username?: string; password?: string; proxyType: string; proxy: string}> {
  const {data} = await axios.get(extractUrl, {timeout: 10000});

  let rawText = '';
  if (typeof data === 'string') {
    rawText = data.trim().split(/[\r\n]+/)[0] || '';
  } else if (data && typeof data === 'object') {
    const first =
      Array.isArray(data.data) ? data.data[0]
        : Array.isArray(data.list) ? data.list[0]
          : Array.isArray(data.proxies) ? data.proxies[0]
            : data.data && typeof data.data === 'object' ? data.data
              : data;
    if (typeof first === 'string') {
      rawText = first.trim();
    } else if (first && (first.ip || first.host)) {
      const h = String(first.ip || first.host);
      const p = Number(first.port || first.proxy_port || 0);
      const u = first.user || first.username || '';
      const pw = first.pass || first.password || '';
      const t = (first.type || first.protocol || preferredType || 'http').toLowerCase();
      return {
        host: h,
        port: p,
        username: u || undefined,
        password: pw || undefined,
        proxyType: t,
        proxy: u ? `${h}:${p}:${u}:${pw}` : `${h}:${p}`,
      };
    }
  }

  if (!rawText) {
    throw new Error('提取链接未返回有效代理');
  }

  let detectedType = (preferredType || 'http').toLowerCase();
  let cleaned = rawText;
  const schemeMatch = rawText.match(/^(http|https|socks5):\/\//i);
  if (schemeMatch) {
    detectedType = schemeMatch[1].toLowerCase();
    cleaned = rawText.slice(schemeMatch[0].length);
  }

  const parsed = parseProxyParts({proxy: cleaned});
  if (!parsed.host || !parsed.port) {
    throw new Error(`无法解析提取结果: ${rawText}`);
  }

  return {
    host: parsed.host,
    port: parsed.port,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    proxyType: detectedType,
    proxy: parsed.username
      ? `${parsed.host}:${parsed.port}:${parsed.username}:${parsed.password}`
      : `${parsed.host}:${parsed.port}`,
  };
}
