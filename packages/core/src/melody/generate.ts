/**
 * 情绪曲线驱动的旋律生成（v1.2 重构）。
 * 采用「节奏动机组装 + 乐句轮廓走向 + 动机变体发展 + 强拍和弦音约束」：
 * 1) 按小节从预设节奏库组装含长短音、切分与休止的节奏型；
 * 2) 按乐句位置（拱形/波浪/跳进/宽广/爵士）生成目标音高走向；
 * 3) 下一乐句对首乐句的动机做重复/上行模进/倒影变体；
 * 4) 强拍/长音/句末使用和弦音，短促弱位允许级进色彩外音，跳进后倾向反向级进解决。
 * 确定性：随机源来自 hash(project.seed, range.startTick, presetId, variantSeed, bar/eventIndex)。
 */
import { chordPcs, pcOf, qualityById } from '../theory';
import {
  barTicks,
  chordBlockAt,
  normalizeSingleVoice,
  sortNotes,
  type ChordBlock,
  type MelodyGeneratorConfig,
  type MelodyTrack,
  type NoteEvent,
  type Project,
} from '../project';
import { getColorPreset, monotoneInterpolate, resolveTargetCurves } from '../emotion';
import { MELODY_PRESETS, GENERATOR_WEIGHTS, type MelodyPresetDef } from './tables';
import { isStrongPosition, staticRoleOf } from './fit';

interface TimeRange {
  startTick: number;
  endTick: number;
}

interface CurveSampler {
  v: (tick: number) => number;
  t: (tick: number) => number;
}

interface PlannedEvent {
  startTick: number;
  durationTicks: number;
  strong: boolean;
  barIndex: number;
}

function hash32(...values: number[]): number {
  let h = 2166136261;
  for (const value of values) {
    const x = Math.abs(Math.floor(value)) >>> 0;
    h ^= x;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

export function rand01(...values: number[]): number {
  return hash32(...values) / 4294967296;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const GRID = 480;

function makeCurveSampler(project: Project, config: MelodyGeneratorConfig, start: number, end: number): CurveSampler {
  if (!config.followCurve) return { v: () => 60, t: () => 50 };
  if (config.curvePresetId) {
    const preset = getColorPreset(config.curvePresetId);
    if (preset) {
      const span = Math.max(1, end - start);
      return {
        v: monotoneInterpolate(preset.v.map((anchor) => ({ tick: start + anchor.pos * span, value: anchor.value }))),
        t: monotoneInterpolate(preset.t.map((anchor) => ({ tick: start + anchor.pos * span, value: anchor.value }))),
      };
    }
  }
  const targets = resolveTargetCurves(project);
  return { v: targets.valence, t: targets.tension };
}

function presetSeed(presetId: string): number {
  let value = 0;
  for (let index = 0; index < presetId.length; index += 1) value = value * 31 + presetId.charCodeAt(index);
  return value;
}

function cellUnits(cell: readonly number[]): number {
  return cell.reduce((sum, value) => sum + Math.abs(value), 0);
}

function cellRestUnits(cell: readonly number[]): number {
  return cell.reduce((sum, value) => sum + (value < 0 ? -value : 0), 0);
}

interface CellPickArgs {
  remaining: number;
  restBudget: number;
  density: number;
  preset: MelodyPresetDef;
  rngSeed: number[];
  barIndex: number;
  cellIndex: number;
  lastSig: string;
}

function pickRhythmCell(args: CellPickArgs): number[] {
  const { remaining, restBudget, density, preset, rngSeed, barIndex, cellIndex, lastSig } = args;
  const targetAverage = clamp(2.2 / Math.max(0.35, density), 1, 6);
  const candidates = preset.rhythmCells
    .map((cell) => ({ cell, units: cellUnits(cell), rests: cellRestUnits(cell) }))
    .filter((entry) => entry.units <= remaining && entry.rests <= restBudget);
  if (candidates.length === 0) return [remaining];
  let totalWeight = 0;
  const weighted = candidates.map((entry, index) => {
    const notes = entry.cell.filter((value) => value > 0);
    const avgNote = (entry.units - entry.rests) / Math.max(1, notes.length);
    let weight = Math.exp(-Math.abs(avgNote - targetAverage) / Math.max(0.75, targetAverage * 0.55));
    const signature = entry.cell.join(',');
    if (entry.rests > 0) {
      weight *= entry.rests <= restBudget ? 0.9 + preset.restBias * 2.1 + (1.4 - density) * 0.85 : 0.01;
    } else if (signature === lastSig) {
      weight *= 0.35;
    }
    if (entry.units === remaining) weight *= 1.45;
    if ((entry.cell[entry.cell.length - 1] ?? 1) < 0 && entry.units === remaining) weight *= 0.12;
    if ((entry.cell[0] ?? 1) < 0 && cellIndex === 0) weight *= 0.25;
    if (entry.rests > 0 && notes.length === 0) weight *= 0.25;
    weight *= 0.65 + 0.7 * rand01(...rngSeed, barIndex, cellIndex, index + 1);
    totalWeight += weight;
    return { cell: entry.cell, weight };
  });
  if (totalWeight <= 0) return [remaining];
  let roll = rand01(...rngSeed, barIndex, cellIndex, 911) * totalWeight;
  for (const entry of weighted) {
    roll -= entry.weight;
    if (roll <= 0) return [...entry.cell];
  }
  return [...(weighted[weighted.length - 1]?.cell ?? [remaining])];
}

function planBarEvents(
  barStart: number,
  barUnits: number,
  barIndex: number,
  density: number,
  preset: MelodyPresetDef,
  rngSeed: number[],
  sig: { numerator: number; denominator: 4 | 8 },
): PlannedEvent[] {
  const events: PlannedEvent[] = [];
  let remaining = barUnits;
  let restBudget = Math.max(1, Math.min(2, Math.round(barUnits * (0.06 + preset.restBias * 0.22))));
  let cellIndex = 0;
  let lastSig = '';
  let offset = 0;
  const maxCells = 16;
  while (remaining > 0 && cellIndex < maxCells) {
    const cell = pickRhythmCell({ remaining, restBudget, density, preset, rngSeed, barIndex, cellIndex, lastSig });
    let units = 0;
    for (const value of cell) {
      const duration = Math.abs(value);
      const startTick = barStart + (offset + units) * GRID;
      if (value > 0) {
        events.push({
          startTick,
          durationTicks: duration * GRID,
          strong: isStrongPosition(startTick, sig),
          barIndex,
        });
      }
      units += duration;
      if (value < 0) restBudget -= duration;
    }
    remaining -= units;
    offset += units;
    cellIndex += 1;
    lastSig = cell.join(',');
  }
  return events;
}

function planSegmentEvents(
  segStart: number,
  segEnd: number,
  project: Project,
  config: MelodyGeneratorConfig,
  preset: MelodyPresetDef,
  curve: CurveSampler,
  rngSeed: number[],
): PlannedEvent[] {
  const bar = barTicks(project.timeSignature);
  const events: PlannedEvent[] = [];
  let pos = Math.ceil(segStart / GRID) * GRID;
  const end = Math.floor(segEnd / GRID) * GRID;
  const barEighths = Math.max(1, Math.round(bar / GRID));
  while (pos < end) {
    const barIndex = Math.floor(pos / bar);
    const barEnd = Math.min(end, (barIndex + 1) * bar);
    const units = Math.max(1, Math.round((barEnd - pos) / GRID));
    const t = clamp(curve.t(pos), 0, 100);
    const density = clamp(config.density * preset.densityMul * (0.68 + 0.64 * (t / 100)), 0.28, 2.5);
    const planned = planBarEvents(pos, Math.min(units, barEighths * 2), barIndex, density, preset, rngSeed, project.timeSignature);
    for (const event of planned) {
      if (event.startTick + event.durationTicks <= end + 1) events.push(event);
    }
    pos = barEnd;
  }
  return events;
}

function contourShape(preset: MelodyPresetDef, phrasePos: number): number {
  const pos = clamp(phrasePos, 0, 1);
  switch (preset.contour) {
    case 'arch':
      return (Math.sin(Math.PI * pos) - 0.35) * 0.95;
    case 'wave':
      return Math.sin(Math.PI * 2 * pos) * 0.58 + Math.sin(Math.PI * 4 * pos) * 0.2;
    case 'leap':
      return Math.sin(Math.PI * pos) * 0.62 + Math.sin(Math.PI * 3 * pos) * 0.42;
    case 'cinematic':
      return (Math.sin(Math.PI * pos) - 0.22) * 1.15 + Math.sin(Math.PI * 3 * pos) * 0.16;
    case 'jazz':
      return Math.sin(Math.PI * 2 * pos) * 0.48 + Math.sin(Math.PI * 5 * pos) * 0.3;
    default:
      return Math.sin(Math.PI * pos) - 0.35;
  }
}

interface PitchContext {
  project: Project;
  config: MelodyGeneratorConfig;
  preset: MelodyPresetDef;
  blocks: ChordBlock[];
  range: TimeRange;
  bar: number;
  phraseTicks: number;
  rngSeed: number[];
}

interface ExtendedPitchContext extends PitchContext {
  curveV: (tick: number) => number;
  curveT: (tick: number) => number;
}

interface PitchState {
  prevPitch: number | null;
  leapDir: number;
  phraseIndex: number;
  phraseEvent: number;
  motifOffsets: number[];
  motifBase: number | null;
  eventIndex: number;
}

function targetPitchOf(
  ctx: PitchContext,
  phrasePos: number,
  v: number,
  t: number,
): { target: number; slope: number; center: number } {
  const [lo, hi] = ctx.config.range;
  const width = hi - lo;
  const span = Math.min(ctx.preset.contourSpan, width * 0.48);
  const center = clamp((lo + hi) / 2 + (v - 50) * 0.035 + (t - 50) * 0.028, lo + 2, hi - 2);
  const amplitude = span * (0.72 + 0.4 * (t / 100));
  const shape = contourShape(ctx.preset, phrasePos);
  const epsilon = 0.04;
  const slope = contourShape(ctx.preset, phrasePos + epsilon) - contourShape(ctx.preset, phrasePos - epsilon);
  const phraseLift = ctx.preset.contour === 'cinematic' && phrasePos < 0.15 ? 1.5 : 0;
  return { target: clamp(center + shape * amplitude + phraseLift, lo, hi), slope: Math.sign(slope), center };
}

function motifTargetOffset(ctx: PitchContext, state: PitchState, phraseIndex: number): number | null {
  if (phraseIndex <= 0 || state.motifOffsets.length === 0 || ctx.config.motifRepeat <= 0.01) return null;
  const template = state.motifOffsets[state.phraseEvent % state.motifOffsets.length] ?? 0;
  const mode = phraseIndex % 3;
  const transformed = mode === 0 ? template : mode === 1 ? template * 0.78 + (phraseIndex % 2 === 0 ? 2 : -2) : -template * 0.62;
  return transformed * (0.45 + 0.55 * ctx.config.motifRepeat);
}

function roleAllowed(
  pitch: number,
  block: ChordBlock,
  mustChord: boolean,
  durationTicks: number,
  prevPitch: number | null,
  project: Project,
): boolean {
  const role = staticRoleOf(pitch, block.chord, project.key);
  if (role.role === 'clash') return false;
  if (mustChord) return role.role === 'chordTone';
  if (durationTicks >= 960 && role.role !== 'chordTone' && role.role !== 'colorTone') return false;
  if (role.role === 'passingOrNeighbor' || role.role === 'tensionPassing') {
    if (durationTicks > GRID) return false;
    if (prevPitch === null || Math.abs(pitch - prevPitch) > 2) return false;
  }
  return true;
}

function endingBonus(pitch: number, block: ChordBlock, config: MelodyGeneratorConfig): number {
  const quality = qualityById(block.chord.quality);
  const pcs = chordPcs(block.chord);
  const rootPc = block.chord.rootPc;
  const third = quality.tones.find((tone) => tone.degree === 3);
  const fifth = quality.tones.find((tone) => tone.degree === 5);
  const pc = pcOf(pitch);
  if (config.ending === 'open') {
    const target = fifth ? pcOf(rootPc + fifth.semitones) : rootPc;
    return pc === target ? 0.14 : pcs.includes(pc) ? 0.05 : 0;
  }
  const thirdPc = third ? pcOf(rootPc + third.semitones) : -1;
  return pc === rootPc || pc === thirdPc ? 0.16 : 0;
}

interface ChooseArgs {
  ctx: PitchContext;
  state: PitchState;
  event: PlannedEvent;
  phraseIndex: number;
  phrasePos: number;
  block: ChordBlock;
  v: number;
  t: number;
  isEnding: boolean;
  isPhraseEnd: boolean;
}

interface MovementArgs {
  pitch: number;
  prev: number | null;
  preset: MelodyPresetDef;
  mustChord: boolean;
  isPhraseEnd: boolean;
  state: PitchState;
  rngSeed: number[];
}

function movementAllowed(args: MovementArgs): boolean {
  const { pitch, prev, preset, mustChord, isPhraseEnd, state, rngSeed } = args;
  if (prev === null) return true;
  const absMove = Math.abs(pitch - prev);
  if (absMove > preset.maxLeap) return false;
  if (absMove > 4 && !mustChord && !isPhraseEnd) {
    return rand01(...rngSeed, state.eventIndex, 401) <= preset.leapProbability;
  }
  return true;
}

interface CandidateScoreArgs {
  ctx: PitchContext;
  state: PitchState;
  event: PlannedEvent;
  block: ChordBlock;
  pitch: number;
  roleQ: number;
  target: number;
  slope: number;
  motifOffset: number | null;
  mustChord: boolean;
  isEnding: boolean;
  isPhraseEnd: boolean;
}

function scoreCandidate(args: CandidateScoreArgs): number {
  const { ctx, state, event, pitch, roleQ, target, slope, motifOffset, mustChord, isEnding, isPhraseEnd, block } = args;
  const { preset, rngSeed, config } = ctx;
  const prev = state.prevPitch;
  const move = prev === null ? 0 : pitch - prev;
  const absMove = Math.abs(move);
  const sing = prev === null ? 1 : absMove === 0 ? 0.86 : absMove <= 2 ? 1 : absMove <= 4 ? 0.84 : 0.52;
  const aim = 1 - clamp(Math.abs(pitch - target) / 12, 0, 1);
  const motif = motifOffset !== null ? 1 - clamp(Math.abs(pitch - (target + motifOffset)) / 12, 0, 1) : 0.5;
  let score =
    GENERATOR_WEIGHTS.q * roleQ +
    GENERATOR_WEIGHTS.curve * aim +
    GENERATOR_WEIGHTS.motif * motif +
    GENERATOR_WEIGHTS.singability * sing +
    GENERATOR_WEIGHTS.noise * rand01(...rngSeed, state.eventIndex, pitch + 300);
  if (prev !== null) {
    if (move === 0) score -= 0.13;
    if (slope !== 0 && !mustChord) score += Math.sign(move) === slope ? 0.06 : -0.015;
    if (state.leapDir !== 0) {
      const resolves = Math.sign(move) === -state.leapDir && absMove <= 2;
      score += resolves ? 0.3 : absMove > 4 ? -0.28 : 0;
    }
    if (isPhraseEnd && slope > 0 && move < 0) score -= 0.05;
  }
  if (isEnding) score += endingBonus(pitch, block, config);
  if (isPhraseEnd && !isEnding && roleQ >= 0.99) score += 0.06;
  void preset;
  void event;
  return score;
}

function choosePitch(args: ChooseArgs): number | null {
  const { ctx, state, event, phraseIndex, phrasePos, block, v, t, isEnding, isPhraseEnd } = args;
  const { project, config } = ctx;
  const [lo, hi] = config.range;
  const { target, slope } = targetPitchOf(ctx, phrasePos, v, t);
  const motifOffset = motifTargetOffset(ctx, state, phraseIndex);
  const mustChord = event.strong || isEnding;
  let best: { pitch: number; score: number } | null = null;
  const fallbackChordTones: { pitch: number; dist: number }[] = [];
  for (let pitch = lo; pitch <= hi; pitch += 1) {
    const role = staticRoleOf(pitch, block.chord, project.key);
    if (role.role === 'chordTone') fallbackChordTones.push({ pitch, dist: Math.abs(pitch - target) });
    if (!roleAllowed(pitch, block, mustChord, event.durationTicks, state.prevPitch, project)) continue;
    if (!movementAllowed({ pitch, prev: state.prevPitch, preset: ctx.preset, mustChord, isPhraseEnd, state, rngSeed: ctx.rngSeed })) continue;
    const score = scoreCandidate({ ctx, state, event, block, pitch, roleQ: role.q, target, slope, motifOffset, mustChord, isEnding, isPhraseEnd });
    const better = !best || score > best.score + 1e-12 || (Math.abs(score - best.score) <= 1e-12 && pitch < best.pitch);
    if (better) best = { pitch, score };
  }
  if (best) return best.pitch;
  const fallback = fallbackChordTones.sort((a, b) => a.dist - b.dist || a.pitch - b.pitch)[0];
  if (fallback) return fallback.pitch;
  return clamp(Math.round(target), lo, hi);
}

function createPitchState(): PitchState {
  return { prevPitch: null, leapDir: 0, phraseIndex: -1, phraseEvent: 0, motifOffsets: [], motifBase: null, eventIndex: 0 };
}

function assignSegmentPitches(ctx: ExtendedPitchContext, events: PlannedEvent[], state: PitchState, isFinalSegment: boolean): NoteEvent[] {
  const notes: NoteEvent[] = [];
  const { config, range } = ctx;
  for (const event of events) {
    const barIndex = Math.floor(event.startTick / ctx.bar);
    const phraseIndex = Math.floor(event.startTick / ctx.phraseTicks);
    const phrasePos = (((event.startTick % ctx.phraseTicks) + ctx.phraseTicks) % ctx.phraseTicks) / ctx.phraseTicks;
    if (phraseIndex !== state.phraseIndex) {
      state.phraseIndex = phraseIndex;
      state.phraseEvent = 0;
    }
    const block = chordBlockAt(ctx.blocks, event.startTick) ?? ctx.blocks[ctx.blocks.length - 1];
    if (!block) break;
    const v = clamp(ctx.curveV(event.startTick), 0, 100);
    const t = clamp(ctx.curveT(event.startTick), 0, 100);
    const isEnding = isFinalSegment && event.startTick + event.durationTicks >= range.endTick - GRID * 0.5;
    const isPhraseEnd = phrasePos + event.durationTicks / ctx.phraseTicks >= 0.985 || isEnding;
    const pitch = choosePitch({ ctx, state, event, phraseIndex, phrasePos, block, v, t, isEnding, isPhraseEnd });
    if (pitch === null) {
      state.eventIndex += 1;
      continue;
    }
    notes.push({
      id: `mel_g_${config.variantSeed}_${state.eventIndex}`,
      pitch,
      startTick: event.startTick,
      durationTicks: event.durationTicks,
      velocity: velocityFor(event.startTick, event.strong, t, barIndex),
      source: 'generated',
    });
    if (phraseIndex === 0) {
      if (state.motifBase === null) state.motifBase = pitch;
      if (state.motifOffsets.length < 8) state.motifOffsets.push(pitch - state.motifBase);
    }
    const prev = state.prevPitch;
    if (prev !== null && Math.abs(pitch - prev) > 4) state.leapDir = Math.sign(pitch - prev);
    else if (state.leapDir !== 0) state.leapDir = 0;
    state.prevPitch = pitch;
    state.phraseEvent += 1;
    state.eventIndex += 1;
  }
  return notes;
}

function velocityFor(startTick: number, strong: boolean, t: number, barIndex: number): number {
  const base = strong ? 99 : 80;
  const offbeat = startTick % 480 === 0 && startTick % 960 !== 0 ? -3 : 0;
  const accent = barIndex % 2 === 0 && strong ? 3 : 0;
  return clamp(Math.round(base + accent + offbeat + (t - 50) * 0.13), 42, 122);
}

function nextAnchorStart(anchors: NoteEvent[], tick: number): number | null {
  let best: number | null = null;
  for (const note of anchors) {
    if (note.startTick > tick && (best === null || note.startTick < best)) best = note.startTick;
  }
  return best;
}

function freeSegments(range: TimeRange, anchors: NoteEvent[]): { start: number; end: number }[] {
  const segments: { start: number; end: number }[] = [];
  let cursor = range.startTick;
  for (const anchor of anchors) {
    const anchorStart = Math.max(range.startTick, anchor.startTick);
    const anchorEnd = Math.min(range.endTick, anchor.startTick + anchor.durationTicks);
    if (anchorStart > cursor) segments.push({ start: cursor, end: anchorStart });
    cursor = Math.max(cursor, anchorEnd);
  }
  if (cursor < range.endTick) segments.push({ start: cursor, end: range.endTick });
  return segments;
}

/** 生成旋律轨（保留作用域外音符；手动锚点按 keepManual 保留）。 */
export function generateMelody(project: Project, range: TimeRange, config: MelodyGeneratorConfig): MelodyTrack {
  const start = range.startTick;
  const end = range.endTick;
  const blocks = [...project.blocks]
    .filter((block) => block.startTick < end && block.startTick + block.durationTicks > start)
    .sort((a, b) => a.startTick - b.startTick);
  if (blocks.length === 0 || end <= start) {
    return { ...project.melody, generator: { ...config } };
  }
  const preset = MELODY_PRESETS[config.presetId] ?? MELODY_PRESETS.lyrical;
  const keptOutside = project.melody.notes.filter((note) => note.startTick < start || note.startTick >= end);
  const anchors = config.keepManual
    ? sortNotes(project.melody.notes.filter((note) => note.source === 'manual' && note.startTick >= start && note.startTick < end))
    : [];
  const curve = makeCurveSampler(project, config, start, end);
  const rngSeed = [project.meta.seed, start, presetSeed(config.presetId), config.variantSeed];
  const baseCtx: PitchContext = {
    project,
    config,
    preset,
    blocks,
    range: { startTick: start, endTick: end },
    bar: barTicks(project.timeSignature),
    phraseTicks: Math.max(1, config.motifBars) * barTicks(project.timeSignature),
    rngSeed,
  };
  const ctx: ExtendedPitchContext = { ...baseCtx, curveV: curve.v, curveT: curve.t };
  const segments = freeSegments({ startTick: start, endTick: end }, anchors);
  const state = createPitchState();
  const generated: NoteEvent[] = [];
  let anchorCursor = 0;
  segments.forEach((segment, segmentIndex) => {
    const events = planSegmentEvents(segment.start, segment.end, project, config, preset, curve, rngSeed);
    const notes = assignSegmentPitches(ctx, events, state, segmentIndex === segments.length - 1 && nextAnchorStart(anchors, segment.end) === null);
    generated.push(...notes);
    while (anchorCursor < anchors.length && (anchors[anchorCursor]?.startTick ?? Infinity) < segment.end) anchorCursor += 1;
    const following = anchors[anchorCursor];
    if (following) {
      state.prevPitch = following.pitch;
      state.leapDir = 0;
      state.phraseIndex = -1;
      state.phraseEvent = 0;
      anchorCursor += 1;
    }
  });
  const inside = normalizeSingleVoice(sortNotes([...anchors.map((note) => ({ ...note })), ...generated]));
  return {
    ...project.melody,
    notes: normalizeSingleVoice(sortNotes([...keptOutside, ...inside])),
    generator: { ...config },
  };
}

