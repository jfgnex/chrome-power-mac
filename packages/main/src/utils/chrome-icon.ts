import {join} from 'path';
import {existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync} from 'fs';
import {app} from 'electron';
import {execSync} from 'child_process';
import {createLogger} from '../../../shared/utils/logger';
import {MAIN_LOGGER_LABEL} from '../constants';
import sharp from 'sharp';

const logger = createLogger(MAIN_LOGGER_LABEL);

export async function generateChromeIcon(profileDir: string, tag: string | number): Promise<string> {
  const macChromeIcoPath = join(profileDir, 'Default', 'Google Profile.icns');

  try {
    const targetDir = join(profileDir, 'Default');
    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, {recursive: true});
    }

    const tempPngPath = join(targetDir, 'temp_icon.png');
    const outputPngPath = join(targetDir, 'modified_icon.png');

    const pngIconPaths = [
      join(app.isPackaged ? process.resourcesPath : process.cwd(), 'buildResources', 'icon.png'),
      join(app.isPackaged ? process.resourcesPath : process.cwd(), 'assets', 'icon.png'),
    ];

    const sourceIconPath = pngIconPaths.find(p => existsSync(p)) || '';
    if (!sourceIconPath) {
      logger.error('Icon PNG not found in buildResources or assets');
      return '';
    }

    writeFileSync(tempPngPath, readFileSync(sourceIconPath));

    const resizedBuf = await sharp(tempPngPath).resize(256, 256).png().toBuffer();
    const width = 256;
    const height = 256;
    const tagHeight = Math.floor(height * 0.25);
    const tagY = height - tagHeight;

    const svgBuffer = Buffer.from(`
      <svg width="${width}" height="${height}">
        <rect x="0" y="${tagY}" width="${width}" height="${tagHeight}" fill="#0A84FF" rx="4" />
        <text
          x="${width / 2}"
          y="${tagY + tagHeight * 0.82}"
          font-family="-apple-system, BlinkMacSystemFont, Helvetica"
          font-size="${Math.max(12, Math.floor(tagHeight * 0.72))}"
          font-weight="bold"
          fill="white"
          text-anchor="middle"
        >${tag.toString().slice(0, 6)}</text>
      </svg>
    `);

    await sharp(resizedBuf).composite([{input: svgBuffer}]).png().toFile(outputPngPath);
    execSync(`sips -s format icns "${outputPngPath}" --out "${macChromeIcoPath}"`, {stdio: 'ignore'});

    for (const tmp of [tempPngPath, outputPngPath]) {
      if (existsSync(tmp)) unlinkSync(tmp);
    }

    return macChromeIcoPath;
  } catch (error) {
    logger.error(`Failed to generate macOS profile icon: ${error}`);
    return '';
  }
}
