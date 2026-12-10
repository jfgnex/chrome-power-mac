export interface OperationResult {
  success: boolean;
  message: string;
  data?: SafeAny;
}

export type KernelType = 'fingerprint-chromium' | 'local-chrome' | 'custom';
export type OsType = 'PC' | 'Android' | 'iOS';
export type WebRtcMode = 0 | 1 | 2 | 3; // 0: replace IP, 1: real IP, 2: disable, 3: disable_non_proxied_udp
export type GeoMode = 0 | 1 | 2; // 0: ask, 1: allow, 2: block

export interface FingerprintConfig {
  kernelType?: KernelType;
  kernelVersion?: string;
  seed?: number;
  ostype?: OsType;
  os?: string;
  osPlatform?: 'macos' | 'windows' | 'linux';
  osVersion?: string;
  browserBrand?: 'Chrome' | 'Edge' | 'Opera' | 'Vivaldi' | 'Chromium';
  browserVersion?: string;
  ua?: string;
  architecture?: string;
  bitness?: string;
  uamodel?: string;

  // Region & Network
  isIpCreateLanguage?: boolean;
  languages?: string;
  isIpCreateDisplayLanguage?: boolean;
  displayLanguages?: string;
  isIpCreateTimeZone?: boolean;
  timeZone?: string;
  position?: GeoMode;
  isIpCreatePosition?: boolean;
  lat?: number;
  lng?: number;
  precisionData?: number;
  webRTC?: WebRtcMode;
  ignoreHttpsErrors?: boolean;

  // Display & Graphics
  resolutionType?: 'follow' | 'custom';
  openWidth?: number;
  openHeight?: number;
  devicePixelRatio?: number;
  colorDepth?: number;
  windowSizeLimit?: boolean;
  canvas?: 0 | 1;
  webGL?: 0 | 1;
  webGLManufacturer?: string;
  webGLRender?: string;
  clientRects?: 0 | 1;
  fontsMode?: 0 | 1;
  customFonts?: string[];

  // Media & Hardware
  audioContext?: 0 | 1;
  mediaDevice?: 0 | 1;
  speechVoices?: 0 | 1;
  doNotTrack?: 0 | 1;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  deviceName?: string;
  macAddr?: string;
  portScanProtect?: boolean;
  portWhiteList?: string;
  disableSpoofing?: Array<'font' | 'audio' | 'canvas' | 'clientrects' | 'gpu'>;
  launchArgs?: string[];
}

export interface WindowPreferences {
  // Workbench & Account
  platform?: string;
  platformUrl?: string;
  extraUrls?: string[];
  username?: string;
  password?: string;
  faSecretKey?: string;
  workbenchMode?: 'local' | 'disabled';

  // Leak Guards & Traffic
  stopWhileNetError?: boolean;
  stopWhileIpChange?: boolean;
  stopWhileCountryChange?: boolean;
  lastOpenIp?: string;
  lastOpenCountry?: string;
  abortImage?: boolean;
  abortImageMaxSize?: number;
  abortMedia?: boolean;
  muteAudio?: boolean;
  disableTranslatePopup?: boolean;
  disableNotifications?: boolean;
  credentialsEnableService?: boolean;
  prohibitPaymentsPopup?: boolean;
  prohibitContactInfoPopup?: boolean;
  disableClipboard?: boolean;
  memorySaver?: boolean;
  disableGpu?: boolean;
  enableBackgroundMode?: boolean;

  // Data Sync & Cleanup
  syncCookies?: boolean;
  syncLocalStorage?: boolean;
  syncIndexedDb?: boolean;
  syncBookmarks?: boolean;
  syncHistory?: boolean;
  syncTabs?: boolean;
  syncExtensions?: boolean;
  syncUserExtensions?: boolean;
  clearCacheFilesBeforeLaunch?: boolean;
  clearCacheWithoutExtensions?: boolean;
  clearCookiesBeforeLaunch?: boolean;
  clearHistoriesBeforeLaunch?: boolean;
  randomFingerprintOnLaunch?: boolean;

  // Cookie Robot
  robotUrls?: string[];
  robotStayTimeRange?: [number, number];
  robotScrollRange?: [number, number];
  closeAfterRobotDone?: boolean;
}

export type ResourceTypeRule = 'image' | 'media' | 'script' | 'document' | 'font' | 'stylesheet';

export interface SourceNoProxyRule {
  id: string;
  host: string;
  resourceTypes: ResourceTypeRule[];
  enabled: boolean;
}

export interface SyncStorageConfig {
  provider: 'local' | 'webdav' | 's3';
  webdav?: {
    url: string;
    username: string;
    password: string;
    basePath?: string;
  };
  s3?: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    prefix?: string;
  };
}

export interface SettingOptions {
  profileCachePath: string;
  kernelMode: KernelType;
  kernelVersion: string;
  useLocalChrome: boolean;
  localChromePath: string;
  chromiumBinPath: string;
  automationConnect: boolean;
  downloadDir?: string;
  uploadDir?: string;
  pageZoom?: number;
  autoDeleteCacheDays?: number;
  processProtectIntervalMin?: number;
  workbenchMode?: 'local' | 'disabled';
  sysProxyMode?: 'system' | 'direct' | 'custom';
  sysProxyUrl?: string;
  sourceNoProxyRules?: SourceNoProxyRule[];
  quickBypassPresets?: {
    facebook: boolean;
    twitter: boolean;
    google: boolean;
  };
  abortImageWhitelist?: string[];
  autoPasteDelayMs?: number;
  batchOpenIntervalMs?: number;
  apiAuthEnabled?: boolean;
  apiToken?: string;
  apiAllowedOrigins?: string[];
  syncStorage?: SyncStorageConfig;
  appearance?: 'system' | 'light' | 'dark';
}

export type NoticeType = 'info' | 'success' | 'error' | 'warning' | 'loading';

export interface BridgeMessage {
  type: NoticeType;
  text: string;
}

export interface KernelInfo {
  version: string;
  fullVersion: string;
  appPath: string;
  executablePath: string;
  installed: boolean;
  arch: string;
  downloadUrl?: string;
  source: 'managed' | 'local' | 'custom';
}
