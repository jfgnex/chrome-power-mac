import type {Session} from 'electron';
import {app, shell} from 'electron';
import {URL} from 'node:url';

type Permission = Parameters<
  Exclude<Parameters<Session['setPermissionRequestHandler']>[0], null>
>[1];

const ALLOWED_ORIGINS_AND_PERMISSIONS = new Map<string, Set<Permission>>(
  import.meta.env.DEV && import.meta.env.VITE_DEV_SERVER_URL
    ? [[new URL(import.meta.env.VITE_DEV_SERVER_URL).origin, new Set()]]
    : [],
);

const ALLOWED_EXTERNAL_ORIGINS = new Set<`https://${string}`>(['https://github.com']);

app.on('web-contents-created', (_, contents) => {
  contents.on('will-navigate', (event, url) => {
    try {
      const {origin, protocol} = new URL(url);
      if (protocol === 'file:' || ALLOWED_ORIGINS_AND_PERMISSIONS.has(origin)) {
        return;
      }
      if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
        return;
      }
      event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });

  contents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    try {
      const {origin} = new URL(webContents.getURL());
      const permissionGranted = !!ALLOWED_ORIGINS_AND_PERMISSIONS.get(origin)?.has(permission);
      callback(permissionGranted);
    } catch {
      callback(false);
    }
  });

  contents.setWindowOpenHandler(({url}) => {
    try {
      const {origin} = new URL(url);
      if (ALLOWED_EXTERNAL_ORIGINS.has(origin as `https://${string}`)) {
        shell.openExternal(url).catch(console.error);
      }
    } catch {
      // ignore invalid URL
    }
    return {action: 'deny'};
  });

  contents.on('will-attach-webview', (event, webPreferences, params) => {
    try {
      const {origin} = new URL(params.src);
      if (!ALLOWED_ORIGINS_AND_PERMISSIONS.has(origin)) {
        event.preventDefault();
        return;
      }
    } catch {
      event.preventDefault();
      return;
    }

    delete webPreferences.preload;
    // @ts-expect-error preloadURL may exist on webPreferences
    delete webPreferences.preloadURL;

    webPreferences.nodeIntegration = false;
    webPreferences.webSecurity = true;
    webPreferences.contextIsolation = true;
  });
});
