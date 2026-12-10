import Windows from '../pages/windows';
import Settings from '../pages/settings';
import Proxy from '../pages/proxy';
import WindowDetail from '../pages/windows/detail';
import ProxyImport from '../pages/proxy/import';
import {Icon} from '@iconify/react';
import Sync from '../pages/sync';
import {useMemo, type ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import Logs from '../pages/logs';
import Start from '../pages/start';
import Api from '../pages/api';
import Extensions from '../pages/extensions';

export interface RouteOption {
  path: string;
  name?: string;
  subtitle?: string;
  section?: 'workspace' | 'system';
  icon?: ReactElement;
  component: () => JSX.Element;
  invisible?: boolean;
}

export const useRoutes = (): RouteOption[] => {
  const {t, i18n} = useTranslation();

  return useMemo(() => {
    return [
      {
        path: '/',
        name: t('menu_windows'),
        subtitle: '指纹防关联与多开管理',
        section: 'workspace',
        icon: <Icon icon="lucide:app-window" width={17} />,
        component: Windows,
      },
      {
        path: '/window/create',
        name: t('new_window'),
        subtitle: '自定义硬件指纹与防泄漏策略',
        component: WindowDetail,
        invisible: true,
      },
      {
        path: '/window/edit',
        name: t('edit_window'),
        subtitle: '修改指纹环境、代理与账号配置',
        component: WindowDetail,
        invisible: true,
      },
      {
        path: '/proxy',
        name: t('menu_proxy'),
        subtitle: 'HTTP / HTTPS / SOCKS5 UDP / SSH / API 提取',
        section: 'workspace',
        icon: <Icon icon="lucide:globe-lock" width={17} />,
        component: Proxy,
      },
      {
        path: '/proxy/import',
        name: t('new_proxy'),
        subtitle: '批量导入与连通性检测',
        component: ProxyImport,
        invisible: true,
      },
      {
        path: '/extensions',
        name: t('menu_extensions'),
        subtitle: 'CRX / ZIP / 目录 / 商店扩展分发',
        section: 'workspace',
        icon: <Icon icon="lucide:puzzle" width={17} />,
        component: Extensions,
      },
      {
        path: '/sync',
        name: t('menu_sync'),
        subtitle: '窗口排列、环境快照云同步与暖号',
        section: 'workspace',
        icon: <Icon icon="lucide:cloud-cog" width={17} />,
        component: Sync,
      },
      {
        path: '/logs',
        name: t('menu_logs'),
        subtitle: '内核、代理与服务运行轨迹',
        section: 'system',
        icon: <Icon icon="lucide:terminal" width={17} />,
        component: Logs,
      },
      {
        path: '/settings',
        name: t('menu_settings'),
        subtitle: 'Apple Silicon 内核、目录、存储与安全',
        section: 'system',
        icon: <Icon icon="lucide:sliders-horizontal" width={17} />,
        component: Settings,
      },
      {
        path: '/api',
        name: t('menu_api'),
        subtitle: '本地 HTTP / Puppeteer / Playwright 接口',
        section: 'system',
        icon: <Icon icon="lucide:webhook" width={17} />,
        component: Api,
      },
      {
        path: '/start',
        component: () => <Start />,
        invisible: true,
      },
    ];
  }, [i18n.language, t]);
};

export const useRoutesMap = () => {
  const routes = useRoutes();
  const routesMap: Record<string, RouteOption> = {};
  routes.forEach(route => {
    routesMap[route.path] = route;
  });
  return routesMap;
};
