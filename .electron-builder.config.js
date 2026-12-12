require('dotenv').config();

function getBuildTime() {
  return process.env.BUILD_TIME || new Date().getTime();
}

module.exports = async function () {
  const fs = require('fs');
  const path = require('path');
  const {getVersion} = await import('./version/getVersion.mjs');
  const localElectronDist = path.join(__dirname, 'node_modules/electron/dist');
  const config = {
    productName: 'ChromePower',
    appId: 'com.chrome-power.mac',
    ...(fs.existsSync(path.join(localElectronDist, 'Electron.app'))
      ? {electronDist: localElectronDist}
      : {}),
    directories: {
      output: 'dist',
      buildResources: 'buildResources',
    },
    nodeGypRebuild: false,
    npmRebuild: false,
    files: [
      'packages/**/dist/**',
      'packages/**/assets/**',
      'packages/companion-extension/**',
      'migrations',
      'package.json',
      'buildResources/**/*',
    ],
    extraResources: [
      {
        from: 'migrations',
        to: 'app/migrations',
      },
      {
        from: 'assets',
        to: 'app/assets',
      },
      {
        from: 'packages/companion-extension',
        to: 'app/companion-extension',
      },
      {
        from: 'buildResources',
        to: 'buildResources',
        filter: ['*.png', '*.icns'],
      },
    ],
    extraMetadata: {
      version: getVersion(),
      main: './packages/main/dist/index.cjs',
    },
    asar: true,
    asarUnpack: '**/*.node',

    mac: {
      timestamp: false,
      icon: 'buildResources/icon.icns',
      notarize: false,
      identity: process.env.APPLE_IDENTITY || null,
      target: [
        {
          target: 'dmg',
          arch: ['arm64'],
        },
        {
          target: 'zip',
          arch: ['arm64'],
        },
      ],
      category: 'public.app-category.developer-tools',
      hardenedRuntime: false,
      gatekeeperAssess: false,
      darkModeSupport: true,
      entitlements: 'buildResources/entitlements.mac.plist',
      entitlementsInherit: 'buildResources/entitlements.mac.plist',
      artifactName: '${productName}-${version}-arm64-mac-' + getBuildTime() + '.${ext}',
    },
    dmg: {
      sign: false,
      writeUpdateInfo: false,
      format: 'ULFO',
    },
    afterPack: async context => {
      const fs = require('fs');
      const path = require('path');
      const {execSync} = require('child_process');
      const {appOutDir} = context;
      const appName = context.packager.appInfo.productFilename;
      const appBundlePath = path.join(appOutDir, `${appName}.app`);

      const sourcePath = path.join(
        __dirname,
        'packages/main/src/native-addon/build/Release/darwin-arm64/window-addon.node',
      );
      const targetDir = path.join(
        appBundlePath,
        'Contents/Resources/app.asar.unpacked/node_modules/window-addon',
      );
      const targetPath = path.join(targetDir, 'window-addon.node');

      if (fs.existsSync(sourcePath)) {
        fs.mkdirSync(targetDir, {recursive: true});
        fs.copyFileSync(sourcePath, targetPath);
      }

      if (!process.env.APPLE_IDENTITY && fs.existsSync(appBundlePath)) {
        try {
          execSync(`codesign --force --deep --sign - "${appBundlePath}"`, {stdio: 'inherit'});
        } catch (err) {
          console.warn('Warning: ad-hoc codesign afterPack failed:', err.message);
        }
      }
    },
  };

  return config;
};
