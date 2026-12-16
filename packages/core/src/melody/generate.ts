/**
 * 情绪曲线驱动的旋律生成（设计稿 4.7.3）。
 * 确定性：随机源来自 hash(project.seed, range.startTick, presetId, variantSeed, eventIndex)。
 */
import { chordPcs, pcOf, qualityById, scalePcs } from '../theory';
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

interface TimeRange {
  startTick: number;
  endTick: number;
}
import { getColorPreset, monotoneInterpolate, resolveTargetCurves } from '../emotion';
import { MELODY_PRESETS, GENERATOR_WEIGHTS, type MelodyPresetDef } from './tables';
import { colorSetsOf, isStrongPosition, staticRoleOf } from './fit';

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

interface CurveSampler {
  v: (tick: number) => number;
  t: (tick: number) => number;
}

function makeCurveSampler(project: Project, config: MelodyGeneratorConfig, start: number, end: number): CurveSampler {
  if (!config.followCurve) {
    return { v: () => 60, t: () => 50 };
  }
  if (config.curvePresetId) {
    const preset = getColorPreset(config.curvePresetId);
    if (preset) {
      const span = Math.max(1, end - start);
      const vFn = monotoneInterpolate(preset.v.map((anchor) => ({ tick: start + anchor.pos * span, value: anchor.value })));
      const tFn = monotoneInterpolate(preset.t.map((anchor) => ({ tick: start + anchor.pos * span, value: anchor.value })));
      return { v: vFn, t: tFn };
    }
  }
  const targets = resolveTargetCurves(project);
  return { v: targets.valence, t: targets.tension };
}

function pickDurationGrids(t: number, strong: boolean, rngSeed: number[], eventIndex: number): number {
  const r = rand01(...rngSeed, eventIndex, 99);
  // 以 1/8 网格计（最多 4 格 = 2 拍），低张力偏长音但避免单音跨小节过多导致长旋律过稀
  if (t >= 65) return r < 0.6 ? 1 : 2;
  if (t >= 40) return strong ? (r < 0.35 ? 1 : r < 0.8 ? 2 : 3) : r < 0.55 ? 1 : r < 0.9 ? 2 : 4;
  return strong ? (r < 0.3 ? 2 : r < 0.8 ? 3 : 4) : r < 0.5 ? 2 : r < 0.85 ? 3 : 4;
}

function velocityFor(startTick: number, strong: boolean, t: number): number {
  const base = strong ? 98 : 82;
  return clamp(Math.round(base + (t - 50) * 0.12 + (startTick % 960 === 0 ? 2 : 0)), 40, 120);
}

interface PitchContext {
  block: ChordBlock;
  project: Project;
  config: MelodyGeneratorConfig;
  preset: MelodyPresetDef;
  v: number;
  t: number;
  strong: boolean;
  isEnding: boolean;
  prevPitch: number | null;
  motifPitches: number[];
  eventIndex: number;
  rngSeed: number[];
}

function candidatePitches(ctx: PitchContext): number[] {
  const [lo, hi] = ctx.config.range;
  const list: number[] = [];
  for (let pitch = lo; pitch <= hi; pitch += 1) list.push(pitch);
  return list;
}

function motifTarget(pitch: number, ctx: PitchContext, center: number): number {
  if (ctx.motifPitches.length === 0) return 0.5;
  const repeat = rand01(...ctx.rngSeed, ctx.eventIndex, 41);
  if (repeat > ctx.config.motifRepeat) return 0.5;
  const template = ctx.motifPitches[ctx.eventIndex % ctx.motifPitches.length] ?? center;
  const avg = ctx.motifPitches.reduce((sum, item) => sum + item, 0) / ctx.motifPitches.length;
  const target = center + (template - avg) * 0.7;
  return 1 - clamp(Math.abs(pitch - target) / 12, 0, 1);
}

function singability(prevPitch: number | null, pitch: number, maxLeap: number): number {
  if (prevPitch === null) return 1;
  const interval = Math.abs(pitch - prevPitch);
  if (interval <= 2) return 1;
  if (interval <= 4) return 0.85;
  if (interval <= 7) return 0.7;
  if (interval <= maxLeap) return 0.35;
  return 0;
}

function isEndingCandidate(pitch: number, block: ChordBlock): number {
  const pcs = chordPcs(block.chord);
  const quality = qualityById(block.chord.quality);
  const rootPc = block.chord.rootPc;
  const thirdTone = quality.tones.find((tone) => tone.degree === 3);
  const thirdPc = thirdTone ? pcOf(rootPc + thirdTone.semitones) : -1;
  const pc = pcOf(pitch);
  if (pc === rootPc || pc === thirdPc) return pcs.length > 0 ? 1 : 0;
  return 0;
}

function choosePitch(ctx: PitchContext): number | null {
  const { block, project } = ctx;
  const [lo, hi] = ctx.config.range;
  const center = clamp(
    (lo + hi) / 2 + GENERATOR_WEIGHTS.curveT * ((ctx.t - 50) / 50) + GENERATOR_WEIGHTS.curveV * ((ctx.v - 50) / 100),
    lo + 2,
    hi - 2,
  );
  const chordTonePcs = new Set(chordPcs(block.chord));
  const colorSets = colorSetsOf(block.chord);
  const scale = new Set(scalePcs(project.key));
  const maxLeap = ctx.isEnding ? ctx.preset.maxLeap : ctx.preset.maxLeap;
  let best: { pitch: number; score: number } | null = null;
  for (const pitch of candidatePitches(ctx)) {
    const pc = pcOf(pitch);
    const rel = pcOf(pc - block.chord.rootPc);
    const isChordTone = chordTonePcs.has(pc);
    const isColor = !isChordTone && colorSets.color.has(rel);
    const isScale = scale.has(pc);
    if (ctx.strong || ctx.isEnding) {
      if (!isChordTone) continue;
    } else {
      const passing = isScale && !isChordTone && !isColor && ctx.prevPitch !== null && Math.abs(pitch - ctx.prevPitch) <= 2;
      if (!isChordTone && !isColor && !passing) continue;
    }
    const sing = singability(ctx.prevPitch, pitch, maxLeap);
    if (sing <= 0) continue;
    const staticRole = staticRoleOf(pitch, block.chord, project.key);
    const q = isChordTone ? 1 : isColor ? staticRole.q : 0.78;
    const curveAim = 1 - clamp(Math.abs(pitch - center) / 12, 0, 1);
    const motif = motifTarget(pitch, ctx, center);
    let score =
      GENERATOR_WEIGHTS.q * q +
      GENERATOR_WEIGHTS.curve * curveAim +
      GENERATOR_WEIGHTS.motif * motif +
      GENERATOR_WEIGHTS.singability * sing +
      GENERATOR_WEIGHTS.noise * rand01(...ctx.rngSeed, ctx.eventIndex, pitch);
    if (ctx.isEnding && ctx.config.ending === 'closed') score += 0.12 * isEndingCandidate(pitch, block);
    if (ctx.isEnding && ctx.config.ending === 'open') {
      const fifth = qualityById(block.chord.quality).tones.find((tone) => tone.degree === 5);
      if (fifth && pcOf(pitch) === pcOf(block.chord.rootPc + fifth.semitones)) score += 0.1;
    }
    const better = !best || score > best.score + 1e-12 || (Math.abs(score - best.score) <= 1e-12 && pitch < best.pitch);
    if (better) best = { pitch, score };
  }
  return best ? best.pitch : null;
}

interface GeneratorState {
  project: Project;
  range: TimeRange;
  config: MelodyGeneratorConfig;
  preset: MelodyPresetDef;
  curve: CurveSampler;
  anchors: NoteEvent[];
  blocks: ChordBlock[];
  rngSeed: number[];
}

function anchorAt(anchors: NoteEvent[], tick: number): NoteEvent | undefined {
  return anchors.find((note) => tick >= note.startTick && tick < note.startTick + note.durationTicks);
}

function nextAnchorStart(anchors: NoteEvent[], tick: number): number | null {
  let best: number | null = null;
  for (const note of anchors) {
    if (note.startTick > tick && (best === null || note.startTick < best)) best = note.startTick;
  }
  return best;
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
  const rngSeed = [project.meta.seed, start, config.presetId.charCodeAt(0), config.variantSeed];
  const state: GeneratorState = { project, range, config, preset, curve, anchors, blocks, rngSeed };
  const generated = generateInside(state);
  const inside = normalizeSingleVoice(sortNotes([...anchors.map((note) => ({ ...note })), ...generated]));
  return {
    ...project.melody,
    notes: normalizeSingleVoice(sortNotes([...keptOutside, ...inside])),
    generator: { ...config },
  };
}

function generateInside(state: GeneratorState): NoteEvent[] {
  const { project, range, config, preset, curve, anchors, blocks, rngSeed } = state;
  const sig = project.timeSignature;
  const bar = barTicks(sig);
  const grid = 480;
  const notes: NoteEvent[] = [];
  const motifPitches: number[] = [];
  const motifZone = Math.min(range.endTick, range.startTick + config.motifBars * bar);
  let pos = range.startTick;
  let eventIndex = 0;
  let prevPitch: number | null = null;
  while (pos < range.endTick) {
    const anchor = anchorAt(anchors, pos);
    if (anchor) {
      pos = anchor.startTick + anchor.durationTicks;
      prevPitch = anchor.pitch;
      continue;
    }
    const nextAnchor = nextAnchorStart(anchors, pos);
    const limit = nextAnchor !== null ? Math.min(range.endTick, nextAnchor) : range.endTick;
    if (pos + grid > limit) {
      pos = limit;
      continue;
    }
    const v = clamp(curve.v(pos), 0, 100);
    const t = clamp(curve.t(pos), 0, 100);
    const strong = isStrongPosition(pos, sig);
    const density = clamp(config.density * preset.densityMul * (0.65 + 0.7 * (t / 100)), 0.25, 2.5);
    const pOnset = clamp(density / 2 + (strong ? 0.35 : 0), 0.08, 0.97);
    const forceTail = pos + 2 * grid >= limit;
    // 随机源须包含当前网格步，否则未触发起音的休止步会重复同一随机值，导致长旋律过于稀疏
    const stepIndex = Math.floor((pos - range.startTick) / grid);
    const roll = rand01(...rngSeed, eventIndex * 7 + 1, stepIndex);
    const shouldOnset = strong || forceTail || pos % bar === 0 || roll < pOnset;
    if (!shouldOnset) {
      pos += grid;
      continue;
    }
    let durGrids = pickDurationGrids(t, strong, rngSeed, eventIndex);
    if (pos + durGrids * grid > limit) durGrids = Math.max(1, Math.floor((limit - pos) / grid));
    if (durGrids < 1) {
      pos = limit;
      continue;
    }
    const duration = Math.min(durGrids * grid, limit - pos, range.endTick - pos);
    const block = chordBlockAt(blocks, pos) ?? blocks[blocks.length - 1];
    if (!block) break;
    const isEnding = pos + duration >= range.endTick && (nextAnchor === null || limit === range.endTick);
    const pitch = choosePitch({
      block,
      project,
      config,
      preset,
      v,
      t,
      strong,
      isEnding,
      prevPitch,
      motifPitches,
      eventIndex,
      rngSeed,
    });
    if (pitch === null) {
      pos += grid;
      continue;
    }
    notes.push({
      id: `mel_g_${config.variantSeed}_${eventIndex}`,
      pitch,
      startTick: pos,
      durationTicks: duration,
      velocity: velocityFor(pos, strong, t),
      source: 'generated',
    });
    if (pos < motifZone) motifPitches.push(pitch);
    prevPitch = pitch;
    eventIndex += 1;
    pos += duration;
  }
  return notes;
}
