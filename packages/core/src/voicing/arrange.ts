/**
 * 声部进行动态规划与旋律避让（设计稿 4.3.2）。
 * 输入整句和弦块候选排列，求总代价最低的排列路径；锁定/手动块作为固定节点。
 */
import { pcOf, qualityById, type ChordSymbol, type KeySig } from '../theory';
import type { NoteEvent, VoicingStyle } from '../project';
import { VOICING_COST } from './tables';
import { average, voicingCandidates } from './candidates';

export interface ArrangeBlockInput {
  id: string;
  chord: ChordSymbol;
  startTick?: number;
  durationTicks?: number;
  style?: VoicingStyle;
  inversion?: number | 'auto';
  range?: [number, number];
  locked?: boolean;
  /** 固定排列（手动/锁定块）；提供时不再生成候选 */
  fixedNotes?: number[];
  /** 该块时间范围内旋律音符（用于避让惩罚） */
  melodyNotes?: NoteEvent[];
  avoidMelody?: boolean;
}

export interface ArrangeOptions {
  strict?: boolean;
  key?: KeySig;
  center?: number;
}

function alignedMovement(prev: number[], next: number[]): number {
  const count = Math.min(prev.length, next.length);
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    total += Math.abs((next[next.length - 1 - i] ?? 0) - (prev[prev.length - 1 - i] ?? 0));
  }
  // 低声部（最低音）平滑加权：低音线条优先保持级进，减少跳进
  if (prev.length > 0 && next.length > 0) {
    const bassMove = Math.abs((next[0] ?? 0) - (prev[0] ?? 0));
    total += bassMove * 0.75;
  }
  total += Math.abs(prev.length - next.length) * 2;
  return total;
}

function hasMelodyOverlap(block: ArrangeBlockInput): boolean {
  if (!block.avoidMelody || !block.melodyNotes || block.melodyNotes.length === 0) return false;
  if (!block.durationTicks || block.durationTicks <= 0) return true;
  const start = block.startTick ?? 0;
  return block.melodyNotes.some((note) => note.startTick < start + (block.durationTicks ?? 0) && note.startTick + note.durationTicks > start);
}

/** 伴奏避让旋律时的排列中心：整体下移 4 个半音，让和弦低声部退到旋律下方。 */
function effectiveCenter(block: ArrangeBlockInput, options: ArrangeOptions): number {
  if (options.center !== undefined) return options.center;
  return VOICING_COST.center - (hasMelodyOverlap(block) ? 4 : 0);
}

function doublingPenalty(pitches: number[], chord: ChordSymbol): number {
  const quality = qualityById(chord.quality);
  const sensitive = new Set<number>();
  for (const tone of quality.tones) {
    if (tone.degree === 3 || tone.degree === 7 || tone.degree === 2 || tone.degree === 4) {
      sensitive.add(pcOf(chord.rootPc + tone.semitones));
    }
  }
  const counts = new Map<number, number>();
  for (const pitch of pitches) counts.set(pcOf(pitch), (counts.get(pcOf(pitch)) ?? 0) + 1);
  let penalty = 0;
  for (const pc of sensitive) {
    const count = counts.get(pc) ?? 0;
    if (count > 1) penalty += (count - 1) * 0.5;
  }
  return penalty;
}

function spacingPenalty(pitches: number[], style?: VoicingStyle): number {
  let penalty = 0;
  const maxGap = style === 'open' ? VOICING_COST.maxOpenGap : VOICING_COST.maxGap;
  for (let i = 1; i < pitches.length; i += 1) {
    const gap = (pitches[i] ?? 0) - (pitches[i - 1] ?? 0);
    if (gap > maxGap) penalty += (gap - maxGap) * 0.2;
    const lower = pitches[i - 1] ?? 0;
    if (lower < 48 && gap <= 2) penalty += 0.6;
  }
  return penalty;
}

function tendencyPenalty(
  prev: number[],
  next: number[],
  nextChord: ChordSymbol,
  key?: KeySig,
): number {
  if (!key) return 0;
  const leading = pcOf(key.tonicPc + 11);
  const hasLeading = prev.some((pitch) => pcOf(pitch) === leading);
  if (!hasLeading) return 0;
  const resolvesToTonic = pcOf(nextChord.rootPc) === pcOf(key.tonicPc) || next.some((pitch) => pcOf(pitch) === pcOf(key.tonicPc));
  if (!resolvesToTonic) return 0.2;
  const leadVoice = prev.find((pitch) => pcOf(pitch) === leading) ?? 0;
  const tonicVoice = next.find((pitch) => pcOf(pitch) === pcOf(key.tonicPc)) ?? 0;
  return Math.abs(tonicVoice - leadVoice) <= 2 ? 0 : 0.3;
}

function parallelPenalty(prev: number[], next: number[], strict?: boolean): number {
  if (!strict) return 0;
  const count = Math.min(prev.length, next.length);
  let penalty = 0;
  for (let i = 0; i < count - 1; i += 1) {
    const a1 = prev[i] ?? 0;
    const a2 = prev[i + 1] ?? 0;
    const b1 = next[i] ?? 0;
    const b2 = next[i + 1] ?? 0;
    const moveA = b1 - a1;
    const moveB = b2 - a2;
    const sameDirection = moveA * moveB > 0;
    if (!sameDirection) continue;
    const intervalBefore = a2 - a1;
    const intervalAfter = b2 - b1;
    if (mod12(intervalAfter) === mod12(intervalBefore) && (mod12(intervalBefore) === 0 || mod12(intervalBefore) === 7)) {
      penalty += 0.8;
    }
  }
  return penalty;
}

function mod12(value: number): number {
  return ((value % 12) + 12) % 12;
}

function melodyMaskPenalty(pitches: number[], melodyNotes: NoteEvent[] | undefined, avoidMelody?: boolean, startTick = 0, durationTicks = 0): number {
  if (!avoidMelody || !melodyNotes || melodyNotes.length === 0) return 0;
  const relevant = melodyNotes.filter((note) =>
    durationTicks > 0
      ? note.startTick < startTick + durationTicks && note.startTick + note.durationTicks > startTick
      : true,
  );
  if (relevant.length === 0) return 0;
  let penalty = 0;
  const top = Math.max(...pitches);
  const melodyHigh = Math.max(...relevant.map((note) => note.pitch));
  if (top > melodyHigh) penalty += (top - melodyHigh) * 1.0;
  for (const note of relevant) {
    const short = note.durationTicks < 960;
    const melodyPc = pcOf(note.pitch);
    for (const pitch of pitches) {
      if (mod12(pitch - melodyPc) === 1 || mod12(melodyPc - pitch) === 1) {
        // 小二度/大七度碰撞：长音计 2.0，短音计 0.5
        penalty += short ? 0.5 : 2.0;
      }
    }
  }
  if (relevant.length === 1) {
    const melodyPitch = relevant[0]?.pitch ?? 0;
    const crowded = pitches.filter((pitch) => Math.abs(pitch - melodyPitch) <= 2).length;
    if (crowded >= 2) penalty += 1.0;
  }
  return penalty;
}

function candidatePenaltyBase(pitches: number[], block: ArrangeBlockInput, center: number): number {
  return (
    VOICING_COST.beta * Math.abs(average(pitches) - center) +
    VOICING_COST.gamma * doublingPenalty(pitches, block.chord) +
    VOICING_COST.delta * spacingPenalty(pitches, block.style)
  );
}

/** 相邻两块排列之间的转移代价（移动、倾向、平行五八度），不含各块自身基础代价。 */
export function transitionCost(
  prev: number[],
  next: number[],
  nextBlock: ArrangeBlockInput,
  options: ArrangeOptions = {},
): number {
  const movement = VOICING_COST.alpha * alignedMovement(prev, next);
  const tendency = VOICING_COST.epsilon * tendencyPenalty(prev, next, nextBlock.chord, options.key);
  const parallel = VOICING_COST.zeta * parallelPenalty(prev, next, options.strict);
  return movement + tendency + parallel;
}

export function singleBlockCost(pitches: number[], block: ArrangeBlockInput, options: ArrangeOptions = {}): number {
  const center = effectiveCenter(block, options);
  const avoid = VOICING_COST.eta * melodyMaskPenalty(pitches, block.melodyNotes, block.avoidMelody, block.startTick, block.durationTicks);
  return candidatePenaltyBase(pitches, block, center) + avoid;
}

function candidatesForBlock(block: ArrangeBlockInput): number[][] {
  if (block.fixedNotes && block.fixedNotes.length > 0) return [[...block.fixedNotes].sort((a, b) => a - b)];
  return voicingCandidates(block.chord, { style: block.style, inversion: block.inversion, range: block.range });
}

/** 对整句和弦块做 DP，返回 id → 排列音高（升序）。 */
export function arrangeBlocks(blocks: readonly ArrangeBlockInput[], options: ArrangeOptions = {}): Record<string, number[]> {
  if (blocks.length === 0) return {};
  const candidateLists = blocks.map((block) => candidatesForBlock(block));
  const dp: number[][] = [];
  const parent: number[][] = [];
  blocks.forEach((block, blockIndex) => {
    const candidates = candidateLists[blockIndex] ?? [];
    const costs: number[] = [];
    const parents: number[] = [];
    for (let ci = 0; ci < candidates.length; ci += 1) {
      const current = candidates[ci] ?? [];
      const avoid = VOICING_COST.eta * melodyMaskPenalty(current, block.melodyNotes, block.avoidMelody, block.startTick, block.durationTicks);
      const center = effectiveCenter(block, options);
      const baseCost = candidatePenaltyBase(current, block, center) + avoid;
      if (blockIndex === 0) {
        costs.push(baseCost);
        parents.push(-1);
        continue;
      }
      const prevCandidates = candidateLists[blockIndex - 1] ?? [];
      const prevCosts = dp[blockIndex - 1] ?? [];
      let bestCost = Infinity;
      let bestParent = 0;
      for (let pi = 0; pi < prevCandidates.length; pi += 1) {
        const prevVoicing = prevCandidates[pi] ?? [];
        const total = (prevCosts[pi] ?? 0) + transitionCost(prevVoicing, current, block, options) + baseCost;
        if (total < bestCost) {
          bestCost = total;
          bestParent = pi;
        }
      }
      costs.push(bestCost);
      parents.push(bestParent);
    }
    dp.push(costs);
    parent.push(parents);
  });
  const lastIndex = blocks.length - 1;
  const lastCosts = dp[lastIndex] ?? [];
  let bestCandidate = 0;
  let best = Infinity;
  for (let i = 0; i < lastCosts.length; i += 1) {
    if ((lastCosts[i] ?? Infinity) < best) {
      best = lastCosts[i] ?? Infinity;
      bestCandidate = i;
    }
  }
  const chosen: number[][] = new Array<number[]>(blocks.length).fill([]);
  for (let blockIndex = lastIndex; blockIndex >= 0; blockIndex -= 1) {
    const candidates = candidateLists[blockIndex] ?? [];
    chosen[blockIndex] = candidates[bestCandidate] ?? [];
    bestCandidate = parent[blockIndex]?.[bestCandidate] ?? 0;
  }
  const result: Record<string, number[]> = {};
  blocks.forEach((block, index) => {
    result[block.id] = chosen[index] ?? [];
  });
  return result;
}

/** 单块最佳排列（含避让旋律与固定音）。 */
export function bestArrangementForBlock(block: ArrangeBlockInput, options: ArrangeOptions = {}): number[] {
  return arrangeBlocks([block], options)[block.id] ?? [];
}
