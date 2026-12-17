import { describe, expect, it } from 'vitest';
import { importMidiProject, parseChordText, writeMidi } from '../index';
import { fillAccompaniment } from '@chordspec/core/patterns';
import { createBlock, defaultProject, type Project } from '@chordspec/core/project';
import { createChord, createKey } from '@chordspec/core/theory';

function sampleProject(): Project {
  const project = defaultProject({ name: '导入测试' });
  project.key = createKey('D', 'major');
  project.tempo = 120;
  project.phraseBars = 2;
  project.blocks = [
    createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('D', 'maj7') }),
    createBlock({ startTick: 3840, durationTicks: 3840, chord: createChord('G', '7') }),
  ];
  project.melody.enabled = true;
  project.melody.notes = [
    { id: 'm1', pitch: 69, startTick: 0, durationTicks: 960, velocity: 95, source: 'manual' },
    { id: 'm2', pitch: 71, startTick: 960, durationTicks: 960, velocity: 92, source: 'manual' },
    { id: 'm3', pitch: 74, startTick: 1920, durationTicks: 1920, velocity: 90, source: 'generated' },
    { id: 'm4', pitch: 76, startTick: 3840, durationTicks: 1920, velocity: 88, source: 'manual' },
  ];
  return fillAccompaniment(project, { patternPresetId: 'block_half', includeBass: true });
}

function vlq(value: number): number[] {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  let remaining = value >> 7;
  while (remaining > 0) {
    buffer <<= 8;
    buffer |= 0x80 | (remaining & 0x7f);
    remaining >>= 7;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function chunk(id: string, body: number[]): number[] {
  return [
    ...Array.from(id, (char) => char.charCodeAt(0)),
    (body.length >>> 24) & 0xff,
    (body.length >>> 16) & 0xff,
    (body.length >>> 8) & 0xff,
    body.length & 0xff,
    ...body,
  ];
}

function metaText(type: number, text: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(text));
  return [0x00, 0xff, type, ...vlq(bytes.length), ...bytes];
}

function noteEvents(events: { tick: number; pitch: number; duration: number }[], channel: number): number[] {
  const raw: { tick: number; bytes: number[] }[] = [];
  for (const event of events) {
    raw.push({ tick: event.tick, bytes: [0x90 | channel, event.pitch, 96] });
    raw.push({ tick: event.tick + event.duration, bytes: [0x80 | channel, event.pitch, 0] });
  }
  raw.sort((a, b) => a.tick - b.tick);
  const out: number[] = [];
  let last = 0;
  for (const item of raw) {
    out.push(...vlq(item.tick - last), ...item.bytes);
    last = item.tick;
  }
  out.push(0x00, 0xff, 0x2f, 0x00);
  return out;
}

function buildMidi(): Uint8Array {
  // Format 1, 480 PPQ；和弦轨与旋律轨均无名称，考察启发式分类与推断
  const conductor = [
    ...metaText(0x03, 'Conductor'),
    0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, // 120 BPM
    0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08,
    0x00, 0xff, 0x59, 0x02, 0x00, 0x00, // C major
    0x00, 0xff, 0x2f, 0x00,
  ];
  const chords = noteEvents(
    [
      { tick: 0, pitch: 60, duration: 1920 },
      { tick: 0, pitch: 64, duration: 1920 },
      { tick: 0, pitch: 67, duration: 1920 },
      { tick: 1920, pitch: 65, duration: 1920 },
      { tick: 1920, pitch: 69, duration: 1920 },
      { tick: 1920, pitch: 72, duration: 1920 },
    ],
    0,
  );
  const melody = noteEvents(
    [
      { tick: 0, pitch: 72, duration: 480 },
      { tick: 480, pitch: 74, duration: 480 },
      { tick: 960, pitch: 76, duration: 960 },
      { tick: 1920, pitch: 77, duration: 480 },
      { tick: 2400, pitch: 76, duration: 480 },
      { tick: 2880, pitch: 72, duration: 960 },
    ],
    1,
  );
  const header = [
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
    0x00, 0x01, 0x00, 0x03, 0x01, 0xe0,
  ];
  return new Uint8Array([...header, ...chunk('MTrk', conductor), ...chunk('MTrk', chords), ...chunk('MTrk', melody)]);
}

describe('MIDI Marker 和弦文本解析', () => {
  it('解析常见和弦、转位与升降号', () => {
    expect(parseChordText('C')?.rootPc).toBe(0);
    expect(parseChordText('C')?.quality).toBe('maj');
    expect(parseChordText('Am7')?.quality).toBe('m7');
    expect(parseChordText('Cmaj7/E')?.bassPc).toBe(4);
    expect(parseChordText('F#m7b5')?.rootPc).toBe(6);
    expect(parseChordText('F#m7b5')?.quality).toBe('m7b5');
    expect(parseChordText('Cmaj9#11')?.quality).toBe('maj9#11');
    expect(parseChordText('C6/9')?.quality).toBe('69');
    expect(parseChordText('Bbmaj7')?.rootPc).toBe(10);
    expect(parseChordText('N.C.')).toBeNull();
    expect(parseChordText('')).toBeNull();
  });
});

describe('MIDI 工程导入', () => {
  it('导出后再导入可还原和弦槽位、旋律、速度与拍号', () => {
    const original = sampleProject();
    const bytes = writeMidi(original, { ppq: 480 });
    const imported = importMidiProject(bytes, { name: '回读工程' });
    expect(imported.meta.name).toBe('回读工程');
    expect(imported.tempo).toBe(120);
    expect(imported.timeSignature).toEqual({ numerator: 4, denominator: 4 });
    expect(imported.key.tonicName).toBe('D');
    expect(imported.key.mode).toBe('major');
    expect(imported.blocks.map((block) => block.chord.rootPc)).toEqual([2, 7]);
    expect(imported.blocks.map((block) => block.chord.quality)).toEqual(['maj7', '7']);
    expect(imported.blocks.every((block) => block.notes.length > 0)).toBe(true);
    expect(imported.melody.notes.map((note) => note.pitch)).toEqual([69, 71, 74, 76]);
    expect(imported.melody.notes.map((note) => note.startTick)).toEqual([0, 960, 1920, 3840]);
    expect(imported.melody.notes.every((note) => note.source === 'manual')).toBe(true);
    expect(imported.phraseBars).toBe(2);
  });

  it('无 Marker 时按轨道音高/复音数区分旋律与和弦，并逐小节推断和弦', () => {
    const imported = importMidiProject(buildMidi(), { name: '推断工程' });
    expect(imported.tempo).toBe(120);
    expect(imported.blocks).toHaveLength(2);
    expect(imported.blocks[0]?.chord.rootPc).toBe(0);
    expect(imported.blocks[0]?.chord.quality).toBe('maj');
    expect(imported.blocks[1]?.chord.rootPc).toBe(5);
    expect(imported.blocks[1]?.chord.quality).toBe('maj');
    expect(imported.melody.notes.map((note) => note.pitch)).toEqual([72, 74, 76, 77, 76, 72]);
    expect(imported.melody.notes[0]?.startTick).toBe(0);
    expect(imported.melody.notes[1]?.startTick).toBe(960);
    expect(imported.blocks.every((block) => block.notes.length > 0)).toBe(true);
  });

  it('非法文件抛出明确错误', () => {
    expect(() => importMidiProject(new Uint8Array([1, 2, 3]))).toThrow(/MIDI/);
    const bad = new Uint8Array(20);
    bad.set([0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x02, 0x00, 0x00, 0x01, 0xe0], 0);
    expect(() => importMidiProject(bad)).toThrow(/Format 2/);
  });
});
