#!/usr/bin/env node
/**
 * macOS Apple Silicon (arm64) postinstall setup:
 * 1. Ensures Electron.app is extracted & ad-hoc signed so macOS Gatekeeper accepts it in dev.
 * 2. Updates .electron-vendors.cache.json & .browserslistrc using the Electron runtime.
 * 3. Builds window-addon.node (arm64).
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

if (process.platform !== 'darwin') {
  console.warn('ChromePower Mac Native targets macOS Apple Silicon (darwin/arm64).');
  process.exit(0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const electronDir = path.join(root, 'node_modules/electron');
const electronApp = path.join(electronDir, 'dist/Electron.app');
const electronBin = path.join(electronApp, 'Contents/MacOS/Electron');
const electronPkg = JSON.parse(fs.readFileSync(path.join(electronDir, 'package.json'), 'utf8'));

function run(cmd, opts = {}) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit', ...opts });
}

if (!fs.existsSync(electronBin)) {
  const cachedZip = `/Users/${process.env.USER || 'jfgai'}/.hermes/cache/scratch/electron-v${electronPkg.version}-darwin-arm64.zip`;
  const distDir = path.join(electronDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  if (fs.existsSync(cachedZip)) {
    console.log(`Extracting cached Electron ${electronPkg.version} with ditto...`);
    run(`ditto -xk "${cachedZip}" "${distDir}"`);
    fs.writeFileSync(path.join(electronDir, 'path.txt'), 'Electron.app/Contents/MacOS/Electron', 'utf8');
  } else {
    console.log(`Downloading Electron ${electronPkg.version}...`);
    run('ELECTRON_MIRROR="https://cdn.npmmirror.com/binaries/electron/" node node_modules/electron/install.js');
    if (fs.existsSync(electronApp)) {
      fs.writeFileSync(path.join(electronDir, 'path.txt'), 'Electron.app/Contents/MacOS/Electron', 'utf8');
    }
  }
}

if (fs.existsSync(electronApp)) {
  try {
    execSync(`xattr -cr "${electronApp}"`, { stdio: 'ignore' });
  } catch {
    // ignore xattr cleanup errors on fresh extraction
  }
  try {
    execSync(`codesign --force --deep --sign - "${electronApp}"`, { stdio: 'inherit' });
  } catch (err) {
    console.warn('Warning: ad-hoc codesign failed:', err.message);
  }
}

const ip2Bin = path.join(root, 'assets/IP2LOCATION-LITE-DB11.BIN');
const ip2Gz = path.join(root, 'assets/IP2LOCATION-LITE-DB11.BIN.gz');
if (!fs.existsSync(ip2Bin) && fs.existsSync(ip2Gz)) {
  console.log('Extracting IP2LOCATION-LITE-DB11.BIN...');
  fs.writeFileSync(ip2Bin, zlib.gunzipSync(fs.readFileSync(ip2Gz)));
}

run(`ELECTRON_RUN_AS_NODE=1 "${electronBin}" scripts/update-electron-vendors.mjs`);
run('node scripts/build-native-addon.js');
console.log('macOS arm64 setup complete.');
