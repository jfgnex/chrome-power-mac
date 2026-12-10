import React from 'react';
import 'virtual:windi.css';
import './index.css';
import {createRoot} from 'react-dom/client';
import App from './App';
import {message} from 'antd';
import {HashRouter as Router} from 'react-router-dom';
import 'dayjs/locale/zh-cn';
import './i18n';

const rootContainer = document.getElementById('app');

message.config({
  top: 64,
  duration: 2.5,
});

const root = createRoot(rootContainer!);
root.render(
  <React.StrictMode>
    <Router>
      <App />
    </Router>
  </React.StrictMode>,
);
