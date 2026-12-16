/**
 * 情绪模型常量表（设计稿 2.5，表版本 v1.1）。
 * Q_V / D 按品质 id；U / X / C_V 在 score.ts 中按级数与调性关系计算。
 */
import type { Mode } from '../theory';

export const EMOTION_TABLE_VERSION = 'v1.1';

export const EMOTION_FORMULA = {
  vBase: 80,
  tD: 0.55,
  tU: 0.45,
  tX: 0.35,
  deltaVLimit: 15,
  deltaTLimit: 20,
  sampleTicks: 240,
  settleRatio: 0.65,
  settleMinBeats: 2,
} as const;

export const FIT_PARAMS = {
  vScale: 12,
  tScale: 15,
  coeff: 0.25,
} as const;

export const QUADRANT_THRESHOLDS = { vBright: 62, tHigh: 50 } as const;

/** 明暗 V 的品质偏移 Q_V（设计稿 2.5.3 a）。 */
export const Q_V: Readonly<Record<string, number>> = {
  maj: 0, min: -24, dim: -34, aug: -12, sus2: 0, sus4: -4, add9: 4, '6': 2,
  maj7: 4, m7: -20, '7': 1, m7b5: -30, dim7: -38, mMaj7: -26, maj9: 5, m9: -16, '9': 2,
  m11: -18, '13': 2, '69': 4, '7sus4': -2, m6: -16,
  '7b9': 1, '7#9': 1, '7#11': 1, '7b13': 1, '7alt': 1, '7b5': 1, '7#5': 1,
  '9b13': 2, '13b9': 2, '13#9': 2, '9#11': 2, '13#11': 2, '7b9b13': 1, '7#9b13': 1,
  '7b9#11': 1, '7#9#11': 1, '7b13#11': 1, '7sus4b9': -2, '9sus4': 0, '13sus4': 0,
  'maj7#11': 4, 'maj9#11': 5, maj13: 5, 'maj13#11': 5, mMaj9: -26, m69: -14, madd9: -20,
  madd11: -22, augMaj7: -12, maj7no5: 4, '7no5': 1, m7no5: -20, maj9no5: 5, m9no5: -16,
  '9no5': 2, '13no5': 2, '9sus4no5': 0, '69no5': 4, '7sus4no5': -2, add9no5: 4, '6no5': 2,
  madd9no5: -20, maj13no9: 5, '7#5b9': 1, '7#5#9': 1, '7b5b9': 1, m7b5add11: -30, dimMaj7: -36,
};

/** 感官不协和 D 的初值（设计稿 2.5.3 c）。 */
export const DISSONANCE_D: Readonly<Record<string, number>> = {
  maj: 12, min: 16, dim: 30, aug: 38, sus2: 20, sus4: 18, add9: 16, '6': 14,
  maj7: 28, m7: 24, '7': 46, m7b5: 52, dim7: 58, mMaj7: 36, maj9: 30, m9: 26, '9': 44,
  m11: 30, '13': 44, '69': 20, '7sus4': 30, m6: 18,
  '7b9': 58, '7#9': 56, '7#11': 52, '7b13': 52, '7alt': 64, '7b5': 50, '7#5': 50,
  '9b13': 52, '13b9': 58, '13#9': 56, '9#11': 50, '13#11': 50, '7b9b13': 60, '7#9b13': 58,
  '7b9#11': 58, '7#9#11': 56, '7b13#11': 54, '7sus4b9': 34, '9sus4': 32, '13sus4': 34,
  'maj7#11': 30, 'maj9#11': 32, maj13: 32, 'maj13#11': 34, mMaj9: 40, m69: 20, madd9: 20,
  madd11: 22, augMaj7: 40, maj7no5: 24, '7no5': 40, m7no5: 20, maj9no5: 26, m9no5: 24,
  '9no5': 38, '13no5': 40, '9sus4no5': 28, '69no5': 18, '7sus4no5': 26, add9no5: 14, '6no5': 12,
  madd9no5: 18, maj13no9: 30, '7#5b9': 58, '7#5#9': 58, '7b5b9': 56, m7b5add11: 54, dimMaj7: 56,
};

/** 调内大/小调级数的基础功能不稳定度 U（I ii iii IV V vi vii°）。 */
export const DIATONIC_U = [4, 24, 18, 22, 56, 10, 78] as const;

/** 语境修正：按乐器（设计稿 2.5.5）。 */
export const INSTRUMENT_COLOR_BIAS: Readonly<Record<string, { dv: number; dt: number }>> = {
  acoustic_grand_lite: { dv: 0, dt: 0 },
  acoustic_grand_hq: { dv: 0, dt: 0 },
  felt_piano: { dv: -2, dt: -3 },
  electric_piano: { dv: 2, dt: -3 },
  nylon_guitar: { dv: 2, dt: -1 },
  string_ensemble: { dv: 0, dt: 2 },
  warm_pad: { dv: -1, dt: -2 },
  organ: { dv: 1, dt: 1 },
  synth_pluck: { dv: 0, dt: 0 },
  lead_synth: { dv: 0, dt: 0 },
  glass_bell: { dv: 3, dt: -2 },
  finger_bass: { dv: 0, dt: 0 },
  synth_bass: { dv: 0, dt: 1 },
};

/** 角色/功能显示用的三段明暗与张力词（设计稿 2.5.2）。 */
export const V_LABELS = { low: '幽暗', mid: '柔和', high: '明亮' } as const;
export const T_LABELS = { low: '松弛', mid: '微悬', high: '紧绷' } as const;

/** 图标/关键词按 V/T 供「为什么是这个颜色」与检视器使用。 */
export const TONIC_MODE_LABELS: Readonly<Record<Mode, string>> = {
  major: '大调',
  minor: '小调',
  ionian: 'Ionian',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  aeolian: 'Aeolian',
  locrian: 'Locrian',
};
