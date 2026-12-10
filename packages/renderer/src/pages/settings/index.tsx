import {
  Button,
  Divider,
  Input,
  InputNumber,
  Progress,
  Radio,
  Segmented,
  Space,
  Switch,
  Tag,
  Typography,
  message,
} from 'antd';
import {useEffect, useState} from 'react';
import {CommonBridge, KernelBridge} from '#preload';
import {useTranslation} from 'react-i18next';
import type {KernelInfo, SettingOptions, SyncStorageConfig} from '../../../../shared/types/common';
import type {KernelProgressEvent} from '../../../../preload/src/bridges/kernel';
import {
  CheckCircleFilled,
  CloudDownloadOutlined,
  CopyOutlined,
  DeleteOutlined,
  FolderOpenOutlined,
  ImportOutlined,
  KeyOutlined,
  SyncOutlined,
} from '@ant-design/icons';

const {Text} = Typography;

interface CatalogItem {
  tag: string;
  major: string;
  name: string;
  publishedAt: string;
  assetName: string;
  sizeBytes: number;
  downloadUrl: string;
  installed: boolean;
  notes?: string;
}

const Settings = () => {
  const {i18n} = useTranslation();
  const [settings, setSettings] = useState<SettingOptions | null>(null);
  const [installedKernels, setInstalledKernels] = useState<KernelInfo[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [progress, setProgress] = useState<KernelProgressEvent | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const loadAll = async () => {
    const [s, localKernels] = await Promise.all([
      CommonBridge.getSettings(),
      KernelBridge.listInstalled(),
    ]);
    setSettings(s);
    setInstalledKernels(localKernels || []);
  };

  useEffect(() => {
    loadAll();
    const onProgress = (_: Electron.IpcRendererEvent, data: KernelProgressEvent) => {
      setProgress(data);
      if (data.stage === 'done' || data.stage === 'error') {
        setTimeout(() => setProgress(null), 1800);
        loadAll();
      }
    };
    KernelBridge.onProgress(onProgress);
    return () => {
      KernelBridge.offProgress(onProgress);
    };
  }, []);

  const savePartial = async (patch: Partial<SettingOptions>) => {
    const next = await CommonBridge.saveSettings(patch);
    setSettings(next);
    messageApi.success('设置已保存');
  };

  const fetchOnlineKernels = async () => {
    setLoadingCatalog(true);
    try {
      const list = await KernelBridge.fetchCatalog();
      setCatalog(list || []);
      messageApi.success('已同步 GitHub 最新 arm64 内核目录');
    } catch {
      messageApi.error('获取在线内核目录失败，请检查网络连接');
    } finally {
      setLoadingCatalog(false);
    }
  };

  const handleDownloadKernel = async (item: CatalogItem) => {
    setProgress({tag: item.tag, stage: 'downloading', percent: 2, message: '准备下载…'});
    try {
      await KernelBridge.downloadAndInstall(item.tag, item.downloadUrl);
      messageApi.success(`内核 ${item.major} 安装完成`);
      await loadAll();
      await fetchOnlineKernels();
    } catch (err) {
      messageApi.error((err as Error).message || '下载安装失败');
    }
  };

  const handleImportLocalDmg = async () => {
    const filePath = await CommonBridge.choosePath('openFile');
    if (!filePath) return;
    try {
      const info = await KernelBridge.importLocal(filePath);
      messageApi.success(`已导入本地 arm64 内核: ${info.fullVersion}`);
      await loadAll();
    } catch (err) {
      messageApi.error((err as Error).message || '导入失败');
    }
  };

  const updateSyncStorage = (patch: Partial<SyncStorageConfig>) => {
    if (!settings) return;
    setSettings({
      ...settings,
      syncStorage: {
        ...(settings.syncStorage || {provider: 'local'}),
        ...patch,
      },
    });
  };

  return (
    <div className="max-w-4xl space-y-5 pb-10">
      {contextHolder}

      {/* 外观与语言 */}
      <section>
        <div className="mac-section-title">外观与语言</div>
        <div className="mac-group-card overflow-hidden">
          <div className="mac-pref-row">
            <div>
              <div className="text-[13px] font-medium">界面主题风格</div>
              <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                默认自动跟随 macOS 深色 / 浅色外观切换
              </div>
            </div>
            <Segmented
              value={settings?.appearance || 'system'}
              onChange={v => savePartial({appearance: v as SettingOptions['appearance']})}
              options={[
                {label: '跟随系统', value: 'system'},
                {label: '浅色', value: 'light'},
                {label: '深色', value: 'dark'},
              ]}
            />
          </div>
          <div className="mac-pref-row">
            <div className="text-[13px] font-medium">显示语言</div>
            <Segmented
              value={i18n.language?.startsWith('en') ? 'en' : 'zh'}
              onChange={v => i18n.changeLanguage(v as string)}
              options={[
                {label: '简体中文', value: 'zh'},
                {label: 'English', value: 'en'},
              ]}
            />
          </div>
        </div>
      </section>

      {/* Apple Silicon 指纹内核管理中心 */}
      <section>
        <div className="mac-section-title flex items-center justify-between">
          <span>Apple Silicon (arm64) 指纹内核中心</span>
          <Space size={8}>
            <Button size="small" icon={<ImportOutlined />} onClick={handleImportLocalDmg}>
              导入本地 .dmg / .app
            </Button>
            <Button size="small" loading={loadingCatalog} icon={<SyncOutlined />} onClick={fetchOnlineKernels}>
              检查在线版本
            </Button>
          </Space>
        </div>

        <div className="mac-group-card overflow-hidden">
          <div className="mac-pref-row">
            <div>
              <div className="text-[13px] font-medium">全局默认内核模式</div>
              <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                推荐使用原生 arm64 Fingerprint Chromium 以实现底层 C++ 级全指纹隔离
              </div>
            </div>
            <Radio.Group
              value={settings?.kernelMode || 'fingerprint-chromium'}
              onChange={async e => {
                const mode = e.target.value as 'fingerprint-chromium' | 'local-chrome' | 'custom';
                const next = await KernelBridge.setActive({
                  mode,
                  version: settings?.kernelVersion,
                  executablePath: settings?.chromiumBinPath,
                });
                setSettings(next);
                messageApi.success('已切换默认内核模式');
              }}
            >
              <Radio.Button value="fingerprint-chromium">Fingerprint Chromium</Radio.Button>
              <Radio.Button value="local-chrome">本机 Chrome</Radio.Button>
              <Radio.Button value="custom">自定义路径</Radio.Button>
            </Radio.Group>
          </div>

          {settings?.kernelMode === 'custom' && (
            <div className="px-4 py-3 flex gap-2 border-b" style={{borderColor: 'var(--mac-border)'}}>
              <Input
                placeholder="/Applications/Chromium.app/Contents/MacOS/Chromium"
                value={settings?.chromiumBinPath || ''}
                onChange={e =>
                  setSettings(prev => (prev ? {...prev, chromiumBinPath: e.target.value} : prev))
                }
                onBlur={() => savePartial({chromiumBinPath: settings?.chromiumBinPath})}
              />
              <Button
                onClick={async () => {
                  const chosen = await CommonBridge.choosePath('openFile');
                  if (chosen) savePartial({chromiumBinPath: chosen});
                }}
              >
                选择文件
              </Button>
            </div>
          )}

          {progress && (
            <div className="px-4 py-3 border-b" style={{borderColor: 'var(--mac-border)'}}>
              <div className="text-[12px] mb-1">
                {progress.tag}: {progress.message}
              </div>
              <Progress
                percent={progress.percent}
                status={progress.stage === 'error' ? 'exception' : 'active'}
              />
            </div>
          )}

          <div className="divide-y" style={{borderColor: 'var(--mac-border)'}}>
            {installedKernels.map(k => (
              <div key={`${k.source}-${k.version}-${k.executablePath}`} className="mac-pref-row">
                <div className="min-w-0 flex-1 mr-4">
                  <Space size={6}>
                    <span className="font-semibold text-[13px]">{k.fullVersion}</span>
                    <Tag color="blue" bordered={false}>{k.arch}</Tag>
                    <Tag color="green" icon={<CheckCircleFilled />} bordered={false}>
                      已就绪
                    </Tag>
                    {((k.source === 'managed' && settings?.kernelMode === 'fingerprint-chromium' && settings?.kernelVersion === k.version) ||
                      (k.source === 'local' && settings?.kernelMode === 'local-chrome')) && (
                      <Tag color="purple" bordered={false}>当前启用</Tag>
                    )}
                  </Space>
                  <div className="text-[11px] font-mono-mac truncate mt-0.5" style={{color: 'var(--mac-text-secondary)'}}>
                    {k.executablePath}
                  </div>
                </div>
                <Space>
                  {k.source === 'managed' && (
                    <>
                      <Button
                        size="small"
                        onClick={async () => {
                          const next = await KernelBridge.setActive({
                            mode: 'fingerprint-chromium',
                            version: k.version,
                            executablePath: k.executablePath,
                          });
                          setSettings(next);
                          messageApi.success(`已启用 Chromium ${k.version}`);
                        }}
                      >
                        设为默认
                      </Button>
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={async () => {
                          await KernelBridge.deleteKernel(k.version);
                          loadAll();
                        }}
                      />
                    </>
                  )}
                </Space>
              </div>
            ))}

            {catalog
              .filter(c => !c.installed)
              .map(c => (
                <div key={c.tag} className="mac-pref-row">
                  <div className="min-w-0 flex-1 mr-4">
                    <Space size={6}>
                      <span className="font-semibold text-[13px]">{c.name}</span>
                      <Tag bordered={false}>v{c.tag}</Tag>
                      <Tag color="blue" bordered={false}>arm64</Tag>
                    </Space>
                    <div className="text-[11px] mt-0.5" style={{color: 'var(--mac-text-secondary)'}}>
                      {c.notes || `发布于 ${c.publishedAt} · ${(c.sizeBytes / 1024 / 1024).toFixed(1)} MB`}
                    </div>
                  </div>
                  <Button
                    size="small"
                    type="primary"
                    icon={<CloudDownloadOutlined />}
                    disabled={!!progress}
                    onClick={() => handleDownloadKernel(c)}
                  >
                    下载安装
                  </Button>
                </div>
              ))}
          </div>
        </div>
      </section>

      {/* 本地目录与缓存清理 */}
      <section>
        <div className="mac-section-title">存储目录与缓存清理</div>
        <div className="mac-group-card overflow-hidden">
          <div className="mac-pref-row">
            <div className="min-w-0 flex-1 mr-4">
              <div className="text-[13px] font-medium">环境缓存主目录 (User Data Dir)</div>
              <div className="text-[11px] font-mono-mac truncate" style={{color: 'var(--mac-text-secondary)'}}>
                {settings?.profileCachePath || '-'}
              </div>
            </div>
            <Space>
              <Button
                size="small"
                icon={<FolderOpenOutlined />}
                onClick={() => settings?.profileCachePath && CommonBridge.openPath(settings.profileCachePath)}
              >
                在访达显示
              </Button>
              <Button
                size="small"
                onClick={async () => {
                  const chosen = await CommonBridge.choosePath('openDirectory');
                  if (chosen) savePartial({profileCachePath: chosen});
                }}
              >
                更改
              </Button>
            </Space>
          </div>
          <div className="mac-pref-row">
            <div>
              <div className="text-[13px] font-medium">缓存自动清理阈值</div>
              <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                自动清理超过指定天数未开启过的 GPUCache / Code Cache（0 表示关闭自动清理）
              </div>
            </div>
            <Space>
              <InputNumber
                min={0}
                max={365}
                addonAfter="天"
                value={settings?.autoDeleteCacheDays ?? 7}
                onChange={v => savePartial({autoDeleteCacheDays: v ?? 0})}
              />
              <Button
                size="small"
                onClick={async () => {
                  const r = await CommonBridge.cleanupCache(settings?.autoDeleteCacheDays || 7);
                  messageApi.success(`已清理 ${r?.cleanedCount || 0} 个冗余缓存文件`);
                }}
              >
                立即清理
              </Button>
            </Space>
          </div>
        </div>
      </section>

      {/* 系统与本地 API 鉴权 */}
      <section>
        <div className="mac-section-title">进程保活、批量控制与本地 API 鉴权</div>
        <div className="mac-group-card overflow-hidden">
          <div className="mac-pref-row">
            <div>
              <div className="text-[13px] font-medium">启用 API Bearer Token 鉴权</div>
              <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                保护 http://127.0.0.1:49156 本地自动化控制接口不被未授权访问
              </div>
            </div>
            <Switch
              checked={!!settings?.apiAuthEnabled}
              onChange={v => savePartial({apiAuthEnabled: v})}
            />
          </div>
          {settings?.apiAuthEnabled && (
            <div className="mac-pref-row">
              <div className="flex items-center gap-2">
                <KeyOutlined />
                <Text code>{settings.apiToken || 'cp_live_...'}</Text>
              </div>
              <Space>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() => {
                    navigator.clipboard.writeText(settings.apiToken || '');
                    messageApi.success('Token 已复制');
                  }}
                >
                  复制
                </Button>
                <Button
                  size="small"
                  onClick={async () => {
                    const token = await CommonBridge.regenerateApiToken();
                    setSettings(prev => (prev ? {...prev, apiToken: token} : prev));
                    messageApi.success('已重新生成 Token');
                  }}
                >
                  重置
                </Button>
              </Space>
            </div>
          )}
          <div className="mac-pref-row">
            <span className="text-[13px]">批量打开窗口间隔 (ms)</span>
            <InputNumber
              min={0}
              max={10000}
              step={100}
              value={settings?.batchOpenIntervalMs ?? 300}
              onChange={v => savePartial({batchOpenIntervalMs: v ?? 300})}
            />
          </div>
          <div className="mac-pref-row">
            <span className="text-[13px]">后台运行进程守护巡检周期 (分钟，0 为关闭)</span>
            <InputNumber
              min={0}
              max={120}
              value={settings?.processProtectIntervalMin ?? 0}
              onChange={v => savePartial({processProtectIntervalMin: v ?? 0})}
            />
          </div>
        </div>
      </section>

      {/* 云同步配置 (WebDAV & S3) */}
      <section>
        <div className="mac-section-title">云同步后端 (WebDAV & S3 / R2 / OSS)</div>
        <div className="mac-group-card p-4 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold">默认云同步目标</span>
            <Segmented
              value={settings?.syncStorage?.provider || 'local'}
              onChange={v => savePartial({syncStorage: {...(settings?.syncStorage || {provider: 'local'}), provider: v as SyncStorageConfig['provider']}})}
              options={[
                {label: '仅本地快照', value: 'local'},
                {label: 'WebDAV', value: 'webdav'},
                {label: 'S3 / R2 / OSS', value: 's3'},
              ]}
            />
          </div>

          <Divider className="my-2" />

          <div className="text-[13px] font-semibold">WebDAV (坚果云 / Nextcloud / Alist)</div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="WebDAV URL (https://dav.jianguoyun.com/dav/)"
              value={settings?.syncStorage?.webdav?.url || ''}
              onChange={e =>
                updateSyncStorage({
                  webdav: {
                    ...(settings?.syncStorage?.webdav || {url: '', username: '', password: '', basePath: '/ChromePower'}),
                    url: e.target.value,
                  },
                })
              }
            />
            <Input
              placeholder="远程目录 (/ChromePower)"
              value={settings?.syncStorage?.webdav?.basePath || ''}
              onChange={e =>
                updateSyncStorage({
                  webdav: {
                    ...(settings?.syncStorage?.webdav || {url: '', username: '', password: '', basePath: '/ChromePower'}),
                    basePath: e.target.value,
                  },
                })
              }
            />
            <Input
              placeholder="用户名"
              value={settings?.syncStorage?.webdav?.username || ''}
              onChange={e =>
                updateSyncStorage({
                  webdav: {
                    ...(settings?.syncStorage?.webdav || {url: '', username: '', password: '', basePath: '/ChromePower'}),
                    username: e.target.value,
                  },
                })
              }
            />
            <Input.Password
              placeholder="应用密码"
              value={settings?.syncStorage?.webdav?.password || ''}
              onChange={e =>
                updateSyncStorage({
                  webdav: {
                    ...(settings?.syncStorage?.webdav || {url: '', username: '', password: '', basePath: '/ChromePower'}),
                    password: e.target.value,
                  },
                })
              }
            />
          </div>

          <Divider className="my-2" />

          <div className="text-[13px] font-semibold">S3 兼容存储 (AWS S3 / Cloudflare R2 / 阿里云 OSS)</div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              placeholder="Endpoint (https://...)"
              value={settings?.syncStorage?.s3?.endpoint || ''}
              onChange={e =>
                updateSyncStorage({
                  s3: {
                    ...(settings?.syncStorage?.s3 || {endpoint: '', region: 'auto', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'chromepower/'}),
                    endpoint: e.target.value,
                  },
                })
              }
            />
            <Input
              placeholder="Region (auto / us-east-1)"
              value={settings?.syncStorage?.s3?.region || ''}
              onChange={e =>
                updateSyncStorage({
                  s3: {
                    ...(settings?.syncStorage?.s3 || {endpoint: '', region: 'auto', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'chromepower/'}),
                    region: e.target.value,
                  },
                })
              }
            />
            <Input
              placeholder="Bucket 名称"
              value={settings?.syncStorage?.s3?.bucket || ''}
              onChange={e =>
                updateSyncStorage({
                  s3: {
                    ...(settings?.syncStorage?.s3 || {endpoint: '', region: 'auto', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'chromepower/'}),
                    bucket: e.target.value,
                  },
                })
              }
            />
            <Input
              placeholder="AccessKey ID"
              value={settings?.syncStorage?.s3?.accessKeyId || ''}
              onChange={e =>
                updateSyncStorage({
                  s3: {
                    ...(settings?.syncStorage?.s3 || {endpoint: '', region: 'auto', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'chromepower/'}),
                    accessKeyId: e.target.value,
                  },
                })
              }
            />
            <Input.Password
              placeholder="SecretAccessKey"
              value={settings?.syncStorage?.s3?.secretAccessKey || ''}
              onChange={e =>
                updateSyncStorage({
                  s3: {
                    ...(settings?.syncStorage?.s3 || {endpoint: '', region: 'auto', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'chromepower/'}),
                    secretAccessKey: e.target.value,
                  },
                })
              }
            />
            <Input
              placeholder="前缀 (chromepower/)"
              value={settings?.syncStorage?.s3?.prefix || ''}
              onChange={e =>
                updateSyncStorage({
                  s3: {
                    ...(settings?.syncStorage?.s3 || {endpoint: '', region: 'auto', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'chromepower/'}),
                    prefix: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className="flex justify-end">
            <Button
              type="primary"
              onClick={() => settings?.syncStorage && savePartial({syncStorage: settings.syncStorage})}
            >
              保存云同步配置
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Settings;
