/**
 * 旋律贴合与生成常量表（设计稿 4.7，表版本 v1.1）。
 */
import type { MelodyPresetId } from '../project';

export const MELODY_TABLE_VERSION = 'v1.1';

export const MELODY_WEIGHTS = {
  metrical: { strong1: 1.0, strong3: 0.85, beat: 0.65, offbeat: 0.5 },
  durBase: 0.7,
  durScale: 0.3,
  durMax: 1.6,
  velBase: 0.85,
  velScale: 0.3,
  stepwiseMaxTicks: 960,
  stepwiseMaxSemitones: 2,
  tensionPassingMaxTicks: 480,
  cadenceChordTone: 0.04,
  cadenceColor: 0.02,
  cadenceWeak: -0.04,
} as const;

export const ROLE_Q: Readonly<Record<string, number>> = {
  chordTone: 1.0,
  colorTone: 0.9,
  passingOrNeighbor: 0.78,
  tensionPassing: 0.55,
  caution: 0.35,
  clash: 0.12,
  clashHard: 0.1,
};

export const ROLE_LABELS: Readonly<Record<string, string>> = {
  chordTone: '和弦音',
  colorTone: '可用色彩音',
  passingOrNeighbor: '级进外音',
  tensionPassing: '张力经过音',
  caution: '需注意',
  clash: '冲突音',
  unharmonized: '未配和弦',
};

export const FIT_LEVELS = [
  { min: 85, label: '非常适配' },
  { min: 70, label: '比较适配' },
  { min: 55, label: '基本适配' },
  { min: 35, label: '略不适配' },
  { min: 0, label: '似乎不适配' },
] as const;

export type FitLevel = (typeof FIT_LEVELS)[number]['label'] | '未配和弦';

export function fitLevelOf(score: number): FitLevel {
  for (const level of FIT_LEVELS) {
    if (score >= level.min) return level.label;
  }
  return '似乎不适配';
}

export const GENERATOR_WEIGHTS = {
  q: 0.42,
  curve: 0.22,
  motif: 0.2,
  singability: 0.16,
  noise: 0.1,
  qRetry: 0.6,
  centerRange: 0.5,
  curveT: 5,
  curveV: 2,
  leapMaxDefault: 7,
  leapMaxWide: 12,
} as const;

export interface MelodyPresetDef {
  id: MelodyPresetId;
  name: string;
  densityMul: number;
  leapProbability: number;
  maxLeap: number;
  swing: number;
}

export const MELODY_PRESETS: Readonly<Record<MelodyPresetId, MelodyPresetDef>> = {
  lyrical: { id: 'lyrical', name: '抒情', densityMul: 0.9, leapProbability: 0.15, maxLeap: 7, swing: 0.5 },
  groove: { id: 'groove', name: '轻快律动', densityMul: 1.15, leapProbability: 0.2, maxLeap: 7, swing: 0.56 },
  bright_leaps: { id: 'bright_leaps', name: '明亮跳进', densityMul: 1.0, leapProbability: 0.35, maxLeap: 9, swing: 0.5 },
  cinematic: { id: 'cinematic', name: '电影宽广', densityMul: 0.75, leapProbability: 0.3, maxLeap: 12, swing: 0.5 },
  jazz: { id: 'jazz', name: '爵士即兴', densityMul: 1.2, leapProbability: 0.25, maxLeap: 8, swing: 0.58 },
};

/** 和弦可用色彩音 / avoid 音（相对根音半音数）。 */
export interface ColorSets {
  color: Map<number, number>;
  avoid: Set<number>;
}

export const STATIC_COLOR_SETS: Readonly<Record<string, { color: number[]; avoid: number[] }>> = {
  major: { color: [2, 9, 11], avoid: [5] },
  maj7: { color: [2, 6, 9], avoid: [5] },
  minor: { color: [2, 5, 9], avoid: [] },
  m6: { color: [2, 5], avoid: [] },
  mMaj7: { color: [2, 6, 9], avoid: [5] },
  dominant: { color: [2, 6, 9, 1, 3, 8], avoid: [5] },
  sus: { color: [9, 10], avoid: [4] },
  halfDim: { color: [2, 5, 8], avoid: [] },
  dim: { color: [2, 5, 8], avoid: [] },
  aug: { color: [2, 10], avoid: [] },
};

export const TENSION_COLOR_PCS = new Set([1, 3, 8]);
