import crypto from 'crypto';
import type {FingerprintConfig, WindowPreferences} from '../../../shared/types/common';

const MAC_VERSIONS = ['15.2.0', '15.1.1', '14.7.2', '14.6.1'];
const WIN_VERSIONS = ['10.0.0', '11.0.0'];

const APPLE_GPUS = [
  {vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)'},
  {vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'},
  {vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)'},
  {vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)'},
];

const WIN_GPUS = [
  {vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)'},
  {vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)'},
  {vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'},
];

const RESOLUTIONS = [
  {w: 1440, h: 900, dpr: 2},
  {w: 1512, h: 982, dpr: 2},
  {w: 1728, h: 1117, dpr: 2},
  {w: 1920, h: 1080, dpr: 1},
  {w: 2560, h: 1440, dpr: 1},
];

const DEFAULT_FONT_POOL = [
  'SF Pro Text',
  'SF Pro Display',
  'Helvetica Neue',
  'PingFang SC',
  'Arial',
  'Times New Roman',
  'Courier New',
  'Menlo',
  'Monaco',
  'Georgia',
  'Verdana',
  'Trebuchet MS',
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2_000_000_000) + 100_000;
}

export function randomMacAddress(): string {
  const bytes = crypto.randomBytes(6);
  bytes[0] = (bytes[0] & 0xfe) | 0x02;
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

export function randomDeviceName(): string {
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MacBook-Pro-${suffix}`;
}

export function buildUserAgent(
  osPlatform: 'macos' | 'windows' | 'linux',
  kernelMajor = '148',
  ostype: 'PC' | 'Android' | 'iOS' = 'PC',
): string {
  const ver = `${kernelMajor}.0.0.0`;
  if (ostype === 'Android') {
    return `Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${ver} Mobile Safari/537.36`;
  }
  if (ostype === 'iOS') {
    return `Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/${ver} Mobile/15E148 Safari/604.1`;
  }
  if (osPlatform === 'windows') {
    return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${ver} Safari/537.36`;
  }
  if (osPlatform === 'linux') {
    return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${ver} Safari/537.36`;
  }
  return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${ver} Safari/537.36`;
}

export function generateRandomFingerprint(overrides: Partial<FingerprintConfig> = {}): FingerprintConfig {
  const ostype = overrides.ostype || 'PC';
  const osPlatform = overrides.osPlatform || 'macos';
  const kernelVersion = overrides.kernelVersion || '148';
  const gpu = osPlatform === 'windows' ? pick(WIN_GPUS) : pick(APPLE_GPUS);
  const res = pick(RESOLUTIONS);
  const subsetFonts = DEFAULT_FONT_POOL.filter((_, idx) => idx < 6 || Math.random() > 0.35);

  const osMap: Record<string, string> = {
    macos: 'MacIntel',
    windows: 'Win32',
    linux: 'Linux x86_64',
  };

  return {
    kernelType: overrides.kernelType || 'fingerprint-chromium',
    kernelVersion,
    seed: overrides.seed ?? randomSeed(),
    ostype,
    os: overrides.os || (ostype === 'Android' ? 'Linux armv8l' : ostype === 'iOS' ? 'iPhone' : osMap[osPlatform]),
    osPlatform,
    osVersion:
      overrides.osVersion || (osPlatform === 'windows' ? pick(WIN_VERSIONS) : pick(MAC_VERSIONS)),
    browserBrand: overrides.browserBrand || 'Chrome',
    browserVersion: overrides.browserVersion || `${kernelVersion}.0.0.0`,
    ua: overrides.ua || buildUserAgent(osPlatform, kernelVersion, ostype),
    architecture: overrides.architecture || (osPlatform === 'macos' ? 'arm' : 'x86'),
    bitness: overrides.bitness || '64',

    isIpCreateLanguage: overrides.isIpCreateLanguage ?? true,
    languages: overrides.languages || 'en-US,en',
    isIpCreateDisplayLanguage: overrides.isIpCreateDisplayLanguage ?? true,
    displayLanguages: overrides.displayLanguages || 'en-US',
    isIpCreateTimeZone: overrides.isIpCreateTimeZone ?? true,
    timeZone: overrides.timeZone || 'America/Los_Angeles',
    position: overrides.position ?? 0,
    isIpCreatePosition: overrides.isIpCreatePosition ?? true,
    lat: overrides.lat ?? 37.7749,
    lng: overrides.lng ?? -122.4194,
    precisionData: overrides.precisionData ?? 120,
    webRTC: overrides.webRTC ?? 0,
    ignoreHttpsErrors: overrides.ignoreHttpsErrors ?? false,

    resolutionType: overrides.resolutionType || 'custom',
    openWidth: overrides.openWidth ?? res.w,
    openHeight: overrides.openHeight ?? res.h,
    devicePixelRatio: overrides.devicePixelRatio ?? res.dpr,
    colorDepth: overrides.colorDepth ?? 24,
    windowSizeLimit: overrides.windowSizeLimit ?? true,
    canvas: overrides.canvas ?? 0,
    webGL: overrides.webGL ?? 0,
    webGLManufacturer: overrides.webGLManufacturer || gpu.vendor,
    webGLRender: overrides.webGLRender || gpu.renderer,
    clientRects: overrides.clientRects ?? 0,
    fontsMode: overrides.fontsMode ?? 0,
    customFonts: overrides.customFonts || subsetFonts,

    audioContext: overrides.audioContext ?? 0,
    mediaDevice: overrides.mediaDevice ?? 0,
    speechVoices: overrides.speechVoices ?? 0,
    doNotTrack: overrides.doNotTrack ?? 0,
    hardwareConcurrency: overrides.hardwareConcurrency ?? pick([4, 8, 10, 12]),
    deviceMemory: overrides.deviceMemory ?? pick([8, 16, 32]),
    deviceName: overrides.deviceName || randomDeviceName(),
    macAddr: overrides.macAddr || randomMacAddress(),
    portScanProtect: overrides.portScanProtect ?? true,
    portWhiteList: overrides.portWhiteList ?? '',
    disableSpoofing: overrides.disableSpoofing || [],
    launchArgs: overrides.launchArgs || [],
    ...overrides,
  };
}

export function getDefaultWindowPreferences(overrides: Partial<WindowPreferences> = {}): WindowPreferences {
  return {
    platform: 'Custom',
    platformUrl: '',
    extraUrls: [],
    username: '',
    password: '',
    faSecretKey: '',
    workbenchMode: 'local',
    stopWhileNetError: true,
    stopWhileIpChange: false,
    stopWhileCountryChange: false,
    abortImage: false,
    abortImageMaxSize: 0,
    abortMedia: false,
    muteAudio: false,
    disableTranslatePopup: true,
    disableNotifications: true,
    credentialsEnableService: false,
    prohibitPaymentsPopup: true,
    prohibitContactInfoPopup: true,
    disableClipboard: false,
    memorySaver: true,
    disableGpu: false,
    enableBackgroundMode: false,
    syncCookies: true,
    syncLocalStorage: false,
    syncIndexedDb: false,
    syncBookmarks: true,
    syncHistory: false,
    syncTabs: false,
    syncExtensions: true,
    syncUserExtensions: false,
    clearCacheFilesBeforeLaunch: false,
    clearCacheWithoutExtensions: true,
    clearCookiesBeforeLaunch: false,
    clearHistoriesBeforeLaunch: false,
    randomFingerprintOnLaunch: false,
    robotUrls: [
      'https://www.wikipedia.org/',
      'https://news.ycombinator.com/',
      'https://github.com/explore',
    ],
    robotStayTimeRange: [3, 8],
    robotScrollRange: [300, 1200],
    closeAfterRobotDone: false,
    ...overrides,
  };
}

/**
 * RFC 6238 TOTP code generator for 2FA secret keys (Base32).
 */
export function generateTotpCode(secret: string, windowStepSeconds = 30): {
  code: string;
  remainingSeconds: number;
} {
  const cleaned = secret.replace(/[\s=-]/g, '').toUpperCase();
  if (!cleaned) return {code: '------', remainingSeconds: 0};

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  if (!bytes.length) return {code: '------', remainingSeconds: 0};

  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / windowStepSeconds);
  const remainingSeconds = windowStepSeconds - (epoch % windowStepSeconds);

  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', Buffer.from(bytes)).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const code = String(bin % 1_000_000).padStart(6, '0');
  return {code, remainingSeconds};
}
