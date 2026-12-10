import express from 'express';
import {WindowDB} from '/@/db/window';
import {closeFingerprintWindow, openFingerprintWindow} from '/@/fingerprint';

const router = express.Router();

router.get('', async (_req, res) => {
  const windows = await WindowDB.all();
  res.send(windows);
});

router.post('/list', async (_req, res) => {
  const windows = await WindowDB.all();
  res.send({success: true, data: windows});
});

router.get('/open', async (req, res) => {
  const windowId = Number(req.query.windowId);
  const window = await WindowDB.getById(windowId);
  const result = await openFingerprintWindow(windowId);
  res.send({window, browser: result});
});

router.post('/open', async (req, res) => {
  const windowId = Number(req.body?.id || req.body?.windowId || req.query.windowId);
  const result = await openFingerprintWindow(windowId);
  res.send({
    success: !!result?.webSocketDebuggerUrl,
    data: result,
  });
});

router.get('/close', async (req, res) => {
  const windowId = Number(req.query.windowId);
  const window = await WindowDB.getById(windowId);
  await closeFingerprintWindow(windowId, true);
  res.send({window});
});

router.post('/close', async (req, res) => {
  const windowId = Number(req.body?.id || req.body?.windowId || req.query.windowId);
  await closeFingerprintWindow(windowId, true);
  res.send({success: true});
});

router.post('/create', async (req, res) => {
  const result = await WindowDB.create(req.body || {}, req.body?.fingerprint);
  res.send(result);
});

router.post('/update', async (req, res) => {
  const {id, ...rest} = req.body || {};
  res.send(await WindowDB.update(Number(id), rest));
});

router.post('/delete', async (req, res) => {
  const id = Number(req.body?.id || req.query.windowId);
  const resCount = await WindowDB.remove(id);
  res.send({success: resCount > 0});
});

export default router;
