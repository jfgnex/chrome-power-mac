import {Segmented, Space, Tag, Tooltip, Button} from 'antd';
import {useLocation, useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowLeftOutlined, MoonOutlined, SunOutlined, DesktopOutlined} from '@ant-design/icons';
import {useRoutesMap} from '/@/routes';
import './index.css';

interface HeaderProps {
  appearance: 'system' | 'light' | 'dark';
  onChangeAppearance: (val: 'system' | 'light' | 'dark') => void;
}

export default function Header({appearance, onChangeAppearance}: HeaderProps) {
  const {i18n} = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const routesMap = useRoutesMap();

  const currentRoute = routesMap[location.pathname];
  const isSubPage =
    location.pathname.startsWith('/window/') || location.pathname.startsWith('/proxy/');

  return (
    <header className="mac-toolbar">
      <div className="flex items-center gap-3 min-w-0">
        {isSubPage && (
          <Button
            size="small"
            icon={<ArrowLeftOutlined />}
            className="mac-no-drag"
            onClick={() => navigate(-1)}
          />
        )}
        <div className="min-w-0 flex items-baseline gap-2.5">
          <h1 className="m-0 text-[15px] font-semibold tracking-tight truncate">
            {currentRoute?.name || 'ChromePower'}
          </h1>
          {currentRoute?.subtitle && (
            <span
              className="text-[12px] truncate hidden sm:inline"
              style={{color: 'var(--mac-text-secondary)'}}
            >
              {currentRoute.subtitle}
            </span>
          )}
        </div>
      </div>

      <Space size={10} className="mac-no-drag">
        <Tag
          color="blue"
          bordered={false}
          className="m-0 font-medium text-[11px] hidden md:inline-flex"
        >
          Mac M-Series 原生
        </Tag>

        <Tooltip title="外观主题">
          <Segmented
            size="small"
            value={appearance}
            onChange={val => onChangeAppearance(val as 'system' | 'light' | 'dark')}
            options={[
              {value: 'system', icon: <DesktopOutlined />},
              {value: 'light', icon: <SunOutlined />},
              {value: 'dark', icon: <MoonOutlined />},
            ]}
          />
        </Tooltip>

        <Segmented
          size="small"
          value={i18n.language?.startsWith('en') ? 'en' : 'zh'}
          onChange={val => i18n.changeLanguage(String(val))}
          options={[
            {label: '中', value: 'zh'},
            {label: 'EN', value: 'en'},
          ]}
        />
      </Space>
    </header>
  );
}
