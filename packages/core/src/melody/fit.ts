/**
 * 旋律—和弦贴合度（设计稿 4.7.2、4.7.4）：角色分类、权重、五档总评、冲突清单与候选贴合。
 */
import {
  chordPcs,
  pcOf,
  pitchToNoteName,
  qualityById,
  scalePcs,
  withPrettyAccidentals,
  type ChordSymbol,
  type KeySig,
  type QualityDef,
} from '../theory';
import {
  barTicks,
  chordBlockAt,
  normalizeSingleVoice,
  sortNotes,
  type NoteEvent,
  type Project,
  type TimeSignature,
} from '../project';
import {
  MELODY_WEIGHTS,
  ROLE_LABELS,
  ROLE_Q,
  STATIC_COLOR_SETS,
  TENSION_COLOR_PCS,
  fitLevelOf,
  type ColorSets,
  type FitLevel,
} from './tables';

export type MelodyRole =
  | 'chordTone'
  | 'colorTone'
  | 'passingOrNeighbor'
  | 'tensionPassing'
  | 'caution'
  | 'clash'
  | 'unharmonized';

export interface MelodyNoteResult {
  noteId: string;
  startTick: number;
  durationTicks: number;
  pitch: number;
  chord: ChordSymbol | null;
  role: MelodyRole;
  q: number;
  weight: number;
  worstSegment: boolean;
  reason: string;
}

export interface MelodyFitResult {
  fit: number;
  level: FitLevel;
  coverage: 'full' | 'partial' | 'none';
  cadenceAdj: number;
  roleCounts: Record<string, number>;
  noteResults: MelodyNoteResult[];
  conflictList: MelodyNoteResult[];
  weightedFit: number;
}

export interface CandidateFit {
  value: number;
  level: FitLevel;
  noteResults: MelodyNoteResult[];
  worstNotes: MelodyNoteResult[];
  weightSum: number;
}

export interface TickRange {
  startTick: number;
  endTick: number;
}

interface ClassifyInput {
  pitch: number;
  chord: ChordSymbol;
  key: KeySig;
  stepwise: boolean;
  durationTicks: number;
  startTick: number;
  nextResolves: boolean;
  timeSignature: TimeSignature;
}

function qualityFamilyKind(quality: QualityDef): keyof typeof STATIC_COLOR_SETS {
  const id = quality.id;
  if (id === 'm7b5') return 'halfDim';
  if (id.includes('dim')) return 'dim';
  if (quality.family === 'suspended' || id.includes('sus')) return 'sus';
  if (quality.dominant) return 'dominant';
  if (id.startsWith('m6')) return 'm6';
  if (id.startsWith('mMaj')) return 'mMaj7';
  if (quality.tones.some((tone) => tone.degree === 3 && tone.semitones === 3)) {
    return id.includes('Maj7') || id.includes('Maj9') ? 'mMaj7' : 'minor';
  }
  if (id === 'aug' || id === 'augMaj7') return 'aug';
  if (id.includes('maj7') || id.includes('maj9') || id.includes('maj13')) return 'maj7';
  return 'major';
}

/** 和弦的可用色彩音与 avoid 音集合（相对根音半音数）。 */
export function colorSetsOf(chord: ChordSymbol): ColorSets {
  const quality = qualityById(chord.quality);
  const kind = qualityFamilyKind(quality);
  const template = STATIC_COLOR_SETS[kind] ?? { color: [2, 9, 11], avoid: [5] };
  const chordTonePcs = new Set(chordPcs(chord).map((pc) => pcOf(pc - chord.rootPc)));
  const color = new Map<number, number>();
  for (const rel of template.color) {
    if (chordTonePcs.has(rel)) continue;
    color.set(rel, TENSION_COLOR_PCS.has(rel) && kind === 'dominant' ? 0.82 : 0.9);
  }
  const avoid = new Set<number>(template.avoid.filter((rel) => !chordTonePcs.has(rel)));
  return { color, avoid };
}

/** 音符在给定和弦上的静态角色与 q（不含拍位/级进上下文，用于生成器评分）。 */
export function staticRoleOf(pitch: number, chord: ChordSymbol, key: KeySig): { role: MelodyRole; q: number } {
  const rel = pcOf(pcOf(pitch) - chord.rootPc);
  if (chordPcs(chord).includes(pcOf(pitch))) return { role: 'chordTone', q: ROLE_Q.chordTone ?? 1 };
  const sets = colorSetsOf(chord);
  if (sets.color.has(rel)) return { role: 'colorTone', q: sets.color.get(rel) ?? 0.9 };
  if (!scalePcs(key).includes(pcOf(pitch))) return { role: 'clash', q: ROLE_Q.clashHard ?? 0.1 };
  if (sets.avoid.has(rel)) return { role: 'tensionPassing', q: ROLE_Q.tensionPassing ?? 0.55 };
  return { role: 'passingOrNeighbor', q: ROLE_Q.passingOrNeighbor ?? 0.78 };
}

/** 节拍权重 w_metrical（设计稿 4.7.2 (3)）。 */
export function metricalWeight(startTick: number, sig: TimeSignature): number {
  const bar = barTicks(sig);
  const inBar = ((startTick % bar) + bar) % bar;
  if (sig.denominator === 8) {
    const step = 480;
    if (inBar % step !== 0) return MELODY_WEIGHTS.metrical.offbeat;
    const index = inBar / step;
    if (index === 0) return MELODY_WEIGHTS.metrical.strong1;
    if (index === 3) return MELODY_WEIGHTS.metrical.strong3;
    return MELODY_WEIGHTS.metrical.beat;
  }
  const beat = 960;
  if (inBar % beat !== 0) return MELODY_WEIGHTS.metrical.offbeat;
  const beatIndex = inBar / beat;
  if (sig.numerator === 4) {
    if (beatIndex === 0) return MELODY_WEIGHTS.metrical.strong1;
    if (beatIndex === 2) return MELODY_WEIGHTS.metrical.strong3;
    return MELODY_WEIGHTS.metrical.beat;
  }
  if (sig.numerator === 3) {
    return beatIndex === 0 ? MELODY_WEIGHTS.metrical.strong1 : MELODY_WEIGHTS.metrical.beat;
  }
  return beatIndex === 0 ? MELODY_WEIGHTS.metrical.strong1 : MELODY_WEIGHTS.metrical.beat;
}

/** 是否位于强拍（第 1 拍 / 4/4 的第 3 拍 / 6/8 第 1、4 个八分）。 */
export function isStrongPosition(startTick: number, sig: TimeSignature): boolean {
  return metricalWeight(startTick, sig) >= MELODY_WEIGHTS.metrical.strong3;
}

/** 是否位于弱拍/反拍。 */
export function isWeakPosition(startTick: number, sig: TimeSignature): boolean {
  return metricalWeight(startTick, sig) <= MELODY_WEIGHTS.metrical.beat;
}

/** 音符权重 w(n) = w_metrical × w_dur × w_vel（设计稿 4.7.2 (3)）。 */
export function melodyNoteWeight(note: { startTick: number; durationTicks: number; velocity: number }, sig: TimeSignature): number {
  const wMetrical = metricalWeight(note.startTick, sig);
  const beats = note.durationTicks / 960;
  const wDur = Math.min(MELODY_WEIGHTS.durMax, MELODY_WEIGHTS.durBase + MELODY_WEIGHTS.durScale * beats);
  const wVel = MELODY_WEIGHTS.velBase + MELODY_WEIGHTS.velScale * (note.velocity / 127);
  return wMetrical * wDur * wVel;
}

interface StepwiseContext {
  prev: NoteEvent | undefined;
  next: NoteEvent | undefined;
}

function stepwiseOf(note: NoteEvent, ctx: StepwiseContext, durationTicks: number): boolean {
  if (durationTicks > MELODY_WEIGHTS.stepwiseMaxTicks) return false;
  const maxJump = MELODY_WEIGHTS.stepwiseMaxSemitones;
  const prevOk =
    ctx.prev !== undefined &&
    note.startTick - (ctx.prev.startTick + ctx.prev.durationTicks) <= MELODY_WEIGHTS.stepwiseMaxTicks &&
    Math.abs(note.pitch - ctx.prev.pitch) <= maxJump;
  const nextOk =
    ctx.next !== undefined &&
    ctx.next.startTick - (note.startTick + note.durationTicks) <= MELODY_WEIGHTS.stepwiseMaxTicks &&
    Math.abs(ctx.next.pitch - note.pitch) <= maxJump;
  return prevOk || nextOk;
}

function nextResolves(note: NoteEvent, next: NoteEvent | undefined): boolean {
  if (!next) return false;
  const gap = next.startTick - (note.startTick + note.durationTicks);
  return gap <= MELODY_WEIGHTS.stepwiseMaxTicks && Math.abs(next.pitch - note.pitch) <= MELODY_WEIGHTS.stepwiseMaxSemitones;
}

/** 对单个音符片段按当前和弦分类（设计稿 4.7.2 (1)(2)）。 */
export function classifyFragment(input: ClassifyInput): { role: MelodyRole; q: number; reason: string } {
  const { pitch, chord, key, stepwise } = input;
  const pc = pcOf(pitch);
  const rel = pcOf(pc - chord.rootPc);
  const name = noteName(pitch);
  if (chordPcs(chord).includes(pc)) {
    const quality = qualityById(chord.quality);
    const tone = quality.tones.find((item) => pcOf(chord.rootPc + item.semitones) === pc);
    const degreeLabel = tone ? degreeName(tone.degree) : '和弦音';
    return { role: 'chordTone', q: ROLE_Q.chordTone ?? 1, reason: `${name} 为 ${chord.rootName} 的${degreeLabel}（和弦音，稳定支撑）` };
  }
  const sets = colorSetsOf(chord);
  if (sets.color.has(rel)) {
    const q = sets.color.get(rel) ?? 0.9;
    return { role: 'colorTone', q, reason: `${name} 为可用色彩音（${q < 0.9 ? '张力色彩' : '延伸色彩'}）` };
  }
  if (sets.avoid.has(rel)) {
    if (stepwise) {
      return { role: 'tensionPassing', q: ROLE_Q.tensionPassing ?? 0.55, reason: `${name} 属 avoid 音，但短促级进 → 张力经过音` };
    }
    return { role: 'clash', q: ROLE_Q.clash ?? 0.12, reason: `${name} 为自然十一音（avoid），长时或强拍与三音形成小二度碰撞` };
  }
  const inScale = scalePcs(key).includes(pc);
  if (inScale) {
    if (stepwise) return { role: 'passingOrNeighbor', q: ROLE_Q.passingOrNeighbor ?? 0.78, reason: `${name} 为调内级进外音（经过/邻音）` };
    return { role: 'caution', q: ROLE_Q.caution ?? 0.35, reason: `${name} 为调内非和弦音，非级进或时值较长，需注意支撑` };
  }
  const weak = isWeakPosition(input.startTick, input.timeSignature);
  if (stepwise && input.durationTicks <= MELODY_WEIGHTS.tensionPassingMaxTicks && (input.nextResolves || weak)) {
    return { role: 'tensionPassing', q: ROLE_Q.tensionPassing ?? 0.55, reason: `${name} 为调外短促级进外音，张力经过` };
  }
  return { role: 'clash', q: ROLE_Q.clashHard ?? 0.1, reason: `${name} 为调外音且位于强拍/长时值/跳进进入，形成冲突` };
}

function degreeName(degree: number): string {
  const map: Record<number, string> = { 1: '根音', 2: '二音', 3: '三音', 4: '四音', 5: '五音', 6: '六音', 7: '七音', 9: '九音', 11: '十一音', 13: '十三音' };
  return map[degree] ?? '和弦音';
}

function noteName(pitch: number): string {
  return withPrettyAccidentals(pitchToNoteName(pitch));
}

const ROLE_RANK: Readonly<Record<string, number>> = {
  chordTone: 6,
  colorTone: 5,
  passingOrNeighbor: 4,
  tensionPassing: 3,
  caution: 2,
  clash: 1,
  unharmonized: 0,
};

interface NoteAnalysis {
  result: MelodyNoteResult;
  coveredDuration: number;
}

function analyzeNote(
  note: NoteEvent,
  project: Project,
  ctx: StepwiseContext,
  clip?: { startTick: number; endTick: number },
): NoteAnalysis {
  const key = project.key;
  const sig = project.timeSignature;
  const sortedBlocks = [...project.blocks].sort((a, b) => a.startTick - b.startTick);
  const rangeStart = clip ? Math.max(note.startTick, clip.startTick) : note.startTick;
  const rangeEnd = clip ? Math.min(note.startTick + note.durationTicks, clip.endTick) : note.startTick + note.durationTicks;
  if (rangeEnd <= rangeStart) {
    return {
      result: {
        noteId: note.id, startTick: rangeStart, durationTicks: 0, pitch: note.pitch, chord: null,
        role: 'unharmonized', q: 0, weight: 0, worstSegment: false, reason: '无重叠片段',
      },
      coveredDuration: 0,
    };
  }
  const effectiveDuration = rangeEnd - rangeStart;
  const weight = melodyNoteWeight({ startTick: rangeStart, durationTicks: effectiveDuration, velocity: note.velocity }, sig);
  const stepwise = stepwiseOf(note, ctx, effectiveDuration);
  const resolves = nextResolves(note, ctx.next);
  const boundaries = new Set<number>([rangeStart, rangeEnd]);
  for (const block of sortedBlocks) {
    const bStart = block.startTick;
    const bEnd = block.startTick + block.durationTicks;
    if (bStart > rangeStart && bStart < rangeEnd) boundaries.add(bStart);
    if (bEnd > rangeStart && bEnd < rangeEnd) boundaries.add(bEnd);
  }
  const points = [...boundaries].sort((a, b) => a - b);
  let coveredDuration = 0;
  let weightedQ = 0;
  let worstRole: MelodyRole = 'unharmonized';
  let worstRank = Infinity;
  let worstChord: ChordSymbol | null = null;
  let worstReason = '未配和弦';
  const segmentRoles: MelodyRole[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const segStart = points[i] ?? rangeStart;
    const segEnd = points[i + 1] ?? rangeEnd;
    const segDuration = segEnd - segStart;
    if (segDuration <= 0) continue;
    const block = chordBlockAt(sortedBlocks, segStart);
    if (!block) continue;
    const classified = classifyFragment({
      pitch: note.pitch,
      chord: block.chord,
      key,
      stepwise,
      durationTicks: effectiveDuration,
      startTick: segStart,
      nextResolves: resolves,
      timeSignature: sig,
    });
    coveredDuration += segDuration;
    weightedQ += classified.q * segDuration;
    segmentRoles.push(classified.role);
    if (classified.role === 'unharmonized') continue;
    const rank = ROLE_RANK[classified.role] ?? 0;
    if (rank < worstRank) {
      worstRank = rank;
      worstRole = classified.role;
      worstChord = block.chord;
      worstReason = classified.reason;
    }
  }
  if (coveredDuration === 0 || worstChord === null) {
    return {
      result: {
        noteId: note.id, startTick: rangeStart, durationTicks: effectiveDuration, pitch: note.pitch, chord: null,
        role: 'unharmonized', q: 0, weight, worstSegment: false, reason: '未配和弦',
      },
      coveredDuration: 0,
    };
  }
  const q = weightedQ / coveredDuration;
  const retention = segmentRoles.length > 1 && segmentRoles.some((role) => role === 'clash') && segmentRoles.some((role) => role === 'chordTone' || role === 'colorTone');
  return {
    result: {
      noteId: note.id,
      startTick: rangeStart,
      durationTicks: effectiveDuration,
      pitch: note.pitch,
      chord: worstChord,
      role: worstRole,
      q,
      weight,
      worstSegment: segmentRoles.length > 1,
      reason: retention ? `${worstReason}（延留碰撞）` : worstReason,
    },
    coveredDuration,
  };
}

function countRoles(results: MelodyNoteResult[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const result of results) counts[result.role] = (counts[result.role] ?? 0) + 1;
  return counts;
}

function cadenceAdjFor(role: MelodyRole): number {
  if (role === 'chordTone') return MELODY_WEIGHTS.cadenceChordTone;
  if (role === 'colorTone') return MELODY_WEIGHTS.cadenceColor;
  if (role === 'caution' || role === 'clash') return MELODY_WEIGHTS.cadenceWeak;
  return 0;
}

/** 评估一段范围内的旋律—和弦贴合（设计稿 4.7.2 / 4.7.4）。 */
export function evaluateMelodyFit(project: Project, range?: TickRange): MelodyFitResult {
  const notes = normalizeSingleVoice(sortNotes(project.melody.notes));
  const start = range?.startTick ?? 0;
  const end = range?.endTick ?? Number.MAX_SAFE_INTEGER;
  const results: MelodyNoteResult[] = [];
  const relevant = notes.filter((note) => note.startTick < end && note.startTick + note.durationTicks > start);
  let totalWeight = 0;
  let weightedQ = 0;
  let unharmonized = 0;
  for (let i = 0; i < relevant.length; i += 1) {
    const note = relevant[i];
    if (!note) continue;
    const analysis = analyzeNote(note, project, { prev: relevant[i - 1], next: relevant[i + 1] }, { startTick: start, endTick: Math.min(end, Number.MAX_SAFE_INTEGER) });
    results.push(analysis.result);
    if (analysis.result.role === 'unharmonized') {
      unharmonized += 1;
      continue;
    }
    totalWeight += analysis.result.weight;
    weightedQ += analysis.result.weight * analysis.result.q;
  }
  const roleCounts = countRoles(results);
  if (totalWeight === 0) {
    return { fit: 0, level: '未配和弦', coverage: 'none', cadenceAdj: 0, roleCounts, noteResults: results, conflictList: [], weightedFit: 0 };
  }
  const weightedFit = weightedQ / totalWeight;
  const covered = results.filter((result) => result.role !== 'unharmonized');
  const last = covered[covered.length - 1];
  const cadenceAdj = last ? cadenceAdjFor(last.role) : 0;
  const fit = Math.round(100 * clamp01(weightedFit + cadenceAdj));
  return {
    fit,
    level: fitLevelOf(fit),
    coverage: unharmonized > 0 ? 'partial' : 'full',
    cadenceAdj,
    roleCounts,
    noteResults: results,
    conflictList: results.filter((result) => result.role === 'clash'),
    weightedFit,
  };
}

export interface FitSlot {
  startTick: number;
  durationTicks: number;
}

/** 候选和弦对槽位内旋律的贴合度（0–1）；槽位内无旋律返回 null。 */
export function melodyFitForCandidate(
  project: Project,
  slot: FitSlot,
  candidateChord: ChordSymbol,
  options: { isLastSlot?: boolean } = {},
): CandidateFit | null {
  const notes = normalizeSingleVoice(sortNotes(project.melody.notes));
  const slotStart = slot.startTick;
  const slotEnd = slot.startTick + slot.durationTicks;
  const inSlot = notes.filter((note) => note.startTick < slotEnd && note.startTick + note.durationTicks > slotStart);
  if (inSlot.length === 0) return null;
  const results: MelodyNoteResult[] = [];
  let totalWeight = 0;
  let weightedQ = 0;
  for (let i = 0; i < inSlot.length; i += 1) {
    const note = inSlot[i];
    if (!note) continue;
    const globalIndex = notes.findIndex((item) => item.id === note.id);
    const ctx = { prev: notes[globalIndex - 1], next: notes[globalIndex + 1] };
    const clippedStart = Math.max(note.startTick, slotStart);
    const clippedEnd = Math.min(note.startTick + note.durationTicks, slotEnd);
    const duration = clippedEnd - clippedStart;
    if (duration <= 0) continue;
    const weight = melodyNoteWeight({ startTick: clippedStart, durationTicks: duration, velocity: note.velocity }, project.timeSignature);
    const stepwise = stepwiseOf(note, ctx, duration);
    const classified = classifyFragment({
      pitch: note.pitch,
      chord: candidateChord,
      key: project.key,
      stepwise,
      durationTicks: duration,
      startTick: clippedStart,
      nextResolves: nextResolves(note, ctx.next),
      timeSignature: project.timeSignature,
    });
    results.push({
      noteId: note.id,
      startTick: clippedStart,
      durationTicks: duration,
      pitch: note.pitch,
      chord: candidateChord,
      role: classified.role,
      q: classified.q,
      weight,
      worstSegment: false,
      reason: classified.reason,
    });
    totalWeight += weight;
    weightedQ += weight * classified.q;
  }
  if (totalWeight === 0) return null;
  let cadenceAdj = 0;
  if (options.isLastSlot) {
    const last = results[results.length - 1];
    if (last) cadenceAdj = cadenceAdjFor(last.role);
  }
  const value = clamp01(weightedQ / totalWeight + cadenceAdj);
  const score = Math.round(value * 100);
  return {
    value,
    level: fitLevelOf(score),
    noteResults: results,
    worstNotes: [...results].sort((a, b) => a.q - b.q).slice(0, 3),
    weightSum: totalWeight,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export { ROLE_LABELS };
