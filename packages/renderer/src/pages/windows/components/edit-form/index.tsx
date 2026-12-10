import {
  Button,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Radio,
  Row,
  Segmented,
  Select,
  Space,
  Switch,
  Typography,
  message,
} from 'antd';
import AddableSelect from '/@/components/addable-select';
import {useEffect, useState} from 'react';
import type {DB, SafeAny} from '../../../../../../shared/types/db';
import type {FingerprintConfig, WindowPreferences} from '../../../../../../shared/types/common';
import {GroupBridge, TagBridge, ProxyBridge, WindowBridge} from '#preload';
import {TAG_COLORS} from '/@/constants';
import {ReloadOutlined} from '@ant-design/icons';

const {TextArea} = Input;
const {Text} = Typography;

interface WindowEditFormProps {
  loading: boolean;
  formValue: DB.Window;
  fingerprint: FingerprintConfig;
  preferences: WindowPreferences;
  onChangeWindow: (next: DB.Window) => void;
  onChangeFingerprint: (next: FingerprintConfig) => void;
  onChangePreferences: (next: WindowPreferences) => void;
}

const WindowEditForm = ({
  loading,
  formValue,
  fingerprint,
  preferences,
  onChangeWindow,
  onChangeFingerprint,
  onChangePreferences,
}: WindowEditFormProps) => {
  const [section, setSection] = useState<'basic' | 'fingerprint' | 'privacy' | 'sync'>('basic');
  const [groups, setGroups] = useState<DB.Group[]>([]);
  const [tags, setTags] = useState<DB.Tag[]>([]);
  const [proxies, setProxies] = useState<DB.Proxy[]>([]);
  const [totpPreview, setTotpPreview] = useState<{code: string; remainingSeconds: number}>({
    code: '------',
    remainingSeconds: 0,
  });
  const [messageApi, contextHolder] = message.useMessage({duration: 3, top: 80});

  const fetchMeta = async () => {
    const [g, t, p] = await Promise.all([
      GroupBridge.getAll(),
      TagBridge.getAll(),
      ProxyBridge.getAll(),
    ]);
    setGroups(g || []);
    setTags(t || []);
    setProxies(p || []);
  };

  useEffect(() => {
    fetchMeta();
  }, []);

  useEffect(() => {
    if (!preferences.faSecretKey) {
      setTotpPreview({code: '------', remainingSeconds: 0});
      return;
    }
    const load = () => {
      WindowBridge.generateTotp(preferences.faSecretKey!).then(setTotpPreview).catch(() => {});
    };
    load();
    const timer = setInterval(load, 1000);
    return () => clearInterval(timer);
  }, [preferences.faSecretKey]);

  const onAddGroup = async (name: string) => {
    const createdIds = await GroupBridge.create({name});
    if (createdIds.length) {
      await fetchMeta();
      return true;
    }
    return false;
  };

  const onRemoveGroup = async (id: number | undefined | string) => {
    const res = await GroupBridge.delete(Number(id));
    if (res.success) await fetchMeta();
    else messageApi.error(res.message);
  };

  const onAddTag = async (name: string) => {
    const createdIds = await TagBridge.create({
      name,
      color: TAG_COLORS[tags.length % TAG_COLORS.length],
    });
    if (createdIds.length) {
      await fetchMeta();
      return true;
    }
    return false;
  };

  const onRemoveTag = async (id: number | undefined | string) => {
    const res = await TagBridge.delete(Number(id));
    if (res.success) await fetchMeta();
    else messageApi.error(res.message);
  };

  const updateFp = (patch: Partial<FingerprintConfig>) =>
    onChangeFingerprint({...fingerprint, ...patch});

  const updatePref = (patch: Partial<WindowPreferences>) =>
    onChangePreferences({...preferences, ...patch});

  const handleRandomizeField = async (patch?: Partial<FingerprintConfig>) => {
    const rand = await WindowBridge.randomFingerprint({
      osPlatform: patch?.osPlatform || fingerprint.osPlatform || 'macos',
      kernelVersion: patch?.kernelVersion || fingerprint.kernelVersion || '148',
      ostype: patch?.ostype || fingerprint.ostype || 'PC',
    });
    onChangeFingerprint({...fingerprint, ...rand, ...(patch || {})});
  };

  return (
    <div className="space-y-4">
      {contextHolder}
      <Segmented
        block
        value={section}
        onChange={v => setSection(v as SafeAny)}
        options={[
          {label: '基础与账号', value: 'basic'},
          {label: '指纹核心参数', value: 'fingerprint'},
          {label: '代理防泄漏 & 省流', value: 'privacy'},
          {label: '数据同步 & 清理', value: 'sync'},
        ]}
      />

      {section === 'basic' && (
        <Form layout="vertical" disabled={loading}>
          <div className="mac-group-card p-4 mb-4">
            <div className="text-[13px] font-semibold mb-3">环境基础信息</div>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label="窗口名称">
                  <Input
                    value={formValue.name || ''}
                    placeholder="如: 美区亚马逊主号"
                    onChange={e => onChangeWindow({...formValue, name: e.target.value})}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="缓存目录名 (Profile ID)">
                  <Input
                    value={formValue.profile_id || ''}
                    placeholder="留空自动生成唯一 ID"
                    onChange={e => onChangeWindow({...formValue, profile_id: e.target.value})}
                  />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label="分组">
                  <AddableSelect
                    options={groups}
                    value={formValue.group_id ?? undefined}
                    onChange={val => onChangeWindow({...formValue, group_id: (val as number) || null})}
                    onAddItem={onAddGroup}
                    addBtnLabel="新增分组"
                    onRemoveItem={onRemoveGroup}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="标签">
                  <AddableSelect
                    mode="multiple"
                    options={tags}
                    value={(formValue.tags as number[]) || []}
                    onChange={val => onChangeWindow({...formValue, tags: val as number[]})}
                    onAddItem={onAddTag}
                    addBtnLabel="新增标签"
                    onRemoveItem={onRemoveTag}
                  />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item label="备注">
              <TextArea
                rows={2}
                value={formValue.remark || ''}
                onChange={e => onChangeWindow({...formValue, remark: e.target.value})}
              />
            </Form.Item>
          </div>

          <div className="mac-group-card p-4">
            <div className="text-[13px] font-semibold mb-3">平台账号、2FA 与工作台</div>
            <Row gutter={12}>
              <Col span={8}>
                <Form.Item label="所属平台">
                  <Select
                    value={preferences.platform || 'Custom'}
                    onChange={val => updatePref({platform: val})}
                    options={[
                      {label: '自定义 / 通用', value: 'Custom'},
                      {label: 'Amazon', value: 'Amazon'},
                      {label: 'TikTok', value: 'TikTok'},
                      {label: 'X / Twitter', value: 'X'},
                      {label: 'Google', value: 'Google'},
                      {label: 'Facebook', value: 'Facebook'},
                      {label: 'Shopee', value: 'Shopee'},
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col span={16}>
                <Form.Item label="打开后自动跳转平台 URL">
                  <Input
                    value={preferences.platformUrl || ''}
                    placeholder="https://..."
                    onChange={e => updatePref({platformUrl: e.target.value})}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label="账号用户名 / 邮箱">
                  <Input
                    value={preferences.username || ''}
                    onChange={e => updatePref({username: e.target.value})}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="账号密码">
                  <Input.Password
                    value={preferences.password || ''}
                    onChange={e => updatePref({password: e.target.value})}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={12}>
              <Col span={16}>
                <Form.Item label="2FA 密钥 (Base32 Secret)">
                  <Input
                    value={preferences.faSecretKey || ''}
                    placeholder="如 JBSWY3DPEHPK3PXP"
                    onChange={e => updatePref({faSecretKey: e.target.value})}
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="实时 2FA 动态码">
                  <div className="h-[32px] px-3 rounded-lg flex items-center justify-between font-mono-mac" style={{background: 'var(--mac-card-muted)', border: '1px solid var(--mac-border)'}}>
                    <strong>{totpPreview.code}</strong>
                    <span className="text-[11px] opacity-60">{totpPreview.remainingSeconds}s</span>
                  </div>
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label="启动工作台">
                  <Radio.Group
                    value={preferences.workbenchMode || 'local'}
                    onChange={e => updatePref({workbenchMode: e.target.value})}
                  >
                    <Radio.Button value="local">本地工作台</Radio.Button>
                    <Radio.Button value="disabled">不打开</Radio.Button>
                  </Radio.Group>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="额外启动标签页 (每行一个 URL)">
                  <TextArea
                    rows={2}
                    value={(preferences.extraUrls || []).join('\n')}
                    placeholder="https://example.com"
                    onChange={e =>
                      updatePref({
                        extraUrls: e.target.value
                          .split('\n')
                          .map(s => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </Form.Item>
              </Col>
            </Row>
          </div>
        </Form>
      )}

      {section === 'fingerprint' && (
        <Form layout="vertical" disabled={loading}>
          <div className="mac-group-card p-4 mb-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[13px] font-semibold">内核与系统标识</span>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => handleRandomizeField()}>
                整套随机重写
              </Button>
            </div>
            <Row gutter={12}>
              <Col span={8}>
                <Form.Item label="浏览器内核">
                  <Select
                    value={fingerprint.kernelType || 'fingerprint-chromium'}
                    onChange={v => updateFp({kernelType: v})}
                    options={[
                      {label: 'Fingerprint Chromium', value: 'fingerprint-chromium'},
                      {label: '本地 Chrome', value: 'local-chrome'},
                      {label: '自定义路径', value: 'custom'},
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="模拟操作系统">
                  <Select
                    value={fingerprint.osPlatform || 'macos'}
                    onChange={v => handleRandomizeField({osPlatform: v})}
                    options={[
                      {label: 'macOS (Apple Silicon)', value: 'macos'},
                      {label: 'Windows 10/11', value: 'windows'},
                      {label: 'Linux x86_64', value: 'linux'},
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="浏览器品牌 / 版本">
                  <Space.Compact className="w-full">
                    <Select
                      style={{width: '55%'}}
                      value={fingerprint.browserBrand || 'Chrome'}
                      onChange={v => updateFp({browserBrand: v})}
                      options={[
                        {label: 'Chrome', value: 'Chrome'},
                        {label: 'Edge', value: 'Edge'},
                        {label: 'Chromium', value: 'Chromium'},
                      ]}
                    />
                    <Input
                      style={{width: '45%'}}
                      value={fingerprint.kernelVersion || '148'}
                      onChange={e => updateFp({kernelVersion: e.target.value})}
                    />
                  </Space.Compact>
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={12}>
              <Col span={8}>
                <Form.Item label="指纹种子 Seed">
                  <InputNumber
                    className="w-full"
                    value={fingerprint.seed}
                    onChange={v => updateFp({seed: Number(v || 1)})}
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="系统版本号">
                  <Input
                    value={fingerprint.osVersion || '15.2.0'}
                    onChange={e => updateFp({osVersion: e.target.value})}
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="架构 / 位数">
                  <Input
                    value={`${fingerprint.architecture || 'arm'} / ${fingerprint.bitness || '64'}`}
                    onChange={e => {
                      const [a, b] = e.target.value.split('/').map(s => s.trim());
                      updateFp({architecture: a || 'arm', bitness: b || '64'});
                    }}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item label="User-Agent">
              <TextArea
                rows={2}
                value={fingerprint.ua || ''}
                onChange={e => updateFp({ua: e.target.value})}
              />
            </Form.Item>
          </div>

          <div className="mac-group-card p-4 mb-4">
            <div className="text-[13px] font-semibold mb-3">地域、语言、WebRTC 与时区</div>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label="浏览器语言">
                  <Space direction="vertical" className="w-full" size={6}>
                    <Switch
                      checked={fingerprint.isIpCreateLanguage !== false}
                      onChange={v => updateFp({isIpCreateLanguage: v})}
                      checkedChildren="跟随 IP"
                      unCheckedChildren="自定义"
                    />
                    {fingerprint.isIpCreateLanguage === false && (
                      <Input
                        value={fingerprint.languages || 'en-US,en'}
                        onChange={e => updateFp({languages: e.target.value})}
                      />
                    )}
                  </Space>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="时区设置">
                  <Space direction="vertical" className="w-full" size={6}>
                    <Switch
                      checked={fingerprint.isIpCreateTimeZone !== false}
                      onChange={v => updateFp({isIpCreateTimeZone: v})}
                      checkedChildren="跟随 IP"
                      unCheckedChildren="自定义"
                    />
                    {fingerprint.isIpCreateTimeZone === false && (
                      <Input
                        value={fingerprint.timeZone || 'America/Los_Angeles'}
                        onChange={e => updateFp({timeZone: e.target.value})}
                      />
                    )}
                  </Space>
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label="WebRTC 防泄漏模式">
                  <Select
                    value={fingerprint.webRTC ?? 0}
                    onChange={v => updateFp({webRTC: v})}
                    options={[
                      {label: '替换出口 IP (禁用非代理 UDP)', value: 0},
                      {label: '仅禁用非代理 UDP', value: 3},
                      {label: '完全禁用 WebRTC', value: 2},
                      {label: '真实网络 (不拦截)', value: 1},
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="地理位置权限">
                  <Select
                    value={fingerprint.position ?? 0}
                    onChange={v => updateFp({position: v})}
                    options={[
                      {label: '询问 (跟随 IP 坐标)', value: 0},
                      {label: '始终允许 (跟随 IP/指定坐标)', value: 1},
                      {label: '始终禁止', value: 2},
                    ]}
                  />
                </Form.Item>
              </Col>
            </Row>
            {fingerprint.position !== 2 && (
              <Row gutter={12}>
                <Col span={8}>
                  <Form.Item label="跟随 IP 经纬度">
                    <Switch
                      checked={fingerprint.isIpCreatePosition !== false}
                      onChange={v => updateFp({isIpCreatePosition: v})}
                    />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item label="纬度 (Lat)">
                    <InputNumber
                      className="w-full"
                      disabled={fingerprint.isIpCreatePosition !== false}
                      value={fingerprint.lat}
                      onChange={v => updateFp({lat: Number(v || 0)})}
                    />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item label="经度 (Lng)">
                    <InputNumber
                      className="w-full"
                      disabled={fingerprint.isIpCreatePosition !== false}
                      value={fingerprint.lng}
                      onChange={v => updateFp({lng: Number(v || 0)})}
                    />
                  </Form.Item>
                </Col>
              </Row>
            )}
          </div>

          <div className="mac-group-card p-4">
            <div className="text-[13px] font-semibold mb-3">图形硬件、Canvas、Audio 与媒体设备</div>
            <Row gutter={12}>
              <Col span={8}>
                <Form.Item label="屏幕宽 × 高">
                  <Space.Compact className="w-full">
                    <InputNumber
                      value={fingerprint.openWidth || 1440}
                      onChange={v => updateFp({openWidth: Number(v || 1440)})}
                    />
                    <InputNumber
                      value={fingerprint.openHeight || 900}
                      onChange={v => updateFp({openHeight: Number(v || 900)})}
                    />
                  </Space.Compact>
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="Canvas / WebGL / Rects">
                  <Space>
                    <Select
                      size="small"
                      value={fingerprint.canvas ?? 0}
                      onChange={v => updateFp({canvas: v})}
                      options={[{label: 'Canvas 噪声', value: 0}, {label: '真实', value: 1}]}
                    />
                    <Select
                      size="small"
                      value={fingerprint.webGL ?? 0}
                      onChange={v => updateFp({webGL: v})}
                      options={[{label: 'WebGL 噪声', value: 0}, {label: '真实', value: 1}]}
                    />
                  </Space>
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="Audio / 字体">
                  <Space>
                    <Select
                      size="small"
                      value={fingerprint.audioContext ?? 0}
                      onChange={v => updateFp({audioContext: v})}
                      options={[{label: 'Audio 噪声', value: 0}, {label: '真实', value: 1}]}
                    />
                    <Select
                      size="small"
                      value={fingerprint.fontsMode ?? 0}
                      onChange={v => updateFp({fontsMode: v})}
                      options={[{label: '隔离字体', value: 0}, {label: '系统字体', value: 1}]}
                    />
                  </Space>
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={12}>
              <Col span={8}>
                <Form.Item label="WebGL 厂商">
                  <Input
                    value={fingerprint.webGLManufacturer || ''}
                    onChange={e => updateFp({webGLManufacturer: e.target.value})}
                  />
                </Form.Item>
              </Col>
              <Col span={16}>
                <Form.Item label="WebGL 渲染器 (GPU)">
                  <Input
                    value={fingerprint.webGLRender || ''}
                    onChange={e => updateFp({webGLRender: e.target.value})}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={12}>
              <Col span={6}>
                <Form.Item label="CPU 核心数">
                  <Select
                    value={fingerprint.hardwareConcurrency || 8}
                    onChange={v => updateFp({hardwareConcurrency: v})}
                    options={[2, 4, 6, 8, 10, 12, 16].map(n => ({label: `${n} 核`, value: n}))}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="内存 (GB)">
                  <Select
                    value={fingerprint.deviceMemory || 16}
                    onChange={v => updateFp({deviceMemory: v})}
                    options={[4, 8, 16, 32].map(n => ({label: `${n} GB`, value: n}))}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="设备名">
                  <Input
                    value={fingerprint.deviceName || ''}
                    onChange={e => updateFp({deviceName: e.target.value})}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="MAC 地址">
                  <Input
                    value={fingerprint.macAddr || ''}
                    onChange={e => updateFp({macAddr: e.target.value})}
                  />
                </Form.Item>
              </Col>
            </Row>
          </div>
        </Form>
      )}

      {section === 'privacy' && (
        <div className="space-y-4">
          <div className="mac-group-card p-4">
            <div className="text-[13px] font-semibold mb-3">绑定代理</div>
            <Select
              className="w-full"
              placeholder="选择代理节点（留空使用本机直连）"
              allowClear
              showSearch
              value={formValue.proxy_id ?? undefined}
              onChange={v => onChangeWindow({...formValue, proxy_id: v || null})}
              options={proxies.map(p => ({
                label: `#${p.id} [${(p.proxy_type || 'http').toUpperCase()}] ${p.proxy || p.extract_url} ${p.ip ? `· ${p.ip}` : ''} ${p.remark ? `(${p.remark})` : ''}`,
                value: p.id,
              }))}
            />
          </div>

          <div className="mac-group-card overflow-hidden">
            <div className="px-4 pt-3 pb-1 text-[13px] font-semibold">三重防泄漏熔断策略</div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">代理断网时禁止打开</div>
                <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                  启动前校验无法获取出口 IP 时立即阻止启动，防止直连真实 IP
                </div>
              </div>
              <Switch
                checked={!!preferences.stopWhileNetError}
                onChange={v => updatePref({stopWhileNetError: v})}
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">出口 IP 发生变化时禁止打开</div>
                <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                  若本次出口 IP 与上次启动不同则触发熔断保护
                </div>
              </div>
              <Switch
                checked={!!preferences.stopWhileIpChange}
                onChange={v => updatePref({stopWhileIpChange: v})}
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">出口国家/地区变化时禁止打开</div>
                <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                  国家归属地与上次记录不一致时拒绝启动
                </div>
              </div>
              <Switch
                checked={!!preferences.stopWhileCountryChange}
                onChange={v => updatePref({stopWhileCountryChange: v})}
              />
            </div>
          </div>

          <div className="mac-group-card overflow-hidden">
            <div className="px-4 pt-3 pb-1 text-[13px] font-semibold">省流量与浏览器交互控制</div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">禁止加载网页图片</div>
                <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                  由伴侣扩展在请求层拦截图片（遵守全局禁图白名单）
                </div>
              </div>
              <Switch
                checked={!!preferences.abortImage}
                onChange={v => updatePref({abortImage: v})}
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">禁止加载/自动播放音视频</div>
              </div>
              <Switch
                checked={!!preferences.abortMedia}
                onChange={v => updatePref({abortMedia: v})}
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">启动时静音浏览器标签页</div>
              </div>
              <Switch
                checked={!!preferences.muteAudio}
                onChange={v => updatePref({muteAudio: v})}
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">禁用 Google 翻译与桌面通知弹窗</div>
              </div>
              <Switch
                checked={preferences.disableTranslatePopup !== false}
                onChange={v => updatePref({disableTranslatePopup: v, disableNotifications: v})}
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">关闭硬件加速 (--disable-gpu)</div>
              </div>
              <Switch
                checked={!!preferences.disableGpu}
                onChange={v => updatePref({disableGpu: v})}
              />
            </div>
          </div>
        </div>
      )}

      {section === 'sync' && (
        <div className="space-y-4">
          <div className="mac-group-card overflow-hidden">
            <div className="px-4 pt-3 pb-1 text-[13px] font-semibold">环境数据快照同步包含项</div>
            {(
              [
                ['syncCookies', '同步 Cookies'],
                ['syncLocalStorage', '同步 LocalStorage'],
                ['syncIndexedDb', '同步 IndexedDB'],
                ['syncBookmarks', '同步书签 Bookmarks'],
                ['syncHistory', '同步浏览历史 History'],
                ['syncTabs', '同步并在下次启动恢复标签页'],
                ['syncUserExtensions', '同步扩展插件数据'],
              ] as const
            ).map(([key, label]) => (
              <div className="mac-pref-row" key={key}>
                <span className="text-[13px]">{label}</span>
                <Switch
                  checked={!!preferences[key]}
                  onChange={v => updatePref({[key]: v})}
                />
              </div>
            ))}
          </div>

          <div className="mac-group-card overflow-hidden">
            <div className="px-4 pt-3 pb-1 text-[13px] font-semibold">启动前自动清理策略</div>
            <div className="mac-pref-row">
              <span className="text-[13px]">每次启动前清理缓存文件（保留扩展）</span>
              <Switch
                checked={!!preferences.clearCacheFilesBeforeLaunch}
                onChange={v => updatePref({clearCacheFilesBeforeLaunch: v})}
              />
            </div>
            <div className="mac-pref-row">
              <span className="text-[13px]">每次启动前清空 Cookies</span>
              <Switch
                checked={!!preferences.clearCookiesBeforeLaunch}
                onChange={v => updatePref({clearCookiesBeforeLaunch: v})}
              />
            </div>
            <div className="mac-pref-row">
              <span className="text-[13px]">每次启动前清空历史记录</span>
              <Switch
                checked={!!preferences.clearHistoriesBeforeLaunch}
                onChange={v => updatePref({clearHistoriesBeforeLaunch: v})}
              />
            </div>
            <div className="mac-pref-row">
              <span className="text-[13px]">每次打开随机生成新指纹种子</span>
              <Switch
                checked={!!preferences.randomFingerprintOnLaunch}
                onChange={v => updatePref({randomFingerprintOnLaunch: v})}
              />
            </div>
          </div>

          <div className="mac-group-card p-4">
            <div className="text-[13px] font-semibold mb-2">预设 Cookie (JSON 数组)</div>
            <TextArea
              rows={4}
              className="font-mono-mac text-[12px]"
              value={formValue.cookie || ''}
              placeholder='[{"name":"session","value":"...","domain":".example.com","path":"/"}]'
              onChange={e => onChangeWindow({...formValue, cookie: e.target.value})}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default WindowEditForm;
