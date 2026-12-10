import {
  Badge,
  Button,
  Col,
  Divider,
  Row,
  Segmented,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CopyOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  GlobalOutlined,
  LinkOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import {useEffect, useMemo, useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import type {SafeAny} from '../../../../shared/types/db';

const {Text} = Typography;

const StartWorkbench = () => {
  const [searchParams] = useSearchParams();
  const windowId = searchParams.get('windowId') || searchParams.get('id') || '';
  const serverPort = searchParams.get('serverPort') || '49156';
  const [compact, setCompact] = useState<'standard' | 'compact'>('standard');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SafeAny>(null);
  const [ipCheck, setIpCheck] = useState<SafeAny>(null);
  const [checkingIp, setCheckingIp] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [totp, setTotp] = useState<{code: string; remainingSeconds: number}>({
    code: '------',
    remainingSeconds: 0,
  });
  const [messageApi, contextHolder] = message.useMessage();

  const baseUrl = useMemo(() => `http://127.0.0.1:${serverPort}`, [serverPort]);

  const loadWorkbench = async () => {
    if (!windowId) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`${baseUrl}/window/workbench?windowId=${encodeURIComponent(windowId)}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch {
      // fallback silently
    } finally {
      setLoading(false);
    }
  };

  const runLiveCheck = async () => {
    if (!windowId) return;
    setCheckingIp(true);
    try {
      const res = await fetch(`${baseUrl}/window/check-ip?windowId=${encodeURIComponent(windowId)}`);
      const json = await res.json();
      if (json.success) setIpCheck(json.data);
    } finally {
      setCheckingIp(false);
    }
  };

  useEffect(() => {
    loadWorkbench();
    runLiveCheck();
  }, [windowId, baseUrl]);

  useEffect(() => {
    if (!data?.preferences?.faSecretKey) return;
    const poll = async () => {
      try {
        const res = await fetch(`${baseUrl}/window/totp?windowId=${encodeURIComponent(windowId)}`);
        const json = await res.json();
        if (json.success && json.data) setTotp(json.data);
      } catch {
        // ignore
      }
    };
    poll();
    const t = setInterval(poll, 1000);
    return () => clearInterval(t);
  }, [data?.preferences?.faSecretKey, windowId, baseUrl]);

  const copy = (text: string, label = '已复制') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    messageApi.success(label);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Spin size="large" tip="正在加载工作台…" />
      </div>
    );
  }

  const win = data?.window || {};
  const fp = data?.fingerprint || {};
  const prefs = data?.preferences || {};
  const proxy = data?.proxy || {};
  const exitIp = ipCheck?.ipInfo?.ip || win.ip || proxy.ip || '检测中...';
  const country = ipCheck?.ipInfo?.country || win.ip_country || proxy.ip_country || '-';
  const region = ipCheck?.ipInfo?.state || ipCheck?.ipInfo?.region || proxy.ip_state || '';
  const city = ipCheck?.ipInfo?.city || proxy.ip_city || '';
  const resolvedTz = ipCheck?.ipInfo?.timeZone || ipCheck?.ipInfo?.timezone || fp.timeZone || '-';
  const resolvedOrg = ipCheck?.ipInfo?.org || ipCheck?.ipInfo?.isp || '';

  return (
    <div className="min-h-screen p-6 md:p-10 select-text-mac" style={{background: 'var(--mac-canvas-bg)'}}>
      {contextHolder}
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[22px] font-bold tracking-tight">
                {win.name || 'ChromePower 指纹工作台'}
              </span>
              <Tag color="blue" bordered={false}>#{win.seq || win.id || windowId}</Tag>
              {win.group_name && <Tag bordered={false}>{win.group_name}</Tag>}
            </div>
            <div className="text-[12px] mt-0.5 font-mono-mac" style={{color: 'var(--mac-text-secondary)'}}>
              Profile: {win.profile_id || '-'} · {fp.osPlatform || 'macos'} · Chromium {fp.kernelVersion || '148'}
            </div>
          </div>

          <Space>
            <Segmented
              value={compact}
              onChange={v => setCompact(v as 'standard' | 'compact')}
              options={[
                {label: '标准卡片', value: 'standard'},
                {label: '简洁模式', value: 'compact'},
              ]}
            />
            <Button icon={<ReloadOutlined spin={checkingIp} />} onClick={runLiveCheck}>
              重新检测 IP
            </Button>
          </Space>
        </div>

        <Row gutter={[16, 16]}>
          {/* 出口 IP 与连通性卡片 */}
          <Col xs={24} lg={compact === 'compact' ? 24 : 13}>
            <div className="mac-group-card p-5 h-full">
              <div className="flex items-center justify-between mb-3">
                <Space>
                  <GlobalOutlined style={{color: 'var(--mac-accent)'}} />
                  <span className="text-[15px] font-semibold">代理出口与网络连通性</span>
                </Space>
                <Tag color={win.proxy_id ? 'cyan' : 'default'} bordered={false}>
                  {win.proxy_id ? `${(proxy.proxy_type || 'http').toUpperCase()} 代理` : '本地直连'}
                </Tag>
              </div>

              <div className="flex items-baseline gap-3 mb-3">
                <span className="text-[26px] font-bold font-mono-mac">{exitIp}</span>
                <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(exitIp, 'IP 已复制')} />
              </div>

              <div className="grid grid-cols-2 gap-2 text-[13px] mb-4">
                <div className="col-span-2">
                  <span style={{color: 'var(--mac-text-secondary)'}}>归属地区：</span>
                  <span>{[country, region, city].filter(Boolean).join(' · ') || '-'}</span>
                </div>
                <div>
                  <span style={{color: 'var(--mac-text-secondary)'}}>时区：</span>
                  <span className="font-mono-mac">{resolvedTz}</span>
                </div>
                {ipCheck?.ipInfo?.ll?.length === 2 && (
                  <div>
                    <span style={{color: 'var(--mac-text-secondary)'}}>地理坐标：</span>
                    <span className="font-mono-mac">{ipCheck.ipInfo.ll.join(', ')}</span>
                  </div>
                )}
                {resolvedOrg && (
                  <div>
                    <span style={{color: 'var(--mac-text-secondary)'}}>运营商 / ASN：</span>
                    <span>{resolvedOrg}</span>
                  </div>
                )}
              </div>

              <Divider className="my-3" />

              <div className="flex items-center gap-5 flex-wrap">
                {(ipCheck?.connectivity || []).map((c: SafeAny, idx: number) => {
                  const label = c.name || c.n || `节点 ${idx + 1}`;
                  const ms = c.elapsedTime ?? c.latencyMs;
                  return (
                    <Badge
                      key={label}
                      status={c.status === 'connected' ? 'success' : 'error'}
                      text={`${label}${ms ? ` (${ms}ms)` : ''}`}
                    />
                  );
                })}
                {!ipCheck?.connectivity?.length && (
                  <Text type="secondary" className="text-[12px]">正在检测 GG / DC / X 连通性…</Text>
                )}
              </div>
            </div>
          </Col>

          {/* 平台账号与 2FA 卡片 */}
          <Col xs={24} lg={compact === 'compact' ? 24 : 11}>
            <div className="mac-group-card p-5 h-full">
              <div className="flex items-center justify-between mb-3">
                <Space>
                  <SafetyCertificateOutlined style={{color: '#34C759'}} />
                  <span className="text-[15px] font-semibold">平台账号与 2FA 令牌</span>
                </Space>
                {prefs.platformUrl && (
                  <Button
                    size="small"
                    type="primary"
                    icon={<LinkOutlined />}
                    onClick={() => (window.location.href = prefs.platformUrl)}
                  >
                    前往 {prefs.platform || '平台'}
                  </Button>
                )}
              </div>

              <div className="space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between p-2.5 rounded-lg" style={{background: 'var(--mac-card-muted)'}}>
                  <span style={{color: 'var(--mac-text-secondary)'}}>账号</span>
                  <Space>
                    <span className="font-mono-mac">{prefs.username || '未填写'}</span>
                    {prefs.username && (
                      <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(prefs.username)} />
                    )}
                  </Space>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-lg" style={{background: 'var(--mac-card-muted)'}}>
                  <span style={{color: 'var(--mac-text-secondary)'}}>密码</span>
                  <Space>
                    <span className="font-mono-mac">
                      {prefs.password ? (showPwd ? prefs.password : '••••••••••') : '未填写'}
                    </span>
                    {prefs.password && (
                      <>
                        <Button
                          size="small"
                          type="text"
                          icon={showPwd ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                          onClick={() => setShowPwd(v => !v)}
                        />
                        <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(prefs.password)} />
                      </>
                    )}
                  </Space>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-lg" style={{background: 'var(--mac-card-muted)'}}>
                  <span style={{color: 'var(--mac-text-secondary)'}}>2FA 动态码</span>
                  <Space>
                    <span className="font-mono-mac text-[16px] font-bold tracking-wider">
                      {totp.code}
                    </span>
                    {prefs.faSecretKey && (
                      <>
                        <Tag bordered={false}>{totp.remainingSeconds}s</Tag>
                        <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => copy(totp.code, '2FA 验证码已复制')} />
                      </>
                    )}
                  </Space>
                </div>
              </div>
            </div>
          </Col>
        </Row>

        {compact === 'standard' && (
          <div className="mac-group-card p-5">
            <div className="text-[14px] font-semibold mb-3">当前窗口指纹摘要</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12px]">
              <div><Text type="secondary">Seed：</Text><span className="font-mono-mac">{fp.seed || '-'}</span></div>
              <div><Text type="secondary">分辨率：</Text><span className="font-mono-mac">{fp.openWidth || 1440}×{fp.openHeight || 900}</span></div>
              <div><Text type="secondary">硬件：</Text><span>{fp.hardwareConcurrency || 8}核 / {fp.deviceMemory || 16}GB</span></div>
              <div className="md:col-span-3">
                <Text type="secondary">User-Agent：</Text>
                <span className="font-mono-mac break-all">{fp.ua || '-'}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StartWorkbench;
