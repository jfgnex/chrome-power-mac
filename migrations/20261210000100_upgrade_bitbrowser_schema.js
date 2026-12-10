exports.up = async function (knex) {
  // 1. Upgrade `window` table for BitBrowser full profile, workbench, sync & recycle bin
  const windowColumns = [
    ['seq', table => table.integer('seq').defaultTo(0)],
    ['preferences', table => table.text('preferences')],
    ['bookmarks', table => table.text('bookmarks')],
    ['tabs_snapshot', table => table.text('tabs_snapshot')],
    ['is_commonly', table => table.integer('is_commonly').defaultTo(0)],
    ['local_proxy_port', table => table.integer('local_proxy_port')],
    ['closed_at', table => table.datetime('closed_at')],
    ['deleted_at', table => table.datetime('deleted_at')],
  ];
  for (const [col, builder] of windowColumns) {
    if (!(await knex.schema.hasColumn('window', col))) {
      await knex.schema.alterTable('window', builder);
    }
  }

  // 2. Upgrade `proxy` table for HTTP/HTTPS/SOCKS5 UDP/SSH/API Extract & Duplicate tracking
  const proxyColumns = [
    ['proxy_method', table => table.string('proxy_method').defaultTo('custom')],
    ['host', table => table.string('host')],
    ['proxy_port', table => table.integer('proxy_port')],
    ['username', table => table.string('username')],
    ['password', table => table.string('password')],
    ['enable_socks5_udp', table => table.integer('enable_socks5_udp').defaultTo(0)],
    ['ip_state', table => table.string('ip_state')],
    ['ip_city', table => table.string('ip_city')],
    ['refresh_url', table => table.text('refresh_url')],
    ['extract_url', table => table.text('extract_url')],
    ['extract_provider', table => table.string('extract_provider')],
    ['extract_mode', table => table.string('extract_mode').defaultTo('every_open')],
    ['duplicate_check', table => table.integer('duplicate_check').defaultTo(0)],
    ['duplicate_max_retries', table => table.integer('duplicate_max_retries').defaultTo(3)],
    ['tags', table => table.string('tags')],
    ['last_used_at', table => table.datetime('last_used_at')],
  ];
  for (const [col, builder] of proxyColumns) {
    if (!(await knex.schema.hasColumn('proxy', col))) {
      await knex.schema.alterTable('proxy', builder);
    }
  }

  // 3. Upgrade `group` table
  if (!(await knex.schema.hasColumn('group', 'sort'))) {
    await knex.schema.alterTable('group', table => {
      table.integer('sort').defaultTo(0);
    });
  }

  // 4. Upgrade `extension` table
  const extColumns = [
    ['enabled', table => table.integer('enabled').defaultTo(1)],
    ['apply_mode', table => table.string('apply_mode').defaultTo('selected')],
    ['pinned', table => table.integer('pinned').defaultTo(0)],
    ['store_url', table => table.text('store_url')],
    ['source_type', table => table.string('source_type').defaultTo('local')],
    ['extension_id', table => table.string('extension_id')],
  ];
  for (const [col, builder] of extColumns) {
    if (!(await knex.schema.hasColumn('extension', col))) {
      await knex.schema.alterTable('extension', builder);
    }
  }

  // 5. Create `sync_snapshot` table
  if (!(await knex.schema.hasTable('sync_snapshot'))) {
    await knex.schema.createTable('sync_snapshot', table => {
      table.increments('id').primary();
      table.integer('window_id').notNullable();
      table.string('profile_id').notNullable();
      table.string('snapshot_type').defaultTo('local');
      table.text('file_path').notNullable();
      table.text('remote_key');
      table.integer('size_bytes').defaultTo(0);
      table.string('checksum');
      table.text('includes');
      table.datetime('created_at').defaultTo(knex.fn.now());
    });
  }

  // 6. Create `used_proxy_history` table for duplicate IP detection
  if (!(await knex.schema.hasTable('used_proxy_history'))) {
    await knex.schema.createTable('used_proxy_history', table => {
      table.increments('id').primary();
      table.string('ip').notNullable().index();
      table.integer('proxy_id');
      table.integer('window_id');
      table.datetime('used_at').defaultTo(knex.fn.now());
    });
  }
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('used_proxy_history');
  await knex.schema.dropTableIfExists('sync_snapshot');
};
