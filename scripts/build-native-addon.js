#!/usr/bin/env node
/**
 * macOS Apple Silicon (arm64) native addon builder for window-addon.node
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

if (process.platform !== 'darwin') {
  console.warn('ChromePower Mac Native targets macOS Apple Silicon (darwin/arm64).');
  process.exit(0);
}

const root = path.join(__dirname, '..');
const nativeAddonDir = path.join(root, 'packages/main/src/native-addon');
const releaseDir = path.join(nativeAddonDir, 'build/Release');
const targetDir = path.join(releaseDir, 'darwin-arm64');
const sourcePath = path.join(releaseDir, 'window-addon.node');
const targetAddonPath = path.join(targetDir, 'window-addon.node');
const electronPkg = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/electron/package.json'), 'utf8'));

try {
  execSync(
    `npx node-gyp rebuild --target=${electronPkg.version} --arch=arm64 --dist-url=https://electronjs.org/headers --runtime=electron`,
    { cwd: nativeAddonDir, stdio: 'inherit' },
  );
  if (!fs.existsSync(sourcePath)) {
    throw new Error('window-addon.node not produced by node-gyp');
  }
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(sourcePath, targetAddonPath);
  console.log(`Built native addon: ${targetAddonPath}`);
} catch (error) {
  console.error('Native addon build failed:', error.message);
  process.exit(1);
}
