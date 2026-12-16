/**
 * 识别候选的缺失音/多余音与中文理由生成（设计稿 1.4 可解释性）。
 */
import {
  keyDisplayName,
  pcOf,
  spellChordTones,
  spellPcInKey,
  type KeySig,
} from '../theory';
import type { RawCandidate } from './score';
import type { RecognitionCandidate } from './types';

const ROLE_LABELS: Readonly<Record<string, string>> = {
  root: '根音',
  third: '三音',
  suspension: '挂留音',
  fifth: '五音',
  seventh: '七音',
  extension: '延伸音',
  alteredFifth: '变化五音',
  alteredExtension: '变化延伸音',
};

/** 计算候选缺少的和弦音与多余的行外音（ASCII 拼写）。 */
export function buildMissingAndExtras(
  candidate: RawCandidate,
  inputPcs: readonly number[],
  key: KeySig,
): { missingNotes: string[]; extraNotes: string[] } {
  const inputSet = new Set(inputPcs);
  const spelled = spellChordTones(candidate.chord.rootPc, candidate.chord.rootName, candidate.quality);
  const missingSet = new Set<number>();
  const missingNotes: string[] = [];
  for (const tone of spelled) {
    if (!inputSet.has(tone.pc) && !missingSet.has(tone.pc)) {
      missingSet.add(tone.pc);
      missingNotes.push(tone.name);
    }
  }
  const extraNotes = candidate.extrasPcs.map((pc) => spellPcInKey(pc, key));
  return { missingNotes, extraNotes };
}

/** 生成可解释理由（至少 3 条：覆盖、低音、调性关系、额外音）。 */
export function buildReasons(
  candidate: RawCandidate,
  key: KeySig,
  missingNotes: string[],
  extraNotes: string[],
): string[] {
  const reasons: string[] = [];
  const spelledToneNames = spellChordTones(
    candidate.chord.rootPc,
    candidate.chord.rootName,
    candidate.quality,
  ).map((tone) => tone.name);
  const coveragePct = Math.round(candidate.coverage * 100);
  reasons.push(
    missingNotes.length === 0
      ? `完整覆盖和弦音 ${spelledToneNames.join('、')}`
      : `缺少 ${missingNotes.join('、')}（覆盖 ${coveragePct}%）`,
  );
  reasons.push(describeBass(candidate));
  reasons.push(describeRelation(candidate, key));
  reasons.push(
    extraNotes.length === 0
      ? '无多余音'
      : `含 ${extraNotes.length} 个和弦外音：${extraNotes.join('、')}`,
  );
  if (candidate.rootless) reasons.push('根音省略候选：按上下文补全根音，先验折减 ×0.94');
  return reasons;
}

function describeBass(candidate: RawCandidate): string {
  const { chord, quality } = candidate;
  const bassPc = chord.bassPc;
  if (candidate.rootless || bassPc === null || bassPc === undefined) {
    return `无根音排列（原位读法为 ${chord.rootName} 根音）`;
  }
  const bassName = chord.bassName ?? chord.rootName;
  if (bassPc === chord.rootPc) return `低音 ${chord.rootName} 为根音（原位）`;
  const tone = quality.tones.find((item) => pcOf(chord.rootPc + item.semitones) === bassPc);
  if (!tone) return `斜线低音 ${bassName} 为和弦外音`;
  const roleLabel = ROLE_LABELS[tone.role] ?? '和弦音';
  return `低音 ${bassName} 为和弦${roleLabel}（转位）`;
}

export interface CandidateViewOptions {
  confidence?: number;
  preview?: boolean;
}

/** 把内部评分候选转为公开 RecognitionCandidate（生成缺失音、额外音与理由）。 */
export function toRecognitionCandidate(
  raw: RawCandidate,
  inputPcs: readonly number[],
  key: KeySig,
  options: CandidateViewOptions = {},
): RecognitionCandidate {
  const { missingNotes, extraNotes } = buildMissingAndExtras(raw, inputPcs, key);
  const reasons = buildReasons(raw, key, missingNotes, extraNotes);
  return {
    chord: raw.chord,
    roman: raw.roman,
    confidence: options.confidence ?? raw.confidence,
    coverage: raw.coverage,
    extras: raw.extras,
    reasons,
    missingNotes,
    extraNotes,
    score: raw.score,
    bassFit: raw.bassFit,
    keyFit: raw.keyFit,
    complexity: raw.complexity,
    rootless: raw.rootless,
    preview: options.preview === true,
    relation: raw.relation,
  };
}

function describeRelation(candidate: RawCandidate, key: KeySig): string {
  switch (candidate.relation) {
    case 'diatonic':
      return `调内和弦（${keyDisplayName(key)}）`;
    case 'secondaryDominant':
      return `副属和弦（${candidate.roman}）`;
    case 'secondaryLeadingTone':
      return `副导和弦（${candidate.roman}）`;
    case 'tritoneSub':
      return `三全音替代（${candidate.roman}）`;
    case 'alteredDominant':
      return `变化属和弦（${candidate.roman}）`;
    case 'borrowed':
      return `调式互换借用（${candidate.roman}）`;
    default:
      return `调外色彩和弦（${candidate.roman}）`;
  }
}
