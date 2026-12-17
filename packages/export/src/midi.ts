/**
 * MIDI（SMF Format 1）导出（设计稿 5.3.1）：Conductor / Chords / Bass / Melody 固定顺序，未启用轨不占编号。
 */
import {
  PPQ,
  barTicks,
  chordBlockAt,
  normalizeSingleVoice,
  projectTotalTicks,
  type NoteEvent,
  type Project,
} from '@chordspec/core/project';
import { formatChordAscii, keyFifths } from '@chordspec/core/theory';

export interface MidiExportOptions {
  ppq?: 480 | 960;
  startTick?: number;
  endTick?: number;
}

const GM_PROGRAM: Readonly<Record<string, number>> = {
  acoustic_grand_lite: 0,
  acoustic_grand_hq: 0,
  felt_piano: 0,
  electric_piano: 4,
  nylon_guitar: 24,
  organ: 16,
  string_ensemble: 48,
  warm_pad: 89,
  synth_pluck: 80,
  lead_synth: 81,
  glass_bell: 14,
  finger_bass: 33,
  synth_bass: 38,
  electric_bass_round: 33,
  upright_bass_synth: 32,
};

/** 采样音色在当前版本无采样包，实际发声回退到对应合成音色；MIDI 导出需与其保持一致。 */
const EFFECTIVE_FALLBACK: Readonly<Record<string, string>> = {
  acoustic_grand_lite: 'electric_piano',
  acoustic_grand_hq: 'electric_piano',
  felt_piano: 'electric_piano',
  nylon_guitar: 'electric_piano',
  string_ensemble: 'warm_pad',
  finger_bass: 'synth_bass',
};

export function gmProgram(instrumentId: string): number {
  const resolved = EFFECTIVE_FALLBACK[instrumentId] ?? instrumentId;
  return GM_PROGRAM[resolved] ?? GM_PROGRAM[instrumentId] ?? 0;
}

function vlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function ascii(text: string): number[] {
  const encoder = new TextEncoder();
  return [...encoder.encode(text)];
}

function metaText(type: number, text: string): number[] {
  const bytes = ascii(text);
  return [0xff, type, ...vlq(bytes.length), ...bytes];
}

function trackChunk(events: number[][]): number[] {
  const body = [...events.flat(), 0x00, 0xff, 0x2f, 0x00];
  return [...ascii('MTrk'), ...u32(body.length), ...body];
}

function u32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function u16(value: number): number[] {
  return [(value >>> 8) & 0xff, value & 0xff];
}

interface NamedTrack {
  name: string;
  program?: number;
  notes: NoteEvent[];
  markers?: { tick: number; text: string }[];
}

function scaleTick(tick: number, factor: number): number {
  return Math.round(tick * factor);
}

function collectRangeNotes(notes: readonly NoteEvent[], startTick: number, endTick: number): NoteEvent[] {
  return notes
    .filter((note) => note.startTick < endTick && note.startTick + note.durationTicks > startTick)
    .map((note) => {
      const clippedStart = Math.max(note.startTick, startTick);
      const clippedEnd = Math.min(note.startTick + note.durationTicks, endTick);
      return { ...note, startTick: clippedStart - startTick, durationTicks: Math.max(1, clippedEnd - clippedStart) };
    });
}

function buildNoteTrack(track: NamedTrack, channel: number): number[] {
  const ch = Math.max(0, Math.min(15, channel));
  const events: number[][] = [];
  const name = metaText(0x03, track.name);
  events.push([0, ...name]);
  if (track.program !== undefined) events.push([0, 0xc0 | ch, track.program & 0x7f]);
  for (const marker of track.markers ?? []) {
    events.push([...vlq(marker.tick), ...metaText(0x06, marker.text)]);
  }
  const raw: { tick: number; order: number; data: number[] }[] = [];
  for (const note of track.notes) {
    const start = Math.max(0, Math.round(note.startTick));
    const end = start + Math.max(1, Math.round(note.durationTicks));
    const pitch = Math.max(0, Math.min(127, note.pitch));
    const velocity = Math.max(1, Math.min(127, note.velocity));
    raw.push({ tick: start, order: 1, data: [0x90 | ch, pitch, velocity] });
    raw.push({ tick: end, order: 0, data: [0x80 | ch, pitch, 0] });
  }
  raw.sort((a, b) => a.tick - b.tick || a.order - b.order || (a.data[1] ?? 0) - (b.data[1] ?? 0));
  let last = 0;
  for (const item of raw) {
    events.push([...vlq(item.tick - last), ...item.data]);
    last = item.tick;
  }
  return trackChunk(events);
}

/** 生成标准 MIDI 文件字节（Format 1）。 */
export function writeMidi(project: Project, options: MidiExportOptions = {}): Uint8Array {
  const ppq = options.ppq ?? project.exportDefaults.midiPpq ?? 960;
  const startTick = options.startTick ?? 0;
  const endTick = options.endTick ?? Math.max(projectTotalTicks(project), barTicks(project.timeSignature));
  const factor = ppq / project.ppq;
  const rangeEnd = Math.max(startTick + 1, endTick);

  const markers = [...project.blocks]
    .sort((a, b) => a.startTick - b.startTick)
    .filter((block) => block.startTick >= startTick && block.startTick < rangeEnd)
    .map((block) => ({ tick: scaleTick(block.startTick - startTick, factor), text: formatChordAscii(block.chord) }));

  const conductorEvents: number[][] = [];
  conductorEvents.push([0, ...metaText(0x03, project.meta.name)]);
  const usPerQuarter = Math.round(60_000_000 / project.tempo);
  conductorEvents.push([0, 0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff]);
  const denominatorPower = Math.log2(project.timeSignature.denominator);
  conductorEvents.push([0, 0xff, 0x58, 0x04, project.timeSignature.numerator, denominatorPower, 24, 8]);
  const fifths = keyFifths(project.key);
  const minorFlag = project.key.mode === 'minor' || project.key.mode === 'aeolian' ? 1 : 0;
  conductorEvents.push([0, 0xff, 0x59, 0x02, fifths < 0 ? 256 + fifths : fifths, minorFlag]);
  for (const marker of markers) conductorEvents.push([...vlq(marker.tick), ...metaText(0x06, marker.text)]);
  const conductor = trackChunk(conductorEvents);

  const chordNotes = collectRangeNotes(
    project.blocks.flatMap((block) => block.notes),
    startTick,
    rangeEnd,
  ).map((note) => ({ ...note, startTick: scaleTick(note.startTick, factor), durationTicks: scaleTick(note.durationTicks, factor) }));
  // 每条轨道使用独立 MIDI 通道（0/1/2），避免多个 Program Change 在同一通道互相覆盖导致导出音色错误
  const tracks: number[][] = [
    conductor,
    buildNoteTrack({ name: 'Chords', program: gmProgram(project.chords.instrumentId), notes: chordNotes }, 0),
  ];

  if (project.bass.enabled && project.bass.notes.length > 0) {
    const bassNotes = collectRangeNotes(project.bass.notes, startTick, rangeEnd).map((note) => ({
      ...note,
      startTick: scaleTick(note.startTick, factor),
      durationTicks: scaleTick(note.durationTicks, factor),
    }));
    tracks.push(buildNoteTrack({ name: 'Bass', program: gmProgram(project.bass.instrumentId), notes: bassNotes }, 1));
  }
  if (project.melody.enabled && project.melody.notes.length > 0) {
    const melodyNotes = collectRangeNotes(normalizeSingleVoice(project.melody.notes), startTick, rangeEnd).map((note) => ({
      ...note,
      startTick: scaleTick(note.startTick, factor),
      durationTicks: scaleTick(note.durationTicks, factor),
    }));
    tracks.push(buildNoteTrack({ name: 'Melody', program: gmProgram(project.melody.instrumentId), notes: melodyNotes }, 2));
  }

  const header = [...ascii('MThd'), ...u32(6), ...u16(1), ...u16(tracks.length), ...u16(ppq)];
  return new Uint8Array([...header, ...tracks.flat()]);
}

/** 供界面/测试：读取块在范围内的 Marker 文本列表。 */
export function collectChordMarkers(project: Project, startTick: number, endTick: number): { tick: number; text: string }[] {
  return [...project.blocks]
    .filter((block) => block.startTick >= startTick && block.startTick < endTick)
    .sort((a, b) => a.startTick - b.startTick)
    .map((block) => ({ tick: block.startTick, text: formatChordAscii(block.chord) }));
}

export { chordBlockAt, PPQ };
