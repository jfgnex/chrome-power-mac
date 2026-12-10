import {Button, Divider, Tag, Typography, message} from 'antd';
import {useEffect, useState} from 'react';
import {CommonBridge} from '#preload';
import {CopyOutlined} from '@ant-design/icons';

const {Text} = Typography;

const ApiDocs = () => {
  const [baseUrl, setBaseUrl] = useState<string>('http://127.0.0.1:49156');
  const [authEnabled, setAuthEnabled] = useState(false);
  const [token, setToken] = useState('');
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    Promise.all([CommonBridge.getSettings(), CommonBridge.getApi()]).then(([s, apiInfo]) => {
      setAuthEnabled(!!s?.apiAuthEnabled);
      setToken(s?.apiToken || '');
      if (apiInfo?.url) setBaseUrl(apiInfo.url);
    });
  }, []);

  const curlSample = `curl -X POST ${baseUrl}/profiles/open \\
  -H "Content-Type: application/json" \\${authEnabled ? `\n  -H "Authorization: Bearer ${token}" \\` : ''}
  -d '{"id": 1}'`;

  const puppeteerSample = `import puppeteer from 'puppeteer-core';

const res = await fetch('${baseUrl}/profiles/open', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json'${authEnabled ? `, 'Authorization': 'Bearer ${token}'` : ''} },
  body: JSON.stringify({ id: 1 })
}).then(r => r.json());

const browser = await puppeteer.connect({
  browserWSEndpoint: res.data.webSocketDebuggerUrl,
  defaultViewport: null
});`;

  const endpoints = [
    ['POST', '/profiles/list', '获取全部浏览器窗口列表与运行状态'],
    ['POST', '/profiles/open', '启动指定窗口并返回 webSocketDebuggerUrl 调试地址'],
    ['POST', '/profiles/close', '关闭运行中的指定窗口'],
    ['POST', '/profiles/create', '新建指纹窗口（支持传入完整指纹与代理配置）'],
    ['POST', '/profiles/update', '更新指定窗口配置与指纹参数'],
    ['POST', '/profiles/delete', '移入回收站或删除窗口'],
    ['GET', '/window/workbench?windowId=1', '读取窗口工作台聚合状态与账号配置'],
    ['GET', '/window/totp?windowId=1', '获取窗口实时 2FA 动态码'],
    ['GET', '/proxy/all', '获取全部代理池节点'],
    ['POST', '/proxy/create', '添加新代理节点'],
  ];

  const copy = (str: string) => {
    navigator.clipboard.writeText(str);
    messageApi.success('已复制到剪贴板');
  };

  return (
    <div className="max-w-4xl space-y-4 pb-8 select-text-mac">
      {contextHolder}
      <div className="mac-group-card p-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <div className="text-[16px] font-semibold">ChromePower 本地自动化 REST API</div>
            <div className="text-[12px] mt-0.5" style={{color: 'var(--mac-text-secondary)'}}>
              服务地址：<Text code>{baseUrl}</Text> · 鉴权状态：
              <Tag color={authEnabled ? 'green' : 'default'} bordered={false} className="ml-1">
                {authEnabled ? 'Bearer Token 已开启' : '免密本地回环'}
              </Tag>
            </div>
          </div>
          <Button icon={<CopyOutlined />} onClick={() => copy(baseUrl)}>
            复制 Base URL
          </Button>
        </div>

        <Divider className="my-4" />

        <div className="space-y-2">
          {endpoints.map(([method, path, desc]) => (
            <div
              key={path}
              className="flex items-center justify-between px-3 py-2 rounded-lg text-[12px]"
              style={{background: 'var(--mac-card-muted)'}}
            >
              <div>
                <Tag color={method === 'GET' ? 'blue' : 'purple'} bordered={false}>{method}</Tag>
                <span className="font-mono-mac font-medium">{path}</span>
              </div>
              <span style={{color: 'var(--mac-text-secondary)'}}>{desc}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mac-group-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[14px] font-semibold">cURL 快速启动示例</span>
          <Button size="small" icon={<CopyOutlined />} onClick={() => copy(curlSample)}>
            复制
          </Button>
        </div>
        <pre className="p-3 rounded-xl font-mono-mac text-[12px] overflow-x-auto" style={{background: 'var(--mac-card-muted)'}}>
          {curlSample}
        </pre>

        <div className="flex items-center justify-between">
          <span className="text-[14px] font-semibold">Puppeteer / Playwright 接管已启动指纹窗口</span>
          <Button size="small" icon={<CopyOutlined />} onClick={() => copy(puppeteerSample)}>
            复制
          </Button>
        </div>
        <pre className="p-3 rounded-xl font-mono-mac text-[12px] overflow-x-auto" style={{background: 'var(--mac-card-muted)'}}>
          {puppeteerSample}
        </pre>
      </div>
    </div>
  );
};

export default ApiDocs;
