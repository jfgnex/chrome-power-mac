import {app} from 'electron';
import express from 'express';
import axios from 'axios';
import {IP2Location} from 'ip2location-nodejs';
import geoip from 'geoip-lite';
import {find} from 'geo-tz';
import path from 'path';
import type {DB} from '../../../../shared/types/db';
import {WindowDB} from '/@/db/window';
import {ProxyDB} from '/@/db/proxy';
import {testProxy} from '../../fingerprint/prepare';
import {createLogger} from '../../../../shared/utils/logger';
import {PROXY_LOGGER_LABEL} from '/@/constants';

const router = express.Router();
const logger = createLogger(PROXY_LOGGER_LABEL);

const getIPInfo = async (
  ip: string,
  gateway: 'ip2location' | 'geoip' | 'ipinfo' | 'ip-api',
) => {
  try {
    if (gateway === 'ipinfo') {
      const {data} = await axios.get(`https://ipinfo.io/${encodeURIComponent(ip)}/json`, {
        timeout: 4500,
      });
      const loc = typeof data.loc === 'string' ? data.loc.split(',').map(Number) : [];
      return {
        ip: data.ip || ip,
        country: data.country || '',
        state: data.region || '',
        city: data.city || '',
        ll: loc.length === 2 ? loc : [],
        timeZone: data.timezone || '',
        org: data.org || '',
      };
    }

    if (gateway === 'ip-api') {
      const {data} = await axios.get(
        `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,regionName,city,lat,lon,timezone,isp,query`,
        {timeout: 4500},
      );
      if (data.status === 'success') {
        return {
          ip: data.query || ip,
          country: data.countryCode || '',
          state: data.regionName || '',
          city: data.city || '',
          ll: data.lat !== undefined && data.lon !== undefined ? [data.lat, data.lon] : [],
          timeZone: data.timezone || '',
          org: data.isp || '',
        };
      }
    }

    if (ip.includes(':')) {
      return {ip};
    }

    if (gateway === 'ip2location') {
      const ip2location = new IP2Location();
      const filePath = path.join(
        app.isPackaged ? `${process.resourcesPath}/app/assets` : 'assets',
        'IP2LOCATION-LITE-DB11.BIN',
      );
      ip2location.open(filePath);
      const ipInfo = ip2location.getAll(ip);
      const {latitude, longitude, countryShort, region, city} = ipInfo;
      const timeZone =
        latitude && longitude ? find(Number(latitude), Number(longitude)) : [];
      return {
        country: countryShort,
        state: region,
        city,
        ip,
        ll: [Number(latitude), Number(longitude)],
        timeZone: timeZone[0],
      };
    }

    if (gateway === 'geoip') {
      const ipInfo = geoip.lookup(ip);
      if (!ipInfo) return {ip};
      const {ll, country, region, city, timezone} = ipInfo;
      return {
        country,
        state: region,
        city,
        ip,
        ll,
        timeZone: timezone,
      };
    }
  } catch (error) {
    logger.error('| Proxy | getIPInfo | error:', error);
  }
  return {ip};
};

router.get('/geoip', async (req, res) => {
  const ip = req.query?.ip as string;
  res.send(ip ? await getIPInfo(ip, 'geoip') : {});
});

router.get('/ip2location', async (req, res) => {
  const ip = req.query?.ip as string;
  res.send(ip ? await getIPInfo(ip, 'ip2location') : {});
});

router.get('/ipinfo', async (req, res) => {
  const ip = req.query?.ip as string;
  res.send(ip ? await getIPInfo(ip, 'ipinfo') : {});
});

router.get('/ip-api', async (req, res) => {
  const ip = req.query?.ip as string;
  res.send(ip ? await getIPInfo(ip, 'ip-api') : {});
});

router.get('/ping', async (req, res) => {
  const {windowId} = req.query;
  let windowData: DB.Window = {};
  let pings: {
    ipInfo?: unknown;
    connectivity: {name: string; elapsedTime: number; status: string; reason?: string}[];
  } = {connectivity: []};

  try {
    windowData = await WindowDB.getById(Number(windowId));
    let proxyData: DB.Proxy = {proxy_type: 'noproxy'};
    if (windowData?.proxy_id) {
      proxyData = (await ProxyDB.getById(windowData.proxy_id)) || proxyData;
    }
    pings = await testProxy(proxyData);
  } catch (error) {
    console.error(error);
  }
  res.send({
    pings: pings.connectivity,
    ipInfo: pings.ipInfo || {},
  });
});

export default router;
