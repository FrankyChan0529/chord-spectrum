/**
 * MIDI 工程导入：解析 SMF（Format 0/1），提取和弦追走向（Marker 优先，其次按和弦轨/旋律轨推断）
 * 写入和弦槽位，并提取旋律轨写入旋律轨。仅支持 PPQ 计时（不支持 SMPTE 时间码）。
 */
import {
  ALL_QUALITIES,
  createChord,
  createKey,
  parseNoteName,
  type ChordSymbol,
  type KeySig,
} from '@chordspec/core/theory';
import {
  barTicks,
  createBlock,
  defaultProject,
  normalizeSingleVoice,
  sortNotes,
  type ChordBlock,
  type NoteEvent,
  type Project,
  type TimeSignature,
} from '@chordspec/core/project';
import { fillAccompaniment } from '@chordspec/core/patterns';
import { recognizeChord } from '@chordspec/core/recognition';

interface RawMidiNote {
  pitch: number;
  startTick: number;
  durationTicks: number;
  velocity: number;
}

interface ParsedTrack {
  index: number;
  name: string;
  notes: RawMidiNote[];
}

interface ParsedMidi {
  ppq: number;
  tempo: number;
  timeSignature: TimeSignature;
  key: KeySig;
  tracks: ParsedTrack[];
  markers: { tick: number; text: string }[];
  maxTick: number;
}

class ByteReader {
  private pos: number;
  constructor(private readonly data: Uint8Array, start = 0) {
    this.pos = start;
  }
  get offset(): number {
    return this.pos;
  }
  u8(): number {
    return this.data[this.pos++] ?? 0;
  }
  u16(): number {
    return (this.u8() << 8) | this.u8();
  }
  u32(): number {
    return ((this.u16() << 16) | this.u16()) >>> 0;
  }
  bytes(length: number): Uint8Array {
    const slice = this.data.subarray(this.pos, this.pos + length);
    this.pos += length;
    return slice;
  }
  ascii(length: number): string {
    return String.fromCharCode(...this.bytes(length));
  }
  vlq(): number {
    let value = 0;
    for (let i = 0; i < 4; i += 1) {
      const byte = this.u8();
      value = (value << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) break;
    }
    return value;
  }
}

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim();
  } catch {
    return Array.from(bytes, (byte) => String.fromCharCode(byte)).join('').trim();
  }
}

const MAJOR_TONICS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR_TONICS = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];

function keyFromSignature(fifthsRaw: number, minorRaw: number): KeySig {
  const fifths = fifthsRaw > 127 ? fifthsRaw - 256 : fifthsRaw;
  const minor = minorRaw === 1;
  const names = minor ? MINOR_TONICS : MAJOR_TONICS;
  const name = names[Math.max(0, Math.min(14, fifths + 7))] ?? 'C';
  try {
    return createKey(name, minor ? 'minor' : 'major');
  } catch {
    return createKey('C', 'major');
  }
}

interface MetaState {
  tempo: number;
  timeSignature: TimeSignature;
  key: KeySig;
  markers: { tick: number; text: string }[];
}

function applyMeta(reader: ByteReader, type: number, length: number, tick: number, state: MetaState, track: ParsedTrack): void {
  const content = reader.bytes(length);
  if (type === 0x03) track.name = decodeText(content);
  else if (type === 0x06) state.markers.push({ tick, text: decodeText(content) });
  else if (type === 0x51 && content.length >= 3) {
    const micros = ((content[0] ?? 0) << 16) | ((content[1] ?? 0) << 8) | (content[2] ?? 0);
    if (micros > 0) state.tempo = Math.max(30, Math.min(280, Math.round(60_000_000 / micros)));
  } else if (type === 0x58 && content.length >= 2) {
    const numerator = Math.max(1, Math.min(16, content[0] ?? 4));
    const denominator = 2 ** (content[1] ?? 2);
    state.timeSignature = { numerator, denominator: denominator === 8 ? 8 : 4 };
  } else if (type === 0x59 && content.length >= 2) {
    state.key = keyFromSignature(content[0] ?? 0, content[1] ?? 0);
  }
}

function parseTrack(data: Uint8Array, start: number, length: number, index: number, state: MetaState): { track: ParsedTrack; maxTick: number } {
  const reader = new ByteReader(data, start);
  const end = start + length;
  const track: ParsedTrack = { index, name: '', notes: [] };
  const active = new Map<number, { startTick: number; velocity: number }[]>();
  let tick = 0;
  let running = 0;
  let maxTick = 0;
  while (reader.offset < end) {
    tick += reader.vlq();
    const first = reader.u8();
    let status = first;
    let dataByte: number | null = null;
    if (first & 0x80) {
      if (first !== 0xff && first !== 0xf0 && first !== 0xf7) running = first;
    } else {
      if (!running) break;
      status = running;
      dataByte = first;
    }
    maxTick = Math.max(maxTick, tick);
    if (status === 0xff) {
      const type = reader.u8();
      const lengthMeta = reader.vlq();
      if (type === 0x2f) break;
      applyMeta(reader, type, lengthMeta, tick, state, track);
      running = 0;
      continue;
    }
    if (status === 0xf0 || status === 0xf7) {
      reader.bytes(reader.vlq());
      running = 0;
      continue;
    }
    const high = status & 0xf0;
    if (high === 0xc0 || high === 0xd0) {
      if (dataByte === null) reader.u8();
      continue;
    }
    const d1 = dataByte ?? reader.u8();
    const d2 = reader.u8();
    if (high === 0x90 && d2 > 0) {
      const stack = active.get(d1) ?? [];
      stack.push({ startTick: tick, velocity: d2 });
      active.set(d1, stack);
    } else if (high === 0x80 || (high === 0x90 && d2 === 0)) {
      const stack = active.get(d1);
      const note = stack?.pop();
      if (note && tick > note.startTick) {
        track.notes.push({ pitch: d1, startTick: note.startTick, durationTicks: tick - note.startTick, velocity: Math.max(1, Math.min(127, note.velocity)) });
      }
    }
  }
  return { track, maxTick };
}

function parseMidi(bytes: Uint8Array): ParsedMidi {
  if (bytes.length < 14) throw new Error('MIDI 文件过短');
  const reader = new ByteReader(bytes);
  if (reader.ascii(4) !== 'MThd') throw new Error('不是有效的 MIDI 文件（缺少 MThd）');
  const headerLength = reader.u32();
  let format = 0;
  let trackCount = 0;
  let division = 0;
  if (headerLength >= 6) {
    format = reader.u16();
    trackCount = reader.u16();
    division = reader.u16();
    reader.bytes(Math.max(0, headerLength - 6));
  } else {
    reader.bytes(headerLength);
  }
  if (division & 0x8000) throw new Error('暂不支持 SMPTE 时间码的 MIDI 文件');
  const ppq = division || 480;
  const state: MetaState = {
    tempo: 96,
    timeSignature: { numerator: 4, denominator: 4 },
    key: createKey('C', 'major'),
    markers: [],
  };
  const tracks: ParsedTrack[] = [];
  let maxTick = 0;
  let trackIndex = 0;
  while (reader.offset + 8 <= bytes.length && (trackCount === 0 || tracks.length < trackCount)) {
    const id = reader.ascii(4);
    const length = reader.u32();
    if (id !== 'MTrk') {
      reader.bytes(length);
      continue;
    }
    const chunkStart = reader.offset;
    const parsed = parseTrack(bytes, chunkStart, length, trackIndex, state);
    tracks.push(parsed.track);
    maxTick = Math.max(maxTick, parsed.maxTick);
    trackIndex += 1;
    reader.bytes(Math.max(0, chunkStart + length - reader.offset));
  }
  if (format > 1) throw new Error('暂不支持 MIDI Format 2');
  return { ppq, tempo: state.tempo, timeSignature: state.timeSignature, key: state.key, tracks, markers: state.markers, maxTick };
}

// ---------- Chord marker parsing ----------

function normalizeQualityToken(token: string): string {
  return token.replace(/♭/g, 'b').replace(/♯/g, '#').replace(/\s+/g, '').replace(/[()]/g, '').toLowerCase();
}

const QUALITY_ALIASES: Readonly<Record<string, string>> = {
  '': 'maj',
  major: 'maj',
  maj: 'maj',
  m: 'min',
  min: 'min',
  minor: 'min',
  dom7: '7',
  min7: 'm7',
  maj7: 'maj7',
  min9: 'm9',
  maj9: 'maj9',
  sus: 'sus4',
  aug: 'aug',
  dim: 'dim',
  'o': 'dim',
  'o7': 'dim7',
  'ø': 'm7b5',
  'ø7': 'm7b5',
  'm7-5': 'm7b5',
  halfdim: 'm7b5',
};

const QUALITY_LOOKUP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const quality of ALL_QUALITIES) {
    map.set(normalizeQualityToken(quality.suffix), quality.id);
    map.set(normalizeQualityToken(quality.id), quality.id);
  }
  for (const [alias, id] of Object.entries(QUALITY_ALIASES)) map.set(alias, id);
  return map;
})();

/** 解析 Marker/文本中的和弦符号（如 C、Am7、Cmaj7/E、F#m7b5）。 */
export function parseChordText(text: string): ChordSymbol | null {
  const cleaned = text.replace(/♭/g, 'b').replace(/♯/g, '#').trim();
  const match = /^([A-G][#b]?)(.*)$/.exec(cleaned);
  if (!match) return null;
  const rootName = match[1] ?? '';
  let rest = (match[2] ?? '').trim();
  let bassName: string | undefined;
  const slashIndex = rest.lastIndexOf('/');
  if (slashIndex >= 0 && slashIndex < rest.length - 1) {
    const tail = rest.slice(slashIndex + 1);
    if (/^[A-G][#b]?$/.test(tail)) {
      bassName = tail;
      rest = rest.slice(0, slashIndex);
    }
  }
  const token = normalizeQualityToken(rest);
  const qualityId = QUALITY_LOOKUP.get(token) ?? (token.startsWith('m') && !token.startsWith('maj') ? 'min' : null);
  if (!qualityId) return null;
  try {
    if (bassName) {
      const bass = parseNoteName(bassName);
      return createChord(rootName, qualityId, { bassPc: bass.pc, bassName });
    }
    return createChord(rootName, qualityId);
  } catch {
    return null;
  }
}

// ---------- Track classification & inference ----------

function maxPolyphony(notes: RawMidiNote[]): number {
  const points: { tick: number; delta: number }[] = [];
  for (const note of notes) {
    points.push({ tick: note.startTick, delta: 1 });
    points.push({ tick: note.startTick + note.durationTicks, delta: -1 });
  }
  points.sort((a, b) => a.tick - b.tick || a.delta - b.delta);
  let current = 0;
  let max = 0;
  for (const point of points) {
    current += point.delta;
    max = Math.max(max, current);
  }
  return max;
}

interface TrackStats {
  track: ParsedTrack;
  avgPitch: number;
  polyphony: number;
}

function statsOf(track: ParsedTrack): TrackStats {
  const total = track.notes.reduce((sum, note) => sum + note.pitch, 0);
  return { track, avgPitch: track.notes.length > 0 ? total / track.notes.length : 0, polyphony: maxPolyphony(track.notes) };
}

interface TrackPick {
  melody: ParsedTrack | null;
  chord: ParsedTrack | null;
}

function pickTracks(tracks: ParsedTrack[]): TrackPick {
  const withNotes = tracks.filter((track) => track.notes.length > 0);
  const named = (pattern: RegExp) => withNotes.find((track) => pattern.test(track.name.toLowerCase()));
  const bass = named(/bass|低音|贝斯/);
  let melody: ParsedTrack | undefined = named(/melod|lead|vocal|solo|旋律|主奏/);
  if (melody === bass) melody = undefined;
  let chord: ParsedTrack | undefined = named(/chord|harmony|piano|guitar|keys|organ|pad|和弦|伴奏/);
  if (chord === melody || chord === bass) chord = undefined;
  const remaining = withNotes.filter((track) => track !== bass && track !== melody && track !== chord).map(statsOf);
  if (!melody) {
    const candidates = remaining.length > 0 ? remaining : withNotes.filter((track) => track !== bass).map(statsOf);
    const picked = [...candidates].sort((a, b) => b.avgPitch - a.avgPitch || a.track.index - b.track.index)[0];
    melody = picked?.track;
  }
  if (!chord) {
    const candidates = withNotes
      .filter((track) => track !== bass && track !== melody)
      .map(statsOf)
      .sort((a, b) => b.polyphony - a.polyphony || a.track.index - b.track.index);
    chord = candidates[0]?.track;
  }
  return { melody: melody ?? null, chord: chord ?? null };
}

function topLineNotes(notes: RawMidiNote[]): RawMidiNote[] {
  const sorted = [...notes].sort((a, b) => a.startTick - b.startTick || b.pitch - a.pitch);
  const result: RawMidiNote[] = [];
  for (const note of sorted) {
    const prev = result[result.length - 1];
    if (prev && Math.abs(note.startTick - prev.startTick) <= 30) continue;
    result.push(note);
  }
  return result;
}

interface ImportContext {
  parsed: ParsedMidi;
  tempo: number;
  timeSignature: TimeSignature;
  key: KeySig;
  barMidi: number;
}

function scaleTicks(tick: number, ppq: number): number {
  return Math.round((tick * 960) / ppq);
}

function blocksFromMarkers(ctx: ImportContext): ChordBlock[] {
  const markerBlocks: { startTick: number; chord: ChordSymbol }[] = [];
  const sorted = [...ctx.parsed.markers].sort((a, b) => a.tick - b.tick);
  for (const marker of sorted) {
    const chord = parseChordText(marker.text);
    if (!chord) continue;
    const start = Math.max(0, Math.round(marker.tick));
    if (markerBlocks.length > 0 && markerBlocks[markerBlocks.length - 1]?.startTick === start) markerBlocks.pop();
    markerBlocks.push({ startTick: start, chord });
  }
  const blocks: ChordBlock[] = [];
  markerBlocks.forEach((entry, index) => {
    const next = markerBlocks[index + 1]?.startTick;
    const rawDuration = next !== undefined ? next - entry.startTick : Math.max(ctx.barMidi, ctx.parsed.maxTick - entry.startTick);
    const startTick = scaleTicks(entry.startTick, ctx.parsed.ppq);
    const durationTicks = Math.max(1, scaleTicks(Math.max(1, rawDuration), ctx.parsed.ppq));
    blocks.push(createBlock({ startTick, durationTicks, chord: entry.chord }));
  });
  return blocks;
}

function inferChordAt(ctx: ImportContext, barStart: number, notes: RawMidiNote[], bassNotes: RawMidiNote[]): ChordSymbol | null {
  const barEnd = barStart + ctx.barMidi;
  const weights = new Map<number, number>();
  for (const note of notes) {
    const overlap = Math.min(note.startTick + note.durationTicks, barEnd) - Math.max(note.startTick, barStart);
    if (overlap <= 0) continue;
    const pc = note.pitch % 12;
    weights.set(pc, (weights.get(pc) ?? 0) + overlap + (note.pitch < 55 ? 30 : 0));
  }
  const pcs = [...weights.entries()].sort((a, b) => b[1] - a[1]).map(([pc]) => pc).slice(0, 4);
  if (pcs.length === 0) return null;
  const bassPc = bassNotes.find((note) => note.startTick < barEnd && note.startTick + note.durationTicks > barStart)?.pitch;
  const pitches = pcs.map((pc) => 60 + pc);
  const result = recognizeChord(pitches, { key: ctx.key, tier: 'extended', allowRootOmission: false });
  const top = result.candidates[0];
  if (top) {
    const chord = { ...top.chord };
    if (bassPc !== undefined && bassPc % 12 !== chord.rootPc) {
      chord.bassPc = bassPc % 12;
      chord.bassName = undefined;
    }
    return chord;
  }
  const rootPc = pcs[0] ?? 0;
  const rootName = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][rootPc] ?? 'C';
  return createChord(rootName, 'maj');
}

function blocksInferred(ctx: ImportContext, tracks: TrackPick): ChordBlock[] {
  const sourceNotes = tracks.chord?.notes ?? tracks.melody?.notes ?? [];
  if (sourceNotes.length === 0) return [];
  const bassNotes = ctx.parsed.tracks.find((track) => /bass|低音|贝斯/.test(track.name.toLowerCase()))?.notes ?? [];
  const total = Math.max(ctx.parsed.maxTick, ctx.barMidi);
  const barCount = Math.min(64, Math.max(1, Math.ceil(total / ctx.barMidi)));
  const blocks: ChordBlock[] = [];
  for (let bar = 0; bar < barCount; bar += 1) {
    const barStart = bar * ctx.barMidi;
    const chord = inferChordAt(ctx, barStart, sourceNotes, bassNotes);
    if (!chord) continue;
    blocks.push(createBlock({ startTick: scaleTicks(barStart, ctx.parsed.ppq), durationTicks: scaleTicks(ctx.barMidi, ctx.parsed.ppq), chord }));
  }
  return blocks;
}

function melodyNotesOf(ctx: ImportContext, tracks: TrackPick): NoteEvent[] {
  let raw: RawMidiNote[] = [];
  if (tracks.melody) {
    raw = tracks.melody === tracks.chord ? topLineNotes(tracks.melody.notes) : tracks.melody.notes;
  }
  const notes = raw
    .filter((note) => note.pitch >= 0 && note.pitch <= 127)
    .map((note, index) => ({
      id: `mel_imp_${index}`,
      pitch: note.pitch,
      startTick: Math.max(0, scaleTicks(note.startTick, ctx.parsed.ppq)),
      durationTicks: Math.max(1, scaleTicks(note.durationTicks, ctx.parsed.ppq)),
      velocity: note.velocity,
      source: 'manual' as const,
    }));
  return normalizeSingleVoice(sortNotes(notes));
}

export interface MidiImportOptions {
  name?: string;
}

/** 解析 MIDI 文件字节并构建可直接载入工作台的项目（和弦槽位 + 旋律轨）。 */
export function importMidiProject(bytes: Uint8Array, options: MidiImportOptions = {}): Project {
  const parsed = parseMidi(bytes);
  const barMidi = Math.max(1, parsed.timeSignature.numerator * ((4 * parsed.ppq) / parsed.timeSignature.denominator));
  const ctx: ImportContext = { parsed, tempo: parsed.tempo, timeSignature: parsed.timeSignature, key: parsed.key, barMidi };
  const tracks = pickTracks(parsed.tracks);
  const fromMarkers = blocksFromMarkers(ctx);
  const blocks = (fromMarkers.length > 0 ? fromMarkers : blocksInferred(ctx, tracks)).sort((a, b) => a.startTick - b.startTick);
  const melodyNotes = melodyNotesOf(ctx, tracks);
  const melodyEnd = melodyNotes.reduce((max, note) => Math.max(max, note.startTick + note.durationTicks), 0);
  const blockEnd = blocks.reduce((max, block) => Math.max(max, block.startTick + block.durationTicks), 0);
  const barTicksValue = barTicks(parsed.timeSignature);
  const phraseBars = Math.max(1, Math.min(32, Math.ceil(Math.max(melodyEnd, blockEnd, barTicksValue) / barTicksValue)));
  const base = defaultProject({ name: options.name ?? '导入的 MIDI 工程', key: parsed.key, phraseBars });
  let project: Project = {
    ...base,
    tempo: parsed.tempo,
    timeSignature: parsed.timeSignature,
    key: parsed.key,
    blocks,
    melody: { ...base.melody, enabled: true, notes: melodyNotes, generator: null },
    bass: { ...base.bass, enabled: false },
  };
  project = fillAccompaniment(project, { patternPresetId: 'block_half', includeBass: false });
  return project;
}
