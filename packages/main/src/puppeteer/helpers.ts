import type {Browser, Page} from 'puppeteer-core';
import type {ICookie} from '../types/cookie';
import {WindowDB} from '../db/window';
import type {IP} from '../../../shared/types/ip';
import {bridgeMessageToUI} from '../mainWindow';

type CookieDomain = string;

const cookieMap: Map<number, Map<CookieDomain, ICookie[]>> = new Map();

const getCookie = (windowId: number, domain: CookieDomain) => {
  const map = cookieMap.get(windowId);
  if (map) {
    return map.get(domain);
  }
  return null;
};

const parseCookie = (cookie: string) => {
  try {
    const jsonArray = JSON.parse(cookie);
    return Array.isArray(jsonArray) ? jsonArray : [];
  } catch (error) {
    console.error('Cookie parse error:', error);
    bridgeMessageToUI({
      type: 'error',
      text: 'Cookie JSON 解析错误',
    });
    return [];
  }
};

export const setCookieToPage = async (windowId: number, page: Page) => {
  const url = page.url();
  if (!url || !url.startsWith('http')) return;
  const urlObj = new URL(url);
  const domain = urlObj.hostname;
  const cookie = getCookie(windowId, domain);
  const pageCookies = await page.cookies();
  if (!pageCookies.length && cookie?.length) {
    await page.setCookie(...(cookie as unknown as Parameters<Page['setCookie']>));
  }
};

export const presetCookie = async (windowId: number, browser: Browser) => {
  const window = await WindowDB.getById(windowId);
  if (window?.cookie && typeof window.cookie === 'string') {
    const correctedCookie = parseCookie(window.cookie);
    if (!correctedCookie.length) return true;
    const page = await browser.newPage();
    const client = await page.target().createCDPSession();
    await client.send('Network.enable');
    await client.send('Network.setCookies', {
      cookies: correctedCookie as unknown as never[],
    });
    await page.close();
  }
  return true;
};

export const modifyPageInfo = async (_windowId: number, page: Page, ipInfo: IP) => {
  page.on('framenavigated', async () => {
    try {
      const title = await page.title();
      if (title && !title.includes('By ChromePower')) {
        await page.evaluate((t: string) => {
          document.title = t + ' By ChromePower';
        }, title);
      }

      if (ipInfo.ll?.length >= 2) {
        await page.setGeolocation({latitude: ipInfo.ll[0], longitude: ipInfo.ll[1]});
      }
      if (ipInfo.timeZone) {
        await page.emulateTimezone(ipInfo.timeZone);
      }
    } catch (error) {
      console.error('| ModifyPageInfo | error:', error);
    }
  });
};
