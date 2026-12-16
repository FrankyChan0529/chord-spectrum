/**
 * 12 个色彩走向预设（设计稿 3.8.5，模板版本 v1.1）。
 */
import type { ColorTrajectoryPreset } from '../project';

type PresetEnding = 'closed' | 'open' | 'curve';

interface PresetSeed {
  id: string;
  name: string;
  family: ColorTrajectoryPreset['family'];
  v: number[];
  t: number[];
  defaultEnding: PresetEnding;
}

const POSITIONS = [0, 0.25, 0.5, 0.75, 1] as const;

const SEEDS: readonly PresetSeed[] = [
  { id: 'bright_calm', name: '明亮安稳', family: 'bright', v: [78, 80, 82, 80, 82], t: [22, 24, 28, 24, 18], defaultEnding: 'closed' },
  { id: 'warm_build', name: '温暖渐进', family: 'bright', v: [58, 64, 70, 76, 74], t: [24, 30, 40, 50, 42], defaultEnding: 'closed' },
  { id: 'hymn_settle', name: '咏叹收束', family: 'bright', v: [72, 74, 76, 78, 76], t: [50, 42, 34, 26, 16], defaultEnding: 'closed' },
  { id: 'build_to_peak', name: '蓄势推高', family: 'arc', v: [52, 58, 66, 76, 70], t: [22, 32, 48, 68, 60], defaultEnding: 'curve' },
  { id: 'peak_release', name: '高潮释放', family: 'arc', v: [60, 68, 78, 74, 70], t: [30, 42, 62, 78, 30], defaultEnding: 'closed' },
  { id: 'cinematic_arc', name: '电影起伏', family: 'arc', v: [42, 56, 72, 64, 74], t: [28, 44, 62, 74, 38], defaultEnding: 'closed' },
  { id: 'introspective', name: '内省微暗', family: 'lightdark', v: [48, 44, 40, 42, 38], t: [28, 36, 42, 46, 38], defaultEnding: 'open' },
  { id: 'fall_to_dark', name: '明转暗', family: 'lightdark', v: [72, 64, 54, 44, 38], t: [30, 38, 46, 56, 50], defaultEnding: 'open' },
  { id: 'rise_to_light', name: '暗涌回暖', family: 'lightdark', v: [38, 46, 58, 70, 78], t: [58, 54, 46, 38, 28], defaultEnding: 'closed' },
  { id: 'suspended', name: '悬置未决', family: 'ambient', v: [54, 52, 48, 50, 46], t: [44, 56, 68, 72, 78], defaultEnding: 'open' },
  { id: 'dreamy_float', name: '梦幻漂浮', family: 'ambient', v: [62, 68, 64, 70, 66], t: [32, 40, 36, 42, 38], defaultEnding: 'open' },
  { id: 'bluesy_groove', name: '律动蓝调', family: 'ambient', v: [46, 52, 50, 58, 52], t: [40, 48, 44, 54, 36], defaultEnding: 'curve' },
];

export const COLOR_TRAJECTORY_PRESETS: readonly ColorTrajectoryPreset[] = SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  family: seed.family,
  version: 1,
  v: seed.v.map((value, index) => ({ pos: POSITIONS[index] ?? 0, value })),
  t: seed.t.map((value, index) => ({ pos: POSITIONS[index] ?? 0, value })),
  defaultEnding: seed.defaultEnding,
  melodyBias: {},
}));

export const COLOR_PRESET_FAMILY_NAMES: Readonly<Record<string, string>> = {
  bright: '明亮系',
  arc: '起伏系',
  lightdark: '明暗系',
  ambient: '氛围与张力系',
};

export function getColorPreset(id: string): ColorTrajectoryPreset | undefined {
  return COLOR_TRAJECTORY_PRESETS.find((preset) => preset.id === id);
}
