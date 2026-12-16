/**
 * 候选模板枚举、排序与置信度计算（设计稿 4.2.1–4.2.2）。
 */
import { CONFIDENCE_WEIGHTS } from './tables';
import { compareRawCandidates, evaluateTemplate, type RawCandidate } from './score';
import { pcOf, qualitiesForTier, type KeySig, type Tier } from '../theory';

export interface CandidateSearchArgs {
  inputPcs: readonly number[];
  bassPc: number;
  key: KeySig;
  tier: Tier;
  allowRootOmission: boolean;
}

/** 枚举当前档位全部候选（含转位/斜线低音；高阶可选根音省略），并按平局规则排序。 */
export function buildRawCandidates(args: CandidateSearchArgs): RawCandidate[] {
  const { inputPcs, bassPc, key, tier, allowRootOmission } = args;
  const inputSet = new Set(inputPcs);
  const qualities = qualitiesForTier(tier);
  const allowSlash = tier !== 'basic';
  const rootlessEnabled = tier === 'advanced' && allowRootOmission;
  const results: RawCandidate[] = [];

  for (let rootPc = 0; rootPc < 12; rootPc += 1) {
    for (const quality of qualities) {
      const main = evaluateTemplate({ inputPcs: inputSet, bassPc, rootPc, quality, key, rootless: false, allowSlash });
      if (main) results.push(main);
      if (rootlessEnabled && !inputSet.has(pcOf(rootPc))) {
        const rootless = evaluateTemplate({ inputPcs: inputSet, bassPc, rootPc, quality, key, rootless: true, allowSlash: false });
        if (rootless) results.push(rootless);
      }
    }
  }
  results.sort(compareRawCandidates);
  attachConfidence(results);
  return results;
}

/**
 * 计算每个候选的置信度并写回：0.7 × match + 0.3 × margin（设计稿 4.2.2）。
 * 置信度仅用于界面提示：对排序靠后的候选做单调不增封顶，避免第 3 名因「与第 4 名差距大」
 * 反而显示得比第 2 名更可信（并列候选间的 margin 差异）。
 */
export function attachConfidence(sorted: RawCandidate[]): void {
  let previous = 1;
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index];
    if (!current) continue;
    const next = sorted[index + 1];
    const raw = computeConfidence(current, next);
    current.confidence = Math.min(raw, previous);
    previous = current.confidence;
  }
}

export function computeConfidence(current: RawCandidate, next: RawCandidate | undefined): number {
  const match = clamp(current.coverage - 0.28 * current.extras, 0, 1);
  const nextScore = next ? next.score : current.score - CONFIDENCE_WEIGHTS.marginDivisor;
  const margin = clamp((current.score - nextScore) / CONFIDENCE_WEIGHTS.marginDivisor, 0, 1);
  return CONFIDENCE_WEIGHTS.match * match + CONFIDENCE_WEIGHTS.margin * margin;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
