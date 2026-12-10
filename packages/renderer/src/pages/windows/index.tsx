import type {MenuProps} from 'antd';
import {
  Badge,
  Button,
  Dropdown,
  Form,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  Tooltip,
  message,
} from 'antd';
import type {ColumnsType} from 'antd/es/table';
import type {MenuInfo} from 'rc-menu/lib/interface';
import {useEffect, useMemo, useState} from 'react';
import _ from 'lodash';
import * as ExcelJS from 'exceljs';
import {
  ChromeOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleFilled,
  ExportOutlined,
  GlobalOutlined,
  MoreOutlined,
  PlusOutlined,
  RestOutlined,
  RobotOutlined,
  RollbackOutlined,
  SaveOutlined,
  SearchOutlined,
  StarFilled,
  StarOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import type {DB, SafeAny} from '../../../../shared/types/db';
import type {FingerprintConfig, WindowPreferences} from '../../../../shared/types/common';
import {CommonBridge, GroupBridge, ProxyBridge, TagBridge, WindowBridge} from '#preload';
import {containsKeyword} from '/@/utils/str';
import {useNavigate} from 'react-router-dom';
import {MESSAGE_CONFIG, WINDOW_STATUS} from '/@/constants';
import {useTranslation} from 'react-i18next';

const {Text} = Typography;

type ViewFilter = 'all' | 'commonly' | 'running' | 'recycle';

const Windows = () => {
  const OFFSET = 250;
  const [viewMode, setViewMode] = useState<ViewFilter>('all');
  const [group, setGroup] = useState<number>(-1);
  const [searchValue, setSearchValue] = useState('');
  const [tableScrollY, setTableScrollY] = useState(window.innerHeight - OFFSET);
  const {t} = useTranslation();
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedRow, setSelectedRow] = useState<DB.Window>();
  const [rawWindowData, setRawWindowData] = useState<DB.Window[]>([]);
  const [recycleData, setRecycleData] = useState<DB.Window[]>([]);
  const [groupOptions, setGroupOptions] = useState<DB.Group[]>([{id: -1, name: '全部分组'}]);
  const [tags, setTags] = useState<DB.Tag[]>([]);
  const [tagMap, setTagMap] = useState(new Map<number, DB.Tag>());
  const [messageApi, contextHolder] = message.useMessage(MESSAGE_CONFIG);

  const [proxySettingVisible, setProxySettingVisible] = useState(false);
  const [proxies, setProxies] = useState<DB.Proxy[]>([]);
  const [selectedProxy, setSelectedProxy] = useState<number>();

  const [batchModalVisible, setBatchModalVisible] = useState(false);
  const [batchCreating, setBatchCreating] = useState(false);
  const [batchForm] = Form.useForm();

  const [cloneModalVisible, setCloneModalVisible] = useState(false);
  const [cloneCount, setCloneCount] = useState(1);

  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const navigate = useNavigate();

  const fetchWindowData = async () => {
    setLoading(true);
    try {
      const [active, recycle] = await Promise.all([
        WindowBridge.getAll(),
        WindowBridge.getRecycleBin(),
      ]);
      setRawWindowData(active || []);
      setRecycleData(recycle || []);
    } catch {
      messageApi.error('获取窗口列表失败');
    } finally {
      setLoading(false);
      setSelectedRowKeys([]);
      setSelectedRow(undefined);
    }
  };

  const fetchTagData = async () => {
    const data = await TagBridge?.getAll();
    setTags(data || []);
    const newTagMap = new Map<number, DB.Tag>();
    data?.forEach((tag: DB.Tag) => newTagMap.set(tag.id!, tag));
    setTagMap(newTagMap);
  };

  const fetchGroupData = async () => {
    const data = (await GroupBridge?.getAll()) || [];
    setGroupOptions([{id: -1, name: '全部分组'}, ...data]);
  };

  const fetchProxies = async () => {
    const list = (await ProxyBridge?.getAll()) || [];
    setProxies(list);
  };

  useEffect(() => {
    fetchTagData();
    fetchProxies();
    fetchGroupData();
    fetchWindowData();
  }, []);

  useEffect(() => {
    const handleWindowClosed = (_: Electron.IpcRendererEvent, id: number) => {
      setRawWindowData(prev => prev.map(w => (w.id === id ? {...w, status: 1} : w)));
    };
    const handleWindowOpened = (_: Electron.IpcRendererEvent, id: number) => {
      if (id) {
        setRawWindowData(prev => prev.map(w => (w.id === id ? {...w, status: 2} : w)));
      }
    };
    WindowBridge.offWindowClosed(handleWindowClosed);
    WindowBridge.offWindowOpened(handleWindowOpened);
    WindowBridge.onWindowClosed(handleWindowClosed);
    WindowBridge.onWindowOpened(handleWindowOpened);
    return () => {
      WindowBridge.offWindowClosed(handleWindowClosed);
      WindowBridge.offWindowOpened(handleWindowOpened);
    };
  }, []);

  useEffect(() => {
    const handleResize = _.debounce(() => setTableScrollY(window.innerHeight - OFFSET), 200);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const windowData = useMemo(() => {
    let list = viewMode === 'recycle' ? [...recycleData] : [...rawWindowData];
    if (viewMode === 'commonly') list = list.filter(w => !!w.is_commonly);
    if (viewMode === 'running') list = list.filter(w => w.status === WINDOW_STATUS.RUNNING);
    if (group > -1) list = list.filter(item => item.group_id === group);

    if (searchValue) {
      const keyword = searchValue.toLowerCase();
      list = list.filter(
        f =>
          containsKeyword(f.group_name, keyword) ||
          containsKeyword(f.name, keyword) ||
          containsKeyword(f.remark, keyword) ||
          containsKeyword(f.id, keyword) ||
          containsKeyword(f.ip, keyword) ||
          containsKeyword(f.profile_id, keyword) ||
          containsKeyword(f.proxy, keyword) ||
          (f.tags &&
            f.tags
              .toString()
              .split(',')
              .some(tag => containsKeyword(tagMap.get(Number(tag))?.name, keyword))),
      );
    }
    return list;
  }, [rawWindowData, recycleData, viewMode, group, searchValue, tagMap]);

  const openWindows = async (id?: number) => {
    const targets = id ? [id] : selectedRowKeys;
    if (!targets.length) {
      messageApi.warning('请先选择至少一个窗口');
      return;
    }
    const settings = await CommonBridge.getSettings().catch(() => null);
    const interval = Number(settings?.batchOpenIntervalMs || 300);

    for (let i = 0; i < targets.length; i++) {
      const res = await WindowBridge.open(targets[i]);
      if (res && res.success === false && res.blockedReason) {
        messageApi.error(`窗口 #${targets[i]}: ${res.blockedReason}`);
      }
      if (i < targets.length - 1 && interval > 0) {
        await new Promise(r => setTimeout(r, interval));
      }
    }
    fetchWindowData();
  };

  const closeWindows = async (id?: number) => {
    const targets = id ? [id] : selectedRowKeys;
    if (!targets.length) {
      messageApi.warning('请先选择至少一个窗口');
      return;
    }
    setLoading(true);
    for (const tid of targets) {
      await WindowBridge.close(tid);
    }
    await fetchWindowData();
  };

  const handleToggleCommonly = async (record: DB.Window) => {
    await WindowBridge.toggleCommonly(record.id!, !record.is_commonly);
    setRawWindowData(prev =>
      prev.map(w => (w.id === record.id ? {...w, is_commonly: record.is_commonly ? 0 : 1} : w)),
    );
  };

  const handleBatchCreateSubmit = async () => {
    const values = await batchForm.validateFields();
    setBatchCreating(true);
    try {
      const fp: Partial<FingerprintConfig> = {
        osPlatform: values.osPlatform || 'macos',
        kernelType: values.kernelType || 'fingerprint-chromium',
      };
      const prefs: Partial<WindowPreferences> = {
        workbenchMode: values.workbenchMode || 'local',
        stopWhileNetError: values.stopWhileNetError ?? true,
      };
      const res = await WindowBridge.batchCreate({
        count: values.count,
        namePrefix: values.namePrefix,
        startIndex: values.startIndex,
        group_id: values.group_id ?? null,
        tags: values.tags,
        proxy_ids: values.proxy_ids,
        remark: values.remark,
        fingerprint: fp,
        preferences: prefs,
      });
      if (res.success) {
        messageApi.success(res.message);
        setBatchModalVisible(false);
        fetchWindowData();
      } else {
        messageApi.error(res.message || '批量创建失败');
      }
    } finally {
      setBatchCreating(false);
    }
  };

  const handleCloneConfirm = async () => {
    if (!selectedRow?.id) return;
    const res = await WindowBridge.clone(selectedRow.id, cloneCount);
    if (res.success) {
      messageApi.success(res.message);
      setCloneModalVisible(false);
      fetchWindowData();
    } else {
      messageApi.error(res.message);
    }
  };

  const exportWindows = async () => {
    try {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Windows');
      worksheet.addRow([
        'ID',
        'Profile ID',
        'Group',
        'Name',
        'Remark',
        'Tags',
        'Proxy',
        'Exit IP',
        'Last Open',
        'Created At',
      ]);
      windowData.forEach(item => {
        worksheet.addRow([
          item.id,
          item.profile_id,
          item.group_name,
          item.name,
          item.remark,
          item.tags
            ? item.tags
                .toString()
                .split(',')
                .map(tag => tagMap.get(Number(tag))?.name)
                .filter(Boolean)
                .join(',')
            : '',
          item.proxy,
          item.ip,
          item.opened_at || '',
          item.created_at || '',
        ]);
      });
      worksheet.columns.forEach(col => (col.width = 20));
      const buffer = await workbook.xlsx.writeBuffer();
      const result = await CommonBridge.saveDialog({
        title: '导出窗口列表',
        defaultPath: 'chromepower-windows.xlsx',
        filters: [{name: 'Excel Files', extensions: ['xlsx']}],
      });
      if (result?.filePath) {
        await CommonBridge.saveFile(result.filePath, buffer);
        messageApi.success('导出成功');
      }
    } catch (error) {
      messageApi.error('导出失败: ' + (error as Error).message);
    }
  };

  const onDeleteModalOk = async () => {
    const ids = selectedRow ? [selectedRow.id!] : selectedRowKeys;
    if (!ids.length) return;
    setLoading(true);
    try {
      if (viewMode === 'recycle') {
        await WindowBridge.batchClear(ids);
        messageApi.success('已彻底删除');
      } else {
        await WindowBridge.batchDelete(ids);
        messageApi.success('已移入回收站');
      }
      setDeleteModalVisible(false);
      await fetchWindowData();
    } catch {
      messageApi.error('操作失败');
      setLoading(false);
    }
  };

  const recorderAction = async (info: MenuInfo, recorder: DB.Window) => {
    switch (info.key) {
      case 'edit':
        navigate(`/window/edit?id=${recorder.id}`);
        break;
      case 'clone':
        setSelectedRow(recorder);
        setCloneCount(1);
        setCloneModalVisible(true);
        break;
      case 'proxy':
        setSelectedRow(recorder);
        setSelectedProxy(recorder.proxy_id ?? undefined);
        setProxySettingVisible(true);
        break;
      case 'snapshot': {
        messageApi.loading({content: '正在打包环境快照…', key: 'snap'});
        try {
          await WindowBridge.createSnapshot(recorder.id!);
          messageApi.success({content: '本地快照创建成功（可在“同步与暖号”查看）', key: 'snap'});
        } catch (err) {
          messageApi.error({content: '快照失败: ' + (err as Error).message, key: 'snap'});
        }
        break;
      }
      case 'robot': {
        messageApi.loading({content: '正在执行 Cookie Robot 自动暖号…', key: 'robot'});
        const res = await WindowBridge.runCookieRobot(recorder.id!, {closeAfterDone: true});
        if (res.success) {
          messageApi.success({content: `暖号完成，采集 ${res.cookieCount} 条 Cookie`, key: 'robot'});
        } else {
          messageApi.error({content: res.message || '暖号失败', key: 'robot'});
        }
        break;
      }
      case 'restore':
        await WindowBridge.restore([recorder.id!]);
        messageApi.success('已恢复窗口');
        fetchWindowData();
        break;
      case 'delete':
        setSelectedRow(recorder);
        setDeleteModalVisible(true);
        break;
    }
  };

  const moreActionDropdownItems: MenuProps['items'] = [
    {key: 'export', label: t('window_export'), icon: <ExportOutlined />},
    {type: 'divider'},
    {key: 'delete', danger: true, label: viewMode === 'recycle' ? '彻底删除所选' : t('window_delete'), icon: <DeleteOutlined />},
  ];

  const columns: ColumnsType<DB.Window> = useMemo(() => {
    return [
      {
        title: '',
        key: 'commonly',
        width: 42,
        fixed: 'left',
        align: 'center',
        render: (_, rec) =>
          viewMode !== 'recycle' ? (
            <span
              className="cursor-pointer text-[14px]"
              onClick={() => handleToggleCommonly(rec)}
            >
              {rec.is_commonly ? (
                <StarFilled style={{color: '#FF9F0A'}} />
              ) : (
                <StarOutlined style={{color: 'var(--mac-text-secondary)'}} />
              )}
            </span>
          ) : (
            <Text type="secondary">#{rec.seq || rec.id}</Text>
          ),
      },
      {
        title: '序号 / 名称',
        width: 210,
        fixed: 'left',
        render: (_, rec) => {
          const prefs: WindowPreferences =
            rec.preferences && typeof rec.preferences === 'string'
              ? JSON.parse(rec.preferences)
              : (rec.preferences as WindowPreferences) || {};
          return (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono-mac text-[11px] opacity-60">#{rec.seq || rec.id}</span>
                <span className="font-semibold truncate">{rec.name || '未命名窗口'}</span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5 text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
                <span className="font-mono-mac">{rec.profile_id}</span>
                {rec.group_name && (
                  <Tag bordered={false} color="geekblue" className="m-0 text-[10px] leading-4 px-1.5">
                    {rec.group_name}
                  </Tag>
                )}
                {prefs.platform && prefs.platform !== 'Custom' && (
                  <Tag bordered={false} className="m-0 text-[10px] leading-4 px-1.5">
                    {prefs.platform}
                  </Tag>
                )}
              </div>
            </div>
          );
        },
      },
      {
        title: '标签 & 备注',
        width: 180,
        render: (_, rec) => (
          <div>
            <div className="flex flex-wrap gap-1">
              {rec.tags &&
                rec.tags
                  .toString()
                  .split(',')
                  .filter(Boolean)
                  .map(tagId => {
                    const tag = tagMap.get(Number(tagId));
                    return tag ? (
                      <Tag key={tagId} color={tag.color} bordered={false} className="m-0 text-[11px]">
                        {tag.name}
                      </Tag>
                    ) : null;
                  })}
            </div>
            {rec.remark && (
              <div className="text-[11px] truncate mt-0.5" style={{color: 'var(--mac-text-secondary)'}}>
                {rec.remark}
              </div>
            )}
          </div>
        ),
      },
      {
        title: '代理与出口 IP',
        width: 240,
        render: (_, rec) => {
          if (!rec.proxy_id) {
            return (
              <Tag bordered={false} className="text-[11px]">
                本地直连
              </Tag>
            );
          }
          return (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Tag color="cyan" bordered={false} className="m-0 uppercase text-[10px]">
                  {rec.proxy_type || 'http'}
                </Tag>
                <span className="font-mono-mac text-[12px] truncate">
                  {rec.proxy ? rec.proxy.split(':').slice(0, 2).join(':') : 'API 提取'}
                </span>
              </div>
              {rec.ip && (
                <div className="text-[11px] mt-0.5 font-mono-mac" style={{color: 'var(--mac-text-secondary)'}}>
                  {rec.ip} {rec.ip_country ? `(${rec.ip_country})` : ''}
                </div>
              )}
            </div>
          );
        },
      },
      {
        title: '内核与平台',
        width: 170,
        render: (_, rec) => {
          let fp: FingerprintConfig = {};
          try {
            fp = rec.fingerprint && typeof rec.fingerprint === 'string' ? JSON.parse(rec.fingerprint) : {};
          } catch {
            // ignore
          }
          return (
            <div className="text-[12px]">
              <div>
                {fp.osPlatform === 'windows' ? 'Windows' : fp.osPlatform === 'linux' ? 'Linux' : 'macOS'}{' '}
                · {fp.browserBrand || 'Chrome'} {fp.kernelVersion || '148'}
              </div>
              <div className="text-[11px] font-mono-mac" style={{color: 'var(--mac-text-secondary)'}}>
                {fp.openWidth || 1440}×{fp.openHeight || 900}
              </div>
            </div>
          );
        },
      },
      {
        title: '最近打开',
        dataIndex: 'opened_at',
        width: 145,
        render: value => {
          if (!value) return <Text type="secondary">从未打开</Text>;
          return <span className="text-[12px]">{new Date(String(value).replace(' ', 'T') + 'Z').toLocaleString()}</span>;
        },
      },
      {
        title: '状态 / 操作',
        key: 'operation',
        fixed: 'right',
        width: 165,
        render: (_, rec) => {
          if (viewMode === 'recycle') {
            return (
              <Space size={6}>
                <Button
                  size="small"
                  type="primary"
                  ghost
                  icon={<RollbackOutlined />}
                  onClick={() => recorderAction({key: 'restore'} as MenuInfo, rec)}
                >
                  恢复
                </Button>
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => recorderAction({key: 'delete'} as MenuInfo, rec)}
                />
              </Space>
            );
          }

          const isRunning = rec.status === WINDOW_STATUS.RUNNING;
          const items: MenuProps['items'] = [
            {key: 'edit', label: '编辑环境与指纹', icon: <EditOutlined />},
            {key: 'clone', label: '克隆窗口', icon: <CopyOutlined />},
            {key: 'proxy', label: '快捷更换代理', icon: <GlobalOutlined />},
            {type: 'divider'},
            {key: 'snapshot', label: '创建本地环境快照', icon: <SaveOutlined />},
            {key: 'robot', label: 'Cookie Robot 自动暖号', icon: <RobotOutlined />},
            {type: 'divider'},
            {key: 'delete', danger: true, label: '移入回收站', icon: <DeleteOutlined />},
          ];

          return (
            <Space size={6}>
              {isRunning ? (
                <Button
                  size="small"
                  danger
                  icon={<CloseOutlined />}
                  onClick={() => closeWindows(rec.id)}
                >
                  <Badge status="processing" /> 关闭
                </Button>
              ) : (
                <Button
                  size="small"
                  type="primary"
                  icon={<ChromeOutlined />}
                  onClick={() => openWindows(rec.id)}
                >
                  打开
                </Button>
              )}
              <Dropdown menu={{items, onClick: info => recorderAction(info, rec)}} trigger={['click']}>
                <Button size="small" icon={<MoreOutlined />} />
              </Dropdown>
            </Space>
          );
        },
      },
    ];
  }, [tagMap, viewMode]);

  const handleProxySettingSave = async () => {
    if (selectedRow) {
      await WindowBridge.update(selectedRow.id!, {
        proxy_id: selectedProxy || null,
      });
      setProxySettingVisible(false);
      messageApi.success('代理绑定已更新');
      fetchWindowData();
    }
  };

  return (
    <div className="flex flex-col h-full">
      {contextHolder}
      <div className="mac-toolbar-strip">
        <Space size={10} wrap>
          <Segmented
            value={viewMode}
            onChange={v => setViewMode(v as ViewFilter)}
            options={[
              {label: `全部 (${rawWindowData.length})`, value: 'all'},
              {label: '常用置顶', value: 'commonly'},
              {
                label: `运行中 (${rawWindowData.filter(w => w.status === 2).length})`,
                value: 'running',
              },
              {
                label: (
                  <span>
                    <RestOutlined className="mr-1" />
                    回收站 ({recycleData.length})
                  </span>
                ),
                value: 'recycle',
              },
            ]}
          />

          <Select
            value={group}
            style={{width: 130}}
            fieldNames={{value: 'id', label: 'name'}}
            onChange={setGroup}
            options={groupOptions}
          />

          <Input
            value={searchValue}
            allowClear
            style={{width: 220}}
            placeholder="搜索名称 / ID / IP / 标签…"
            onChange={e => setSearchValue(e.target.value.trim())}
            prefix={<SearchOutlined />}
          />

          <Tooltip title="刷新">
            <Button icon={<SyncOutlined />} onClick={fetchWindowData} />
          </Tooltip>
        </Space>

        <Space size={8} wrap>
          {viewMode === 'recycle' ? (
            <>
              <Button
                disabled={!selectedRowKeys.length}
                icon={<RollbackOutlined />}
                onClick={async () => {
                  await WindowBridge.restore(selectedRowKeys);
                  messageApi.success('批量恢复成功');
                  fetchWindowData();
                }}
              >
                恢复所选 ({selectedRowKeys.length})
              </Button>
              <Button
                danger
                disabled={!recycleData.length}
                icon={<DeleteOutlined />}
                onClick={() => {
                  Modal.confirm({
                    title: '清空回收站',
                    content: '确定彻底清空回收站内全部窗口记录吗？此操作不可撤销。',
                    okButtonProps: {danger: true},
                    onOk: async () => {
                      await WindowBridge.emptyRecycleBin();
                      messageApi.success('回收站已清空');
                      fetchWindowData();
                    },
                  });
                }}
              >
                清空回收站
              </Button>
            </>
          ) : (
            <>
              <Button
                icon={<PlusOutlined />}
                onClick={() => {
                  batchForm.setFieldsValue({
                    count: 5,
                    namePrefix: '账号',
                    startIndex: 1,
                    osPlatform: 'macos',
                    kernelType: 'fingerprint-chromium',
                    workbenchMode: 'local',
                    stopWhileNetError: true,
                  });
                  setBatchModalVisible(true);
                }}
              >
                批量创建
              </Button>
              <Button
                type="primary"
                icon={<ChromeOutlined />}
                disabled={!selectedRowKeys.length}
                onClick={() => openWindows()}
              >
                打开 ({selectedRowKeys.length})
              </Button>
              <Button
                disabled={!selectedRowKeys.length}
                icon={<CloseOutlined />}
                onClick={() => closeWindows()}
              >
                关闭
              </Button>
              <Dropdown menu={{items: moreActionDropdownItems, onClick: info => {
                if (info.key === 'export') exportWindows();
                if (info.key === 'delete') {
                  if (!selectedRowKeys.length) {
                    messageApi.warning('请先勾选窗口');
                    return;
                  }
                  setSelectedRow(undefined);
                  setDeleteModalVisible(true);
                }
              }}}>
                <Button icon={<MoreOutlined />} />
              </Dropdown>
            </>
          )}
        </Space>
      </div>

      <div className="mac-group-card flex-1 min-h-0 overflow-hidden">
        <Table
          columns={columns}
          rowKey="id"
          loading={loading}
          rowSelection={{selectedRowKeys, onChange: keys => setSelectedRowKeys(keys as number[])}}
          dataSource={windowData}
          scroll={{x: 1120, y: tableScrollY}}
          pagination={{
            defaultPageSize: 20,
            pageSizeOptions: [20, 50, 100, 200],
            showSizeChanger: true,
            showTotal: total => `共 ${total} 个环境`,
          }}
        />
      </div>

      {/* 批量创建窗口 (1 - 1000) */}
      <Modal
        title="批量创建指纹窗口 (支持 1 - 1000 个)"
        open={batchModalVisible}
        onCancel={() => setBatchModalVisible(false)}
        onOk={handleBatchCreateSubmit}
        confirmLoading={batchCreating}
        width={560}
      >
        <Form form={batchForm} layout="vertical" className="pt-2">
          <div className="grid grid-cols-3 gap-3">
            <Form.Item label="创建数量" name="count" rules={[{required: true}]}>
              <InputNumber min={1} max={1000} style={{width: '100%'}} />
            </Form.Item>
            <Form.Item label="名称前缀" name="namePrefix" rules={[{required: true}]}>
              <Input placeholder="如: TikTok" />
            </Form.Item>
            <Form.Item label="起始编号" name="startIndex">
              <InputNumber min={1} style={{width: '100%'}} />
            </Form.Item>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="所属分组" name="group_id">
              <Select
                allowClear
                placeholder="选择分组"
                options={groupOptions.filter(g => g.id !== -1)}
                fieldNames={{label: 'name', value: 'id'}}
              />
            </Form.Item>
            <Form.Item label="标签" name="tags">
              <Select
                mode="multiple"
                allowClear
                placeholder="选择标签"
                options={tags}
                fieldNames={{label: 'name', value: 'id'}}
              />
            </Form.Item>
          </div>
          <Form.Item label="轮询绑定代理（留空为直连，选多个自动轮询分配）" name="proxy_ids">
            <Select
              mode="multiple"
              allowClear
              showSearch
              placeholder="可选择多个代理依次绑定"
              options={proxies.map(p => ({
                label: `${p.proxy_type?.toUpperCase()} · ${p.proxy || p.extract_url} ${p.ip_country ? `(${p.ip_country})` : ''}`,
                value: p.id,
              }))}
            />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item label="伪装操作系统" name="osPlatform">
              <Select
                options={[
                  {label: 'macOS (Apple Silicon)', value: 'macos'},
                  {label: 'Windows 10/11', value: 'windows'},
                  {label: 'Linux x86_64', value: 'linux'},
                ]}
              />
            </Form.Item>
            <Form.Item label="默认浏览器内核" name="kernelType">
              <Select
                options={[
                  {label: 'Fingerprint Chromium (推荐)', value: 'fingerprint-chromium'},
                  {label: '本机 Google Chrome', value: 'local-chrome'},
                ]}
              />
            </Form.Item>
          </div>
          <Form.Item label="统一备注" name="remark">
            <Input placeholder="可选备注说明" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 克隆窗口 */}
      <Modal
        title={`克隆窗口: ${selectedRow?.name || ''}`}
        open={cloneModalVisible}
        onCancel={() => setCloneModalVisible(false)}
        onOk={handleCloneConfirm}
      >
        <p className="text-[13px] mb-3" style={{color: 'var(--mac-text-secondary)'}}>
          将复制分组、代理、偏好设置并自动生成全新独立的指纹种子与缓存目录。
        </p>
        <Space>
          <span>克隆数量：</span>
          <InputNumber min={1} max={100} value={cloneCount} onChange={v => setCloneCount(v || 1)} />
        </Space>
      </Modal>

      {/* 删除确认 */}
      <Modal
        title={
          <Space>
            <ExclamationCircleFilled style={{color: '#faad14'}} />
            <span>{viewMode === 'recycle' ? '彻底删除确认' : '移入回收站'}</span>
          </Space>
        }
        open={deleteModalVisible}
        onOk={onDeleteModalOk}
        onCancel={() => setDeleteModalVisible(false)}
        okButtonProps={{danger: true}}
      >
        <p>
          {viewMode === 'recycle'
            ? '彻底删除后无法恢复，确定继续吗？'
            : '窗口将移入回收站，本地缓存目录与配置保留，可随时恢复。'}
        </p>
      </Modal>

      {/* 快捷代理绑定 */}
      <Modal
        open={proxySettingVisible}
        centered
        title="快捷代理绑定"
        onOk={handleProxySettingSave}
        onCancel={() => setProxySettingVisible(false)}
      >
        <Select
          placeholder="选择代理（清空为本地直连）"
          options={proxies}
          className="w-full"
          value={selectedProxy}
          showSearch
          allowClear
          onChange={v => setSelectedProxy(v)}
          filterOption={(input, opt) =>
            String((opt as SafeAny)?.proxy || '').toLowerCase().includes(input.toLowerCase()) ||
            String((opt as SafeAny)?.ip || '').toLowerCase().includes(input.toLowerCase()) ||
            String((opt as SafeAny)?.remark || '').toLowerCase().includes(input.toLowerCase())
          }
          fieldNames={{label: 'proxy', value: 'id'}}
        />
      </Modal>
    </div>
  );
};

export default Windows;
