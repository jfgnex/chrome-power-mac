import {Button, Tag, Divider} from 'antd';
import {ReloadOutlined} from '@ant-design/icons';
import type {FingerprintConfig} from '../../../../../../shared/types/common';

interface FingerprintInfoProps {
  fingerprints: FingerprintConfig;
  onRandomize?: () => void;
}

const FingerprintInfo = ({fingerprints, onRandomize}: FingerprintInfoProps) => {
  const rows: {label: string; value: string}[] = [
    {label: '内核引擎', value: `${fingerprints.kernelType || 'fingerprint-chromium'} (${fingerprints.kernelVersion || '148'})`},
    {label: '指纹种子 Seed', value: String(fingerprints.seed ?? '自动生成')},
    {label: '操作系统', value: `${fingerprints.osPlatform || 'macos'} ${fingerprints.osVersion || '15.2.0'} (${fingerprints.architecture || 'arm'})`},
    {label: 'User-Agent', value: fingerprints.ua || '-'},
    {label: '语言 / 界面', value: fingerprints.isIpCreateLanguage !== false ? '跟随出口 IP' : fingerprints.languages || 'en-US,en'},
    {label: '时区', value: fingerprints.isIpCreateTimeZone !== false ? '跟随出口 IP' : fingerprints.timeZone || 'America/Los_Angeles'},
    {label: 'WebRTC', value: fingerprints.webRTC === 1 ? '真实 IP' : fingerprints.webRTC === 2 ? '禁用' : '替换出口 IP (防泄漏)'},
    {label: '地理位置', value: fingerprints.position === 2 ? '禁止' : fingerprints.isIpCreatePosition !== false ? '跟随出口 IP' : `${fingerprints.lat}, ${fingerprints.lng}`},
    {label: '屏幕分辨率', value: fingerprints.resolutionType === 'follow' ? '跟随屏幕' : `${fingerprints.openWidth || 1440}×${fingerprints.openHeight || 900} (@${fingerprints.devicePixelRatio || 2}x)`},
    {label: 'Canvas / WebGL', value: `${fingerprints.canvas === 1 ? '真实' : '噪声'} / ${fingerprints.webGL === 1 ? '真实' : '噪声'}`},
    {label: 'GPU 渲染器', value: fingerprints.webGLRender || '-'},
    {label: 'Audio / Rects', value: `${fingerprints.audioContext === 1 ? '真实' : '噪声'} / ${fingerprints.clientRects === 1 ? '真实' : '噪声'}`},
    {label: '硬件并发 / 内存', value: `${fingerprints.hardwareConcurrency || 8} 核 / ${fingerprints.deviceMemory || 16} GB`},
    {label: '设备名 / MAC', value: `${fingerprints.deviceName || '-'} · ${fingerprints.macAddr || '-'}`},
  ];

  return (
    <div className="mac-group-card p-4 h-fit sticky top-0">
      <div className="flex items-center justify-between mb-3">
        <div>
          <div className="text-[14px] font-semibold">指纹摘要预览</div>
          <div className="text-[11px]" style={{color: 'var(--mac-text-secondary)'}}>
            实时同步至 Fingerprint Chromium 内核
          </div>
        </div>
        {onRandomize && (
          <Button size="small" type="primary" ghost icon={<ReloadOutlined />} onClick={onRandomize}>
            随机生成
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        <Tag color="blue" bordered={false}>arm64 原生</Tag>
        <Tag color={fingerprints.portScanProtect !== false ? 'green' : 'default'} bordered={false}>
          端口扫描防护
        </Tag>
        <Tag color="purple" bordered={false}>
          {fingerprints.fontsMode === 1 ? '真实字体' : `隔离字体 (${fingerprints.customFonts?.length || 0})`}
        </Tag>
      </div>

      <Divider className="my-2" />

      <div className="space-y-2 text-[12px]">
        {rows.map(r => (
          <div key={r.label} className="flex justify-between gap-3 py-1 border-b last:border-b-0" style={{borderColor: 'var(--mac-border)'}}>
            <span className="shrink-0" style={{color: 'var(--mac-text-secondary)'}}>{r.label}</span>
            <span className="font-mono-mac text-right break-all opacity-90">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default FingerprintInfo;
