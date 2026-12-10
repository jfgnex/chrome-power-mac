import {getDbPath} from '../utils/get-db-path';
import {app} from 'electron';
import {join} from 'path';
import {ClientNodeSqlite} from '../db/node-sqlite-client';

export const DB_CONFIG = {
  client: ClientNodeSqlite,
  connection: {
    filename: getDbPath(),
  },
  migrations: {
    directory: app.isPackaged ? join(process.resourcesPath, 'app/migrations') : 'migrations',
  },
  useNullAsDefault: true,
};

export const APP_LOGGER_LABEL = 'App';
export const SERVICE_LOGGER_LABEL = 'Service';
export const WINDOW_LOGGER_LABEL = 'Window';
export const PROXY_LOGGER_LABEL = 'Proxy';
export const API_LOGGER_LABEL = 'Api';
export const MAIN_LOGGER_LABEL = 'Main';

export const USER_DATA_PATH = app.getPath('userData');
export const CONFIG_FILE_PATH = join(USER_DATA_PATH, 'chrome-power-config.json');
export const LOGS_PATH = join(USER_DATA_PATH, 'logs');
export const KERNELS_PATH = join(USER_DATA_PATH, 'kernels');
export const SNAPSHOTS_PATH = join(USER_DATA_PATH, 'snapshots');
