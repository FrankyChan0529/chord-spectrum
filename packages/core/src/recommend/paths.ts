/**
 * 按情绪曲线重配与为旋律配和弦（设计稿 4.5.4）：束搜索 + 多样性去重 + 可解释结果。
 */
import {
  formatChordSymbol,
  type ChordSymbol,
} from '../theory';
import {
  barTicks,
  createBlock,
  type ChordBlock,
  type EndingMode,
  type Project,
} from '../project';
import {
  decayForU,
  emotionAt,
  resolveTargetCurves,
  scoreChord,
  uncertaintyForChord,
} from '../emotion';
import { voicingCandidates } from '../voicing';
import { melodyFitForCandidate, type CandidateFit, type FitLevel } from '../melody';
import {
  cadenceBias,
  candidatePool,
  chordKey,
  colorFit,
  functionTransition,
  harmonicFunction,
  openingPrior,
  qualityComplexity,
  rootMotion,
} from './helpers';
import {
  CANDIDATES_PER_SLOT,
  DEFAULT_BEAM_WIDTH,
  DEFAULT_PLAN_LIMIT,
  PATH_WEIGHTS,
  MELODY_WEIGHT_MAX,
} from './tables';

export interface SlotSpec {
  startTick: number;
  durationTicks: number;
  blockId?: string;
  locked?: boolean;
  fixedChord?: ChordSymbol | null;
}

export interface PlanResult {
  id: string;
  score: number;
  emotionScore: number;
  emotionFit: number;
  melodyFit: number | null;
  melodyLevel: FitLevel | null;
  chords: ChordSymbol[];
  voicings: number[][];
  slots: SlotSpec[];
  peakTension: { value: number; slotIndex: number };
  changedSlotCount: number;
  reasons: string[];
  breakdown: Record<string, number>;
}

export interface SearchOptions {
  slots: SlotSpec[];
  melodyWeight?: number;
  melodyFirst?: boolean;
  ending?: EndingMode | 'curve';
  limit?: number;
  beamWidth?: number;
  candidatesPerSlot?: number;
}

interface SlotCandidate {
  chord: ChordSymbol;
  melodyFit: CandidateFit | null;
}

interface BeamState {
  chords: ChordSymbol[];
  voicings: number[][];
  tensions: number[];
  sumColor: number;
  sumFunc: number;
  sumVL: number;
  sumNov: number;
  sumSimple: number;
  melodyWeighted: number;
  melodyWeights: number;
  recent: string[];
  seen: string[];
  prevChord: ChordSymbol | null;
  prevVoicing: number[] | null;
  partialScore: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function voiceMovement(prev: readonly number[], next: readonly number[]): number {
  const count = Math.min(prev.length, next.length);
  if (count === 0) return 0;
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    total += Math.abs((next[next.length - 1 - i] ?? 0) - (prev[prev.length - 1 - i] ?? 0));
  }
  total += Math.abs(prev.length - next.length) * 2;
  return total / count;
}

function averageOf(pitches: readonly number[]): number {
  if (pitches.length === 0) return 60;
  return pitches.reduce((sum, pitch) => sum + pitch, 0) / pitches.length;
}

function pickVoicing(chord: ChordSymbol, prev: number[] | null, cache: Map<string, number[][]>): number[] {
  const key = chordKey(chord);
  let candidates = cache.get(key);
  if (!candidates) {
    candidates = voicingCandidates(chord, { style: 'smooth' });
    cache.set(key, candidates);
  }
  if (candidates.length === 0) return [];
  if (!prev || prev.length === 0) return candidates[0] ?? [];
  let best = candidates[0] ?? [];
  let bestCost = Infinity;
  for (const candidate of candidates) {
    const cost = voiceMovement(prev, candidate);
    if (cost < bestCost) {
      bestCost = cost;
      best = candidate;
    }
  }
  return best;
}

function noveltyInPath(chord: ChordSymbol, state: BeamState): number {
  const key = chordKey(chord);
  let penalty = 0;
  for (let i = state.recent.length - 1; i >= 0; i -= 1) {
    if (state.recent[i] !== key) continue;
    const distance = state.recent.length - i;
    penalty = Math.max(penalty, distance === 1 ? 0.8 : distance === 2 ? 0.5 : 0.25);
  }
  const first = state.seen.includes(key) ? 0 : 0.2;
  return clamp(1 - penalty + first, 0, 1);
}

function relationPrior(chord: ChordSymbol, key: Project['key']): number {
  const fn = harmonicFunction(chord, key).fn;
  return fn === 'color' ? 0.6 : 1;
}

interface SlotTarget {
  tvStart: number;
  ttStart: number;
  tvSettle: number;
  ttSettle: number;
  bypassColor: boolean;
}

function slotTargetOf(project: Project, slot: SlotSpec, bypassColor: boolean): SlotTarget {
  const settle = slot.startTick + Math.round(slot.durationTicks * 0.65);
  const atStart = emotionAt(project, slot.startTick);
  const atSettle = emotionAt(project, settle);
  void resolveTargetCurves;
  return {
    tvStart: atStart.targetV,
    ttStart: atStart.targetT,
    tvSettle: atSettle.targetV,
    ttSettle: atSettle.targetT,
    bypassColor: bypassColor,
  };
}

function slotColorFit(project: Project, slot: SlotSpec, target: SlotTarget, voicing: number[], chord: ChordSymbol, prevChord: ChordSymbol | null): { fit: number; predicted: { valence: number; tension: number } } {
  const predicted = scoreChord(chord, {
    key: project.key,
    instrumentId: project.chords.instrumentId,
    voicing,
    prevChord,
    durationBeats: slot.durationTicks / 960,
  });
  if (target.bypassColor) return { fit: 0.5, predicted: { valence: predicted.valence, tension: predicted.tension } };
  const u = uncertaintyForChord(chord, project.key);
  const settleT = Math.max(0, predicted.tension - decayForU(u));
  const fitStart = colorFit(predicted.valence, predicted.tension, target.tvStart, target.ttStart);
  const fitSettle = colorFit(predicted.valence, settleT, target.tvSettle, target.ttSettle);
  return { fit: (fitStart + fitSettle) / 2, predicted: { valence: predicted.valence, tension: predicted.tension } };
}

function buildSlotCandidates(
  project: Project,
  slots: SlotSpec[],
  melodyWeight: number,
  perSlot: number,
  melodyFirst: boolean,
  bypassColor: boolean,
): SlotCandidate[][] {
  const pool = candidatePool(project.key, project.tier);
  const targets = slots.map((slot) => slotTargetOf(project, slot, bypassColor));
  return slots.map((slot, slotIndex) => {
    if (slot.fixedChord) {
      const mf = melodyFitForCandidate(project, slot, slot.fixedChord, { isLastSlot: slotIndex === slots.length - 1 });
      return [{ chord: slot.fixedChord, melodyFit: mf }];
    }
    const target = targets[slotIndex] ?? { tvStart: 50, ttStart: 50, tvSettle: 50, ttSettle: 50, bypassColor: true };
    const base = pool.map((chord) => {
      const inherent = scoreChord(chord, { key: project.key, instrumentId: project.chords.instrumentId, durationBeats: slot.durationTicks / 960 });
      const cf = bypassColor ? 0.5 : colorFit(inherent.valence, inherent.tension, target.tvStart, target.ttStart);
      const simple = 1 - qualityComplexity(chord);
      const pre = 0.55 * cf + 0.2 * relationPrior(chord, project.key) + 0.05 * simple;
      return { chord, pre };
    });
    base.sort((a, b) => b.pre - a.pre || chordKey(a.chord).localeCompare(chordKey(b.chord)));
    const shortlist = base.slice(0, Math.max(perSlot * 3, 48));
    const withMelody: { candidate: SlotCandidate; score: number }[] = [];
    for (const item of shortlist) {
      const mf = melodyFitForCandidate(project, slot, item.chord, { isLastSlot: slotIndex === slots.length - 1 });
      const melodyBoost = mf ? melodyWeight * mf.value : 0;
      withMelody.push({ candidate: { chord: item.chord, melodyFit: mf }, score: item.pre + melodyBoost });
    }
    withMelody.sort((a, b) => b.score - a.score || chordKey(a.candidate.chord).localeCompare(chordKey(b.candidate.chord)));
    void melodyFirst;
    return withMelody.slice(0, perSlot).map((item) => item.candidate);
  });
}

function initialState(): BeamState {
  return {
    chords: [],
    voicings: [],
    tensions: [],
    sumColor: 0,
    sumFunc: 0,
    sumVL: 0,
    sumNov: 0,
    sumSimple: 0,
    melodyWeighted: 0,
    melodyWeights: 0,
    recent: [],
    seen: [],
    prevChord: null,
    prevVoicing: null,
    partialScore: 0,
  };
}

function emotionPartial(state: BeamState, count: number): number {
  if (count === 0) return 0;
  return (
    PATH_WEIGHTS.color * (state.sumColor / count) +
    PATH_WEIGHTS.functional * (state.sumFunc / count) +
    PATH_WEIGHTS.voiceLead * (state.sumVL / count) +
    PATH_WEIGHTS.novelty * (state.sumNov / count) +
    PATH_WEIGHTS.simple * (state.sumSimple / count)
  );
}

function combinedScore(state: BeamState, count: number, melodyWeight: number, endBias = 0): number {
  const emotion = emotionPartial(state, count) + endBias;
  if (state.melodyWeights <= 0) return emotion;
  const melodyAvg = state.melodyWeighted / state.melodyWeights;
  return (1 - melodyWeight) * emotion + melodyWeight * melodyAvg;
}

interface ExpandArgs {
  project: Project;
  slots: SlotSpec[];
  slotIndex: number;
  candidates: SlotCandidate[][];
  targets: SlotTarget[];
  melodyWeight: number;
  voicingCache: Map<string, number[][]>;
  ending: EndingMode | 'curve';
}

function expandSlot(state: BeamState, args: ExpandArgs): BeamState[] {
  const { project, slots, slotIndex, candidates, targets, melodyWeight, voicingCache, ending } = args;
  const slot = slots[slotIndex];
  if (!slot) return [];
  const isLast = slotIndex === slots.length - 1;
  const nextStates: BeamState[] = [];
  for (const candidate of candidates[slotIndex] ?? []) {
    const chord = candidate.chord;
    const voicing = pickVoicing(chord, state.prevVoicing, voicingCache);
    const colorResult = slotColorFit(project, slot, targets[slotIndex]!, voicing, chord, state.prevChord);
    const fn = state.prevChord
      ? 0.5 * rootMotion(state.prevChord.rootPc, chord.rootPc) + 0.5 * functionTransition(state.prevChord, chord, project.key)
      : openingPrior(chord, project.key);
    const voiceLead = state.prevVoicing ? Math.exp(-voiceMovement(state.prevVoicing, voicing) / 3) : Math.exp(-Math.abs(averageOf(voicing) - 60) / 12);
    const novelty = noveltyInPath(chord, state);
    const simple = 1 - qualityComplexity(chord);
    const melody = candidate.melodyFit;
    const next: BeamState = {
      chords: [...state.chords, chord],
      voicings: [...state.voicings, voicing],
      tensions: [...state.tensions, colorResult.predicted.tension],
      sumColor: state.sumColor + colorResult.fit,
      sumFunc: state.sumFunc + fn,
      sumVL: state.sumVL + voiceLead,
      sumNov: state.sumNov + novelty,
      sumSimple: state.sumSimple + simple,
      melodyWeighted: state.melodyWeighted + (melody ? melody.weightSum * melody.value : 0),
      melodyWeights: state.melodyWeights + (melody ? melody.weightSum : 0),
      recent: [...state.recent, chordKey(chord)].slice(-4),
      seen: state.seen.includes(chordKey(chord)) ? state.seen : [...state.seen, chordKey(chord)],
      prevChord: chord,
      prevVoicing: voicing,
      partialScore: 0,
    };
    const endBias = isLast ? cadenceBias(chord, project.key, ending) : 0;
    next.partialScore = combinedScore(next, slotIndex + 1, melodyWeight, endBias);
    nextStates.push(next);
  }
  return nextStates;
}

function isLastSlotMelody(project: Project, slot: SlotSpec): boolean {
  const slotEnd = slot.startTick + slot.durationTicks;
  return !project.melody.notes.some((note) => note.startTick >= slotEnd);
}

function planFromState(
  project: Project,
  state: BeamState,
  slots: SlotSpec[],
  melodyWeight: number,
  ending: EndingMode | 'curve',
  index: number,
  candidates: SlotCandidate[][],
): PlanResult {
  const count = slots.length;
  const lastChord = state.chords[count - 1] ?? null;
  const endBias = lastChord ? cadenceBias(lastChord, project.key, ending) : 0;
  const emotionMean = emotionPartial(state, count) + endBias;
  const hasMelody = state.melodyWeights > 0;
  const melodyAvg = hasMelody ? state.melodyWeighted / state.melodyWeights : null;
  const score = combinedScore(state, count, melodyWeight, endBias);
  let peak = { value: 0, slotIndex: 0 };
  state.tensions.forEach((value, slotIndex) => {
    if (value > peak.value) peak = { value, slotIndex };
  });
  const changedSlotCount = countChangedSlots(project, slots, state.chords);
  const melodyLevel = melodyAvg === null ? null : levelOfValue(melodyAvg);
  const worstReason = findWorstMelodyReason(candidates, state.chords, state.melodyWeights > 0);
  const reasons: string[] = [];
  reasons.push(`整体色彩贴合 ${Math.round(emotionMean * 100)}%（按目标曲线与功能/声部综合）`);
  reasons.push(`张力峰值 ${Math.round(peak.value)}（第 ${peak.slotIndex + 1} 槽）`);
  if (melodyAvg !== null) reasons.push(`旋律贴合：${melodyLevel}（${Math.round(melodyAvg * 100)}）${worstReason ? `；${worstReason}` : ''}`);
  if (endBias > 0.01) reasons.push('句末终止获得闭合优势');
  else if (endBias < -0.01) reasons.push('句末为不稳定色彩，张力保持');
  return {
    id: `plan_${index}`,
    score,
    emotionScore: emotionMean,
    emotionFit: Math.round(emotionMean * 100),
    melodyFit: melodyAvg,
    melodyLevel,
    chords: state.chords,
    voicings: state.voicings,
    slots,
    peakTension: peak,
    changedSlotCount,
    reasons,
    breakdown: {
      colorMean: state.sumColor / count,
      functionalMean: state.sumFunc / count,
      voiceLeadMean: state.sumVL / count,
      noveltyMean: state.sumNov / count,
      simplicityMean: state.sumSimple / count,
      cadenceBias: endBias,
      melodyWeight: hasMelody ? melodyWeight : 0,
      melodyAvg: melodyAvg ?? 0,
      score,
    },
  };
}

function levelOfValue(value: number): FitLevel {
  const score = Math.round(value * 100);
  if (score >= 85) return '非常适配';
  if (score >= 70) return '比较适配';
  if (score >= 55) return '基本适配';
  if (score >= 35) return '略不适配';
  return '似乎不适配';
}

function findWorstMelodyReason(candidates: SlotCandidate[][], chords: ChordSymbol[], hasMelody: boolean): string | null {
  if (!hasMelody) return null;
  for (let i = 0; i < chords.length; i += 1) {
    const chord = chords[i];
    const list = candidates[i] ?? [];
    const match = list.find((candidate) => candidate.chord === chord);
    const worst = match?.melodyFit?.worstNotes[0];
    if (worst) return worst.reason;
  }
  return null;
}

function countChangedSlots(project: Project, slots: SlotSpec[], chords: ChordSymbol[]): number {
  let count = 0;
  slots.forEach((slot, index) => {
    const chord = chords[index];
    if (!chord) return;
    const original = project.blocks.find((block) => block.startTick === slot.startTick);
    if (!original || chordKey(original.chord) !== chordKey(chord)) count += 1;
  });
  return count;
}

function functionSignature(plan: { chords: ChordSymbol[] }, key: Project['key']): string {
  return plan.chords.map((chord) => `${harmonicFunction(chord, key).fn}:${chordKey(chord)}`).join('|');
}

function dedupePlans(plans: PlanResult[], key: Project['key'], limit: number): PlanResult[] {
  const selected: PlanResult[] = [];
  for (const plan of plans) {
    if (selected.length >= limit) break;
    const tooSimilar = selected.some((chosen) => {
      let diff = 0;
      for (let i = 0; i < Math.max(plan.chords.length, chosen.chords.length); i += 1) {
        const a = plan.chords[i];
        const b = chosen.chords[i];
        if (!a || !b || chordKey(a) !== chordKey(b)) diff += 1;
      }
      return diff < 2 && functionSignature(plan, key) === functionSignature(chosen, key);
    });
    if (!tooSimilar) selected.push(plan);
  }
  return selected;
}

/** 通用路径搜索入口：返回按综合分排序的若干方案（束宽 16）。 */
export function searchPlans(project: Project, options: SearchOptions): PlanResult[] {
  const slots = [...options.slots].sort((a, b) => a.startTick - b.startTick);
  if (slots.length === 0) return [];
  const totalSlots = slots.length;
  const lastSlot = slots[totalSlots - 1];
  const bypassColor = options.melodyFirst === true && !project.emotion.userEdited && project.blocks.length === 0 && !!lastSlot;
  const hasTargetCurve = project.emotion.userEdited;
  const defaultMelodyWeight = options.melodyFirst
    ? hasTargetCurve
      ? PATH_WEIGHTS.melodyDefault
      : PATH_WEIGHTS.melodyFirstNoTarget
    : PATH_WEIGHTS.melodyDefault;
  const melodyWeight = clamp(options.melodyWeight ?? defaultMelodyWeight, 0, MELODY_WEIGHT_MAX);
  const ending = options.ending ?? project.recommend.ending;
  const beamWidth = options.beamWidth ?? DEFAULT_BEAM_WIDTH;
  const perSlot = options.candidatesPerSlot ?? CANDIDATES_PER_SLOT;
  const candidates = buildSlotCandidates(project, slots, melodyWeight, perSlot, options.melodyFirst === true, bypassColor);
  const targets = slots.map((slot) => slotTargetOf(project, slot, bypassColor));
  const voicingCache = new Map<string, number[][]>();
  let beam: BeamState[] = [initialState()];
  for (let slotIndex = 0; slotIndex < totalSlots; slotIndex += 1) {
    const expanded: BeamState[] = [];
    for (const state of beam) {
      expanded.push(...expandSlot(state, { project, slots, slotIndex, candidates, targets, melodyWeight, voicingCache, ending }));
    }
    expanded.sort((a, b) => b.partialScore - a.partialScore);
    beam = expanded.slice(0, beamWidth);
  }
  const plans = beam.map((state, index) => planFromState(project, state, slots, melodyWeight, ending, index, candidates));
  plans.sort((a, b) => b.score - a.score);
  return dedupePlans(plans, project.key, options.limit ?? DEFAULT_PLAN_LIMIT);
}

export interface HarmonizeOptions {
  startTick?: number;
  endTick?: number;
  barsPerChord?: number;
  rebuildSlots?: boolean;
  melodyWeight?: number;
  limit?: number;
  ending?: EndingMode | 'curve';
}

/** 从现有和弦块生成槽位（锁定块为固定节点）。 */
export function slotsFromBlocks(project: Project, scope?: { startTick?: number; endTick?: number }): SlotSpec[] {
  const start = scope?.startTick ?? 0;
  const end = scope?.endTick ?? Number.POSITIVE_INFINITY;
  return [...project.blocks]
    .filter((block) => block.startTick + block.durationTicks > start && block.startTick < end)
    .sort((a, b) => a.startTick - b.startTick)
    .map((block) => ({
      startTick: block.startTick,
      durationTicks: block.durationTicks,
      blockId: block.id,
      locked: block.locked,
      fixedChord: block.locked ? block.chord : null,
    }));
}

/** 按小节均分槽位（每 barsPerChord 小节 1 个和弦）。 */
export function uniformSlots(project: Project, startTick: number, endTick: number, barsPerChord = 1): SlotSpec[] {
  const bar = barTicks(project.timeSignature);
  const step = Math.max(1, barsPerChord) * bar;
  const slots: SlotSpec[] = [];
  for (let tick = startTick; tick < endTick; tick += step) {
    slots.push({ startTick: tick, durationTicks: Math.min(step, endTick - tick) });
  }
  return slots;
}

/** 按情绪曲线重配（设计稿 4.5.4）。 */
export function reharmonizeByCurve(project: Project, options: HarmonizeOptions = {}): PlanResult[] {
  const start = options.startTick ?? 0;
  const end = options.endTick ?? project.phraseBars * barTicks(project.timeSignature);
  const useExisting = !options.rebuildSlots && slotsFromBlocks(project, { startTick: start, endTick: end }).length >= 2;
  const slots = useExisting
    ? slotsFromBlocks(project, { startTick: start, endTick: end })
    : uniformSlots(project, start, end, options.barsPerChord ?? 1);
  return searchPlans(project, {
    slots,
    melodyWeight: options.melodyWeight,
    melodyFirst: false,
    ending: options.ending,
    limit: options.limit,
  });
}

/** 为旋律配和弦（路径 A 无和弦/重排，路径 B 优化已有和弦）；不改动旋律轨。 */
export function harmonizeMelody(project: Project, options: HarmonizeOptions = {}): PlanResult[] {
  const start = options.startTick ?? 0;
  const total = Math.max(
    project.phraseBars * barTicks(project.timeSignature),
    project.melody.notes.reduce((max, note) => Math.max(max, note.startTick + note.durationTicks), 0),
  );
  const end = options.endTick ?? total;
  const existing = slotsFromBlocks(project, { startTick: start, endTick: end });
  const useExisting = !options.rebuildSlots && existing.length >= 2;
  const slots = useExisting ? existing : uniformSlots(project, start, end, options.barsPerChord ?? 1);
  return searchPlans(project, {
    slots,
    melodyWeight: options.melodyWeight,
    melodyFirst: true,
    ending: options.ending,
    limit: options.limit,
  });
}

/** 把方案中的和弦写入项目槽位（不改旋律；返回新 Project，未自动排列）。 */
export function applyPlanChords(project: Project, plan: PlanResult): Project {
  const blocks: ChordBlock[] = [];
  const usedBlockIds = new Set<string>();
  for (let index = 0; index < plan.slots.length; index += 1) {
    const slot = plan.slots[index];
    const chord = plan.chords[index];
    if (!slot || !chord) continue;
    const original = project.blocks.find((block) => block.startTick === slot.startTick);
    if (original) {
      usedBlockIds.add(original.id);
      if (original.locked && slot.fixedChord) {
        blocks.push(original);
      } else {
        blocks.push({
          ...original,
          chord,
          notes: [],
          recognizedFrom: undefined,
        });
      }
    } else {
      blocks.push(createBlock({ startTick: slot.startTick, durationTicks: slot.durationTicks, chord }));
    }
  }
  // 保留作用域之外、未被覆盖的原有和弦块
  const untouched = project.blocks.filter(
    (block) => !usedBlockIds.has(block.id) && !plan.slots.some((slot) => slot.startTick === block.startTick),
  );
  return { ...project, blocks: [...blocks, ...untouched].sort((a, b) => a.startTick - b.startTick) };
}

export { isLastSlotMelody, formatChordSymbol };
