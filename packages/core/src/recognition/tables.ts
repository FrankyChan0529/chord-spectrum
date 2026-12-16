/**
 * 识别算法常量表（设计稿 4.2.2，表版本 v1.1）。
 * 评分权重、低音契合、置信度与预览上限集中于此，调整需同步 docs/calibration。
 */
import type { ToneRole } from '../theory';

export const RECOGNITION_TABLE_VERSION = 'v1.1';

export const SCORE_WEIGHTS = {
  coverage: 1.0,
  bassFit: 0.12,
  keyFit: 0.06,
  extrasPenalty: 0.28,
  complexityPenalty: 0.04,
} as const;

export const BASS_FIT = {
  /** 低音为根音（原位） */
  root: 1.0,
  /** 低音为和弦音（转位） */
  inversion: 0.85,
  /** 低音非和弦音（斜线候选） */
  slash: 0.5,
} as const;

/** 根音省略时根音权重从 1.0 降为 0.35（设计稿 4.2.2） */
export const ROOTLESS_ROOT_WEIGHT = 0.35;
/** 根音省略候选与有根音候选比较时的先验折减 */
export const ROOTLESS_PRIOR = 0.94;

export const CONFIDENCE_WEIGHTS = {
  match: 0.7,
  margin: 0.3,
  /** margin = clamp((Score_1 − Score_2) / 0.04, 0, 1) */
  marginDivisor: 0.04,
} as const;

export const TONE_WEIGHTS: Readonly<Record<ToneRole, number>> = {
  root: 1.0,
  third: 1.5,
  suspension: 1.5,
  fifth: 0.35,
  seventh: 1.0,
  extension: 0.7,
  alteredFifth: 0.8,
  alteredExtension: 0.8,
};

/** 识别命名的候选覆盖下限（音数 > 6 且低于此值时视为复合音组） */
export const NON_TERTIAN_COVERAGE_MIN = 0.6;
/** 2 个音级预览的置信度上限 */
export const PREVIEW_CONFIDENCE_CAP = 0.3;
export const CONFIDENCE_HIGH_MIN = 0.7;
export const CONFIDENCE_AMBIGUOUS_MIN = 0.4;
export const DEFAULT_MAX_CANDIDATES = 3;
