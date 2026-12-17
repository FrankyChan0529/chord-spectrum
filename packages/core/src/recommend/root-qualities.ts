/**
 * 和弦库参考：给定根音，结合当前调性、前后和弦与品质常见度，给出 Top 3 和弦品质参考。
 * 仅用于和弦库界面参考排序，不改变识别/推荐算法结果。
 */
import {
  chordPcs,
  createChord,
  formatChordSymbol,
  keyDisplayName,
  pcOf,
  qualitiesForTier,
  qualityById,
  scalePcs,
  type ChordSymbol,
  type KeySig,
  type QualityDef,
  type Tier,
} from '../theory';
import { harmonicFunction, rootMotion, functionTransition } from './helpers';

export interface RootQualityOption {
  qualityId: string;
  chord: ChordSymbol;
  score: number;
  reasons: string[];
}

export interface RankRootQualitiesInput {
  rootName: string;
  key: KeySig;
  tier: Tier;
  prevChord?: ChordSymbol | null;
  nextChord?: ChordSymbol | null;
  limit?: number;
}

const COMMON_QUALITY_SCORES: Readonly<Record<string, number>> = {
  maj: 12,
  min: 12,
  maj7: 12,
  m7: 12,
  '7': 11,
  sus4: 8,
  sus2: 7,
  add9: 8,
  '6': 7,
  m7b5: 6,
  dim: 5,
  dim7: 5,
  mMaj7: 3,
  maj9: 6,
  m9: 6,
  '9': 6,
  m11: 4,
  '13': 4,
  '69': 6,
  '7sus4': 6,
  m6: 6,
  'maj7#11': 4,
  'maj9#11': 3,
  maj13: 3,
  m69: 3,
  aug: 2,
  augMaj7: 2,
};

function qualityCommonness(quality: QualityDef): number {
  const known = COMMON_QUALITY_SCORES[quality.id];
  if (known !== undefined) return known;
  switch (quality.family) {
    case 'triad':
      return 4;
    case 'seventh':
      return 3;
    case 'sixth':
    case 'suspended':
      return 3;
    case 'added':
      return 2;
    case 'extended':
      return 1.5;
    case 'altered':
      return 0.8;
    default:
      return 0.5;
  }
}

function buildReasons(
  rootName: string,
  quality: QualityDef,
  chord: ChordSymbol,
  key: KeySig,
  inScale: number,
  totalTones: number,
  prevChord: ChordSymbol | null | undefined,
  nextChord: ChordSymbol | null | undefined,
): string[] {
  const reasons: string[] = [];
  const pcs = chordPcs(chord);
  if (inScale === totalTones && totalTones > 0) {
    reasons.push(`本调顺阶：全部 ${totalTones} 个和弦音都在 ${keyDisplayName(key)} 调内`);
  } else if (inScale === 0) {
    reasons.push(`含 ${totalTones} 个调外色彩音，借用/变化色彩明显`);
  } else {
    reasons.push(`含 ${totalTones - inScale} 个调外色彩音，带来色彩张力`);
  }
  if (quality.tier === 'basic') reasons.push(`${quality.family === 'triad' ? '基础三和弦' : '基础色彩'}，听感清晰稳定`);
  else if (quality.tier === 'extended') reasons.push('扩展和弦色彩，比三和弦更丰富');
  else reasons.push('高阶色彩和弦，适合制造张力或特殊氛围');
  const fn = harmonicFunction(chord, key);
  if (fn.fn === 'T' && fn.degree === 0) reasons.push('调内主和弦（I 级），适合作为稳定中心');
  else if (fn.fn === 'D') reasons.push('调内属功能，自然倾向解决到主和弦');
  else if (prevChord) {
    const shared = pcs.filter((pc) => chordPcs(prevChord).includes(pc)).length;
    if (shared > 0 && reasons.length < 3) reasons.push(`与前一和弦 ${formatChordSymbol(prevChord)} 共享 ${shared} 个和弦音`);
  }
  if (nextChord && reasons.length < 3) {
    const shared = pcs.filter((pc) => chordPcs(nextChord).includes(pc)).length;
    if (shared > 0) reasons.push(`连接到下一和弦 ${formatChordSymbol(nextChord)} 时保留 ${shared} 个共同音`);
  }
  void rootName;
  return reasons.slice(0, 3);
}

function scoreQuality(
  chord: ChordSymbol,
  quality: QualityDef,
  key: KeySig,
  prevChord: ChordSymbol | null | undefined,
  nextChord: ChordSymbol | null | undefined,
): { score: number; inScale: number; total: number } {
  const scale = new Set(scalePcs(key));
  const pcs = chordPcs(chord);
  const total = pcs.length;
  const inScale = pcs.filter((pc) => scale.has(pc)).length;
  const rootInScale = scale.has(chord.rootPc);
  let score = 0;
  if (rootInScale) score += 8;
  score += total > 0 && inScale === total ? 32 : (inScale / Math.max(1, total)) * 14;
  score += qualityCommonness(quality);
  if (prevChord) {
    const shared = pcs.filter((pc) => chordPcs(prevChord).includes(pc)).length;
    score += shared * 1.4 + rootMotion(prevChord.rootPc, chord.rootPc) * 5 + functionTransition(prevChord, chord, key) * 4;
  }
  if (nextChord) {
    const shared = pcs.filter((pc) => chordPcs(nextChord).includes(pc)).length;
    score += shared * 1.0 + rootMotion(chord.rootPc, nextChord.rootPc) * 3;
  }
  const fn = harmonicFunction(chord, key);
  if (fn.fn === 'T' && fn.degree === 0) score += 8;
  if (fn.fn === 'D' && fn.degree === 4) score += 4;
  if (pcOf(chord.rootPc - key.tonicPc) === 0) score += 3;
  return { score: Math.max(0, Math.min(100, Math.round(score))), inScale, total };
}

/** 按调性与上下文为指定根音排序和弦品质，返回 Top N 参考。 */
export function rankRootQualities(input: RankRootQualitiesInput): RootQualityOption[] {
  const limit = Math.max(1, input.limit ?? 3);
  const prevChord = input.prevChord ?? null;
  const nextChord = input.nextChord ?? null;
  const options = qualitiesForTier(input.tier).map((quality) => {
    const chord = createChord(input.rootName, quality.id);
    const { score, inScale, total } = scoreQuality(chord, quality, input.key, prevChord, nextChord);
    return {
      qualityId: quality.id,
      chord,
      score,
      reasons: buildReasons(input.rootName, quality, chord, input.key, inScale, total, prevChord, nextChord),
    };
  });
  return options.sort((a, b) => b.score - a.score || a.qualityId.localeCompare(b.qualityId)).slice(0, limit);
}

export { qualityById };
