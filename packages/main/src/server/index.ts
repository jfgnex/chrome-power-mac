import type {Express} from 'express';
import {type Server} from 'http';
import express from 'express';
import cors from 'cors';
import IPRouter from './routes/ip';
import WindowRouter from './routes/window';
import ProfilesRouter from './routes/profiles';
import ProxyRouter from './routes/proxy';
import {getSettings} from '../utils/get-settings';

const app: Express = express();
let port = 49156;

app.use(cors());
app.use(express.json({limit: '10mb'}));

// Optional Local API Bearer Auth (skip internal browser workbench & companion calls)
app.use((req, res, next) => {
  const settings = getSettings();
  if (!settings.apiAuthEnabled || !settings.apiToken) {
    return next();
  }
  const openPaths = [
    '/status',
    '/window/info',
    '/window/policy',
    '/window/totp',
    '/window/workbench',
    '/window/check-ip',
    '/window/sync-state',
    '/ip',
  ];
  if (openPaths.some(p => req.path.startsWith(p))) {
    return next();
  }
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : String(req.headers['x-api-token'] || '');
  if (token !== settings.apiToken) {
    res.status(401).json({success: false, error: 'Unauthorized: invalid API token'});
    return;
  }
  next();
});

app.use('/ip', IPRouter);
app.use('/window', WindowRouter);
app.use('/profiles', ProfilesRouter);
app.use('/browser', ProfilesRouter);
app.use('/proxy', ProxyRouter);

app.get('/status', async (_req, res) => {
  const settings = getSettings();
  res.send({
    status: 'ok',
    port,
    authEnabled: !!settings.apiAuthEnabled,
  });
});

app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Express error:', err);
  if (!res.headersSent) {
    res.status(500).json({error: 'Internal server error'});
  }
  next(err);
});

const server: Server = app
  .listen(port, '127.0.0.1', () => {
    console.log(`Server running on http://127.0.0.1:${port}`);
    module.exports.port = port;
  })
  .on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE' || error.code === 'EACCES') {
      port++;
      server.close();
      server.listen(port, '127.0.0.1');
    } else {
      console.error(error);
    }
  });

export const getPort = () => port;
export const getOrigin = () => `http://127.0.0.1:${port}`;
