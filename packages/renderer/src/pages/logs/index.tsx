import {Button, Segmented, Select, Space, Typography, message} from 'antd';
import {useEffect, useMemo, useState} from 'react';
import {CommonBridge} from '#preload';
import {ClearOutlined, ReloadOutlined} from '@ant-design/icons';

const {Text} = Typography;

type LogModule = 'Main' | 'Windows' | 'Proxy' | 'Services' | 'Api';

interface LogLine {
  message: string;
  level: string;
}

interface LogFileEntry {
  name: string;
  content: LogLine[];
}

const Logs = () => {
  const [logModule, setLogModule] = useState<LogModule>('Main');
  const [level, setLevel] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [files, setFiles] = useState<LogFileEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();

  const loadLogs = async (mod: LogModule = logModule) => {
    setLoading(true);
    try {
      const res: LogFileEntry[] = await CommonBridge.getLogs(mod);
      setFiles(res || []);
      if (res?.length) {
        setSelectedFile(res[res.length - 1].name);
      } else {
        setSelectedFile('');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs(logModule);
  }, [logModule]);

  const lines = useMemo(() => {
    const target = files.find(f => f.name === selectedFile) || files[files.length - 1];
    if (!target) return [];
    return target.content
      .filter(l => level === 'all' || l.level === level)
      .slice()
      .reverse();
  }, [files, selectedFile, level]);

  return (
    <div className="flex flex-col h-full space-y-3 pb-4">
      {contextHolder}
      <div className="mac-toolbar-strip">
        <Space wrap>
          <Segmented
            value={logModule}
            onChange={v => setLogModule(v as LogModule)}
            options={[
              {label: '主进程 Main', value: 'Main'},
              {label: '浏览器窗口', value: 'Windows'},
              {label: '代理网络', value: 'Proxy'},
              {label: '系统服务', value: 'Services'},
              {label: '本地 API', value: 'Api'},
            ]}
          />
          <Select
            value={level}
            style={{width: 110}}
            onChange={setLevel}
            options={[
              {label: '全部级别', value: 'all'},
              {label: 'INFO', value: 'info'},
              {label: 'WARN', value: 'warn'},
              {label: 'ERROR', value: 'error'},
            ]}
          />
          {files.length > 0 && (
            <Select
              value={selectedFile}
              style={{width: 190}}
              onChange={setSelectedFile}
              options={files.map(f => ({label: f.name, value: f.name}))}
            />
          )}
        </Space>
        <Space>
          <Button icon={<ReloadOutlined spin={loading} />} onClick={() => loadLogs(logModule)}>
            刷新
          </Button>
          <Button
            danger
            icon={<ClearOutlined />}
            onClick={async () => {
              await CommonBridge.clearLogs(logModule);
              setFiles([]);
              messageApi.success(`已清空 ${logModule} 日志`);
            }}
          >
            清空
          </Button>
        </Space>
      </div>

      <div className="mac-group-card flex-1 min-h-0 p-4 overflow-auto select-text-mac font-mono-mac text-[12px] leading-6">
        {lines.length === 0 ? (
          <Text type="secondary">当前模块暂无日志记录</Text>
        ) : (
          lines.map((line, i) => (
            <div
              key={i}
              className={
                line.level === 'error'
                  ? 'text-red-500'
                  : line.level === 'warn'
                    ? 'text-amber-500'
                    : ''
              }
            >
              {line.message}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default Logs;
