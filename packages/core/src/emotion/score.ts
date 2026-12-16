/**
 * 和弦固有 V/T 评分与语境修正（设计稿 2.5.3–2.5.5、4.4）。
 */
import {
  analyzeChord,
  chordPcs,
  majorDegreeOfPc,
  pcOf,
  qualityById,
  qualityColorCounts,
  scalePcs,
  type ChordSymbol,
  type KeySig,
  type QualityDef,
} from '../theory';
import {
  DIATONIC_U,
  DISSONANCE_D,
  EMOTION_FORMULA,
  INSTRUMENT_COLOR_BIAS,
  Q_V,
  QUADRANT_THRESHOLDS,
  T_LABELS,
  V_LABELS,
} from './tables';

export interface InherentBreakdown {
  qV: number;
  cV: number;
  u: number;
  x: number;
  d: number;
  baseV: number;
  baseT: number;
}

function qualityOf(id: string): QualityDef {
  return qualityById(id);
}

/** 固有不协和 D。 */
export function dissonanceOf(qualityId: string): number {
  const exact = DISSONANCE_D[qualityId];
  if (exact !== undefined) return exact;
  const q = qualityOf(qualityId);
  if (q.family === 'altered') return 54;
  if (qualityId.includes('dim')) return 52;
  if (q.dominant) return 44;
  if (q.family === 'extended') return 30;
  if (q.family === 'seventh') return 26;
  return 18;
}

/** 品质的明暗偏移 Q_V。 */
export function valenceOffsetOf(qualityId: string): number {
  const exact = Q_V[qualityId];
  if (exact !== undefined) return exact;
  const q = qualityOf(qualityId);
  if (q.family === 'altered') return 1;
  if (q.dominant) return 2;
  return q.tones.some((tone) => tone.degree === 3 && tone.semitones === 3) ? -16 : 4;
}

function relationValenceOffset(chord: ChordSymbol, key: KeySig): number {
  const { relation } = analyzeChord(chord.rootPc, chord.quality, key);
  const { degree, accidental } = majorDegreeOfPc(key.tonicPc, chord.rootPc);
  if (relation === 'alteredDominant') return chord.quality === '7alt' ? -10 : -8;
  if (relation === 'tritoneSub') return -8;
  if (relation === 'secondaryDominant' || relation === 'secondaryLeadingTone') return 2;
  if (relation === 'borrowed') {
    const leadingDim = pcOf(chord.rootPc) === pcOf(key.tonicPc + 11) && (chord.quality === 'dim7' || chord.quality === 'm7b5');
    if (leadingDim) return 0;
    // 借用：先取调式互换级数偏移，再加借用额外 −4（与设计稿 2.5.4 表一致）
    let base = 0;
    if (degree === 3 && accidental === -1) base = -6;
    else if (degree === 7 && accidental === -1) base = 4;
    else if ((degree === 2 || degree === 6) && accidental === -1) base = -4;
    else if (degree === 4 && accidental === 0) base = 2; // iv
    return base - 4;
  }
  if (relation === 'diatonic') {
    const scale = scalePcs(key);
    const index = scale.findIndex((pc) => pc === pcOf(chord.rootPc));
    return index === 3 ? 2 : 0;
  }
  return 0;
}

function extensionComplexity(quality: QualityDef, relation: string): number {
  if (relation === 'alteredDominant') return 48;
  if (relation === 'tritoneSub') return 52;
  if (relation === 'secondaryDominant' || relation === 'secondaryLeadingTone') return 34;
  if (relation === 'borrowed') return 36;
  if (relation === 'chromatic') return qualityColorCounts(quality).extensions > 0 ? 30 : 18;
  const { extensions, alterations } = qualityColorCounts(quality);
  if (extensions > 0) return 30;
  if (alterations > 0 || quality.family === 'seventh') return 18;
  if (quality.family === 'suspended' || quality.family === 'added' || quality.family === 'sixth') return 8;
  return 0;
}

function diatonicU(quality: QualityDef, degreeIndex: number): number {
  const base = DIATONIC_U[degreeIndex] ?? 40;
  const id = quality.id;
  if (degreeIndex === 4) {
    if (quality.dominant) return 64;
    if (id === '7sus4' || id === '9sus4' || id === '13sus4') return 50;
    return base;
  }
  if (degreeIndex === 0) {
    if (id === 'maj7') return 6;
    if (id === 'add9') return 8;
    if (id === '6' || id === '69') return 6;
    if (id === 'aug') return 64;
    if (id === 'sus2') return 32;
    if (id === 'sus4') return 38;
    return base;
  }
  if (degreeIndex === 1) {
    if (quality.id === 'm7') return 23;
    if (id === 'm9') return 24;
    return base;
  }
  if (degreeIndex === 2) {
    if (id === 'm7') return 18;
    return base;
  }
  if (degreeIndex === 5) {
    if (id === 'm7') return 9;
    if (id === 'm9') return 10;
    return base;
  }
  if (degreeIndex === 6) {
    if (id === 'm7b5' || id === 'dim7') return 82;
    return base;
  }
  return base;
}

function uncertaintyOf(quality: QualityDef, chord: ChordSymbol, key: KeySig, relation: string): number {
  if (relation === 'secondaryDominant' || relation === 'secondaryLeadingTone') return 68;
  if (relation === 'tritoneSub') return 72;
  if (relation === 'alteredDominant') return 80;
  if (relation === 'borrowed') {
    const { degree, accidental } = majorDegreeOfPc(key.tonicPc, chord.rootPc);
    if (degree === 2 && accidental === -1) return 58;
    const leadingTone = pcOf(chord.rootPc) === pcOf(key.tonicPc + 11);
    if (leadingTone && (quality.id === 'dim7' || quality.id === 'm7b5')) return 78;
    return 34;
  }
  if (relation !== 'diatonic') return 40;
  const scale = scalePcs(key);
  const index = scale.findIndex((pc) => pc === pcOf(chord.rootPc));
  if (index < 0) return 40;
  return diatonicU(quality, index);
}

/** 固有 V/T 与分解项（不含语境修正）。 */
export function inherentEmotion(chord: ChordSymbol, key: KeySig): InherentBreakdown {
  const quality = qualityOf(chord.quality);
  const analysis = analyzeChord(chord.rootPc, chord.quality, key);
  const qV = valenceOffsetOf(chord.quality);
  const cV = relationValenceOffset(chord, key);
  const d = dissonanceOf(chord.quality);
  let u = uncertaintyOf(quality, chord, key, analysis.relation);
  let x = extensionComplexity(quality, analysis.relation);
  // 大调导音减七：借用自和声小调，按 vii°7 的张力处理
  const leadingDim = pcOf(chord.rootPc) === pcOf(key.tonicPc + 11) && (chord.quality === 'dim7' || chord.quality === 'm7b5');
  if (analysis.relation === 'borrowed' && leadingDim) {
    u = 78;
    x = 18;
  }
  const baseV = clamp(Math.round(EMOTION_FORMULA.vBase + qV + cV), 0, 100);
  const baseT = clamp(
    Math.round(EMOTION_FORMULA.tD * d + EMOTION_FORMULA.tU * u + EMOTION_FORMULA.tX * x),
    0,
    100,
  );
  return { qV, cV, u, x, d, baseV, baseT };
}

/** 语境输入（排列、前后和弦、乐器等）。 */
export interface EmotionContext {
  key: KeySig;
  instrumentId?: string;
  /** 实际排列的 MIDI 音高（升序或无序均可） */
  voicing?: number[];
  prevChord?: ChordSymbol | null;
  nextChord?: ChordSymbol | null;
  /** 块时长（拍）用于持续衰减 */
  durationBeats?: number;
}

export interface EmotionScore {
  valence: number;
  tension: number;
  baseV: number;
  baseT: number;
  deltaV: number;
  deltaT: number;
  quadrant: string;
  label: string;
  why: string[];
  breakdown: InherentBreakdown & { contextDeltaV: number; contextDeltaT: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function functionOf(chord: ChordSymbol, key: KeySig): string {
  const { relation } = analyzeChord(chord.rootPc, chord.quality, key);
  if (relation !== 'diatonic') return 'other';
  const scale = scalePcs(key);
  const index = scale.findIndex((pc) => pc === pcOf(chord.rootPc));
  if (index === 0 || index === 2 || index === 5) return 'T';
  if (index === 1 || index === 3) return 'S';
  if (index === 4 || index === 6) return 'D';
  return 'other';
}

function applyVoicingModifiers(voicing: number[], chord: ChordSymbol, add: (dv: number, dt: number, why: string) => void): void {
  if (voicing.length < 2) return;
  const sorted = [...voicing].sort((a, b) => a - b);
  const avg = sorted.reduce((sum, pitch) => sum + pitch, 0) / sorted.length;
  if (avg > 72) add(4, -3, '音区整体高于 C4 一个八度：更亮、更轻');
  else if (avg < 36) add(-4, 6, '音区整体低于 C3 一个八度：更暗、更重');
  const gaps = sorted.slice(1).map((pitch, index) => pitch - (sorted[index] ?? pitch));
  const avgGap = gaps.reduce((sum, gap) => sum + gap, 0) / Math.max(1, gaps.length);
  if (avgGap > 12) add(2, -4, '开放排列：通透、减少低音区摩擦');
  if (avgGap <= 5 && sorted.length >= 6) add(-2, 5, '密集排列且声部 ≥ 6：厚而紧');
  if (sorted.length === 2) add(-2, -4, '仅 2 个和弦音：更空、更轻');
  const rootPc = chord.rootPc;
  const tonePcs = chordPcs(chord);
  const counts = new Map<number, number>();
  for (const pitch of sorted) counts.set(pcOf(pitch), (counts.get(pcOf(pitch)) ?? 0) + 1);
  for (const [pc, count] of counts) if (pc !== rootPc && count > 1) add(0, 2, '重复根音以外的和弦音：声部加厚');
  const bassPc = pcOf(sorted[0] ?? 0);
  if (!tonePcs.includes(bassPc)) add(-4, 10, '非和弦低音：低音冲突带来色彩与不安');
  else if (bassPc !== rootPc) {
    const quality = qualityOf(chord.quality);
    const tone = quality.tones.find((item) => pcOf(chord.rootPc + item.semitones) === bassPc);
    if (tone?.degree === 5) add(0, 3, '五音在低音（第二转位）：稳定性下降');
    if (tone?.degree === 7) add(-1, 6, '七音在低音（第三转位）：趋向解决');
  }
}

function applyProgressionModifiers(
  chord: ChordSymbol,
  prev: ChordSymbol | null | undefined,
  key: KeySig,
  add: (dv: number, dt: number, why: string) => void,
): void {
  if (!prev) return;
  const interval = pcOf(chord.rootPc - prev.rootPc);
  if (interval === 6) add(-3, 6, '三全音根音进行：调性距离远，意外感强');
  if (interval === 4 || interval === 8) {
    const prevQuality = qualityOf(prev.quality);
    const curQuality = qualityOf(chord.quality);
    const prevMajor = !prevQuality.tones.some((tone) => tone.degree === 3 && tone.semitones === 3);
    const curMajor = !curQuality.tones.some((tone) => tone.degree === 3 && tone.semitones === 3);
    if (prevMajor === curMajor) add(-4, 6, '大三度关系色彩转位：突然的明暗切换');
  }
  if (interval === 1) add(0, 5, '上行半音根音进行：推力强');
  const prevFn = functionOf(prev, key);
  const curDeg = scalePcs(key).findIndex((pc) => pc === pcOf(chord.rootPc));
  const isTonic = curDeg === 0;
  if (prevFn === 'D' && isTonic) add(2, -8, '属功能解决到主和弦：张力明显释放');
  if (pcOf(prev.rootPc) === pcOf(chord.rootPc) && prev.quality === chord.quality) add(0, -5, '同一和弦持续：紧张自然衰减');
}

/** 评估和弦在给定语境中的明暗 V 与张力 T（0–100）。 */
export function scoreChord(chord: ChordSymbol, ctx: EmotionContext): EmotionScore {
  const inherent = inherentEmotion(chord, ctx.key);
  let dv = 0;
  let dt = 0;
  const why: string[] = [];
  const add = (deltaV: number, deltaT: number, reason: string): void => {
    dv += deltaV;
    dt += deltaT;
    why.push(reason);
  };
  if (ctx.voicing && ctx.voicing.length > 0) applyVoicingModifiers(ctx.voicing, chord, add);
  applyProgressionModifiers(chord, ctx.prevChord, ctx.key, add);
  if (ctx.durationBeats !== undefined && ctx.durationBeats >= 2 && ctx.prevChord?.rootPc === chord.rootPc && ctx.prevChord.quality === chord.quality) {
    add(0, inherent.baseT > 50 ? -2.5 : -5, '同一和弦连续保持：持续衰减');
  }
  const bias = INSTRUMENT_COLOR_BIAS[ctx.instrumentId ?? 'acoustic_grand_lite'];
  if (bias && (chord.quality === 'maj' || chord.quality === 'min') && ctx.instrumentId) {
    // 音色偏置属于语境，仅在显式传入时记录
    add(bias.dv, bias.dt, '音色语境偏置');
  }
  const deltaV = clamp(dv, -EMOTION_FORMULA.deltaVLimit, EMOTION_FORMULA.deltaVLimit);
  const deltaT = clamp(dt, -EMOTION_FORMULA.deltaTLimit, EMOTION_FORMULA.deltaTLimit);
  const valence = clamp(Math.round(inherent.baseV + deltaV), 0, 100);
  const tension = clamp(Math.round(inherent.baseT + deltaT), 0, 100);
  const quadrant = quadrantLabel(valence, tension);
  const label = `${labelForV(valence)} · ${labelForT(tension)}`;
  return {
    valence,
    tension,
    baseV: inherent.baseV,
    baseT: inherent.baseT,
    deltaV,
    deltaT,
    quadrant,
    label,
    why: buildWhy(inherent, why),
    breakdown: { ...inherent, contextDeltaV: deltaV, contextDeltaT: deltaT },
  };
}

function buildWhy(inherent: InherentBreakdown, contextWhy: string[]): string[] {
  const items: { text: string; weight: number }[] = [
    { text: `品质明暗偏移 ${signed(inherent.qV)}，调性关系偏移 ${signed(inherent.cV)}`, weight: Math.abs(inherent.qV) + Math.abs(inherent.cV) },
    { text: `不协和 D=${inherent.d}，功能不稳定 U=${Math.round(inherent.u)}，延伸复杂度 X=${inherent.x}`, weight: (inherent.u + inherent.x) / 4 },
    ...contextWhy.slice(0, 3).map((text) => ({ text, weight: 20 })),
  ];
  return items.sort((a, b) => b.weight - a.weight).slice(0, 4).map((item) => item.text);
}

function signed(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

export function quadrantLabel(v: number, t: number): string {
  const bright = v >= QUADRANT_THRESHOLDS.vBright;
  const high = t >= QUADRANT_THRESHOLDS.tHigh;
  if (bright && !high) return '明媚 · 舒展';
  if (bright && high) return '辉煌 · 戏剧';
  if (!bright && !high) return '静谧 · 忧郁';
  return '晦暗 · 悬疑';
}

export function labelForV(v: number): string {
  if (v < 40) return V_LABELS.low;
  if (v < 65) return V_LABELS.mid;
  return V_LABELS.high;
}

export function labelForT(t: number): string {
  if (t < 35) return T_LABELS.low;
  if (t < 65) return T_LABELS.mid;
  return T_LABELS.high;
}

/** 供曲线沉降点使用的 U 值。 */
export function uncertaintyForChord(chord: ChordSymbol, key: KeySig): number {
  const quality = qualityOf(chord.quality);
  const analysis = analyzeChord(chord.rootPc, chord.quality, key);
  return uncertaintyOf(quality, chord, key, analysis.relation);
}
