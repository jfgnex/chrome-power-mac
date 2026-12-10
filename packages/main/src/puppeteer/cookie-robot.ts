import puppeteer from 'puppeteer-core';
import {WindowDB} from '../db/window';
import {closeFingerprintWindow, openFingerprintWindow} from '../fingerprint';
import {getMainWindow} from '../mainWindow';
import type {WindowPreferences} from '../../../shared/types/common';
import {sleep} from '../utils/sleep';

function emitRobotProgress(payload: {
  windowId: number;
  status: 'running' | 'done' | 'error';
  step: number;
  total: number;
  url?: string;
  message: string;
}) {
  const win = getMainWindow();
  win?.webContents.send('cookie-robot-progress', payload);
}

function randomBetween(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export async function runCookieRobot(
  windowId: number,
  options?: {urls?: string[]; headless?: boolean; closeAfterDone?: boolean},
) {
  const win = await WindowDB.getById(windowId);
  if (!win) throw new Error('窗口不存在');

  const prefs: WindowPreferences = win.preferences ? JSON.parse(win.preferences) : {};
  const urls = (options?.urls?.length ? options.urls : prefs.robotUrls) || [
    'https://www.wikipedia.org/',
    'https://news.ycombinator.com/',
    'https://github.com/explore',
  ];
  const stayRange = prefs.robotStayTimeRange || [3, 6];
  const scrollRange = prefs.robotScrollRange || [300, 900];
  const headless = options?.headless ?? false;
  const closeAfter = options?.closeAfterDone ?? prefs.closeAfterRobotDone ?? true;

  emitRobotProgress({
    windowId,
    status: 'running',
    step: 0,
    total: urls.length,
    message: '正在启动指纹浏览器实例…',
  });

  const launchRes = await openFingerprintWindow(windowId, headless);
  if (!launchRes?.webSocketDebuggerUrl) {
    emitRobotProgress({
      windowId,
      status: 'error',
      step: 0,
      total: urls.length,
      message: launchRes?.blockedReason || '启动浏览器失败',
    });
    return {success: false, message: launchRes?.blockedReason || '启动失败'};
  }

  const browser = await puppeteer.connect({
    browserWSEndpoint: launchRes.webSocketDebuggerUrl,
    defaultViewport: null,
  });

  try {
    const page = await browser.newPage();
    for (let i = 0; i < urls.length; i++) {
      const targetUrl = urls[i].trim();
      if (!targetUrl) continue;
      emitRobotProgress({
        windowId,
        status: 'running',
        step: i + 1,
        total: urls.length,
        url: targetUrl,
        message: `正在访问 (${i + 1}/${urls.length}): ${targetUrl}`,
      });

      try {
        await page.goto(targetUrl, {waitUntil: 'domcontentloaded', timeout: 25000});
        const scrollDistance = randomBetween(scrollRange[0], scrollRange[1]);
        await page.evaluate((dist: number) => {
          window.scrollBy({top: dist, behavior: 'smooth'});
        }, scrollDistance);
        await sleep(randomBetween(stayRange[0], stayRange[1]));
      } catch {
        // continue visiting remaining sites
      }
    }

    const cookies = await page.cookies();
    await WindowDB.update(windowId, {
      cookie: JSON.stringify(cookies),
    });

    await page.close();
    await browser.disconnect();

    if (closeAfter) {
      await closeFingerprintWindow(windowId, true);
    }

    emitRobotProgress({
      windowId,
      status: 'done',
      step: urls.length,
      total: urls.length,
      message: `暖号完成，共采集保存 ${cookies.length} 条 Cookie`,
    });

    return {success: true, cookieCount: cookies.length};
  } catch (error) {
    await browser.disconnect().catch(() => {});
    emitRobotProgress({
      windowId,
      status: 'error',
      step: 0,
      total: urls.length,
      message: (error as Error).message,
    });
    return {success: false, message: (error as Error).message};
  }
}
