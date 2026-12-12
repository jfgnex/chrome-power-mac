import * as http from 'http';
import * as url from 'url';
import {SocksClient} from 'socks';
import {EventEmitter} from 'events';
import {SocksProxyAgent} from 'socks-proxy-agent';
import type * as internal from 'stream';
import type {SocksCommandOption} from 'socks/typings/common/constants';
import {createLogger} from '../../../shared/utils/logger';
import {PROXY_LOGGER_LABEL} from '../constants';

const logger = createLogger(PROXY_LOGGER_LABEL);

interface SocketOptions {
  listenHost: string;
  listenPort: number;
  socksHost: string;
  socksPort: number;
  socksUsername?: string;
  socksPassword?: string;
}

interface SocksProxyOptions {
  ipaddress: string;
  port: number;
  type: 5 | 4;
  userId?: string;
  password?: string;
}

class HttpProxy extends EventEmitter {
  opt: SocketOptions = {
    listenHost: 'localhost',
    listenPort: 12333,
    socksHost: 'localhost',
    socksPort: 1080,
  };
  proxy: SocksProxyOptions = {
    ipaddress: '127.0.0.1',
    port: 7890,
    type: 5,
  };

  constructor(options: SocketOptions) {
    super();
    this.opt = {
      ...this.opt,
      ...options,
    };
    this.proxy = {
      ipaddress: this.opt.socksHost,
      port: this.opt.socksPort,
      type: 5,
      userId: this.opt.socksUsername || '',
      password: this.opt.socksPassword || '',
    };

    this.on('error', error => {
      logger.error('Proxy server error:', error);
    });
  }

  _request(
    proxy: SocksProxyOptions,
    uReq: http.IncomingMessage,
    uRes: http.ServerResponse<http.IncomingMessage> & {
      req: http.IncomingMessage;
    },
  ) {
    const u = url.parse(uReq.url!);
    const socksAuth = proxy.userId
      ? `${encodeURIComponent(proxy.userId)}:${encodeURIComponent(proxy.password || '')}@`
      : '';
    const socksAgent = new SocksProxyAgent(
      `socks5h://${socksAuth}${proxy.ipaddress}:${proxy.port}`,
    );

    const options = {
      hostname: u.hostname,
      port: u.port || 80,
      path: u.path,
      method: uReq.method || 'get',
      headers: uReq.headers,
      agent: socksAgent,
      timeout: 10000,
    };

    let attempt = 0;
    const maxRetries = 2;

    const handleRequest = () => {
      let pReq: http.ClientRequest;
      try {
        pReq = http.request(options);

        pReq.on('error', e => {
          if (attempt < maxRetries) {
            attempt++;
            setTimeout(() => handleRequest(), 300);
          } else {
            try {
              if (!uRes.writableEnded) {
                uRes.writeHead(502);
                uRes.end('Connection error\n');
              }
            } catch (writeError) {
              logger.error('Error writing response:', writeError);
            }
            this.emit('request:error', e);
          }
        });

        pReq.on('response', pRes => {
          try {
            pRes.on('error', () => {
              if (!uRes.writableEnded) uRes.destroy();
            });

            if (!uRes.writableEnded) {
              uRes.writeHead(pRes.statusCode || 200, pRes.headers);
              pRes.pipe(uRes);
            }
            this.emit('request:success');
          } catch (error) {
            logger.error('Error handling response:', error);
          }
        });

        uReq.on('error', () => pReq.destroy());
        uRes.on('error', () => pReq.destroy());
        uReq.pipe(pReq);
      } catch (error) {
        logger.error('Error creating request:', error);
      }
    };

    handleRequest();
  }

  _connect(
    proxy: SocksProxyOptions,
    uReq: http.IncomingMessage,
    uSocket: internal.Duplex,
    uHead: Buffer,
  ) {
    const u = url.parse(`http://${uReq.url}`);
    const options = {
      proxy,
      destination: {host: u.hostname!, port: u.port ? +u.port! : 80},
      command: 'connect' as SocksCommandOption,
    };

    if (!uSocket.writable) {
      this.emit('connect:error', new Error('Client socket is not writable'));
      return;
    }

    SocksClient.createConnection(options, (error, pSocket) => {
      if (error) {
        try {
          // 在写入之前检查 socket 是否可写
          if (uSocket?.writable) {
            uSocket?.write(`HTTP/${uReq.httpVersion} 500 Connection error\r\n\r\n`);
          }
        } catch (writeError) {
          // 忽略写入错误，只记录日志
          logger.error('Failed to write error response:', writeError);
        }
        this.emit('connect:error', error);
        return;
      }

      try {
        if (pSocket?.socket && uSocket?.writable) {
          pSocket.socket.pipe(uSocket);
          uSocket.pipe(pSocket.socket);

          pSocket.socket.on('error', err => {
            this.emit('connect:error', err);
            try {
              uSocket?.destroy();
            } catch (destroyError) {
              logger.error('Failed to destroy socket:', destroyError);
            }
          });

          uSocket.on('error', err => {
            this.emit('connect:error', err);
            try {
              pSocket.socket?.destroy();
            } catch (destroyError) {
              logger.error('Failed to destroy proxy socket:', destroyError);
            }
          });

          try {
            if (uSocket.writable) {
              uSocket.write(`HTTP/${uReq.httpVersion} 200 Connection established\r\n\r\n`);
              if (uHead && uHead.length > 0) {
                pSocket.socket.write(uHead);
              }
            }
          } catch (writeError) {
            logger.error('Failed to write response:', writeError);
            this.emit('connect:error', writeError);
            return;
          }

          this.emit('connect:success');
          pSocket.socket.resume();
        }
      } catch (err) {
        this.emit('connect:error', err);
        try {
          uSocket?.destroy();
          pSocket?.socket?.destroy();
        } catch (destroyError) {
          logger.error('Failed to cleanup sockets:', destroyError);
        }
      }
    });
  }

  start() {
    const server = http.createServer();
    server.on('connect', (...args) => this._connect(this.proxy, ...args));
    server.on('request', (...args) => this._request(this.proxy, ...args));
    return server.listen(this.opt.listenPort, this.opt.listenHost);
  }
}

export default function SocksServer(opt: SocketOptions) {
  logger.info(
    `Socks server listen on ${opt.listenHost}:${opt.listenPort}, and forward traffic to ${opt.socksHost}:${opt.socksPort}`,
  );
  const proxy = new HttpProxy(opt);
  return proxy.start();
}
