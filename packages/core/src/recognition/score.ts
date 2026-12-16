/**
 * 识别模板评分（设计稿 4.2.2）。
 * 对 12 根音 × 当前档位品质 × 斜线/根音省略组合逐一计算 coverage、extras、bassFit、keyFit、complexity 与总分。
 */
import {
  BASS_FIT,
  ROOTLESS_PRIOR,
  ROOTLESS_ROOT_WEIGHT,
  SCORE_WEIGHTS,
  TONE_WEIGHTS,
} from './tables';
import {
  analyzeChord,
  createChord,
  pcOf,
  qualityColorCounts,
  spellChordTones,
  spellPcInKey,
  TIER_ORDER,
  type ChordSymbol,
  type KeySig,
  type KeyRelation,
  type QualityDef,
} from '../theory';

export interface RawCandidate {
  chord: ChordSymbol;
  quality: QualityDef;
  roman: string;
  relation: KeyRelation;
  keyFit: number;
  bassFit: number;
  coverage: number;
  extras: number;
  complexity: number;
  score: number;
  /** 0–1；排序完成后由 candidates.ts 统一回填 */
  confidence: number;
  /** 输入中不属于模板的音级（升序） */
  extrasPcs: number[];
  rootless: boolean;
}

/** 计算模板的复杂度项：clamp(0.2 × (扩展音数 + 变化音数) + 0.1 × 档位序号, 0, 1)。 */
export function templateComplexity(quality: QualityDef): number {
  const { extensions, alterations } = qualityColorCounts(quality);
  const raw = 0.2 * (extensions + alterations) + 0.1 * TIER_ORDER[quality.tier];
  return Math.min(1, Math.max(0, raw));
}

function templatePcWeights(quality: QualityDef, rootPc: number, rootless: boolean): Map<number, number> {
  const weights = new Map<number, number>();
  for (const tone of quality.tones) {
    const pc = pcOf(rootPc + tone.semitones);
    const weight = tone.role === 'root' && rootless ? ROOTLESS_ROOT_WEIGHT : TONE_WEIGHTS[tone.role];
    const existing = weights.get(pc);
    if (existing === undefined || weight > existing) weights.set(pc, weight);
  }
  return weights;
}

export interface EvaluateArgs {
  inputPcs: ReadonlySet<number>;
  bassPc: number;
  rootPc: number;
  quality: QualityDef;
  key: KeySig;
  rootless: boolean;
  /** false 时仅允许低音为和弦音（基础档不生成斜线候选） */
  allowSlash: boolean;
}

/** 评估单个候选模板；低音不在和弦内且不允许斜线时返回 null。 */
export function evaluateTemplate(args: EvaluateArgs): RawCandidate | null {
  const { inputPcs, bassPc, rootPc, quality, key, rootless, allowSlash } = args;
  if (rootless && inputPcs.has(rootPc)) return null;
  const weights = templatePcWeights(quality, rootPc, rootless);
  const bassInChord = weights.has(bassPc);
  if (!bassInChord && !allowSlash) return null;

  let totalWeight = 0;
  let matchedWeight = 0;
  for (const [pc, weight] of weights) {
    totalWeight += weight;
    if (inputPcs.has(pc)) matchedWeight += weight;
  }
  const coverage = totalWeight === 0 ? 0 : matchedWeight / totalWeight;
  const extrasPcs = [...inputPcs].filter((pc) => !weights.has(pc)).sort((a, b) => a - b);
  const extras = extrasPcs.length;
  const bassFit = computeBassFit(bassPc, rootPc, bassInChord, rootless);
  const relation = analyzeChord(rootPc, quality.id, key);
  const complexity = templateComplexity(quality);
  const baseScore =
    SCORE_WEIGHTS.coverage * coverage +
    SCORE_WEIGHTS.bassFit * bassFit +
    SCORE_WEIGHTS.keyFit * relation.keyFit -
    SCORE_WEIGHTS.extrasPenalty * extras -
    SCORE_WEIGHTS.complexityPenalty * complexity;
  const score = rootless ? baseScore * ROOTLESS_PRIOR : baseScore;

  return {
    chord: buildChord({ rootPc, bassPc, bassInChord, rootless, quality, key }),
    quality,
    roman: relation.roman,
    relation: relation.relation,
    keyFit: relation.keyFit,
    bassFit,
    coverage,
    extras,
    complexity,
    score,
    confidence: 0,
    extrasPcs,
    rootless,
  };
}

function computeBassFit(
  bassPc: number,
  rootPc: number,
  bassInChord: boolean,
  rootless: boolean,
): number {
  if (rootless) return bassInChord ? BASS_FIT.inversion : BASS_FIT.slash;
  if (bassPc === rootPc) return BASS_FIT.root;
  if (bassInChord) return BASS_FIT.inversion;
  return BASS_FIT.slash;
}

interface BuildChordArgs {
  rootPc: number;
  bassPc: number;
  bassInChord: boolean;
  rootless: boolean;
  quality: QualityDef;
  key: KeySig;
}

function buildChord(args: BuildChordArgs): ChordSymbol {
  const { rootPc, bassPc, bassInChord, rootless, quality, key } = args;
  const rootName = spellPcInKey(rootPc, key);
  // 根音省略候选以「X(no root)」表示，不写斜线低音；其它候选在低音异于根音时写出低音（转位或斜线）
  if (rootless || bassPc === rootPc) {
    return createChord(rootName, quality.id, { bassPc: null });
  }
  const bassName = bassInChord
    ? spellChordTones(rootPc, rootName, quality).find((tone) => tone.pc === bassPc)?.name
    : spellPcInKey(bassPc, key);
  return createChord(rootName, quality.id, { bassPc, bassName });
}

/** 平局规则排序（设计稿 4.2.2）：Score↓ → coverage↓ → complexity↑ → 档位低 → 原位 → 调内 → 和弦标记字典序。 */
export function compareRawCandidates(a: RawCandidate, b: RawCandidate): number {
  const eps = 1e-12;
  if (Math.abs(a.score - b.score) > eps) return b.score - a.score;
  if (Math.abs(a.coverage - b.coverage) > eps) return b.coverage - a.coverage;
  if (Math.abs(a.complexity - b.complexity) > eps) return a.complexity - b.complexity;
  const tierDiff = TIER_ORDER[a.quality.tier] - TIER_ORDER[b.quality.tier];
  if (tierDiff !== 0) return tierDiff;
  const rootPosA = a.bassFit === BASS_FIT.root && !a.rootless ? 1 : 0;
  const rootPosB = b.bassFit === BASS_FIT.root && !b.rootless ? 1 : 0;
  if (rootPosA !== rootPosB) return rootPosB - rootPosA;
  if (Math.abs(a.keyFit - b.keyFit) > eps) return b.keyFit - a.keyFit;
  const labelA = candidateSortLabel(a);
  const labelB = candidateSortLabel(b);
  return labelA < labelB ? -1 : labelA > labelB ? 1 : 0;
}

function candidateSortLabel(candidate: RawCandidate): string {
  const root = candidate.chord.rootName;
  const bass = candidate.chord.bassPc ?? -1;
  return `${root}${candidate.quality.suffix}${bass}/${candidate.quality.id}/${candidate.rootless ? 'r' : 'n'}`;
}
