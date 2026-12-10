import {EventEmitter} from 'events';
import {createLogger} from '../../../shared/utils/logger';
import type {SafeAny} from '../../../shared/types/db';

const logger = createLogger('iohook-wrapper');

class IOhookMacOSAdapter extends EventEmitter {
  private iohookMacOS: SafeAny;
  private isStarted = false;

  constructor(iohookMacOS: SafeAny) {
    super();
    this.iohookMacOS = iohookMacOS;
    this.setupEventForwarding();
  }

  private setupEventForwarding(): void {
    this.iohookMacOS.on('mouseMoved', (event: SafeAny) => {
      this.emit('mousemove', {x: event.x, y: event.y, type: 'mousemove'});
    });

    this.iohookMacOS.on('leftMouseDown', (event: SafeAny) => {
      this.emit('mousedown', {x: event.x, y: event.y, button: 1, clicks: 1, type: 'mousedown'});
    });

    this.iohookMacOS.on('leftMouseUp', (event: SafeAny) => {
      this.emit('mouseup', {x: event.x, y: event.y, button: 1, clicks: 1, type: 'mouseup'});
    });

    this.iohookMacOS.on('rightMouseDown', (event: SafeAny) => {
      this.emit('mousedown', {x: event.x, y: event.y, button: 2, clicks: 1, type: 'mousedown'});
    });

    this.iohookMacOS.on('rightMouseUp', (event: SafeAny) => {
      this.emit('mouseup', {x: event.x, y: event.y, button: 2, clicks: 1, type: 'mouseup'});
    });

    this.iohookMacOS.on('keyDown', (event: SafeAny) => {
      this.emit('keydown', {
        keycode: event.keyCode,
        rawcode: event.keyCode,
        type: 'keydown',
        altKey: event.modifiers?.option || false,
        ctrlKey: event.modifiers?.control || false,
        metaKey: event.modifiers?.command || false,
        shiftKey: event.modifiers?.shift || false,
      });
    });

    this.iohookMacOS.on('keyUp', (event: SafeAny) => {
      this.emit('keyup', {
        keycode: event.keyCode,
        rawcode: event.keyCode,
        type: 'keyup',
        altKey: event.modifiers?.option || false,
        ctrlKey: event.modifiers?.control || false,
        metaKey: event.modifiers?.command || false,
        shiftKey: event.modifiers?.shift || false,
      });
    });

    this.iohookMacOS.on('scrollWheel', (event: SafeAny) => {
      this.emit('mousewheel', {
        x: event.x || 0,
        y: event.y || 0,
        rotation: event.deltaY || 0,
        direction: 3,
        amount: Math.abs(event.deltaY || 0),
        type: 'mousewheel',
      });
    });
  }

  start(): void {
    if (this.isStarted) return;
    const permissions = this.iohookMacOS.checkAccessibilityPermissions?.();
    if (permissions && !permissions.hasPermissions) {
      this.iohookMacOS.requestAccessibilityPermissions?.();
      throw new Error(
        '需要辅助功能权限：请在“系统设置 -> 隐私与安全性 -> 辅助功能”中允许 ChromePower。',
      );
    }
    this.iohookMacOS.startMonitoring();
    this.isStarted = true;
  }

  stop(): void {
    if (!this.isStarted) return;
    this.iohookMacOS.stopMonitoring();
    this.isStarted = false;
  }

  useRawcode(): void {
    // No-op on macOS
  }
}

let iohookModule: SafeAny = null;

export function loadIOhook(): SafeAny | null {
  if (iohookModule) return iohookModule;
  try {
    // Optional macOS global hook module
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const iohookMacOS = require('iohook-macos');
    iohookModule = new IOhookMacOSAdapter(iohookMacOS);
    logger.info('iohook-macos loaded for macOS');
    return iohookModule;
  } catch {
    logger.info('iohook-macos not installed; falling back to CDP multi-window sync');
    return null;
  }
}

export function getIOhook(): SafeAny | null {
  return iohookModule;
}
