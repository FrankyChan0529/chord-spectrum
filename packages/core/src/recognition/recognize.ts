/**
 * 和弦识别入口（设计稿 4.2）：选音 → 音级/低音预处理 → 冲突与信息不足检查 → 模板评分排序 → 置信度、理由与提示。
 * 纯函数、确定性；单次复杂度约 12 × 品质数 × |P|，最坏 < 1ms（高阶 70 品质含根音省略亦满足实时更新）。
 */
import { buildRawCandidates } from './candidates';
import { findHigherTierHint } from './hints';
import { buildConflictResult, buildTwoPcPreview, detectThirdConflict } from './preview';
import { toRecognitionCandidate } from './reasons';
import type { RawCandidate } from './score';
import {
  CONFIDENCE_AMBIGUOUS_MIN,
  CONFIDENCE_HIGH_MIN,
  DEFAULT_MAX_CANDIDATES,
  NON_TERTIAN_COVERAGE_MIN,
} from './tables';
import type { ConfidenceLevel, RecognitionCandidate, RecognitionResult, RecognizeOptions } from './types';
import {
  formatChordSymbol,
  pcOf,
  pitchToNoteName,
  prefersFlats,
  spellPcInKey,
  withPrettyAccidentals,
} from '../theory';

interface Preprocessed {
  pcs: number[];
  bassPc: number;
  lowestPitch: number;
}

function preprocessPitches(pitches: readonly number[]): Preprocessed | null {
  if (pitches.length === 0) return null;
  let lowest = pitches[0] ?? 0;
  for (const pitch of pitches) {
    if (pitch < lowest) lowest = pitch;
  }
  const pcs = [...new Set(pitches.map((pitch) => pcOf(pitch)))].sort((a, b) => a - b);
  return { pcs, bassPc: pcOf(lowest), lowestPitch: lowest };
}

function insufficient(pcs: number[], bassPc: number | null, message: string): RecognitionResult {
  return {
    status: 'insufficient',
    candidates: [],
    top: null,
    pitchClasses: pcs,
    bassPc,
    conflictNotes: [],
    hint: null,
    message,
    confidenceLevel: 'low',
  };
}

/** 0–2 个音级的信息不足处理；3 个音级以上返回 null。 */
function smallInputResult(
  pitches: readonly number[],
  pre: Preprocessed,
  options: RecognizeOptions,
  maxCandidates: number,
): RecognitionResult | null {
  const { pcs, bassPc, lowestPitch } = pre;
  if (pcs.length === 1) {
    const name = pitchToNoteName(lowestPitch, prefersFlats(options.key));
    return insufficient(pcs, bassPc, `仅选中 1 个音级：${name}；请继续补选至少 2 个音以识别和弦`);
  }
  if (pcs.length === 2) {
    return buildTwoPcPreview({ pitches: [...pitches], pcs, bassPc, key: options.key, maxCandidates });
  }
  return null;
}

function nonTertianResult(pcs: number[], bassPc: number, options: RecognizeOptions): RecognitionResult {
  const names = pcs.map((pc) => withPrettyAccidentals(spellPcInKey(pc, options.key))).join('、');
  return {
    status: 'nonTertian',
    candidates: [],
    top: null,
    pitchClasses: pcs,
    bassPc,
    conflictNotes: [],
    hint: null,
    message: `信息不足 / 可能是复合音组：${names}；未强行命名`,
    confidenceLevel: null,
  };
}

function buildNamedResult(
  raw: RawCandidate[],
  pre: Preprocessed,
  options: RecognizeOptions,
  maxCandidates: number,
  allowRootOmission: boolean,
): RecognitionResult {
  const { pcs, bassPc } = pre;
  const topRaw = raw[0];
  if (!topRaw) return nonTertianResult(pcs, bassPc, options);
  const candidates = raw.slice(0, maxCandidates).map((item) =>
    toRecognitionCandidate(item, pcs, options.key, { confidence: item.confidence }),
  );
  const top = candidates[0] ?? null;
  const level = confidenceLevelOf(topRaw.confidence);
  const hint =
    options.tier === 'advanced'
      ? null
      : findHigherTierHint({
          inputPcs: pcs,
          bassPc,
          key: options.key,
          tier: options.tier,
          allowRootOmission,
          currentTop: topRaw,
        });
  return {
    status: 'named',
    candidates,
    top,
    pitchClasses: pcs,
    bassPc,
    conflictNotes: [],
    hint,
    message: namedMessage(top, level),
    confidenceLevel: level,
  };
}

/** 识别一组选中的 MIDI 音高（设计稿 4.2）。 */
export function recognizeChord(pitches: readonly number[], options: RecognizeOptions): RecognitionResult {
  const maxCandidates = options.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
  const pre = preprocessPitches(pitches);
  if (!pre) return insufficient([], null, '请选择至少 3 个音');
  const small = smallInputResult(pitches, pre, options, maxCandidates);
  if (small) return small;
  const conflict = detectThirdConflict(pre.pcs, options.key, pre.bassPc);
  if (conflict) return buildConflictResult(pre.pcs, pre.bassPc, conflict);
  const allowRootOmission = options.allowRootOmission === true && options.tier === 'advanced';
  const raw = buildRawCandidates({
    inputPcs: pre.pcs,
    bassPc: pre.bassPc,
    key: options.key,
    tier: options.tier,
    allowRootOmission,
  });
  const topRaw = raw[0];
  if (!topRaw || (pre.pcs.length > 6 && topRaw.coverage < NON_TERTIAN_COVERAGE_MIN)) {
    return nonTertianResult(pre.pcs, pre.bassPc, options);
  }
  return buildNamedResult(raw, pre, options, maxCandidates, allowRootOmission);
}

function confidenceLevelOf(confidence: number): ConfidenceLevel {
  if (confidence >= CONFIDENCE_HIGH_MIN) return 'high';
  if (confidence >= CONFIDENCE_AMBIGUOUS_MIN) return 'ambiguous';
  return 'low';
}

function namedMessage(top: RecognitionCandidate | null, level: ConfidenceLevel): string {
  if (!top) return '未找到可用候选';
  const name = candidateName(top);
  if (level === 'high') return `识别为 ${name}`;
  if (level === 'ambiguous') return `可能是 ${name}（存在多解）`;
  return `低置信度：可能是 ${name}`;
}

/** 候选展示名（界面用）；根音省略候选追加 '(no root)'。 */
export function candidateName(candidate: RecognitionCandidate): string {
  if (candidate.rootless) {
    return `${formatChordSymbol({ ...candidate.chord, bassPc: null })} (no root)`;
  }
  return formatChordSymbol(candidate.chord);
}
