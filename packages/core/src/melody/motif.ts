/**
 * 动机识别（设计稿 4.7.6）：按小节窗口比较音程与时值比例，标注 A/A′/B…。
 */
import { barTicks, type Project, type TimeSignature } from '../project';

interface TimeRange {
  startTick: number;
  endTick: number;
}

export interface MotifGroup {
  label: string;
  relation: 'original' | 'repeat' | 'transposed' | 'ornamented' | 'contrast';
  startTick: number;
  endTick: number;
  sourceStartTick?: number;
  repeats?: number;
}

interface Unit {
  startTick: number;
  endTick: number;
  pitches: number[];
  durations: number[];
  intervals: number[];
  durRatios: number[];
}

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];
const PRIME_LABEL = ['A', 'A′', 'A″'];

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function buildUnits(notes: { startTick: number; durationTicks: number; pitch: number }[], start: number, end: number, window: number): Unit[] {
  const units: Unit[] = [];
  for (let cursor = start; cursor + window <= end; cursor += window) {
    const inWindow = notes.filter((note) => note.startTick >= cursor && note.startTick < cursor + window);
    if (inWindow.length < 2) continue;
    const pitches = inWindow.map((note) => note.pitch);
    const durations = inWindow.map((note) => note.durationTicks);
    const intervals = pitches.slice(1).map((pitch, index) => pitch - (pitches[index] ?? pitch));
    const total = durations.reduce((sum, value) => sum + value, 0) || 1;
    units.push({
      startTick: cursor,
      endTick: cursor + window,
      pitches,
      durations,
      intervals,
      durRatios: durations.map((value) => value / total),
    });
  }
  return units;
}

function meanAbs(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + Math.abs(value), 0) / values.length;
}

function intervalSimilarity(a: Unit, b: Unit): number {
  const len = Math.max(a.intervals.length, b.intervals.length);
  if (len === 0) return 1;
  let total = 0;
  for (let i = 0; i < len; i += 1) {
    const ai = a.intervals[Math.min(i, a.intervals.length - 1)] ?? 0;
    const bi = b.intervals[Math.min(i, b.intervals.length - 1)] ?? 0;
    total += Math.abs(ai - bi);
  }
  return 1 - total / len / 12;
}

function rhythmSimilarity(a: Unit, b: Unit): number {
  const len = Math.max(a.durRatios.length, b.durRatios.length);
  if (len === 0) return 1;
  let total = 0;
  for (let i = 0; i < len; i += 1) {
    const ai = a.durRatios[Math.min(i, a.durRatios.length - 1)] ?? 0;
    const bi = b.durRatios[Math.min(i, b.durRatios.length - 1)] ?? 0;
    total += Math.abs(ai - bi);
  }
  return Math.max(0, 1 - total / len);
}

function similarity(a: Unit, b: Unit): number {
  const maxLen = Math.max(a.pitches.length, b.pitches.length);
  const minLen = Math.min(a.pitches.length, b.pitches.length);
  if (maxLen > minLen * 2) return 0;
  return 0.65 * intervalSimilarity(a, b) + 0.35 * rhythmSimilarity(a, b);
}

/** 识别动机族并返回 MotifGroup[]；可辨单元不足 2 个时返回空数组。 */
export function detectMotifs(project: Project, range: TimeRange, gridTicks: number): MotifGroup[] {
  const sig: TimeSignature = project.timeSignature;
  const bar = barTicks(sig);
  const notes = [...project.melody.notes].sort((a, b) => a.startTick - b.startTick);
  const relevant = notes.filter((note) => note.startTick >= range.startTick && note.startTick < range.endTick);
  if (relevant.length < 4) return [];
  const span = range.endTick - range.startTick;
  const windowBars = span <= bar * 2 ? 1 : 2;
  const window = Math.max(gridTicks, windowBars * bar);
  const units = buildUnits(relevant, range.startTick, range.endTick, window);
  if (units.length < 2) return [];
  const families: { label: string; prototype: Unit; members: { unit: Unit; relation: MotifGroup['relation'] }[] }[] = [];
  for (const unit of units) {
    let matched: (typeof families)[number] | null = null;
    for (const family of families) {
      if (similarity(family.prototype, unit) < 0.82) continue;
      const difference = (unit.pitches[0] ?? 0) - (family.prototype.pitches[0] ?? 0);
      const absDiff = Math.abs(difference);
      if (absDiff > 5 || Math.abs(Math.abs(difference) - 12 * Math.round(Math.abs(difference) / 12)) > 5) continue;
      matched = family;
      break;
    }
    if (!matched) {
      if (families.length >= LABELS.length) continue;
      const label = LABELS[families.length] ?? 'F';
      families.push({ label, prototype: unit, members: [{ unit, relation: 'original' }] });
      continue;
    }
    const difference = unit.pitches[0] !== undefined && matched.prototype.pitches[0] !== undefined ? unit.pitches[0] - matched.prototype.pitches[0] : 0;
    const samePitches = unit.pitches.length === matched.prototype.pitches.length && unit.pitches.every((pitch, index) => pitch === matched.prototype.pitches[index]);
    const relation: MotifGroup['relation'] = samePitches
      ? 'repeat'
      : difference === 0
        ? 'ornamented'
        : difference % 12 !== 0 && Math.abs(difference) <= 5
          ? 'transposed'
          : 'repeat';
    matched.members.push({ unit, relation });
  }
  const totalDuration = units.reduce((sum, unit) => sum + (unit.endTick - unit.startTick), 0);
  if (families.length < 1 || totalDuration < 1920) return [];
  const longestFamily = families.reduce((best, family) => (family.members.length > best.members.length ? family : best), families[0]!);
  if (longestFamily.members.length < 2) return [];
  const groups: MotifGroup[] = [];
  let primeIndex = 0;
  let repeatTotal = 0;
  for (const family of families) {
    for (const member of family.members) {
      if (member.relation === 'original') {
        groups.push({
          label: family.label,
          relation: 'original',
          startTick: member.unit.startTick,
          endTick: member.unit.endTick,
        });
        continue;
      }
      if (family.label === 'A' && primeIndex < PRIME_LABEL.length) {
        groups.push({
          label: member.relation === 'repeat' ? 'A' : PRIME_LABEL[Math.min(primeIndex + 1, PRIME_LABEL.length - 1)] ?? 'A′',
          relation: member.relation,
          startTick: member.unit.startTick,
          endTick: member.unit.endTick,
          sourceStartTick: family.prototype.startTick,
        });
        primeIndex += 1;
        repeatTotal += 1;
      } else {
        groups.push({
          label: family.label,
          relation: member.relation,
          startTick: member.unit.startTick,
          endTick: member.unit.endTick,
          sourceStartTick: family.prototype.startTick,
        });
      }
    }
  }
  if (repeatTotal > 0) {
    const first = groups.find((group) => group.label === 'A');
    if (first) first.repeats = repeatTotal;
  }
  return groups.sort((a, b) => a.startTick - b.startTick);
}

export { round1, meanAbs };
