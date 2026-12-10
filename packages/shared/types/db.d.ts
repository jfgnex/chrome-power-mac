import type {FingerprintConfig, WindowPreferences} from './common';

export namespace DB {
  export interface Window {
    id?: number;
    seq?: number;
    profile_id?: string;
    name?: string;
    group_id?: number | null;
    group_name?: string;
    tags?: number[] | string[] | null | string;
    remark?: string;
    opened_at?: string | null;
    closed_at?: string | null;
    created_at?: string;
    updated_at?: string;
    deleted_at?: string | null;
    ua?: string;
    fingerprint?: string | FingerprintConfig;
    preferences?: string | WindowPreferences;
    cookie?: string;
    bookmarks?: string;
    tabs_snapshot?: string;
    is_commonly?: number;
    /** 0: recycle bin; 1: closed; 2: running; 3: Preparing */
    status?: number;

    ip?: string;
    port?: number | null;
    pid?: number | null;
    local_proxy_port?: number | null;

    proxy_id?: number | null;
    proxy?: string;
    proxy_type?: string;
    proxy_method?: string;
    ip_country?: string;
    ip_checker?: string;
    tags_name?: string[];
  }

  export interface Proxy {
    id?: number;
    ip?: string;
    proxy?: string;
    host?: string;
    proxy_port?: number;
    username?: string;
    password?: string;
    proxy_type?: string; // http | https | socks5 | ssh | noproxy
    proxy_method?: 'custom' | 'extract' | 'noproxy';
    enable_socks5_udp?: number | boolean;
    ip_checker?: 'ip2location' | 'geoip' | 'ipinfo' | 'ip-api';
    ip_country?: string;
    ip_state?: string;
    ip_city?: string;
    refresh_url?: string;
    extract_url?: string;
    extract_provider?: string;
    extract_mode?: 'every_open' | 'on_fail';
    duplicate_check?: number | boolean;
    duplicate_max_retries?: number;
    check_result?: string;
    checking?: boolean;
    remark?: string;
    tags?: string;
    last_used_at?: string | null;
    checked_at?: string | null;
    created_at?: string;
    usageCount?: number;
  }

  export interface Group {
    id?: number;
    name?: string;
    sort?: number;
  }

  export interface Tag {
    id?: number;
    name?: string;
    color?: string;
  }

  export interface Extension {
    id?: number;
    name: string;
    version: string;
    path: string;
    windows?: number[] | string;
    icon?: string;
    description?: string;
    enabled?: number | boolean;
    apply_mode?: 'all' | 'selected';
    pinned?: number | boolean;
    store_url?: string;
    source_type?: 'local' | 'store';
    extension_id?: string;
    created_at?: string;
    updated_at?: string;
  }

  export interface WindowExtension {
    id?: number;
    extension_id?: number;
    window_id?: number;
  }

  export interface SyncSnapshot {
    id?: number;
    window_id: number;
    profile_id: string;
    snapshot_type: 'local' | 'webdav' | 's3';
    file_path: string;
    remote_key?: string;
    size_bytes?: number;
    checksum?: string;
    includes?: string;
    created_at?: string;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SafeAny = any;
