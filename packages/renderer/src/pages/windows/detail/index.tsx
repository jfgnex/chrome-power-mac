import type {TabsProps} from 'antd';
import {Col, Row, Spin, Tabs} from 'antd';
import './index.css';
import WindowEditForm from '../components/edit-form';
import WindowImportForm from '../components/import-form';
import {useEffect, useState} from 'react';
import type {DB} from '../../../../../shared/types/db';
import type {FingerprintConfig, WindowPreferences} from '../../../../../shared/types/common';
import {useSearchParams} from 'react-router-dom';
import {WindowBridge} from '#preload';
import FingerprintInfo from '../components/fingerprint-info';
import WindowDetailFooter from '../components/edit-footer';

const WindowDetail = () => {
  const [formValue, setFormValue] = useState<DB.Window>({});
  const [currentTab, setCurrentTab] = useState('windowForm');
  const [searchParams] = useSearchParams();
  const [fingerprints, setFingerprints] = useState<FingerprintConfig>({});
  const [preferences, setPreferences] = useState<WindowPreferences>({
    workbenchMode: 'local',
    stopWhileNetError: true,
    disableTranslatePopup: true,
    disableNotifications: true,
    syncCookies: true,
    syncBookmarks: true,
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const init = async () => {
      const id = searchParams.get('id');
      setLoading(true);
      try {
        if (id) {
          const win = await WindowBridge.getById(Number(id));
          if (win) {
            if (win.tags && typeof win.tags === 'string') {
              win.tags = win.tags.split(',').map(Number).filter((n: number) => !Number.isNaN(n));
            } else if (!Array.isArray(win.tags)) {
              win.tags = [];
            }
            setFormValue(win);
            if (win.fingerprint) {
              setFingerprints(
                typeof win.fingerprint === 'string' ? JSON.parse(win.fingerprint) : win.fingerprint,
              );
            } else {
              setFingerprints(await WindowBridge.randomFingerprint());
            }
            if (win.preferences) {
              setPreferences(
                typeof win.preferences === 'string' ? JSON.parse(win.preferences) : win.preferences,
              );
            }
          }
        } else {
          setFormValue({});
          setFingerprints(await WindowBridge.randomFingerprint());
        }
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [searchParams]);

  const handleRandomize = async () => {
    const next = await WindowBridge.randomFingerprint({
      osPlatform: fingerprints.osPlatform || 'macos',
      kernelVersion: fingerprints.kernelVersion || '148',
    });
    setFingerprints(next);
  };

  const editorBody = (
    <Row gutter={18}>
      <Col xs={24} lg={15}>
        <WindowEditForm
          loading={loading}
          formValue={formValue}
          fingerprint={fingerprints}
          preferences={preferences}
          onChangeWindow={setFormValue}
          onChangeFingerprint={setFingerprints}
          onChangePreferences={setPreferences}
        />
      </Col>
      <Col xs={24} lg={9}>
        <FingerprintInfo fingerprints={fingerprints} onRandomize={handleRandomize} />
      </Col>
    </Row>
  );

  const items: TabsProps['items'] = [
    {
      key: 'windowForm',
      label: '手动创建指纹窗口',
      children: editorBody,
    },
    {
      key: 'import',
      label: 'Excel / AdsPower 批量导入',
      children: (
        <div className="mac-group-card p-6">
          <WindowImportForm />
        </div>
      ),
    },
  ];

  return (
    <Spin spinning={loading}>
      <div className="max-w-6xl mx-auto pb-6">
        {searchParams.get('id') ? (
          editorBody
        ) : (
          <Tabs activeKey={currentTab} onChange={setCurrentTab} items={items} />
        )}
        <WindowDetailFooter
          loading={loading}
          currentTab={currentTab}
          formValue={formValue}
          fingerprints={fingerprints}
          preferences={preferences}
        />
      </div>
    </Spin>
  );
};

export default WindowDetail;
