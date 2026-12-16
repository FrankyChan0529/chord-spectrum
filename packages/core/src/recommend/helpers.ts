/**
 * 推荐公共评分函数：色彩贴合、根音进行、功能转移、开场先验、终止偏好与候选池。
 */
import {
  analyzeChord,
  createChord,
  qualityById,
  scalePcs,
  pcOf,
  qualityColorCounts,
  spellPcInKey,
  TIER_ORDER,
  type ChordSymbol,
  type KeySig,
  type Tier,
} from '../theory';
import type { EndingMode } from '../project';
import { CADENCE_BIAS, OTHER_ROOT_MOTION, ROOT_MOTION, PATH_QUALITY_IDS } from './tables';

export function colorFit(v: number, t: number, targetV: number, targetT: number): number {
  const dv = (v - targetV) / 12;
  const dt = (t - targetT) / 15;
  return Math.exp(-0.25 * dv * dv - 0.25 * dt * dt);
}

export function rootMotion(prevRootPc: number, nextRootPc: number): number {
  const diff = pcOf(nextRootPc - prevRootPc);
  for (const entry of ROOT_MOTION) {
    if (entry.diff.includes(diff)) return entry.score;
  }
  return OTHER_ROOT_MOTION;
}

export type HarmonicFunction = 'T' | 'S' | 'D' | 'color';

/** 和弦在当前调的功能归类（副属/借用/变化归 color）。 */
export function harmonicFunction(chord: ChordSymbol, key: KeySig): { fn: HarmonicFunction; degree: number } {
  const analysis = analyzeChord(chord.rootPc, chord.quality, key);
  if (analysis.relation !== 'diatonic') return { fn: 'color', degree: -1 };
  const scale = scalePcs(key);
  const degree = scale.findIndex((pc) => pc === pcOf(chord.rootPc));
  if (degree === 0 || degree === 2 || degree === 5) return { fn: 'T', degree };
  if (degree === 1 || degree === 3) return { fn: 'S', degree };
  if (degree === 4 || degree === 6) return { fn: 'D', degree };
  return { fn: 'color', degree };
}

/** 功能转移分（设计稿 4.5.3）。 */
export function functionTransition(prevChord: ChordSymbol, nextChord: ChordSymbol, key: KeySig): number {
  const prev = harmonicFunction(prevChord, key);
  const next = harmonicFunction(nextChord, key);
  if (prev.fn === 'color' || next.fn === 'color') {
    return prevChord.rootPc === nextChord.rootPc && prevChord.quality === nextChord.quality ? 0.45 : 0.55;
  }
  if (prevChord.rootPc === nextChord.rootPc && prevChord.quality === nextChord.quality) return 0.45;
  if (prev.fn === 'D' && next.fn === 'T') {
    // 阻碍终止 V→vi/VI 按 0.80
    if (next.degree === 5) return 0.8;
    return 1.0;
  }
  if (prev.fn === 'S' && next.fn === 'D') return 0.95;
  if (prev.fn === 'T' && next.fn === 'S') return 0.85;
  if (prev.fn === 'T' && next.fn === 'D') return 0.75;
  if (prev.fn === 'S' && next.fn === 'T') return 0.55;
  return 0.45;
}

/** 首和弦开场先验（设计稿 4.5.2 表）。 */
export function openingPrior(chord: ChordSymbol, key: KeySig): number {
  const analysis = analyzeChord(chord.rootPc, chord.quality, key);
  if (analysis.relation !== 'diatonic') return 0.1;
  const { degree, fn } = harmonicFunction(chord, key);
  const id = chord.quality;
  const minorKey = key.mode === 'minor' || key.mode === 'aeolian';
  const quality = qualityById(chord.quality);
  if (quality.family === 'suspended' || id.includes('sus')) return 0.65;
  if (degree === 0) {
    if (id === 'maj7' || id === 'm7') return 0.9;
    if (id === '6' || id === 'add9' || id === '69' || id === 'm9' || id === 'm69') return minorKey ? 0.75 : 0.8;
    return 1.0;
  }
  if (degree === 5) return minorKey ? 0.6 : 0.55;
  if (degree === 3) return minorKey && fn === 'T' ? 0.5 : 0.5;
  if (degree === 4) return minorKey ? 0.3 : 0.25;
  return 0.2;
}

/** 句末终止偏好（设计稿 4.5.3 表）。 */
export function cadenceBias(chord: ChordSymbol, key: KeySig, ending: EndingMode | 'curve'): number {
  if (ending === 'any' || ending === 'curve') return 0;
  const analysis = analyzeChord(chord.rootPc, chord.quality, key);
  const { degree } = harmonicFunction(chord, key);
  const quality = qualityById(chord.quality);
  if (ending === 'open') {
    if (analysis.relation === 'diatonic' && degree === 4) return CADENCE_BIAS.open.V;
    if (quality.family === 'suspended' || chord.quality.includes('sus')) return CADENCE_BIAS.open.sus;
    if (analysis.relation === 'diatonic' && degree === 0) return CADENCE_BIAS.open.tonic;
    return 0;
  }
  if (analysis.relation !== 'diatonic') return CADENCE_BIAS.closed.other;
  if (degree === 0) {
    if (quality.family === 'suspended' || chord.quality.includes('sus')) return CADENCE_BIAS.closed.other;
    if (chord.quality === 'maj' || chord.quality === 'min') return CADENCE_BIAS.closed.tonic;
    if (chord.quality === 'maj7' || chord.quality === 'm7' || chord.quality === 'mMaj7' || chord.quality === 'mMaj9') {
      return CADENCE_BIAS.closed.tonic7;
    }
    return 0.03;
  }
  if (degree === 5) return CADENCE_BIAS.closed.vi;
  if (degree === 3) return CADENCE_BIAS.closed.IV;
  if (degree === 4) return quality.dominant || quality.family === 'seventh' ? CADENCE_BIAS.closed.V7 : CADENCE_BIAS.closed.V;
  if (degree === 6) return CADENCE_BIAS.closed.vii;
  if (degree === 1 || degree === 2) return CADENCE_BIAS.closed.other;
  return CADENCE_BIAS.closed.other;
}

/** 生成当前档位的候选和弦池（根音拼写在当前调内）。 */
export function candidatePool(key: KeySig, tier: Tier): ChordSymbol[] {
  const ids = PATH_QUALITY_IDS[tier] ?? [];
  const chords: ChordSymbol[] = [];
  for (const id of ids) {
    for (let rootPc = 0; rootPc < 12; rootPc += 1) {
      const rootName = spellPcInKey(rootPc, key);
      chords.push(createChord(rootName, id, { tier: qualityById(id).tier }));
    }
  }
  return chords;
}

/** 复杂度（简洁度 = 1 − complexity）。 */
export function qualityComplexity(chord: ChordSymbol): number {
  const quality = qualityById(chord.quality);
  const { extensions, alterations } = qualityColorCounts(quality);
  return Math.min(1, 0.2 * (extensions + alterations) + 0.1 * TIER_ORDER[quality.tier]);
}

/** 和弦符号唯一键（根音 + 品质）。 */
export function chordKey(chord: ChordSymbol): string {
  return `${chord.rootPc}:${chord.quality}`;
}
