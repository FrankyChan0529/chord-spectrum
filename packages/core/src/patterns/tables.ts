/**
 * 伴奏型与低音预设表（设计稿 3.10、4.6，表版本 v1.1）。
 */
export const PATTERNS_TABLE_VERSION = 'v1.1';

export const SUBDIVISION_TICKS: Readonly<Record<string, number>> = {
  '1/4': 960,
  '1/8': 480,
  '1/8t': 320,
  '1/16': 240,
};

export interface PatternPreset {
  id: string;
  name: string;
  kind: 'block' | 'arp';
  description: string;
}

export const PATTERN_PRESETS: readonly PatternPreset[] = [
  { id: 'block_long', name: '长音柱式', kind: 'block', description: '每小节起点持续整小节' },
  { id: 'block_half', name: '二分柱式', kind: 'block', description: '每两拍触发完整和弦' },
  { id: 'block_quarter', name: '四分柱式', kind: 'block', description: '每拍触发完整和弦' },
  { id: 'block_syncopated', name: '切分柱式', kind: 'block', description: '强拍与后半拍组合' },
  { id: 'arp_up', name: '上行分解', kind: 'arp', description: '由低到高依次拨奏' },
  { id: 'arp_down', name: '下行分解', kind: 'arp', description: '由高到低依次拨奏' },
  { id: 'arp_up_down', name: '上下行分解', kind: 'arp', description: '上行后回落' },
  { id: 'arp_alberti', name: '阿尔贝蒂', kind: 'arp', description: '低-高-中-高循环' },
];

export const BASS_PRESETS: readonly { id: string; name: string; description: string }[] = [
  { id: 'bass_root_long', name: '长根音', description: '每块起点一个长根音' },
  { id: 'bass_root_fifth', name: '根-五交替', description: '根音与五音交替支撑' },
  { id: 'bass_quarter_pulse', name: '四分推进', description: '每拍推进，强弱拍八度/五音交替' },
];

export const BASS_RANGE: [number, number] = [28, 60];
export const BASS_CENTER = 40;

export const PATTERN_BASE_VELOCITY = 96;
