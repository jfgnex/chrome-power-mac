import type {MenuProps} from 'antd';
import {
  Badge,
  Button,
  Checkbox,
  Divider,
  Dropdown,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import _ from 'lodash';
import {useEffect, useMemo, useState} from 'react';
import type {MenuInfo} from 'rc-menu/lib/interface';
import type {DB, SafeAny} from '../../../../shared/types/db';
import type {SettingOptions, SourceNoProxyRule} from '../../../../shared/types/common';
import {CommonBridge, ProxyBridge} from '#preload';
import {containsKeyword} from '/@/utils/str';
import {
  CloudSyncOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleFilled,
  ExportOutlined,
  GlobalOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import type {ColumnsType} from 'antd/es/table';
import {PIN_URL} from '../../../../shared/constants';
import {MESSAGE_CONFIG} from '/@/constants';
import {useNavigate} from 'react-router-dom';
import * as ExcelJS from 'exceljs';

const Proxy = () => {
  const OFFSET = 250;
  const [tab, setTab] = useState<'pool' | 'rules'>('pool');
  const [searchValue, setSearchValue] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [tableScrollY, setTableScrollY] = useState(window.innerHeight - OFFSET);
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedRow, setSelectedRow] = useState<DB.Proxy>();
  const [rawProxies, setRawProxies] = useState<DB.Proxy[]>([]);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [messageApi, contextHolder] = message.useMessage(MESSAGE_CONFIG);
  const [form] = Form.useForm();
  const [modalChecking, setModalChecking] = useState(false);
  const [modalCheckResult, setModalCheckResult] = useState('');
  const [extractTesting, setExtractTesting] = useState(false);
  const [settings, setSettings] = useState<SettingOptions | null>(null);
  const [newRuleHost, setNewRuleHost] = useState('');
  const [newRuleTypes, setNewRuleTypes] = useState<SourceNoProxyRule['resourceTypes']>([
    'image',
    'font',
    'stylesheet',
  ]);
  const [whitelistText, setWhitelistText] = useState('');
  const navigate = useNavigate();

  const fetchProxyData = async () => {
    setLoading(true);
    try {
      const data = await ProxyBridge.getAll();
      setRawProxies(data || []);
    } finally {
      setLoading(false);
    }
  };

  const fetchSettings = async () => {
    const s = await CommonBridge.getSettings();
    setSettings(s);
    setWhitelistText((s.abortImageWhitelist || []).join('\n'));
  };

  useEffect(() => {
    fetchProxyData();
    fetchSettings();
  }, []);

  useEffect(() => {
    const handleResize = _.debounce(() => setTableScrollY(window.innerHeight - OFFSET), 200);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const proxyData = useMemo(() => {
    let list = [...rawProxies];
    if (typeFilter === 'extract') {
      list = list.filter(p => p.proxy_method === 'extract');
    } else if (typeFilter !== 'all') {
      list = list.filter(p => (p.proxy_type || '').toLowerCase() === typeFilter);
    }
    if (searchValue) {
      const kw = searchValue.toLowerCase();
      list = list.filter(
        f =>
          containsKeyword(f.ip_country, kw) ||
          containsKeyword(f.proxy, kw) ||
          containsKeyword(f.ip, kw) ||
          containsKeyword(f.remark, kw) ||
          containsKeyword(f.extract_url, kw) ||
          containsKeyword(f.proxy_type, kw),
      );
    }
    return list;
  }, [rawProxies, typeFilter, searchValue]);

  function getConnectivityItem(check_result: string | undefined, index: number) {
    try {
      const connectivity = (check_result && JSON.parse(check_result)?.connectivity) || [];
      return connectivity[index] as
        | {name: string; status: string; elapsedTime?: number; reason?: string}
        | undefined;
    } catch {
      return undefined;
    }
  }

  function getStatus(checking: boolean, check_result: string | undefined, index: number) {
    if (checking) return 'processing';
    const item = getConnectivityItem(check_result, index);
    if (!item?.status) return 'default';
    return item.status === 'connected' ? 'success' : 'error';
  }

  const toggleCheckingStatus = (checking: boolean, id?: number, testResult?: SafeAny) => {
    setRawProxies(prev =>
      prev.map(m =>
        m.id === id
          ? {
              ...m,
              checking,
              check_result: testResult ? JSON.stringify(testResult) : m.check_result,
              ip: testResult?.ipInfo?.ip || m.ip,
              ip_country: testResult?.ipInfo?.country || m.ip_country,
            }
          : m,
      ),
    );
  };

  const checkProxy = async (id?: number) => {
    const targets = id ? [id] : selectedRowKeys;
    if (!targets.length) {
      messageApi.warning('请先选择代理节点');
      return;
    }
    const CONCURRENCY = 5;
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const key = targets[cursor++];
        toggleCheckingStatus(true, key);
        try {
          const testResult = await ProxyBridge.checkProxy(key);
          toggleCheckingStatus(false, key, testResult);
        } catch {
          toggleCheckingStatus(false, key);
        }
      }
    };
    await Promise.all(
      Array.from({length: Math.min(CONCURRENCY, targets.length)}, () => worker()),
    );
    fetchProxyData();
  };

  const openModal = (rec?: DB.Proxy) => {
    setSelectedRow(rec);
    setModalCheckResult('');
    setModalChecking(false);
    form.resetFields();
    if (rec) {
      const [h, po, u, pw] = (rec.proxy || '').split(':');
      form.setFieldsValue({
        proxy_method: rec.proxy_method || 'custom',
        proxy_type: (rec.proxy_type || 'http').toLowerCase(),
        ip_checker: rec.ip_checker || 'ip2location',
        host: rec.host || h || '',
        port: rec.proxy_port || (po ? Number(po) : undefined),
        username: rec.username || u || '',
        password: rec.password || pw || '',
        enable_socks5_udp: !!rec.enable_socks5_udp,
        refresh_url: rec.refresh_url || '',
        extract_url: rec.extract_url || '',
        extract_mode: rec.extract_mode || 'every_open',
        duplicate_check: !!rec.duplicate_check,
        duplicate_max_retries: rec.duplicate_max_retries || 3,
        remark: rec.remark || '',
      });
    } else {
      form.setFieldsValue({
        proxy_method: 'custom',
        proxy_type: 'socks5',
        ip_checker: 'ip2location',
        enable_socks5_udp: false,
        extract_mode: 'every_open',
        duplicate_check: false,
        duplicate_max_retries: 3,
      });
    }
    setEditModalVisible(true);
  };

  const onSaveModal = async () => {
    const values = await form.validateFields();
    const proxyStr =
      values.proxy_method === 'custom' && values.host && values.port
        ? `${values.host}:${values.port}${values.username ? `:${values.username}:${values.password || ''}` : ''}`
        : '';

    const payload: DB.Proxy = {
      proxy_method: values.proxy_method,
      proxy_type: values.proxy_method === 'noproxy' ? 'noproxy' : values.proxy_type,
      ip_checker: values.ip_checker,
      host: values.host,
      proxy_port: values.port ? Number(values.port) : undefined,
      username: values.username,
      password: values.password,
      proxy: proxyStr,
      enable_socks5_udp: values.enable_socks5_udp ? 1 : 0,
      refresh_url: values.refresh_url,
      extract_url: values.extract_url,
      extract_mode: values.extract_mode,
      duplicate_check: values.duplicate_check ? 1 : 0,
      duplicate_max_retries: values.duplicate_max_retries,
      remark: values.remark,
    };

    if (selectedRow?.id) {
      await ProxyBridge.update(selectedRow.id, payload);
      messageApi.success('代理更新成功');
    } else {
      await ProxyBridge.create(payload);
      messageApi.success('代理添加成功');
    }
    setEditModalVisible(false);
    fetchProxyData();
  };

  const onTestExtract = async () => {
    const url = form.getFieldValue('extract_url');
    const pType = form.getFieldValue('proxy_type');
    if (!url) {
      messageApi.warning('请先填写提取 API 链接');
      return;
    }
    setExtractTesting(true);
    try {
      const res = await ProxyBridge.testExtract(url, pType);
      if (res.success && res.data) {
        messageApi.success(
          `提取成功: ${res.data.proxyType.toUpperCase()} ${res.data.host}:${res.data.port}${res.usedBefore ? ' (历史已使用过)' : ''}`,
        );
      } else {
        messageApi.error(res.message || '提取失败');
      }
    } finally {
      setExtractTesting(false);
    }
  };

  const onModalCheck = async () => {
    const values = await form.validateFields();
    setModalChecking(true);
    try {
      const proxyStr =
        values.host && values.port
          ? `${values.host}:${values.port}${values.username ? `:${values.username}:${values.password || ''}` : ''}`
          : '';
      const res = await ProxyBridge.checkProxy({
        proxy_method: values.proxy_method,
        proxy_type: values.proxy_type,
        ip_checker: values.ip_checker,
        host: values.host,
        proxy_port: values.port,
        username: values.username,
        password: values.password,
        proxy: proxyStr,
        extract_url: values.extract_url,
      });
      setModalCheckResult(JSON.stringify(res));
      if (res.ipInfo?.ip) {
        messageApi.success(`出口 IP: ${res.ipInfo.ip} (${res.ipInfo.country || '-'})`);
      }
    } finally {
      setModalChecking(false);
    }
  };

  const exportProxy = async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Proxy');
    worksheet.addRow(['ID', 'Method', 'Type', 'Proxy', 'Extract URL', 'IP', 'Country', 'Remark']);
    proxyData.forEach(item => {
      worksheet.addRow([
        item.id,
        item.proxy_method || 'custom',
        item.proxy_type,
        item.proxy,
        item.extract_url || '',
        item.ip || '',
        item.ip_country || '',
        item.remark || '',
      ]);
    });
    const buffer = await workbook.xlsx.writeBuffer();
    const result = await CommonBridge.saveDialog({
      title: '导出代理列表',
      defaultPath: 'chromepower-proxies.xlsx',
      filters: [{name: 'Excel', extensions: ['xlsx']}],
    });
    if (result?.filePath) {
      await CommonBridge.saveFile(result.filePath, buffer);
      messageApi.success('导出成功');
    }
  };

  const columns: ColumnsType<DB.Proxy> = [
    {
      title: 'ID',
      width: 60,
      dataIndex: 'id',
      fixed: 'left',
    },
    {
      title: '协议 / 来源',
      width: 140,
      render: (_, rec) => (
        <Space size={4}>
          <Tag color="blue" bordered={false} className="uppercase m-0">
            {rec.proxy_type || 'http'}
          </Tag>
          {rec.proxy_method === 'extract' && (
            <Tag color="purple" bordered={false} className="m-0">
              API提取
            </Tag>
          )}
          {!!rec.enable_socks5_udp && (
            <Tag color="cyan" bordered={false} className="m-0">
              UDP
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: '主机 / 提取地址',
      width: 220,
      render: (_, rec) => {
        const display =
          rec.proxy_method === 'extract'
            ? rec.extract_url || rec.proxy
            : rec.proxy
              ? rec.proxy.split(':').slice(0, 2).join(':')
              : '-';
        return <span className="font-mono-mac text-[12px] truncate block max-w-[200px]">{display}</span>;
      },
    },
    {
      title: '连通性检测',
      width: 185,
      render: (_, rec) => (
        <Space size={10}>
          {PIN_URL.map((m, idx) => {
            const item = getConnectivityItem(rec.check_result, idx);
            const tip = rec.checking
              ? `${m.name}: 检测中...`
              : item?.status === 'connected'
                ? `${m.name}: 连通 (${item.elapsedTime ?? '-'}ms)`
                : item?.status === 'failed'
                  ? `${m.name}: 失败 - ${item.reason || '连接异常'} (${item.elapsedTime ?? '-'}ms)`
                  : `${m.name}: 未检测`;
            return (
              <Tooltip key={m.n} title={tip}>
                <Badge
                  status={getStatus(!!rec.checking, rec.check_result, idx)}
                  text={m.n}
                />
              </Tooltip>
            );
          })}
        </Space>
      ),
    },
    {
      title: '出口 IP & 归属地',
      width: 190,
      render: (_, rec) => {
        let parsed: SafeAny = {};
        try {
          parsed = rec.check_result ? JSON.parse(rec.check_result) : {};
        } catch {
          // ignore
        }
        const ip = rec.ip || parsed?.ipInfo?.ip;
        const country = rec.ip_country || parsed?.ipInfo?.country;
        const city = rec.ip_city || parsed?.ipInfo?.city;
        return ip ? (
          <div>
            <div className="font-mono-mac text-[12px] flex items-center gap-1.5">
              <span>{ip}</span>
              {parsed?.usedBefore && (
                <Tag color="warning" bordered={false} className="m-0 text-[10px]">
                  历史复用
                </Tag>
              )}
            </div>
            {(country || city) && (
              <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                {[country, city].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        ) : (
          <span style={{color: 'var(--mac-text-secondary)'}}>未检测</span>
        );
      },
    },
    {
      title: '绑定数 / 备注',
      width: 170,
      render: (_, rec) => (
        <div>
          <div className="text-[12px]">关联窗口: {rec.usageCount || 0}</div>
          {rec.remark && (
            <div className="text-[11px] truncate" style={{color: 'var(--mac-text-secondary)'}}>
              {rec.remark}
            </div>
          )}
        </div>
      ),
    },
    {
      title: '操作',
      fixed: 'right',
      width: 130,
      render: (_, rec) => {
        const items: MenuProps['items'] = [
          {key: 'update', label: '编辑节点', icon: <EditOutlined />},
          ...(rec.refresh_url
            ? [{key: 'refresh', label: '触发 IP 刷新链接', icon: <ReloadOutlined />}]
            : []),
          {type: 'divider'},
          {key: 'delete', danger: true, label: '删除', icon: <DeleteOutlined />},
        ];
        return (
          <Space size={6}>
            <Tooltip title="检测代理连通性与出口 IP">
              <Button
                size="small"
                icon={<WifiOutlined className={rec.checking ? 'animate-pulse text-blue-500' : ''} />}
                onClick={() => checkProxy(rec.id)}
              />
            </Tooltip>
            <Dropdown
              menu={{
                items,
                onClick: async (info: MenuInfo) => {
                  if (info.key === 'update') openModal(rec);
                  if (info.key === 'refresh' && rec.refresh_url) {
                    const r = await ProxyBridge.refreshUrl(rec.refresh_url);
                    messageApi[r.success ? 'success' : 'error'](r.message || '刷新触发完成');
                  }
                  if (info.key === 'delete') {
                    setSelectedRow(rec);
                    setDeleteModalVisible(true);
                  }
                },
              }}
            >
              <Button size="small" icon={<MoreOutlined />} />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  const updateSettingsPartial = async (patch: Partial<SettingOptions>) => {
    const next = await CommonBridge.saveSettings(patch);
    setSettings(next);
    messageApi.success('全局规则已保存');
  };

  const addCustomRule = async () => {
    if (!newRuleHost.trim() || !settings) return;
    const rule: SourceNoProxyRule = {
      id: `rule-${Date.now()}`,
      host: newRuleHost.trim(),
      resourceTypes: newRuleTypes,
      enabled: true,
    };
    const nextRules = [...(settings.sourceNoProxyRules || []), rule];
    await updateSettingsPartial({sourceNoProxyRules: nextRules});
    setNewRuleHost('');
  };

  const proxyMethodWatch = Form.useWatch('proxy_method', form);
  const proxyTypeWatch = Form.useWatch('proxy_type', form);

  return (
    <div className="flex flex-col h-full">
      {contextHolder}
      <div className="mac-toolbar-strip">
        <Space size={10} wrap>
          <Segmented
            value={tab}
            onChange={v => setTab(v as 'pool' | 'rules')}
            options={[
              {label: '代理池管理', value: 'pool', icon: <GlobalOutlined />},
              {label: '静态直连与省流规则', value: 'rules', icon: <ThunderboltOutlined />},
            ]}
          />
          {tab === 'pool' && (
            <>
              <Select
                value={typeFilter}
                style={{width: 120}}
                onChange={setTypeFilter}
                options={[
                  {label: '全部类型', value: 'all'},
                  {label: 'HTTP', value: 'http'},
                  {label: 'HTTPS', value: 'https'},
                  {label: 'SOCKS5', value: 'socks5'},
                  {label: 'SSH 隧道', value: 'ssh'},
                  {label: 'API 提取', value: 'extract'},
                ]}
              />
              <Input
                value={searchValue}
                allowClear
                style={{width: 210}}
                placeholder="搜索 Host / IP / 国家 / 备注"
                onChange={e => setSearchValue(e.target.value.trim())}
                prefix={<SearchOutlined />}
              />
            </>
          )}
        </Space>

        {tab === 'pool' && (
          <Space size={8}>
            <Button icon={<WifiOutlined />} onClick={() => checkProxy()} disabled={!selectedRowKeys.length}>
              批量检测 ({selectedRowKeys.length})
            </Button>
            <Button icon={<SyncOutlined />} onClick={fetchProxyData} />
            <Button icon={<PlusOutlined />} type="primary" onClick={() => openModal()}>
              添加代理
            </Button>
            <Button icon={<CloudSyncOutlined />} onClick={() => navigate('/proxy/import')}>
              批量导入
            </Button>
            <Dropdown
              menu={{
                items: [
                  {key: 'export', label: '导出 Excel', icon: <ExportOutlined />},
                  {key: 'clearHist', label: '清空已用 IP 历史', icon: <ReloadOutlined />},
                  {type: 'divider'},
                  {key: 'delete', danger: true, label: '删除所选', icon: <DeleteOutlined />},
                ],
                onClick: async info => {
                  if (info.key === 'export') exportProxy();
                  if (info.key === 'clearHist') {
                    await ProxyBridge.clearHistory();
                    messageApi.success('已清空历史 IP 记录');
                  }
                  if (info.key === 'delete') {
                    if (!selectedRowKeys.length) return;
                    setSelectedRow(undefined);
                    setDeleteModalVisible(true);
                  }
                },
              }}
            >
              <Button icon={<MoreOutlined />} />
            </Dropdown>
          </Space>
        )}
      </div>

      {tab === 'pool' ? (
        <div className="mac-group-card flex-1 min-h-0 overflow-hidden">
          <Table
            columns={columns}
            rowKey="id"
            loading={loading}
            rowSelection={{selectedRowKeys, onChange: keys => setSelectedRowKeys(keys as number[])}}
            dataSource={proxyData}
            scroll={{x: 1050, y: tableScrollY}}
            pagination={{defaultPageSize: 20, pageSizeOptions: [20, 50, 100], showSizeChanger: true}}
          />
        </div>
      ) : (
        <div className="space-y-4 max-w-4xl pb-6">
          <div className="mac-group-card overflow-hidden">
            <div className="px-4 pt-3 pb-1 text-[13px] font-semibold">默认系统代理兜底模式（未绑定代理窗口）</div>
            <div className="mac-pref-row">
              <span className="text-[13px]">直连模式 / 跟随系统 / 自定义上游代理</span>
              <Radio.Group
                value={settings?.sysProxyMode || 'direct'}
                onChange={e => updateSettingsPartial({sysProxyMode: e.target.value})}
              >
                <Radio.Button value="direct">直连</Radio.Button>
                <Radio.Button value="system">跟随系统</Radio.Button>
                <Radio.Button value="custom">自定义</Radio.Button>
              </Radio.Group>
            </div>
            {settings?.sysProxyMode === 'custom' && (
              <div className="px-4 py-3">
                <Input
                  placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:7890"
                  value={settings.sysProxyUrl || ''}
                  onChange={e => setSettings({...settings, sysProxyUrl: e.target.value})}
                  onBlur={() => updateSettingsPartial({sysProxyUrl: settings.sysProxyUrl})}
                />
              </div>
            )}
          </div>

          <div className="mac-group-card overflow-hidden">
            <div className="px-4 pt-3 pb-1 text-[13px] font-semibold">常用静态资源直连绕过预设（节省代理流量）</div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">Facebook 静态资源直连 (*.fbcdn.net)</div>
                <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                  图片、字体与样式表直连加载，减少住宅代理流量消耗
                </div>
              </div>
              <Switch
                checked={!!settings?.quickBypassPresets?.facebook}
                onChange={v =>
                  updateSettingsPartial({
                    quickBypassPresets: {...settings?.quickBypassPresets!, facebook: v},
                  })
                }
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">X / Twitter 静态资源直连 (abs.twimg.com, pbs.twimg.com)</div>
              </div>
              <Switch
                checked={!!settings?.quickBypassPresets?.twitter}
                onChange={v =>
                  updateSettingsPartial({
                    quickBypassPresets: {...settings?.quickBypassPresets!, twitter: v},
                  })
                }
              />
            </div>
            <div className="mac-pref-row">
              <div>
                <div className="text-[13px] font-medium">Google 公共字体与静态库直连 (fonts.gstatic.com)</div>
              </div>
              <Switch
                checked={!!settings?.quickBypassPresets?.google}
                onChange={v =>
                  updateSettingsPartial({
                    quickBypassPresets: {...settings?.quickBypassPresets!, google: v},
                  })
                }
              />
            </div>
          </div>

          <div className="mac-group-card p-4">
            <div className="text-[13px] font-semibold mb-3">自定义域名直连规则</div>
            <Space className="w-full mb-3" wrap>
              <Input
                style={{width: 260}}
                placeholder="域名或通配符，如 *.cloudfront.net"
                value={newRuleHost}
                onChange={e => setNewRuleHost(e.target.value)}
              />
              <Checkbox.Group
                value={newRuleTypes}
                onChange={vals => setNewRuleTypes(vals as SourceNoProxyRule['resourceTypes'])}
                options={[
                  {label: '图片', value: 'image'},
                  {label: '媒体', value: 'media'},
                  {label: '字体', value: 'font'},
                  {label: '样式', value: 'stylesheet'},
                  {label: '脚本', value: 'script'},
                ]}
              />
              <Button type="primary" onClick={addCustomRule}>
                添加规则
              </Button>
            </Space>

            <div className="space-y-2">
              {(settings?.sourceNoProxyRules || []).map(rule => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between px-3 py-2 rounded-lg"
                  style={{background: 'var(--mac-card-muted)', border: '1px solid var(--mac-border)'}}
                >
                  <div>
                    <span className="font-mono-mac text-[12px] font-medium">{rule.host}</span>
                    <span className="ml-2 text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                      [{rule.resourceTypes.join(', ')}]
                    </span>
                  </div>
                  <Space>
                    <Switch
                      size="small"
                      checked={rule.enabled}
                      onChange={v =>
                        updateSettingsPartial({
                          sourceNoProxyRules: (settings?.sourceNoProxyRules || []).map(r =>
                            r.id === rule.id ? {...r, enabled: v} : r,
                          ),
                        })
                      }
                    />
                    <Button
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() =>
                        updateSettingsPartial({
                          sourceNoProxyRules: (settings?.sourceNoProxyRules || []).filter(
                            r => r.id !== rule.id,
                          ),
                        })
                      }
                    />
                  </Space>
                </div>
              ))}
            </div>
          </div>

          <div className="mac-group-card p-4">
            <div className="text-[13px] font-semibold mb-2">全局禁图域名白名单（开启禁图时仍放行加载）</div>
            <Input.TextArea
              rows={3}
              className="font-mono-mac text-[12px] mb-2"
              placeholder="每行一个域名，如 captcha.com"
              value={whitelistText}
              onChange={e => setWhitelistText(e.target.value)}
            />
            <Button
              onClick={() =>
                updateSettingsPartial({
                  abortImageWhitelist: whitelistText
                    .split('\n')
                    .map(s => s.trim())
                    .filter(Boolean),
                })
              }
            >
              保存白名单
            </Button>
          </div>
        </div>
      )}

      {/* 删除确认 */}
      <Modal
        title={
          <Space>
            <ExclamationCircleFilled style={{color: '#faad14'}} />
            <span>删除代理确认</span>
          </Space>
        }
        open={deleteModalVisible}
        onOk={async () => {
          const ids = selectedRow ? [selectedRow.id!] : selectedRowKeys;
          const res = await ProxyBridge.batchDelete(ids);
          if (!res.success) messageApi.error(res.message);
          else messageApi.success('已删除');
          setDeleteModalVisible(false);
          fetchProxyData();
        }}
        onCancel={() => setDeleteModalVisible(false)}
      >
        <p>确定删除选中的代理节点吗？被窗口绑定的代理需先解除关联。</p>
      </Modal>

      {/* 新建 / 编辑代理弹窗 */}
      <Modal
        title={selectedRow ? '编辑代理节点' : '添加代理节点'}
        open={editModalVisible}
        width={600}
        onCancel={() => setEditModalVisible(false)}
        footer={[
          (modalChecking || modalCheckResult) && (
            <Space key="status" size={10} className="mr-3">
              {PIN_URL.map((m, idx) => (
                <Badge
                  key={m.n}
                  status={getStatus(modalChecking, modalCheckResult, idx)}
                  text={m.n}
                />
              ))}
            </Space>
          ),
          <Button key="test" loading={modalChecking} onClick={onModalCheck}>
            检测代理
          </Button>,
          <Button key="cancel" onClick={() => setEditModalVisible(false)}>
            取消
          </Button>,
          <Button key="save" type="primary" onClick={onSaveModal}>
            保存
          </Button>,
        ]}
      >
        <Form form={form} layout="vertical" className="pt-2">
          <div className="grid grid-cols-3 gap-3">
            <Form.Item label="代理方式" name="proxy_method">
              <Select
                options={[
                  {label: '自定义代理', value: 'custom'},
                  {label: 'API 动态提取', value: 'extract'},
                  {label: '本地直连 (NoProxy)', value: 'noproxy'},
                ]}
              />
            </Form.Item>
            <Form.Item label="代理协议" name="proxy_type">
              <Select
                disabled={proxyMethodWatch === 'noproxy'}
                options={[
                  {label: 'SOCKS5', value: 'socks5'},
                  {label: 'HTTP', value: 'http'},
                  {label: 'HTTPS', value: 'https'},
                  {label: 'SSH 隧道', value: 'ssh'},
                ]}
              />
            </Form.Item>
            <Form.Item label="IP 归属查询通道" name="ip_checker">
              <Select
                options={[
                  {label: 'IP2Location (离线)', value: 'ip2location'},
                  {label: 'GeoIP (离线)', value: 'geoip'},
                  {label: 'ipinfo.io (在线)', value: 'ipinfo'},
                  {label: 'ip-api (在线)', value: 'ip-api'},
                ]}
              />
            </Form.Item>
          </div>

          {proxyMethodWatch === 'extract' ? (
            <>
              <Form.Item
                label="API 提取链接 URL"
                name="extract_url"
                rules={[{required: true, message: '请输入提取链接'}]}
              >
                <Space.Compact className="w-full">
                  <Input placeholder="https://api.example.com/getip?num=1&format=txt" />
                  <Button loading={extractTesting} onClick={onTestExtract}>
                    测试提取
                  </Button>
                </Space.Compact>
              </Form.Item>
              <div className="grid grid-cols-3 gap-3">
                <Form.Item label="提取时机" name="extract_mode">
                  <Select
                    options={[
                      {label: '每次打开重新提取', value: 'every_open'},
                      {label: '仅失败/失效时提取', value: 'on_fail'},
                    ]}
                  />
                </Form.Item>
                <Form.Item label="过滤历史复用 IP" name="duplicate_check" valuePropName="checked">
                  <Switch />
                </Form.Item>
                <Form.Item label="最大重试次数" name="duplicate_max_retries">
                  <InputNumber min={1} max={10} className="w-full" />
                </Form.Item>
              </div>
            </>
          ) : proxyMethodWatch !== 'noproxy' ? (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Form.Item
                  className="col-span-2"
                  label="代理主机 (Host / IP)"
                  name="host"
                  rules={[{required: true, message: '请输入代理主机'}]}
                >
                  <Input placeholder="127.0.0.1 或 proxy.example.com" />
                </Form.Item>
                <Form.Item
                  label="端口"
                  name="port"
                  rules={[{required: true, message: '请输入端口'}]}
                >
                  <InputNumber min={1} max={65535} className="w-full" />
                </Form.Item>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Form.Item label="用户名" name="username">
                  <Input placeholder="可选" />
                </Form.Item>
                <Form.Item label="密码" name="password">
                  <Input.Password placeholder="可选" />
                </Form.Item>
              </div>
              {proxyTypeWatch === 'socks5' && (
                <Form.Item label="启用 SOCKS5 UDP 转发" name="enable_socks5_udp" valuePropName="checked">
                  <Switch />
                </Form.Item>
              )}
              <Form.Item label="动态 IP 刷新链接 (Refresh URL)" name="refresh_url">
                <Input placeholder="可选：支持一键触发切换出口 IP 的 HTTP URL" />
              </Form.Item>
            </>
          ) : null}

          <Divider className="my-2" />
          <Form.Item label="备注" name="remark">
            <Input.TextArea rows={2} placeholder="如：美西静态住宅 IP" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default Proxy;
