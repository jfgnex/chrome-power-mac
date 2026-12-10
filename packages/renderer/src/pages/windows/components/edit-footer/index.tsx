import {Button, Space, message} from 'antd';
import type {FingerprintConfig, OperationResult, WindowPreferences} from '../../../../../../shared/types/common';
import {WindowBridge} from '#preload';
import type {DB} from '../../../../../../shared/types/db';
import {MESSAGE_CONFIG} from '/@/constants';
import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';

const WindowDetailFooter = ({
  currentTab,
  formValue,
  fingerprints,
  preferences,
  loading,
}: {
  loading: boolean;
  fingerprints: FingerprintConfig;
  preferences: WindowPreferences;
  currentTab: string;
  formValue: DB.Window;
}) => {
  const navigate = useNavigate();
  const [messageApi, contextHolder] = message.useMessage(MESSAGE_CONFIG);
  const [saving, setSaving] = useState(false);
  const {t} = useTranslation();

  const handleOk = async () => {
    setSaving(true);
    const payload: DB.Window = {
      ...formValue,
      tags: Array.isArray(formValue.tags) ? formValue.tags.join(',') : formValue.tags,
      fingerprint: fingerprints,
      preferences,
      ua: fingerprints.ua || formValue.ua,
      proxy_id: formValue.proxy_id || null,
    };

    try {
      let result: OperationResult;
      if (formValue.id) {
        result = await WindowBridge.update(formValue.id, payload);
      } else {
        result = await WindowBridge.create(payload, fingerprints);
      }
      if (result.success) {
        messageApi.success('保存成功');
        setTimeout(() => navigate('/'), 250);
      } else {
        messageApi.error(result.message || '保存失败');
      }
    } finally {
      setSaving(false);
    }
  };

  if (currentTab === 'import') return null;

  return (
    <>
      {contextHolder}
      <div
        className="mt-4 pt-3 border-t flex justify-end"
        style={{borderColor: 'var(--mac-border)'}}
      >
        <Space size={10}>
          <Button onClick={() => navigate(-1)}>{t('footer_cancel')}</Button>
          <Button
            disabled={loading}
            loading={saving}
            type="primary"
            onClick={handleOk}
          >
            保存环境配置
          </Button>
        </Space>
      </div>
    </>
  );
};

export default WindowDetailFooter;
