/**
 * 更高档位方向性提示（设计稿 4.2.4）：不泄露完整候选排序，仅提示「切到某档可识别为 X」。
 */
import { buildRawCandidates } from './candidates';
import type { RawCandidate } from './score';
import { formatChordSymbol, TIER_ORDER, type KeySig, type Tier } from '../theory';

const TIER_LABELS: Readonly<Record<Tier, string>> = {
  basic: '基础档',
  extended: '扩展档',
  advanced: '高阶档',
};

const HIGHER_TIERS: Readonly<Record<Tier, readonly Tier[]>> = {
  basic: ['extended', 'advanced'],
  extended: ['advanced'],
  advanced: [],
};

export interface HintArgs {
  inputPcs: readonly number[];
  bassPc: number;
  key: KeySig;
  tier: Tier;
  allowRootOmission: boolean;
  currentTop: RawCandidate;
}

/** 若更高档位存在覆盖更完整、额外音更少的新品质，返回方向性提示文案。 */
export function findHigherTierHint(args: HintArgs): string | null {
  const { inputPcs, bassPc, key, tier, allowRootOmission, currentTop } = args;
  let best: { tier: Tier; candidate: RawCandidate; metric: number } | null = null;
  for (const higher of HIGHER_TIERS[tier]) {
    const candidates = buildRawCandidates({ inputPcs, bassPc, key, tier: higher, allowRootOmission });
    const top = candidates[0];
    if (!top || !isMeaningfulUpgrade(top, currentTop)) continue;
    const metric = top.coverage - 0.28 * top.extras;
    if (!best || metric > best.metric + 1e-9) {
      best = { tier: higher, candidate: top, metric };
    }
  }
  if (!best) return null;
  return `切到${TIER_LABELS[best.tier]}可识别为 ${formatChordSymbol(best.candidate.chord)}`;
}

function isMeaningfulUpgrade(next: RawCandidate, current: RawCandidate): boolean {
  if (next.rootless) return false;
  const nextTierRank = TIER_ORDER[next.quality.tier];
  const currentTierRank = TIER_ORDER[current.quality.tier];
  if (nextTierRank <= currentTierRank) return false;
  if (next.extras > current.extras) return false;
  if (next.coverage < current.coverage - 1e-9) return false;
  return true;
}
