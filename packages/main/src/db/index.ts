import type {Knex} from 'knex';
import knex from 'knex';
import {app} from 'electron';
import {mkdirSync, existsSync} from 'fs';
import {DB_CONFIG} from '../constants';
import {WindowDB} from './window';
import {resetWindowStatus} from '../fingerprint';
import {join} from 'path';

const db = knex(DB_CONFIG as unknown as Knex.Config);

const initWindowStatus = async () => {
  const windows = await WindowDB.all();
  for (let index = 0; index < windows.length; index++) {
    const window = windows[index];
    if (window.status === 2 || window.status === 3) {
      await resetWindowStatus(window.id!);
    }
  }
};

const initializeDatabase = async () => {
  const userDataPath = app.getPath('userData');

  if (!existsSync(userDataPath)) {
    mkdirSync(userDataPath, {recursive: true});
  }

  try {
    await db.raw('SELECT 1');

    await db.migrate.latest({
      directory: app.isPackaged ? join(process.resourcesPath, 'app/migrations') : './migrations',
    });

    await initWindowStatus();
    console.log('Database initialized successfully (node:sqlite)');
  } catch (error) {
    console.error('Database initialization failed:', error);
    throw error;
  }
};

export {db, initializeDatabase};
