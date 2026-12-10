import {DatabaseSync} from 'node:sqlite';
// @ts-expect-error internal knex dialect path has no ambient types
import ClientSQLite3 from 'knex/lib/dialects/sqlite3';

type StatementRow = Record<string, unknown>;

/**
 * Knex client backed by Node.js / Electron built-in `node:sqlite` (`DatabaseSync`).
 * Zero native C++ compilation required across Electron & macOS arm64 upgrades.
 */
export class ClientNodeSqlite extends ClientSQLite3 {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(config: any) {
    super(config);
  }

  _driver() {
    return null;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async acquireRawConnection(): Promise<any> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const connSettings = (this as any).connectionSettings || (this as any).config?.connection;
    const filename = connSettings?.filename || ':memory:';
    const db = new DatabaseSync(filename);
    try {
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
      db.exec('PRAGMA busy_timeout = 5000;');
    } catch {
      // Ignore PRAGMA errors on :memory:
    }
    return db;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async destroyRawConnection(connection: any): Promise<void> {
    try {
      connection?.close?.();
    } catch {
      // Ignore close error if already closed
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async _query(connection: any, obj: any): Promise<any> {
    if (!obj || typeof obj === 'string') {
      obj = {sql: obj};
    }

    const sql: string = obj.sql;
    if (!sql) {
      throw new Error('The query is empty');
    }

    const rawBindings = Array.isArray(obj.bindings) ? obj.bindings : [];
    const bindings = rawBindings.map((val: unknown) => {
      if (val === undefined) return null;
      if (typeof val === 'boolean') return val ? 1 : 0;
      if (val instanceof Date) return val.toISOString();
      if (typeof val === 'object' && val !== null && !Buffer.isBuffer(val) && !(val instanceof Uint8Array)) {
        return JSON.stringify(val);
      }
      return val;
    });

    const method: string = obj.method || '';
    const isSelect =
      method === 'select' ||
      method === 'first' ||
      method === 'pluck' ||
      method === 'raw' ||
      /^\s*(SELECT|PRAGMA|EXPLAIN|WITH)\b/i.test(sql);

    const hasReturning = Boolean(obj.returning && /\bRETURNING\b/i.test(sql));
    const stmt = connection.prepare(sql);

    if (isSelect && !/^\s*(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)) {
      const rows = stmt.all(...bindings) as StatementRow[];
      obj.response = rows.map(row => ({...row}));
      obj.context = {lastID: 0, changes: 0};
      return obj;
    }

    if (hasReturning) {
      const rows = stmt.all(...bindings) as StatementRow[];
      obj.response = rows.map(row => ({...row}));
      obj.context = {lastID: 0, changes: rows.length};
      return obj;
    }

    const info = stmt.run(...bindings);
    const lastId = Number(info?.lastInsertRowid ?? 0);
    const changes = Number(info?.changes ?? 0);

    obj.response = [];
    obj.context = {lastID: lastId, changes};
    return obj;
  }
}

export default ClientNodeSqlite;
