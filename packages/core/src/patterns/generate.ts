/**
 * 柱式/分解伴奏生成（设计稿 4.6.1）：确定性随机，Swing 与人性化折算进 tick。
 */
import type { NoteEvent, PatternConfig, TimeSignature } from '../project';
import { barTicks } from '../project';
import { PATTERN_BASE_VELOCITY, SUBDIVISION_TICKS } from './tables';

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

function signedHash(...values: number[]): number {
  return (hash32(...values) / 4294967296) * 2 - 1;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isBlockPreset(presetId: string): boolean {
  return presetId.startsWith('block_') || presetId === 'block_long';
}

function arpSequence(presetId: string, variant: number, notesCount: number): number[] {
  const n = Math.max(1, notesCount);
  const cycles: number[] = [];
  if (presetId === 'arp_down') {
    for (let i = n - 1; i >= 0; i -= 1) cycles.push(i);
  } else if (presetId === 'arp_up_down') {
    for (let i = 0; i < n; i += 1) cycles.push(i);
    for (let i = n - 2; i >= 1; i -= 1) cycles.push(i);
  } else if (presetId === 'arp_alberti') {
    const pattern = n >= 3 ? [0, 2, 1, 2] : [0, 1, 0, 1];
    cycles.push(...pattern.map((index) => Math.min(index, n - 1)));
  } else {
    for (let i = 0; i < n; i += 1) cycles.push(i);
  }
  if (cycles.length === 0) return [0];
  const offset = ((variant % cycles.length) + cycles.length) % cycles.length;
  return [...cycles.slice(offset), ...cycles.slice(0, offset)];
}

function accentMultiplier(accent: PatternConfig['accent'], stepIndex: number, strong: boolean): number {
  if (accent === 'even') return 1;
  if (accent === 'strong-weak') return strong ? 1.08 : 0.88;
  // syncopated：反拍重音
  return stepIndex % 2 === 1 ? 1.1 : 0.85;
}

function durationForStep(stepTick: number, gate: number, remaining: number, long: boolean): number {
  if (long) return Math.max(1, remaining);
  return clamp(Math.round(stepTick * gate), 1, Math.max(1, remaining));
}

function swingDelay(stepIndex: number, stepTick: number, swing: number, subdivision: string): number {
  if (subdivision !== '1/8' && subdivision !== '1/16') return 0;
  if (stepIndex % 2 !== 1) return 0;
  return Math.max(0, Math.round(stepTick * 2 * (swing - 0.5)));
}

interface StepEvent {
  stepIndex: number;
  pitch: number;
  startOffset: number;
}

function buildEvents(
  voicing: number[],
  block: { pattern: PatternConfig; startTick: number; durationTicks: number; id: string },
  sig: TimeSignature,
): StepEvent[] {
  const pattern = block.pattern;
  const stepTick = SUBDIVISION_TICKS[pattern.subdivision] ?? 480;
  const totalSteps = Math.max(1, Math.floor(block.durationTicks / stepTick));
  const events: StepEvent[] = [];
  const sorted = [...voicing].sort((a, b) => a - b);
  if (sorted.length === 0) return events;
  if (isBlockPreset(pattern.presetId)) {
    let triggerIndices: number[];
    if (pattern.presetId === 'block_long') triggerIndices = [0];
    else if (pattern.presetId === 'block_half') triggerIndices = [];
    else if (pattern.presetId === 'block_quarter') triggerIndices = Array.from({ length: totalSteps }, (_, i) => i);
    else triggerIndices = syncopatedIndices(stepTick, sig, block.durationTicks);
    if (pattern.presetId === 'block_half') {
      const half = 1920;
      for (let offset = 0; offset < block.durationTicks; offset += half) triggerIndices.push(Math.floor(offset / stepTick));
    }
    for (const index of triggerIndices) {
      if (index < 0 || index * stepTick >= block.durationTicks) continue;
      for (const pitch of sorted) events.push({ stepIndex: index, pitch, startOffset: index * stepTick });
    }
    return events;
  }
  const seq = arpSequence(pattern.presetId, pattern.variant, sorted.length);
  const shift = pattern.variant % 2 === 1 && sorted.length > 1 ? 0 : 0;
  for (let step = 0; step < totalSteps; step += 1) {
    const seqIndex = (step + shift) % seq.length;
    const voiceIndex = seq[seqIndex] ?? 0;
    let pitch = sorted[voiceIndex] ?? sorted[0] ?? 60;
    pitch += 12 * pattern.octaveShift;
    const rangeLow = 36;
    const rangeHigh = 96;
    while (pitch > rangeHigh) pitch -= 12;
    while (pitch < rangeLow) pitch += 12;
    events.push({ stepIndex: step, pitch, startOffset: step * stepTick });
  }
  return events;
}

function syncopatedIndices(stepTick: number, sig: TimeSignature, durationTicks: number): number[] {
  const bar = barTicks(sig);
  const indices = new Set<number>();
  for (let offset = 0; offset < durationTicks; offset += stepTick) {
    const inBar = offset % bar;
    const beat = inBar / 960;
    const isSyncopated = inBar === 0 || (Math.abs((inBar % 1920) - 1440) < 1) || Math.abs(beat - 1.5) < 0.01 || (sig.numerator >= 4 && Math.abs(inBar - 1920) < 1);
    if (isSyncopated) indices.add(Math.round(offset / stepTick));
  }
  return [...indices].sort((a, b) => a - b);
}

/** 根据排列音高与块配置生成伴奏音符（确定性）。 */
export function generatePatternNotes(
  voicing: number[],
  block: { id: string; pattern: PatternConfig; startTick: number; durationTicks: number },
  seed: number,
  sig: TimeSignature,
): NoteEvent[] {
  const pattern = block.pattern;
  const stepTick = SUBDIVISION_TICKS[pattern.subdivision] ?? 480;
  const events = buildEvents(voicing, block, sig);
  const longBlock = pattern.presetId === 'block_long';
  const notes: NoteEvent[] = [];
  let index = 0;
  for (const event of events) {
    const remaining = block.durationTicks - event.startOffset;
    const swing = swingDelay(event.stepIndex, stepTick, pattern.swing, pattern.subdivision);
    const humanizeTicks = Math.round((pattern.humanizeMs / 1000) * (60 / 96) * 960);
    const rawOffset = Math.round(signedHash(seed, hashString(block.id), index, 17) * humanizeTicks);
    const offset = clamp(rawOffset, 0, Math.max(0, Math.min(stepTick - 1, remaining - 1)));
    const startTick = block.startTick + event.startOffset + clamp(swing, 0, Math.max(0, remaining - 1)) + offset;
    const duration = durationForStep(stepTick, pattern.gate, block.durationTicks - (event.startOffset + swing + offset), longBlock);
    if (duration <= 0) continue;
    const inBar = (startTick - (block.startTick - block.startTick % barTicks(sig))) % barTicks(sig);
    const strong = inBar === 0 || (sig.numerator >= 4 && inBar === 1920);
    const accent = accentMultiplier(pattern.accent, event.stepIndex, strong);
    const humanVel = signedHash(seed, hashString(block.id), index, 29) * pattern.humanizeVel;
    const velocity = clamp(Math.round(PATTERN_BASE_VELOCITY * accent + humanVel), 1, 127);
    notes.push({
      id: `${block.id}_p${index}`,
      pitch: clamp(event.pitch, 0, 127),
      startTick,
      durationTicks: Math.max(1, Math.min(duration, block.startTick + block.durationTicks - startTick)),
      velocity,
      source: 'generated',
    });
    index += 1;
  }
  return notes.sort((a, b) => (a.startTick === b.startTick ? a.pitch - b.pitch : a.startTick - b.startTick));
}

function hashString(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}

/** 把一段排列转为持续整块的和弦音符（未填充伴奏时的默认发声）。 */
export function voicingNotes(
  voicing: number[],
  block: { id: string; startTick: number; durationTicks: number },
  velocity = 80,
): NoteEvent[] {
  return [...voicing]
    .sort((a, b) => a - b)
    .map((pitch, index) => ({
      id: `${block.id}_v${index}`,
      pitch,
      startTick: block.startTick,
      durationTicks: Math.max(1, block.durationTicks),
      velocity,
      source: 'generated' as const,
    }));
}
