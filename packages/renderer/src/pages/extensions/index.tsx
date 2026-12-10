import {
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Dropdown,
  Form,
  Input,
  Modal,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd';
import {useEffect, useState} from 'react';
import {
  AppstoreAddOutlined,
  CloudDownloadOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  FolderOpenOutlined,
  MoreOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type {CheckboxProps, UploadProps} from 'antd';
import {CommonBridge, ExtensionBridge, GroupBridge, WindowBridge} from '#preload';
import type {DB} from '../../../../shared/types/db';

const {Text} = Typography;

const Extensions = () => {
  const [loading, setLoading] = useState(false);
  const [extensions, setExtensions] = useState<DB.Extension[]>([]);
  const [messageApi, contextHolder] = message.useMessage({duration: 2.5, top: 80});
  const [uploadVisible, setUploadVisible] = useState(false);
  const [storeModalVisible, setStoreModalVisible] = useState(false);
  const [storeUrl, setStoreUrl] = useState('');
  const [storeName, setStoreName] = useState('');
  const [installingStore, setInstallingStore] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [applyModalVisible, setApplyModalVisible] = useState(false);
  const [selectedExtension, setSelectedExtension] = useState<DB.Extension>();
  const [windows, setWindows] = useState<DB.Window[]>([]);
  const [groups, setGroups] = useState<DB.Group[]>([]);
  const [selectedWindows, setSelectedWindows] = useState<number[]>([]);
  const [selectedGroupApply, setSelectedGroupApply] = useState<number>();
  const [form] = Form.useForm();

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [exts, wins, grps] = await Promise.all([
        ExtensionBridge.getAll(),
        WindowBridge.getAll(),
        GroupBridge.getAll(),
      ]);
      setExtensions(exts || []);
      setWindows(wins || []);
      setGroups(grps || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const uploadProps: UploadProps = {
    name: 'extension',
    showUploadList: false,
    accept: '.zip,.crx',
    customRequest: async ({file, onSuccess, onError}) => {
      try {
        setUploading(true);
        const filePath = CommonBridge.getPathForFile(file as File);
        const res = await ExtensionBridge.uploadPackage(filePath, selectedExtension?.id);
        if (res.success) {
          form.setFieldsValue({
            path: res.path,
            version: res.version,
            icon: res.icon,
            name: form.getFieldValue('name') || res.manifestName || '未命名扩展',
            description: form.getFieldValue('description') || res.description || '',
          });
          onSuccess?.(file);
          messageApi.success('安装包解析成功');
        } else {
          onError?.(new Error(res.error));
          messageApi.error('解析失败: ' + res.error);
        }
      } finally {
        setUploading(false);
      }
    },
  };

  const handleSaveExtension = async (values: Partial<DB.Extension>) => {
    if (!values.path) {
      messageApi.error('请先上传 .zip 或 .crx 扩展包');
      return;
    }
    if (selectedExtension?.id) {
      await ExtensionBridge.updateExtension(selectedExtension.id, values);
      messageApi.success('扩展更新成功');
    } else {
      await ExtensionBridge.createExtension({
        name: values.name || '未命名扩展',
        version: values.version || '1.0.0',
        description: values.description || '',
        path: values.path,
        icon: values.icon || '',
        source_type: 'local',
        enabled: 1,
        apply_mode: 'selected',
      });
      messageApi.success('扩展添加成功');
    }
    setUploadVisible(false);
    form.resetFields();
    fetchAll();
  };

  const handleImportDirectory = async () => {
    const res = await ExtensionBridge.importDirectory();
    if (res.success) {
      messageApi.success(`已导入本地目录扩展: ${res.name}`);
      fetchAll();
    } else if (!res.canceled) {
      messageApi.error(res.error || '导入失败');
    }
  };

  const handleInstallFromStore = async () => {
    if (!storeUrl.trim()) {
      messageApi.warning('请输入 Chrome 应用商店链接或 32 位扩展 ID');
      return;
    }
    setInstallingStore(true);
    try {
      const res = await ExtensionBridge.installFromStore(storeUrl, storeName || undefined);
      if (res.success) {
        messageApi.success('已下载并解压商店扩展');
        setStoreModalVisible(false);
        setStoreUrl('');
        setStoreName('');
        fetchAll();
      } else {
        messageApi.error(res.error || '商店下载失败（请检查网络代理或改用本地 .crx/.zip）');
      }
    } finally {
      setInstallingStore(false);
    }
  };

  const handleCheckAll: CheckboxProps['onChange'] = e => {
    setSelectedWindows(e.target.checked ? windows.map(w => w.id!) : []);
  };

  return (
    <div className="space-y-4 pb-6">
      {contextHolder}
      <div className="mac-toolbar-strip">
        <Space wrap>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setSelectedExtension(undefined);
              form.resetFields();
              setUploadVisible(true);
            }}
          >
            上传 ZIP / CRX 安装包
          </Button>
          <Button icon={<FolderOpenOutlined />} onClick={handleImportDirectory}>
            导入本地已解压目录
          </Button>
          <Button icon={<CloudDownloadOutlined />} onClick={() => setStoreModalVisible(true)}>
            从 Chrome 商店 URL / ID 安装
          </Button>
        </Space>
        <Text type="secondary" className="text-[12px]">
          提示：内置伴侣扩展「ChromePower Helper」默认随每个窗口自动加载
        </Text>
      </div>

      {loading ? (
        <div className="py-12 text-center">
          <Spin />
        </div>
      ) : (
        <Row gutter={[14, 14]}>
          {extensions.map(ext => (
            <Col xs={24} sm={12} md={8} xl={6} key={ext.id}>
              <Card
                className="h-full"
                bodyStyle={{padding: 16}}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    {ext.icon ? (
                      <img src={ext.icon} alt={ext.name} className="w-10 h-10 rounded-xl shrink-0" />
                    ) : (
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{background: 'var(--mac-accent-soft)', color: 'var(--mac-accent)'}}
                      >
                        <AppstoreAddOutlined className="text-lg" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-[14px] truncate">{ext.name}</div>
                      <Space size={4} className="mt-0.5">
                        <Tag bordered={false} className="m-0 text-[10px]">v{ext.version}</Tag>
                        <Tag bordered={false} color={ext.source_type === 'store' ? 'blue' : 'default'} className="m-0 text-[10px]">
                          {ext.source_type === 'store' ? '商店' : '本地'}
                        </Tag>
                      </Space>
                    </div>
                  </div>
                  <Dropdown
                    menu={{
                      items: [
                        {
                          key: 'delete',
                          danger: true,
                          icon: <DeleteOutlined />,
                          label: '删除扩展',
                          onClick: async () => {
                            await ExtensionBridge.deleteExtension(ext.id!);
                            messageApi.success('已删除扩展');
                            fetchAll();
                          },
                        },
                      ],
                    }}
                  >
                    <Button size="small" type="text" icon={<MoreOutlined />} />
                  </Dropdown>
                </div>

                <div
                  className="text-[12px] mt-3 min-h-[36px] line-clamp-2"
                  style={{color: 'var(--mac-text-secondary)'}}
                >
                  {ext.description || '无描述'}
                </div>

                <Divider className="my-3" />

                <div className="flex items-center justify-between mb-3">
                  <span className="text-[12px]">启用状态</span>
                  <Switch
                    size="small"
                    checked={ext.enabled !== 0}
                    onChange={async v => {
                      await ExtensionBridge.updateExtension(ext.id!, {enabled: v ? 1 : 0});
                      fetchAll();
                    }}
                  />
                </div>

                <div className="flex items-center justify-between mb-3">
                  <span className="text-[12px]">分发范围</span>
                  <Segmented
                    size="small"
                    value={ext.apply_mode || 'selected'}
                    onChange={async val => {
                      await ExtensionBridge.updateExtension(ext.id!, {apply_mode: val as 'all' | 'selected'});
                      fetchAll();
                    }}
                    options={[
                      {label: '指定窗口', value: 'selected'},
                      {label: '全部窗口', value: 'all'},
                    ]}
                  />
                </div>

                <Button
                  block
                  size="small"
                  disabled={ext.apply_mode === 'all'}
                  onClick={async () => {
                    setSelectedExtension(ext);
                    const applied = await ExtensionBridge.getExtensionWindows(ext.id!);
                    setSelectedWindows((applied || []).map((w: DB.WindowExtension) => w.window_id!));
                    setApplyModalVisible(true);
                  }}
                >
                  {ext.apply_mode === 'all' ? '已全局生效于所有窗口' : '按窗口 / 分组应用'}
                </Button>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      {/* 上传 ZIP/CRX 弹窗 */}
      <Modal
        title="上传扩展安装包 (.zip / .crx)"
        open={uploadVisible}
        onCancel={() => setUploadVisible(false)}
        footer={null}
      >
        <Form form={form} layout="vertical" onFinish={handleSaveExtension}>
          <Form.Item name="path" hidden><Input /></Form.Item>
          <Form.Item name="version" hidden><Input /></Form.Item>
          <Form.Item name="icon" hidden><Input /></Form.Item>
          <Form.Item label="安装包 (.zip 或 .crx)">
            <Upload.Dragger {...uploadProps}>
              <CloudUploadOutlined className="text-2xl" />
              <div className="mt-2">拖拽或点击选择 Chrome 扩展 ZIP / CRX 包</div>
              {uploading && <div className="text-xs opacity-60 mt-1">正在解压解析…</div>}
            </Upload.Dragger>
          </Form.Item>
          <Form.Item label="扩展名称" name="name" rules={[{required: true}]}>
            <Input />
          </Form.Item>
          <Form.Item label="描述" name="description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setUploadVisible(false)}>取消</Button>
            <Button type="primary" htmlType="submit">保存扩展</Button>
          </div>
        </Form>
      </Modal>

      {/* Chrome Store URL 安装 */}
      <Modal
        title="从 Chrome 应用商店 URL / 扩展 ID 安装"
        open={storeModalVisible}
        onCancel={() => setStoreModalVisible(false)}
        onOk={handleInstallFromStore}
        confirmLoading={installingStore}
      >
        <Space direction="vertical" className="w-full pt-2">
          <Input
            placeholder="https://chromewebstore.google.com/detail/.../nkbihfbeogaeaoehlefnkodbefgpgknn 或 32 位 ID"
            value={storeUrl}
            onChange={e => setStoreUrl(e.target.value)}
          />
          <Input
            placeholder="自定义名称（可选，默认自动读取 manifest）"
            value={storeName}
            onChange={e => setStoreName(e.target.value)}
          />
        </Space>
      </Modal>

      {/* 按窗口/分组应用 */}
      <Modal
        title={`分发扩展：${selectedExtension?.name || ''}`}
        open={applyModalVisible}
        width={620}
        onOk={async () => {
          if (!selectedExtension?.id) return;
          await ExtensionBridge.syncWindowExtensions(selectedExtension.id, selectedWindows);
          messageApi.success('窗口扩展关联已更新');
          setApplyModalVisible(false);
        }}
        onCancel={() => setApplyModalVisible(false)}
      >
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <Checkbox
              checked={windows.length > 0 && selectedWindows.length === windows.length}
              indeterminate={selectedWindows.length > 0 && selectedWindows.length < windows.length}
              onChange={handleCheckAll}
            >
              全选窗口 ({selectedWindows.length}/{windows.length})
            </Checkbox>

            <Space>
              <Select
                placeholder="按分组一键追加"
                style={{width: 150}}
                value={selectedGroupApply}
                onChange={setSelectedGroupApply}
                options={groups.map(g => ({label: g.name, value: g.id}))}
              />
              <Button
                disabled={!selectedGroupApply || !selectedExtension?.id}
                onClick={async () => {
                  const res = await ExtensionBridge.applyToGroup(
                    selectedExtension!.id!,
                    selectedGroupApply!,
                  );
                  messageApi.success(`已为该分组 ${res.count} 个窗口应用扩展`);
                  const applied = await ExtensionBridge.getExtensionWindows(selectedExtension!.id!);
                  setSelectedWindows((applied || []).map((w: DB.WindowExtension) => w.window_id!));
                }}
              >
                追加分组
              </Button>
            </Space>
          </div>
          <Divider className="my-2" />
          <div className="max-h-[340px] overflow-y-auto grid grid-cols-2 gap-2">
            {windows.map(w => (
              <Checkbox
                key={w.id}
                checked={selectedWindows.includes(w.id!)}
                onChange={e => {
                  if (e.target.checked) setSelectedWindows(prev => [...prev, w.id!]);
                  else setSelectedWindows(prev => prev.filter(id => id !== w.id));
                }}
              >
                <span>#{w.id} {w.name}</span>
              </Checkbox>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Extensions;
