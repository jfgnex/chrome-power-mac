import {Route, Routes, useLocation, useNavigate} from 'react-router-dom';
import Navigation from './components/navigation';
import dayjs from 'dayjs';
import './index.css';
import './styles/antd.css';
import {ConfigProvider, message, theme} from 'antd';
import type {ThemeConfig} from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import {useRoutes} from './routes';
import Header from './components/header';
import {useEffect, useMemo, useState} from 'react';
import {CommonBridge} from '#preload';
import {MESSAGE_CONFIG} from './constants';
import type {BridgeMessage} from '../../shared/types/common';
import {useTranslation} from 'react-i18next';

dayjs.locale('zh-cn');

const App = () => {
  const routes = useRoutes();
  const {i18n} = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [isVisible, setIsVisible] = useState(false);
  const [messageApi, contextHolder] = message.useMessage(MESSAGE_CONFIG);
  const [appearance, setAppearance] = useState<'system' | 'light' | 'dark'>('system');
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  const isWorkbenchPage = location.pathname === '/start';

  useEffect(() => {
    setTimeout(() => setIsVisible(true), 60);
    if (isWorkbenchPage || !CommonBridge) return;

    CommonBridge.getSettings?.()
      ?.then(s => {
        if (s?.appearance) setAppearance(s.appearance);
      })
      ?.catch(() => {});

    CommonBridge.getTheme?.()
      ?.then(t => {
        if (typeof t?.shouldUseDarkColors === 'boolean') {
          setSystemDark(t.shouldUseDarkColors);
        }
      })
      ?.catch(() => {});

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onMq);

    const onTheme = (
      _: Electron.IpcRendererEvent,
      payload: {shouldUseDarkColors: boolean; themeSource: string},
    ) => {
      setSystemDark(payload.shouldUseDarkColors);
    };
    CommonBridge.onThemeUpdated?.(onTheme);

    const onNav = (_: Electron.IpcRendererEvent, route: string) => {
      if (route) navigate(route);
    };
    CommonBridge.onNavigateRoute?.(onNav);

    return () => {
      mq.removeEventListener('change', onMq);
      CommonBridge.offThemeUpdated?.(onTheme);
      CommonBridge.offNavigateRoute?.(onNav);
    };
  }, [navigate, isWorkbenchPage]);

  const isDark = appearance === 'dark' || (appearance === 'system' && systemDark);

  useEffect(() => {
    const rootEl = document.documentElement;
    if (isDark) rootEl.classList.add('dark');
    else rootEl.classList.remove('dark');
  }, [isDark]);

  useEffect(() => {
    if (isWorkbenchPage || !CommonBridge) return;
    const handleMessaged = (_: Electron.IpcRendererEvent, msg: BridgeMessage) => {
      messageApi.open({type: msg.type, content: msg.text});
    };
    CommonBridge?.offMessaged?.(handleMessaged);
    CommonBridge?.onMessaged?.(handleMessaged);
    return () => {
      CommonBridge?.offMessaged?.(handleMessaged);
    };
  }, [messageApi, isWorkbenchPage]);

  const handleAppearanceChange = async (val: 'system' | 'light' | 'dark') => {
    setAppearance(val);
    await CommonBridge.saveSettings({appearance: val}).catch(() => {});
  };

  const antdTheme: ThemeConfig = useMemo(
    () => ({
      algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
      token: {
        colorPrimary: isDark ? '#0A84FF' : '#007AFF',
        borderRadius: 8,
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "PingFang SC", sans-serif',
        colorBgContainer: isDark ? '#262629' : '#ffffff',
        colorBgElevated: isDark ? '#2c2c30' : '#ffffff',
        motion: false,
      },
    }),
    [isDark],
  );

  return (
    <ConfigProvider
      locale={i18n.language?.startsWith('en') ? enUS : zhCN}
      theme={antdTheme}
    >
      {contextHolder}
      {isWorkbenchPage ? (
        <div className={`h-full fade-in ${isVisible ? 'visible' : ''}`}>
          <Routes>
            {routes.map(route => (
              <Route key={route.path} path={route.path} Component={route.component} />
            ))}
          </Routes>
        </div>
      ) : (
        <div className={`mac-app-shell fade-in ${isVisible ? 'visible' : ''}`}>
          <Navigation />
          <div className="mac-main-column">
            <Header appearance={appearance} onChangeAppearance={handleAppearanceChange} />
            <main className="mac-content-scroll">
              <Routes>
                {routes.map(route => (
                  <Route key={route.path} path={route.path} Component={route.component} />
                ))}
              </Routes>
            </main>
          </div>
        </div>
      )}
    </ConfigProvider>
  );
};

export default App;
