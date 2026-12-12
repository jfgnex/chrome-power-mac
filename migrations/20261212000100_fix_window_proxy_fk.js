/**
 * Fix legacy typo in 20231017020548_init_table.js where `window.proxy_id`
 * referenced `group(id)` instead of `proxy(id)`.
 * With `node:sqlite` (`PRAGMA foreign_keys = ON`), updating a window's `proxy_id`
 * failed with `FOREIGN KEY constraint failed` whenever no group shared that id.
 */

exports.config = {transaction: false};

exports.up = async function (knex) {
  const row = await knex('sqlite_master')
    .select('sql')
    .where({type: 'table', name: 'window'})
    .first();

  const ddl = String(row?.sql || '');
  if (!/FOREIGN KEY\s*\(\s*[`"]?proxy_id[`"]?\s*\)\s*REFERENCES\s*[`"]?group[`"]?/i.test(ddl)) {
    return;
  }

  await knex.raw('PRAGMA foreign_keys = OFF');
  let inTx = false;
  try {
    await knex.raw('DROP TABLE IF EXISTS "window_fk_fix_tmp"');
    await knex.raw('BEGIN IMMEDIATE');
    inTx = true;

    await knex.raw(`
      CREATE TABLE "window_fk_fix_tmp" (
        \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        \`group_id\` integer NULL,
        \`proxy_id\` integer NULL,
        \`tags\` json NULL,
        \`name\` varchar(255) NULL,
        \`remark\` varchar(255) NULL,
        \`cookie\` json NULL,
        \`ua\` varchar(255) NULL,
        \`status\` integer DEFAULT '1',
        \`port\` integer DEFAULT null,
        \`created_at\` datetime DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` datetime NULL DEFAULT null,
        \`opened_at\` datetime NULL DEFAULT null,
        \`profile_id\` varchar(255) NOT NULL,
        \`fingerprint\` text null,
        \`pid\` integer null,
        \`seq\` integer default '0',
        \`preferences\` text,
        \`bookmarks\` text,
        \`tabs_snapshot\` text,
        \`is_commonly\` integer default '0',
        \`local_proxy_port\` integer,
        \`closed_at\` datetime,
        \`deleted_at\` datetime,
        FOREIGN KEY (\`group_id\`) REFERENCES \`group\` (\`id\`) ON DELETE SET NULL,
        FOREIGN KEY (\`proxy_id\`) REFERENCES \`proxy\` (\`id\`) ON DELETE SET NULL
      )
    `);

    await knex.raw(`
      INSERT INTO "window_fk_fix_tmp" (
        id, group_id, proxy_id, tags, name, remark, cookie, ua, status, port,
        created_at, updated_at, opened_at, profile_id, fingerprint, pid, seq,
        preferences, bookmarks, tabs_snapshot, is_commonly, local_proxy_port,
        closed_at, deleted_at
      )
      SELECT
        id,
        CASE WHEN group_id IS NOT NULL AND EXISTS (SELECT 1 FROM "group" g WHERE g.id = "window".group_id) THEN group_id ELSE NULL END,
        CASE WHEN proxy_id IS NOT NULL AND EXISTS (SELECT 1 FROM "proxy" p WHERE p.id = "window".proxy_id) THEN proxy_id ELSE NULL END,
        tags, name, remark, cookie, ua, status, port,
        created_at, updated_at, opened_at, profile_id, fingerprint, pid, seq,
        preferences, bookmarks, tabs_snapshot, is_commonly, local_proxy_port,
        closed_at, deleted_at
      FROM "window"
    `);

    await knex.raw('DROP TABLE "window"');
    await knex.raw('ALTER TABLE "window_fk_fix_tmp" RENAME TO "window"');
    await knex.raw('COMMIT');
    inTx = false;
  } catch (err) {
    if (inTx) {
      await knex.raw('ROLLBACK');
    }
    throw err;
  } finally {
    await knex.raw('PRAGMA foreign_keys = ON');
  }
};

exports.down = async function () {
  // Forward-only schema repair
};
