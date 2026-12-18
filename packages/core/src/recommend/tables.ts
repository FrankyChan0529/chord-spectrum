/**
 * 推荐算法常量表（设计稿 4.5，表版本 v1.1 初值）。
 */
import type { EndingMode, Tier } from '../project';

export const RECOMMEND_TABLE_VERSION = 'v1.1';

export const NEXT_WEIGHTS = {
  colorBase: 0.46,
  colorExplore: -0.14,
  func: 0.25,
  voiceLead: 0.2,
  noveltyBase: 0.04,
  noveltyExplore: 0.14,
  simple: 0.05,
} as const;

export const PATH_WEIGHTS = {
  color: 0.55,
  functional: 0.2,
  voiceLead: 0.15,
  novelty: 0.05,
  simple: 0.05,
  melodyDefault: 0.3,
  melodyFirstNoTarget: 0.45,
  openMelodyWeight: 0.35,
} as const;

export const OPENING_WEIGHTS = { color: 0.5, prior: 0.34, simple: 0.12, novelty: 0.04 } as const;
export const OPENING_DEFAULT_TARGET = { v: 75, t: 20 } as const;

/** 用户可选的推荐依据（单步推荐）。 */
export type RecommendFocus = 'balanced' | 'curve' | 'melody' | 'connection' | 'novelty';

export interface NextFocusWeights {
  color: number;
  func: number;
  voiceLead: number;
  novelty: number;
  simple: number;
}

/** 下一和弦推荐的依据权重（均为 0–1，便于界面展示统一推荐分）。 */
export const FOCUS_WEIGHTS: Readonly<Record<Exclude<RecommendFocus, 'balanced'>, NextFocusWeights>> = {
  curve: { color: 0.62, func: 0.18, voiceLead: 0.1, novelty: 0.04, simple: 0.06 },
  melody: { color: 0.34, func: 0.22, voiceLead: 0.24, novelty: 0.1, simple: 0.1 },
  connection: { color: 0.24, func: 0.36, voiceLead: 0.28, novelty: 0.06, simple: 0.06 },
  novelty: { color: 0.24, func: 0.16, voiceLead: 0.12, novelty: 0.38, simple: 0.1 },
};

export interface OpeningFocusWeights {
  color: number;
  prior: number;
  simple: number;
  novelty: number;
}

export const OPENING_FOCUS_WEIGHTS: Readonly<Record<Exclude<RecommendFocus, 'balanced'>, OpeningFocusWeights>> = {
  curve: { color: 0.62, prior: 0.22, simple: 0.08, novelty: 0.08 },
  melody: { color: 0.42, prior: 0.26, simple: 0.2, novelty: 0.12 },
  connection: { color: 0.5, prior: 0.3, simple: 0.12, novelty: 0.08 },
  novelty: { color: 0.32, prior: 0.18, simple: 0.1, novelty: 0.4 },
};

/** 推荐依据对应的旋律权重；均衡沿用项目设置。 */
export function focusMelodyWeight(focus: RecommendFocus | undefined, fallback: number): number {
  if (focus === 'melody') return 0.5;
  if (focus === 'curve' || focus === 'connection') return 0.2;
  if (focus === 'novelty') return 0.15;
  return fallback;
}

export const ROOT_MOTION: readonly { diff: number[]; score: number }[] = [
  { diff: [5], score: 1.0 },
  { diff: [2, 10], score: 0.72 },
  { diff: [3, 4], score: 0.64 },
  { diff: [8, 9], score: 0.58 },
  { diff: [6], score: 0.35 },
  { diff: [0], score: 0.2 },
];

export const OTHER_ROOT_MOTION = 0.5;

export const FUNCTION_TRANSITION: Readonly<Record<string, number>> = {
  'D>T': 1.0,
  'D>T_deceptive': 0.8,
  'S>D': 0.95,
  'T>S': 0.85,
  'T>D': 0.75,
  'S>T': 0.55,
  same: 0.45,
  color: 0.55,
};

export const NOVELTY_RECENCY = { last1: 0.8, last2: 0.5, last4: 0.25, firstUse: 0.2 } as const;

export const CADENCE_BIAS = {
  closed: {
    tonic: 0.1,
    tonic7: 0.08,
    vi: 0.03,
    IV: 0.02,
    V: 0,
    V7: 0,
    vii: -0.08,
    other: -0.04,
  },
  open: { V: 0.1, sus: 0.06, tonic: -0.04 },
} as const;

export const EXPLORATION_MIN = 0;
export const EXPLORATION_MAX = 1;
export const MELODY_WEIGHT_MAX = 0.5;
export const DEFAULT_NEXT_LIMIT = 5;
export const DEFAULT_BEAM_WIDTH = 16;
export const CANDIDATES_PER_SLOT = 16;
export const DEFAULT_PLAN_LIMIT = 5;

/** 演示默认每档可用品质数量；高阶档为控制束搜索耗时，路径搜索使用精选高阶品质子集。 */
export const PATH_QUALITY_IDS: Readonly<Record<Tier, readonly string[]>> = {
  basic: ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4', 'add9', '6'],
  extended: [
    'maj', 'min', 'dim', 'aug', 'sus2', 'sus4', 'add9', '6',
    'maj7', 'm7', '7', 'm7b5', 'dim7', 'mMaj7', 'maj9', 'm9', '9', 'm11', '13', '69', '7sus4', 'm6',
  ],
  advanced: [
    'maj', 'min', 'dim', 'aug', 'sus2', 'sus4', 'add9', '6',
    'maj7', 'm7', '7', 'm7b5', 'dim7', 'mMaj7', 'maj9', 'm9', '9', 'm11', '13', '69', '7sus4', 'm6',
    '7b9', '7#9', '7#11', '7b13', '7alt', '7b5', '7#5', '9#11', '13#11', 'maj7#11', 'maj9#11', 'mMaj9', 'm69',
  ],
};

export type { EndingMode };
