import type {SettingOptions, SourceNoProxyRule, WindowPreferences} from '../../../shared/types/common';

const PRESET_HOSTS = {
  facebook: ['*.fbcdn.net', 'static.xx.fbcdn.net', '*.fbsbx.com'],
  twitter: ['abs.twimg.com', 'pbs.twimg.com', 'ton.twimg.com'],
  google: ['fonts.gstatic.com', 'fonts.googleapis.com', 'www.gstatic.com'],
};

export interface EffectiveTrafficPolicy {
  bypassHosts: string[];
  directRules: SourceNoProxyRule[];
  abortImage: boolean;
  abortImageMaxSizeKb: number;
  abortImageWhitelist: string[];
  abortMedia: boolean;
  muteAudio: boolean;
  disableTranslatePopup: boolean;
  disableNotifications: boolean;
  credentialsEnableService: boolean;
  prohibitPaymentsPopup: boolean;
  prohibitContactInfoPopup: boolean;
  disableClipboard: boolean;
  memorySaver: boolean;
}

export function buildEffectiveTrafficPolicy(
  settings: SettingOptions,
  prefs: WindowPreferences,
): EffectiveTrafficPolicy {
  const bypassHosts = new Set<string>(['localhost', '127.0.0.1', '<local>']);
  const directRules: SourceNoProxyRule[] = [];

  if (settings.quickBypassPresets?.facebook) {
    const hosts = PRESET_HOSTS.facebook;
    hosts.forEach(h => bypassHosts.add(h));
    directRules.push({
      id: 'preset-facebook',
      host: hosts.join(','),
      resourceTypes: ['image', 'font', 'stylesheet'],
      enabled: true,
    });
  }
  if (settings.quickBypassPresets?.twitter) {
    const hosts = PRESET_HOSTS.twitter;
    hosts.forEach(h => bypassHosts.add(h));
    directRules.push({
      id: 'preset-twitter',
      host: hosts.join(','),
      resourceTypes: ['image', 'font', 'stylesheet', 'script'],
      enabled: true,
    });
  }
  if (settings.quickBypassPresets?.google) {
    const hosts = PRESET_HOSTS.google;
    hosts.forEach(h => bypassHosts.add(h));
    directRules.push({
      id: 'preset-google',
      host: hosts.join(','),
      resourceTypes: ['image', 'font', 'stylesheet'],
      enabled: true,
    });
  }

  for (const rule of settings.sourceNoProxyRules || []) {
    if (!rule.enabled || !rule.host) continue;
    directRules.push(rule);
    rule.host
      .split(/[\s,;]+/)
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(h => bypassHosts.add(h));
  }

  return {
    bypassHosts: Array.from(bypassHosts),
    directRules,
    abortImage: !!prefs.abortImage,
    abortImageMaxSizeKb: Number(prefs.abortImageMaxSize || 0),
    abortImageWhitelist: settings.abortImageWhitelist || [],
    abortMedia: !!prefs.abortMedia,
    muteAudio: !!prefs.muteAudio,
    disableTranslatePopup: prefs.disableTranslatePopup ?? true,
    disableNotifications: prefs.disableNotifications ?? true,
    credentialsEnableService: prefs.credentialsEnableService ?? false,
    prohibitPaymentsPopup: prefs.prohibitPaymentsPopup ?? true,
    prohibitContactInfoPopup: prefs.prohibitContactInfoPopup ?? true,
    disableClipboard: !!prefs.disableClipboard,
    memorySaver: !!prefs.memorySaver,
  };
}

export function buildChromiumBypassArg(settings: SettingOptions, prefs: WindowPreferences): string {
  const policy = buildEffectiveTrafficPolicy(settings, prefs);
  return `--proxy-bypass-list=${policy.bypassHosts.join(';')}`;
}
