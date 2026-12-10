import {Button, Tooltip} from 'antd';
import {useRoutes} from '/@/routes';
import {useLocation, useNavigate} from 'react-router-dom';
import {PlusOutlined} from '@ant-design/icons';
import {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {CommonBridge} from '#preload';
import type {SettingOptions} from '../../../../shared/types/common';
import logo from '../../../assets/logo.png';
import './index.css';

export default function Navigation() {
  const routes = useRoutes();
  const navigate = useNavigate();
  const location = useLocation();
  const {t} = useTranslation();
  const [settings, setSettings] = useState<SettingOptions | null>(null);

  useEffect(() => {
    CommonBridge.getSettings().then(setSettings).catch(() => {});
  }, [location.pathname]);

  const workspaceRoutes = routes.filter(r => !r.invisible && r.section === 'workspace');
  const systemRoutes = routes.filter(r => !r.invisible && r.section === 'system');

  const isRouteActive = (path: string) => {
    if (path === '/') {
      return location.pathname === '/' || location.pathname.startsWith('/window/');
    }
    if (path === '/proxy') {
      return location.pathname.startsWith('/proxy');
    }
    return location.pathname === path;
  };

  const kernelLabel =
    settings?.kernelMode === 'local-chrome'
      ? '本地 Chrome'
      : settings?.kernelMode === 'custom'
        ? '自定义内核'
        : `Chromium ${settings?.kernelVersion || '148'}`;

  const hasKernelBin = Boolean(
    settings?.kernelMode === 'local-chrome' ? settings?.localChromePath : settings?.chromiumBinPath,
  );

  return (
    <aside className="mac-sidebar">
      <div className="mac-sidebar-traffic-spacer">
        <div className="flex items-center gap-2 mac-no-drag">
          <img src={logo} alt="ChromePower" className="w-5 h-5 rounded-md shadow-sm" />
          <span className="text-[13px] font-semibold tracking-tight opacity-85">ChromePower</span>
        </div>
      </div>

      <div className="px-3 pt-1 pb-2 mac-no-drag">
        <Button
          type="primary"
          block
          icon={<PlusOutlined />}
          onClick={() => navigate('/window/create')}
          style={{height: 34, fontWeight: 600}}
        >
          {t('new_window')}
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto py-1 mac-no-drag">
        <div className="mac-nav-section-label">工作台</div>
        {workspaceRoutes.map(route => (
          <div
            key={route.path}
            className={`mac-nav-item ${isRouteActive(route.path) ? 'active' : ''}`}
            onClick={() => navigate(route.path)}
          >
            {route.icon}
            <span className="truncate">{route.name}</span>
          </div>
        ))}

        <div className="mac-nav-section-label mt-2">系统与扩展</div>
        {systemRoutes.map(route => (
          <div
            key={route.path}
            className={`mac-nav-item ${isRouteActive(route.path) ? 'active' : ''}`}
            onClick={() => navigate(route.path)}
          >
            {route.icon}
            <span className="truncate">{route.name}</span>
          </div>
        ))}
      </div>

      <div className="p-3 border-t mac-no-drag" style={{borderColor: 'var(--mac-border)'}}>
        <Tooltip title={hasKernelBin ? '点击管理或下载 arm64 内核' : '尚未安装内核，点击前往设置'}>
          <div
            onClick={() => navigate('/settings')}
            className="rounded-xl px-3 py-2 cursor-pointer transition-colors flex items-center justify-between"
            style={{
              background: 'var(--mac-card-bg)',
              border: '1px solid var(--mac-border)',
            }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={`mac-status-dot ${hasKernelBin ? 'online' : 'offline'}`} />
                <span className="text-[12px] font-semibold truncate">{kernelLabel}</span>
              </div>
              <div className="text-[11px] truncate mt-0.5" style={{color: 'var(--mac-text-secondary)'}}>
                Apple Silicon arm64
              </div>
            </div>
          </div>
        </Tooltip>
      </div>
    </aside>
  );
}
