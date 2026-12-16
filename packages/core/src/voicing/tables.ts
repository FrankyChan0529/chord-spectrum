/**
 * 声部进行代价权重（设计稿 4.3.2，表版本 v1.1）。
 */
export const VOICING_TABLE_VERSION = 'v1.1';

export const VOICING_COST = {
  alpha: 1.0,
  beta: 0.15,
  gamma: 0.4,
  delta: 0.8,
  epsilon: 0.6,
  zeta: 0.8,
  eta: 1.2,
  center: 60,
  maxGap: 12,
  maxOpenGap: 19,
  maxVoices: 5,
  minVoices: 3,
} as const;

export const DEFAULT_VOICING_RANGE: [number, number] = [48, 84];
