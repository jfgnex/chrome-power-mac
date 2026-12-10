import {Button, Card, Input, Space, message, Typography, Row, Col, Table, Badge} from 'antd';
import './index.css';
import {useEffect, useState} from 'react';
import type {DB, SafeAny} from '../../../../../shared/types/db';
import {useNavigate} from 'react-router-dom';
import {MESSAGE_CONFIG} from '/@/constants';
import type {ColumnsType} from 'antd/es/table';
import {ProxyBridge} from '#preload';
import _ from 'lodash';
import {PIN_URL} from '../../../../../shared/constants';

const {Text} = Typography;

interface ProxyImportProps {
  id: number;
  type: string;
  ip?: string;
  host: string;
  port: number;
  username?: string;
  password?: string;
  remark?: string;
  checking?: boolean;
  check_result?: string;
}

const ProxyImport = () => {
  const OFFSET = 560;
  const navigate = useNavigate();
  const [messageApi, contextHolder] = message.useMessage(MESSAGE_CONFIG);
  const [importData, setImportData] = useState<ProxyImportProps[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [tableScrollY, setTableScrollY] = useState(window.innerHeight - OFFSET);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);

  const columns: ColumnsType<ProxyImportProps> = [
    {title: '协议', width: 100, dataIndex: 'type'},
    {title: '主机', width: 160, dataIndex: 'host'},
    {title: '端口', width: 90, dataIndex: 'port'},
    {title: '账号', width: 140, dataIndex: 'username'},
    {title: '密码', width: 140, dataIndex: 'password'},
    {title: '备注', dataIndex: 'remark'},
    {
      title: '连通状态',
      key: 'status',
      width: 200,
      render: (_, recorder) => (
        <Space size={10}>
          {PIN_URL.map((m, index) => (
            <Badge
              key={m.n}
              status={getStatus(recorder, index)}
              text={m.n}
            />
          ))}
        </Space>
      ),
    },
  ];

  function getStatus(recorder: DB.Proxy, index: number) {
    if (recorder.checking) return 'processing';
    try {
      const connectivity =
        (recorder.check_result && JSON.parse(recorder.check_result)?.connectivity) || [];
      if (!connectivity[index]?.status) return 'default';
      return connectivity[index]?.status === 'connected' ? 'success' : 'error';
    } catch {
      return 'default';
    }
  }

  useEffect(() => {
    const handleResize = _.debounce(() => setTableScrollY(window.innerHeight - OFFSET), 200);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const parseProxyLine = (raw: string, index: number): ProxyImportProps | null => {
    let proxy = raw.trim();
    if (!proxy) return null;
    let type = 'http';
    let remark = '';

    const schemeMatch = proxy.match(/^(socks5|https|http|ssh):\/\//i);
    if (schemeMatch) {
      type = schemeMatch[1].toLowerCase();
      proxy = proxy.slice(schemeMatch[0].length);
    }

    const remarkIndex = proxy.indexOf('{');
    if (remarkIndex !== -1 && proxy.endsWith('}')) {
      remark = proxy.slice(remarkIndex + 1, proxy.length - 1);
      proxy = proxy.slice(0, remarkIndex).trim();
    }

    let host = '';
    let port = 0;
    let username = '';
    let password = '';

    if (proxy.includes('@')) {
      const [auth, hp] = proxy.split('@');
      const [u, ...pw] = auth.split(':');
      const [h, po] = hp.split(':');
      host = h;
      port = Number(po);
      username = u;
      password = pw.join(':');
    } else {
      const parts = proxy.split(':');
      if (parts.length < 2) return null;
      host = parts[0];
      port = Number(parts[1]);
      username = parts[2] || '';
      password = parts.slice(3).join(':') || '';
    }

    if (!host || !port || Number.isNaN(port)) return null;
    return {id: index, type, host, port, username, password, remark};
  };

  const transformProxy = (proxy: ProxyImportProps): DB.Proxy => ({
    proxy_method: 'custom',
    proxy_type: proxy.type.toLowerCase(),
    host: proxy.host,
    proxy_port: proxy.port,
    username: proxy.username,
    password: proxy.password,
    proxy:
      `${proxy.host}:${proxy.port}` +
      (proxy.username ? `:${proxy.username}:${proxy.password}` : ''),
    remark: proxy.remark,
    ip_checker: 'ip2location',
  });

  const handleParse = (val: string) => {
    setInputValue(val);
    const parsed = val
      .split('\n')
      .map((line, i) => parseProxyLine(line, i))
      .filter(Boolean) as ProxyImportProps[];
    setImportData(parsed);
  };

  const testAll = async () => {
    setChecking(true);
    for (let i = 0; i < importData.length; i++) {
      setImportData(prev => prev.map(p => (p.id === i ? {...p, checking: true} : p)));
      const result: SafeAny = await ProxyBridge.checkProxy(transformProxy(importData[i]));
      setImportData(prev =>
        prev.map(p =>
          p.id === i ? {...p, checking: false, check_result: JSON.stringify(result)} : p,
        ),
      );
    }
    setChecking(false);
  };

  const handleOk = async () => {
    if (!importData.length) {
      messageApi.warning('请先输入至少一条有效代理');
      return;
    }
    setImporting(true);
    try {
      const createdIds = await ProxyBridge.import(importData.map(transformProxy));
      if (createdIds.length) {
        messageApi.success(`成功导入 ${importData.length} 条代理`);
        navigate('/proxy');
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {contextHolder}
      <Card bordered={false}>
        <Row gutter={18}>
          <Col span={11}>
            <div className="p-4 rounded-xl text-[12px] space-y-1.5 select-text-mac" style={{background: 'var(--mac-card-muted)', border: '1px solid var(--mac-border)'}}>
              <div className="font-semibold text-[13px] mb-2">支持以下格式（每行一条）：</div>
              <div className="font-mono-mac">192.168.1.1:8000{'{备注}'}</div>
              <div className="font-mono-mac">192.168.1.1:8000:user:pass{'{备注}'}</div>
              <div className="font-mono-mac">socks5://192.168.1.1:1080:user:pass</div>
              <div className="font-mono-mac">https://user:pass@proxy.example.com:443</div>
              <div className="font-mono-mac">ssh://root:password@1.2.3.4:22</div>
            </div>
          </Col>
          <Col span={13}>
            <Input.TextArea
              rows={6}
              className="font-mono-mac text-[12px]"
              placeholder="在此粘贴代理列表…"
              value={inputValue}
              onChange={e => handleParse(e.target.value)}
            />
          </Col>
        </Row>

        <div className="flex items-center justify-between my-4">
          <Space>
            <Button loading={checking} onClick={testAll} disabled={!importData.length}>
              批量检测全部
            </Button>
            <Text type="secondary">已解析有效代理: {importData.length} 条</Text>
          </Space>
          <Space>
            <Button onClick={() => navigate(-1)}>取消</Button>
            <Button type="primary" loading={importing} onClick={handleOk}>
              确认导入 ({importData.length})
            </Button>
          </Space>
        </div>

        <Table
          columns={columns}
          rowKey="id"
          pagination={false}
          dataSource={importData}
          scroll={{y: tableScrollY}}
        />
      </Card>
    </div>
  );
};

export default ProxyImport;
