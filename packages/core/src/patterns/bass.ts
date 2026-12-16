/**
 * 低音轨生成（设计稿 4.6.2）：长根音 / 根-五交替 / 四分推进，音域 E1–C4（28–60）。
 */
import { pcOf, qualityById, type ChordSymbol } from '../theory';
import { barTicks, type ChordBlock, type NoteEvent, type TimeSignature } from '../project';
import { BASS_CENTER, BASS_RANGE } from './tables';

export interface BassGenerateOptions {
  seed: number;
  timeSignature: TimeSignature;
  gate?: number;
  humanizeMs?: number;
  humanizeVel?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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

function signed(...values: number[]): number {
  return (hash32(...values) / 4294967296) * 2 - 1;
}

function nearestPitch(pc: number, previous: number | null, preferHigh = false): number {
  const target = previous ?? (preferHigh ? BASS_CENTER + 7 : BASS_CENTER);
  let best = BASS_RANGE[0];
  let bestDistance = Infinity;
  for (let pitch = BASS_RANGE[0]; pitch <= BASS_RANGE[1]; pitch += 1) {
    if (pcOf(pitch) !== pcOf(pc)) continue;
    const distance = Math.abs(pitch - target);
    if (distance < bestDistance) {
      best = pitch;
      bestDistance = distance;
    }
  }
  return best;
}

function bassRootPc(chord: ChordSymbol): number {
  return chord.bassPc !== undefined && chord.bassPc !== null ? chord.bassPc : chord.rootPc;
}

/** 低音轨跟随和弦实际低音：优先斜线低音 bassPc，其次块转位对应的和弦音，最后根音。 */
function effectiveBassPc(block: ChordBlock): number {
  const chord = block.chord;
  if (chord.bassPc !== undefined && chord.bassPc !== null) return chord.bassPc;
  if (typeof block.voicing.inversion === 'number' && block.voicing.inversion > 0) {
    const ordered = [...qualityById(chord.quality).tones].sort((a, b) => a.semitones - b.semitones);
    const tone = ordered[block.voicing.inversion];
    if (tone) return pcOf(chord.rootPc + tone.semitones);
  }
  return chord.rootPc;
}

function fifthPc(chord: ChordSymbol): number {
  const quality = qualityById(chord.quality);
  const fifth = quality.tones.find((tone) => tone.degree === 5);
  if (!fifth) return chord.rootPc;
  return pcOf(chord.rootPc + fifth.semitones);
}

function addNote(
  notes: NoteEvent[],
  id: string,
  pitch: number,
  startTick: number,
  durationTicks: number,
  velocity: number,
): void {
  notes.push({
    id,
    pitch: clamp(pitch, BASS_RANGE[0], BASS_RANGE[1]),
    startTick,
    durationTicks: Math.max(1, Math.round(durationTicks)),
    velocity: clamp(Math.round(velocity), 1, 127),
    source: 'generated',
  });
}

/** 为整句和弦块生成低音音符。 */
export function generateBassNotes(
  blocks: readonly ChordBlock[],
  presetId: string,
  options: BassGenerateOptions,
): NoteEvent[] {
  const sortedBlocks = [...blocks].sort((a, b) => a.startTick - b.startTick);
  const notes: NoteEvent[] = [];
  let previousPitch: number | null = null;
  const gate = clamp(options.gate ?? 0.95, 0.2, 1);
  for (const block of sortedBlocks) {
    const rootPc = effectiveBassPc(block);
    const rootPitch = nearestPitch(rootPc, previousPitch);
    const fifth = nearestPitch(fifthPc(block.chord), rootPitch + 7);
    const start = block.startTick;
    const duration = block.durationTicks;
    toEvents(presetId, block, { rootPitch, fifth }, options, gate, notes);
    previousPitch = rootPitch;
    void start;
    void duration;
  }
  return notes.sort((a, b) => (a.startTick === b.startTick ? a.pitch - b.pitch : a.startTick - b.startTick));
}

interface BassPitches {
  rootPitch: number;
  fifth: number;
}

function toEvents(
  presetId: string,
  block: ChordBlock,
  pitches: BassPitches,
  options: BassGenerateOptions,
  gate: number,
  notes: NoteEvent[],
): void {
  const start = block.startTick;
  const duration = block.durationTicks;
  if (presetId === 'bass_root_long') {
    addNote(notes, `${block.id}_b0`, pitches.rootPitch, start, duration * gate, 92);
    return;
  }
  if (presetId === 'bass_root_fifth') {
    generateRootFifth(block, pitches, options, gate, notes);
    return;
  }
  generateQuarterPulse(block, pitches, options, gate, notes);
  void start;
  void duration;
}

function generateRootFifth(block: ChordBlock, pitches: BassPitches, options: BassGenerateOptions, gate: number, notes: NoteEvent[]): void {
  const bar = barTicks(options.timeSignature);
  const sig = options.timeSignature;
  const fifthOffset = sig.denominator === 8 ? 1440 : sig.numerator >= 4 ? 1920 : 960;
  let index = 0;
  for (let barStart = block.startTick; barStart < block.startTick + block.durationTicks; barStart += bar) {
    const barEnd = Math.min(block.startTick + block.durationTicks, barStart + bar);
    const rootEnd = Math.min(barEnd, barStart + fifthOffset);
    addNote(notes, `${block.id}_bf${index++}`, pitches.rootPitch, barStart, (rootEnd - barStart) * gate, 94);
    if (rootEnd < barEnd) {
      addNote(notes, `${block.id}_bf${index++}`, pitches.fifth, rootEnd, (barEnd - rootEnd) * gate, 86);
    }
  }
  void options;
}

function generateQuarterPulse(block: ChordBlock, pitches: BassPitches, options: BassGenerateOptions, gate: number, notes: NoteEvent[]): void {
  const sig = options.timeSignature;
  const pulse = sig.denominator === 8 ? 480 : 960;
  const patternLength = sig.denominator === 8 ? 6 : 4;
  let index = 0;
  let step = 0;
  for (let tick = block.startTick; tick < block.startTick + block.durationTicks; tick += pulse) {
    const length = Math.min(pulse, block.startTick + block.durationTicks - tick);
    const slot = step % patternLength;
    let pitch = pitches.rootPitch;
    if (sig.denominator === 8) {
      pitch = slot === 3 ? pitches.fifth : slot % 2 === 1 ? pitches.rootPitch + 12 : pitches.rootPitch;
    } else if (slot === 1 || slot === 3) pitch = pitches.rootPitch + 12;
    else if (slot === 2) pitch = pitches.fifth;
    if (pitch > BASS_RANGE[1]) pitch -= 12;
    if (pitch < BASS_RANGE[0]) pitch += 12;
    const human = signed(options.seed, index, 11) * (options.humanizeVel ?? 0);
    const velocity = (step % 2 === 0 ? 96 : 84) + human;
    addNote(notes, `${block.id}_bq${index}`, pitch, tick, length * gate, velocity);
    index += 1;
    step += 1;
  }
}

export { bassRootPc, fifthPc };
