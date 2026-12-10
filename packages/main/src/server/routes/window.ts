import express from 'express';
import type {DB} from '../../../../shared/types/db';
import type {WindowPreferences} from '../../../../shared/types/common';
import {WindowDB} from '/@/db/window';
import {ProxyDB} from '/@/db/proxy';
import {testProxy, getProxyInfo} from '../../fingerprint/prepare';
import {generateTotpCode} from '../../fingerprint/generator';
import {getSettings} from '/@/utils/get-settings';
import {buildEffectiveTrafficPolicy} from '../../proxy-server/traffic-rules';

const router = express.Router();

router.get('/workbench', async (req, res) => {
  const {windowId} = req.query;
  if (!windowId) {
    res.status(400).send({success: false, message: 'windowId is required.'});
    return;
  }
  const win = await WindowDB.getById(Number(windowId));
  if (!win) {
    res.status(404).send({success: false, message: 'Window not found'});
    return;
  }
  const proxy = win.proxy_id ? await ProxyDB.getById(win.proxy_id) : null;
  let fingerprint = {};
  let preferences = {};
  try {
    fingerprint =
      win.fingerprint && typeof win.fingerprint === 'string'
        ? JSON.parse(win.fingerprint)
        : win.fingerprint || {};
  } catch {
    fingerprint = {};
  }
  try {
    preferences =
      win.preferences && typeof win.preferences === 'string'
        ? JSON.parse(win.preferences)
        : win.preferences || {};
  } catch {
    preferences = {};
  }
  res.send({
    success: true,
    data: {
      window: win,
      fingerprint,
      preferences,
      proxy,
    },
  });
});

router.get('/check-ip', async (req, res) => {
  const {windowId} = req.query;
  if (!windowId) {
    res.status(400).send({success: false, message: 'windowId is required.'});
    return;
  }
  const win = await WindowDB.getById(Number(windowId));
  let proxyData: DB.Proxy = {proxy_type: 'noproxy'};
  if (win?.proxy_id) {
    proxyData = (await ProxyDB.getById(win.proxy_id)) || proxyData;
  }
  const result = await testProxy(proxyData);
  res.send({success: true, data: result});
});

router.get('/info', async (req, res) => {
  const {windowId} = req.query;
  if (!windowId) {
    res.send({success: false, message: 'windowId is required.', windowData: {}, ipInfo: {}});
    return;
  }
  let windowData: DB.Window = {};
  let ipInfo = {};

  try {
    windowData = await WindowDB.getById(Number(windowId));
    let proxyData: DB.Proxy = {proxy_type: 'noproxy'};
    if (windowData?.proxy_id) {
      proxyData = (await ProxyDB.getById(windowData.proxy_id)) || proxyData;
    }
    ipInfo = await getProxyInfo(proxyData);
  } catch (error) {
    console.error(error);
  }
  res.send({windowData, ipInfo});
});

router.get('/policy', async (req, res) => {
  const {windowId} = req.query;
  if (!windowId) {
    res.status(400).send({success: false, message: 'windowId is required.'});
    return;
  }
  const win = await WindowDB.getById(Number(windowId));
  if (!win) {
    res.status(404).send({success: false, message: 'Window not found'});
    return;
  }
  const settings = getSettings();
  const prefs: WindowPreferences = win.preferences ? JSON.parse(win.preferences) : {};
  const policy = buildEffectiveTrafficPolicy(settings, prefs);
  res.send({
    success: true,
    policy,
    account: {
      username: prefs.username || '',
      password: prefs.password || '',
      platform: prefs.platform || '',
      platformUrl: prefs.platformUrl || '',
      has2fa: !!prefs.faSecretKey,
    },
  });
});

router.get('/totp', async (req, res) => {
  const {windowId} = req.query;
  if (!windowId) {
    res.status(400).send({success: false, code: '------', remainingSeconds: 0});
    return;
  }
  const win = await WindowDB.getById(Number(windowId));
  const prefs: WindowPreferences = win?.preferences ? JSON.parse(win.preferences) : {};
  const totp = generateTotpCode(prefs.faSecretKey || '');
  res.send({success: true, ...totp, data: totp});
});

router.post('/sync-state', async (req, res) => {
  const {windowId, tabs, bookmarks} = req.body || {};
  if (!windowId) {
    res.status(400).send({success: false});
    return;
  }
  const win = await WindowDB.getById(Number(windowId));
  if (!win) {
    res.status(404).send({success: false});
    return;
  }
  const prefs: WindowPreferences = win.preferences ? JSON.parse(win.preferences) : {};
  const patchData: DB.Window = {};
  if (prefs.syncTabs && tabs) {
    patchData.tabs_snapshot = JSON.stringify(tabs);
  }
  if (prefs.syncBookmarks && bookmarks) {
    patchData.bookmarks = JSON.stringify(bookmarks);
  }
  if (Object.keys(patchData).length > 0) {
    await WindowDB.update(Number(windowId), patchData);
  }
  res.send({success: true});
});

router.delete('/delete', async (req, res) => {
  const {windowId} = req.query;
  if (!windowId) {
    res.send({success: false, message: 'windowId is required.'});
    return;
  }
  const result = await WindowDB.remove(Number(windowId));
  res.send({success: result === 1});
});

router.get('/all', async (_, res) => {
  res.send(await WindowDB.all());
});

router.get('/opened', async (_, res) => {
  res.send(await WindowDB.getOpenedWindows());
});

router.post('/create', async (req, res) => {
  if (!req.body) {
    res.send({success: false, message: 'window is required.'});
    return;
  }
  res.send(await WindowDB.create(req.body as DB.Window));
});

router.put('/update', async (req, res) => {
  const {id, window} = req.body;
  if (!id || !window) {
    res.send({success: false, message: 'id and window is required.'});
    return;
  }
  res.send(await WindowDB.update(id, window));
});

export default router;
