import {
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Progress,
  Row,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {SyncBridge, WindowBridge} from '#preload';
import {useEffect, useState} from 'react';
import type {DB, SafeAny} from '../../../../shared/types/db';
import {
  AppstoreOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  DesktopOutlined,
  ReloadOutlined,
  RobotOutlined,
  SaveOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type {MonitorInfo} from '../../../../preload/src/bridges/sync';

const {Text} = Typography;

const Sync = () => {
  const [tab, setTab] = useState<'arrange' | 'snapshots' | 'robot'>('arrange');
  const [openedWindows, setOpenedWindows] = useState<DB.Window[]>([]);
  const [allWindows, setAllWindows] = useState<DB.Window[]>([]);
  const [selectedWindowKeys, setSelectedWindowKeys] = useState<number[]>([]);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [selectedMonitorIndex, setSelectedMonitorIndex] = useState<number>(0);
  const [columnsCount, setColumnsCount] = useState<number>(2);
  const [spacing, setSpacing] = useState<number>(12);
  const [winHeight, setWinHeight] = useState<number>(0);

  const [snapshots, setSnapshots] = useState<SafeAny[]>([]);
  const [snapWindowId, setSnapWindowId] = useState<number>();
  const [restoreTargetId, setRestoreTargetId] = useState<Record<number, number>>({});

  const [robotWindowId, setRobotWindowId] = useState<number>();
  const [robotUrlsText, setRobotUrlsText] = useState(
    'https://www.wikipedia.org/\nhttps://news.ycombinator.com/\nhttps://github.com/explore',
  );
  const [robotRunning, setRobotRunning] = useState(false);
  const [robotProgress, setRobotProgress] = useState<{percent: number; message: string}>({
    percent: 0,
    message: '等待任务启动',
  });

  const [messageApi, contextHolder] = message.useMessage();

  const fetchData = async () => {
    const [opened, all, mons, snaps] = await Promise.all([
      WindowBridge.getOpenedWindows(),
      WindowBridge.getAll(),
      SyncBridge.getMonitors(),
      WindowBridge.listSnapshots(),
    ]);
    setOpenedWindows(opened || []);
    setAllWindows(all || []);
    if (opened?.length) setSelectedWindowKeys(opened.map((w: DB.Window) => w.id!));
    if (mons?.success && mons.monitors?.length) setMonitors(mons.monitors);
    setSnapshots(snaps || []);
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    const onProgress = (_: Electron.IpcRendererEvent, payload: SafeAny) => {
      const pct = payload.total > 0 ? Math.round((payload.step / payload.total) * 100) : 0;
      setRobotProgress({percent: payload.status === 'done' ? 100 : pct, message: payload.message});
      if (payload.status === 'done' || payload.status === 'error') {
        setRobotRunning(false);
      }
    };
    WindowBridge.onRobotProgress(onProgress);
    return () => {
      WindowBridge.offRobotProgress(onProgress);
    };
  }, []);

  const handleArrangeWindows = async () => {
    const chosen = openedWindows.filter(w => selectedWindowKeys.includes(w.id!) && w.pid);
    if (!chosen.length) {
      messageApi.warning('请先打开并勾选至少一个窗口');
      return;
    }
    const res = await SyncBridge.arrangeWindows({
      mainPid: chosen[0].pid!,
      childPids: chosen.slice(1).map(w => w.pid!),
      columns: columnsCount,
      spacing,
      size: {width: 0, height: winHeight},
      monitorIndex: selectedMonitorIndex,
    });
    if (res?.success) messageApi.success('已按 Apple Silicon 原生宫格排列窗口');
    else messageApi.error(res?.error || '排列失败（请确认已授予辅助功能权限）');
  };

  const handleCreateSnapshot = async () => {
    if (!snapWindowId) {
      messageApi.warning('请先选择要打包快照的窗口');
      return;
    }
    messageApi.loading({content: '正在打包快照…', key: 'snap'});
    try {
      await WindowBridge.createSnapshot(snapWindowId);
      messageApi.success({content: '本地环境快照已生成', key: 'snap'});
      fetchData();
    } catch (err) {
      messageApi.error({content: (err as Error).message, key: 'snap'});
    }
  };

  const handleStartRobot = async () => {
    if (!robotWindowId) {
      messageApi.warning('请先选择需要暖号的窗口');
      return;
    }
    const urls = robotUrlsText
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);
    setRobotRunning(true);
    setRobotProgress({percent: 5, message: '正在启动指纹浏览器…'});
    const res = await WindowBridge.runCookieRobot(robotWindowId, {urls, closeAfterDone: true});
    setRobotRunning(false);
    if (res.success) messageApi.success(`Cookie Robot 暖号完成（${res.cookieCount} 条 Cookie）`);
    else messageApi.error(res.message || '暖号中断');
  };

  return (
    <div className="space-y-4 pb-6">
      {contextHolder}
      <div className="mac-toolbar-strip">
        <Segmented
          value={tab}
          onChange={v => setTab(v as SafeAny)}
          options={[
            {label: 'macOS 窗口宫格排列', value: 'arrange', icon: <AppstoreOutlined />},
            {label: '本地快照 & WebDAV/S3 云同步', value: 'snapshots', icon: <CloudUploadOutlined />},
            {label: 'Cookie Robot 自动暖号', value: 'robot', icon: <RobotOutlined />},
          ]}
        />
        <Button icon={<ReloadOutlined />} onClick={fetchData}>
          刷新状态
        </Button>
      </div>

      {tab === 'arrange' && (
        <Row gutter={16}>
          <Col xs={24} lg={16}>
            <Card title={<span><DesktopOutlined className="mr-2" />当前运行中的浏览器窗口</span>}>
              <Table
                rowKey="id"
                dataSource={openedWindows}
                pagination={false}
                rowSelection={{
                  selectedRowKeys: selectedWindowKeys,
                  onChange: keys => setSelectedWindowKeys(keys as number[]),
                }}
                columns={[
                  {title: 'ID', dataIndex: 'id', width: 65},
                  {title: '窗口名称', dataIndex: 'name'},
                  {title: '缓存目录', dataIndex: 'profile_id'},
                  {title: 'PID', dataIndex: 'pid', width: 90},
                  {title: '调试端口', dataIndex: 'port', width: 95},
                ]}
              />
            </Card>
          </Col>
          <Col xs={24} lg={8}>
            <Card title="原生窗口排列控制台">
              <Form layout="vertical">
                <Form.Item label="目标显示器">
                  <Select
                    value={selectedMonitorIndex}
                    onChange={setSelectedMonitorIndex}
                    options={monitors.map(m => ({
                      label: `${m.isPrimary ? '主显示器' : '扩展屏'} (${m.width}×${m.height})`,
                      value: m.index,
                    }))}
                  />
                </Form.Item>
                <Row gutter={10}>
                  <Col span={12}>
                    <Form.Item label="每行列数">
                      <InputNumber min={1} max={8} value={columnsCount} onChange={v => setColumnsCount(v || 2)} className="w-full" />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item label="窗口间距 (px)">
                      <InputNumber min={0} max={48} value={spacing} onChange={v => setSpacing(v ?? 12)} className="w-full" />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item label="固定高度 (0 为自动铺满)">
                  <InputNumber min={0} value={winHeight} onChange={v => setWinHeight(v ?? 0)} className="w-full" />
                </Form.Item>
                <Button type="primary" block onClick={handleArrangeWindows}>
                  一键排列所选窗口
                </Button>
              </Form>
            </Card>
          </Col>
        </Row>
      )}

      {tab === 'snapshots' && (
        <div className="space-y-4">
          <div className="mac-group-card p-4 flex items-center justify-between flex-wrap gap-3">
            <Space>
              <Select
                placeholder="选择窗口创建环境快照"
                style={{width: 260}}
                value={snapWindowId}
                onChange={setSnapWindowId}
                options={allWindows.map(w => ({label: `#${w.id} ${w.name} (${w.profile_id})`, value: w.id}))}
              />
              <Button type="primary" icon={<SaveOutlined />} onClick={handleCreateSnapshot}>
                生成 ZIP 环境快照
              </Button>
            </Space>
            <Text type="secondary" className="text-[12px]">
              支持一键上传至已在「设置」配置的 WebDAV 或 S3 / R2 / OSS 云端存储
            </Text>
          </div>

          <div className="mac-group-card overflow-hidden">
            <Table
              rowKey="id"
              dataSource={snapshots}
              pagination={{pageSize: 10}}
              columns={[
                {title: 'Profile ID', dataIndex: 'profile_id', width: 130},
                {
                  title: '同步类型',
                  dataIndex: 'snapshot_type',
                  width: 100,
                  render: v => <Tag color={v === 'local' ? 'default' : 'blue'}>{String(v).toUpperCase()}</Tag>,
                },
                {title: '包含项', dataIndex: 'includes'},
                {
                  title: '大小',
                  dataIndex: 'size_bytes',
                  width: 95,
                  render: v => `${(Number(v || 0) / 1024 / 1024).toFixed(2)} MB`,
                },
                {title: '创建时间', dataIndex: 'created_at', width: 170},
                {
                  title: '恢复 / 云同步',
                  width: 350,
                  render: (_, rec) => (
                    <Space size={6} wrap>
                      <Select
                        size="small"
                        placeholder="恢复到窗口"
                        style={{width: 125}}
                        value={restoreTargetId[rec.id] ?? rec.window_id}
                        onChange={val => setRestoreTargetId(prev => ({...prev, [rec.id]: val}))}
                        options={allWindows.map(w => ({label: `#${w.id} ${w.name}`, value: w.id}))}
                      />
                      <Button
                        size="small"
                        icon={<UndoOutlined />}
                        onClick={async () => {
                          try {
                            await WindowBridge.restoreSnapshot(rec.id, restoreTargetId[rec.id] ?? rec.window_id);
                            messageApi.success('快照恢复成功');
                          } catch (err) {
                            messageApi.error((err as Error).message);
                          }
                        }}
                      >
                        恢复
                      </Button>
                      <Button
                        size="small"
                        onClick={async () => {
                          try {
                            await WindowBridge.uploadSnapshotWebDAV(rec.id);
                            messageApi.success('已上传至 WebDAV');
                            fetchData();
                          } catch (err) {
                            messageApi.error((err as Error).message);
                          }
                        }}
                      >
                        WebDAV
                      </Button>
                      <Button
                        size="small"
                        onClick={async () => {
                          try {
                            await WindowBridge.uploadSnapshotS3(rec.id);
                            messageApi.success('已上传至 S3 / OSS');
                            fetchData();
                          } catch (err) {
                            messageApi.error((err as Error).message);
                          }
                        }}
                      >
                        S3
                      </Button>
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={async () => {
                          await WindowBridge.deleteSnapshot(rec.id);
                          fetchData();
                        }}
                      />
                    </Space>
                  ),
                },
              ]}
            />
          </div>
        </div>
      )}

      {tab === 'robot' && (
        <div className="mac-group-card p-5 max-w-3xl space-y-4">
          <div className="text-[14px] font-semibold">Cookie Robot 自动化暖号养号</div>
          <Select
            className="w-full"
            placeholder="选择执行暖号任务的窗口"
            value={robotWindowId}
            onChange={setRobotWindowId}
            options={allWindows.map(w => ({label: `#${w.id} ${w.name} (${w.profile_id})`, value: w.id}))}
          />
          <div>
            <div className="text-[12px] mb-1.5" style={{color: 'var(--mac-text-secondary)'}}>
              预热访问网址列表（每行一个 URL，自动模拟滚动与随机停留并保存 Cookie）：
            </div>
            <Input.TextArea
              rows={5}
              className="font-mono-mac text-[12px]"
              value={robotUrlsText}
              onChange={e => setRobotUrlsText(e.target.value)}
            />
          </div>
          <div className="p-3 rounded-xl" style={{background: 'var(--mac-card-muted)', border: '1px solid var(--mac-border)'}}>
            <Progress percent={robotProgress.percent} status={robotRunning ? 'active' : 'normal'} />
            <div className="text-[12px] mt-1" style={{color: 'var(--mac-text-secondary)'}}>
              {robotProgress.message}
            </div>
          </div>
          <Button type="primary" loading={robotRunning} icon={<RobotOutlined />} onClick={handleStartRobot}>
            开始执行 Cookie Robot 暖号
          </Button>
        </div>
      )}
    </div>
  );
};

export default Sync;
