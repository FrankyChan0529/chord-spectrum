import { describe, expect, it } from 'vitest';
import {
  buildMusicXml,
  buildShareSummary,
  buildShareZip,
  collectChordMarkers,
  demoFileName,
  encodeWav,
  limitPeak,
  normalizePeak,
  parseProjectJson,
  parseWavHeader,
  resolveContentRange,
  serializeProject,
  writeMidi,
  gmProgram,
} from '../index';
import { fillAccompaniment } from '@chordspec/core/patterns';
import { createBlock, defaultProject, type Project } from '@chordspec/core/project';
import { createChord, createKey } from '@chordspec/core/theory';

function sampleProject(): Project {
  const project = defaultProject({ name: '晚风 & 前奏' });
  project.key = createKey('D', 'major');
  project.tempo = 120;
  project.phraseBars = 2;
  project.blocks = [
    createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('D', 'maj7') }),
    createBlock({ startTick: 3840, durationTicks: 3840, chord: createChord('G', '7') }),
  ];
  project.blocks[1]!.chord.bassPc = null;
  project.melody.enabled = true;
  project.melody.notes = [
    { id: 'm1', pitch: 69, startTick: 0, durationTicks: 960, velocity: 95, source: 'manual' },
    { id: 'm2', pitch: 71, startTick: 960, durationTicks: 960, velocity: 92, source: 'manual' },
    { id: 'm3', pitch: 74, startTick: 1920, durationTicks: 1920, velocity: 90, source: 'generated' },
  ];
  return fillAccompaniment(project, { patternPresetId: 'block_half', includeBass: true });
}

describe('MIDI 导出', () => {
  it('输出 SMF Format 1 头、固定轨道顺序、Marker 与 Program Change', () => {
    const project = sampleProject();
    const bytes = writeMidi(project, { ppq: 480 });
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('MThd')).toBe(true);
    expect(bytes[9]).toBe(1); // format 1
    expect(bytes[10]).toBe(0);
    expect(bytes[11]).toBe(4); // conductor + chords + bass + melody
    expect(bytes[12]).toBe(1);
    expect(bytes[13]).toBe(224); // ppq 480 (0x01e0)
    expect(text).toContain('Chords');
    expect(text).toContain('Bass');
    expect(text).toContain('Melody');
    expect(text).toContain('Dmaj7');
    expect(collectChordMarkers(project, 0, 7680)).toHaveLength(2);
  });

  it('禁用旋律与低音时不生成对应轨道与音符', () => {
    const project = sampleProject();
    project.melody.enabled = false;
    project.bass.enabled = false;
    const bytes = writeMidi(project);
    expect(bytes[11]).toBe(2); // conductor + chords
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).not.toContain('Melody');
    expect(text).not.toContain('Bass');
  });

  it('每条轨道独立 MIDI 通道与 Program Change，音色与实时/离线回退一致', () => {
    const project = sampleProject();
    project.bass.instrumentId = 'electric_bass_round';
    project.melody.instrumentId = 'glass_bell';
    const bytes = writeMidi(project, { ppq: 480 });
    const has = (pattern: number[]) => {
      for (let i = 0; i <= bytes.length - pattern.length; i += 1) {
        if (pattern.every((value, offset) => bytes[i + offset] === value)) return true;
      }
      return false;
    };
    expect(has([0xc0, gmProgram(project.chords.instrumentId)])).toBe(true);
    expect(has([0xc1, 33])).toBe(true);
    expect(has([0xc2, 14])).toBe(true);
    // 采样音色（无采样包）与回退合成音色导出相同的 GM 音色
    expect(gmProgram('acoustic_grand_lite')).toBe(gmProgram('electric_piano'));
    expect(gmProgram('acoustic_grand_lite')).toBe(4);
    expect(gmProgram('felt_piano')).toBe(4);
    expect(gmProgram('string_ensemble')).toBe(gmProgram('warm_pad'));
    expect(gmProgram('finger_bass')).toBe(gmProgram('synth_bass'));
    expect(gmProgram('glass_bell')).toBe(14);
  });

  it('范围内的音符被裁剪并平移到 tick 0', () => {
    const project = sampleProject();
    const bytes = writeMidi(project, { startTick: 3840, endTick: 7680 });
    expect(bytes.length).toBeGreaterThan(50);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('G7');
    expect(text).not.toContain('Dmaj7');
  });
});

describe('WAV 编码', () => {
  it('16-bit 立体声 WAV 头与长度正确、峰值受限', () => {
    const left = new Float32Array([0, 0.5, -0.5, 1]);
    const right = new Float32Array([0.25, -0.25, 0.1, -1]);
    const bytes = encodeWav([left, right], { sampleRate: 44100, bitDepth: 16 });
    const header = parseWavHeader(bytes);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF');
    expect(header.sampleRate).toBe(44100);
    expect(header.bitDepth).toBe(16);
    expect(header.channels).toBe(2);
    expect(header.sampleCount).toBe(4);
    expect(bytes.length).toBe(44 + 4 * 2 * 2);
  });

  it('24-bit WAV 与限幅/归一化辅助', () => {
    const channels = [new Float32Array([0, 1]), new Float32Array([0, -1])];
    const limited = limitPeak(channels, -1);
    expect(Math.max(...limited.map((ch) => Math.max(...Array.from(ch, Math.abs))))).toBeLessThanOrEqual(0.892);
    const normalized = normalizePeak([new Float32Array([0, 0.2])], 0.8);
    expect(normalized[0]?.[1]).toBeCloseTo(0.8, 5);
    const bytes = encodeWav(channels, { sampleRate: 48000, bitDepth: 24 });
    const header = parseWavHeader(bytes);
    expect(header.bitDepth).toBe(24);
    expect(header.dataSize).toBe(2 * 2 * 3);
  });
});

describe('MusicXML 导出', () => {
  it('有旋律时：P1 旋律挂载 harmony，P2 钢琴大谱表，P3 低音；名称已转义', () => {
    const project = sampleProject();
    const xml = buildMusicXml(project);
    expect(xml).toContain('<score-partwise version="4.0">');
    expect(xml).toContain('<score-part id="P1"><part-name>Melody</part-name></score-part>');
    expect(xml).toContain('<score-part id="P2"><part-name>Piano</part-name></score-part>');
    expect(xml).toContain('<score-part id="P3"><part-name>Bass</part-name></score-part>');
    expect(xml).toContain('<work-title>晚风 &amp; 前奏</work-title>');
    expect(xml).toContain('<harmony>');
    expect(xml).toContain('<kind text="Dmaj7">major-seventh</kind>');
    expect(xml).toContain('<staves>2</staves>');
    expect(xml).toContain('<clef><sign>F</sign><line>4</line></clef>');
  });

  it('无旋律时：P1 钢琴，harmony 挂在钢琴声部', () => {
    const project = sampleProject();
    project.melody.enabled = false;
    project.bass.enabled = false;
    const xml = buildMusicXml(project);
    expect(xml).toContain('<score-part id="P1"><part-name>Piano</part-name></score-part>');
    expect(xml).not.toContain('Melody');
    expect(xml).not.toContain('<part id="P2">');
    expect(xml).toContain('<harmony>');
  });
});

describe('分享与 ZIP', () => {
  it('内容范围裁剪、文案、Demo 文件名与 ZIP 结构', () => {
    const project = sampleProject();
    project.blocks = [
      createBlock({ startTick: 7680, durationTicks: 3840, chord: createChord('C', 'maj') }),
    ];
    project.phraseBars = 4;
    project.melody.notes = [{ id: 'm', pitch: 72, startTick: 7680, durationTicks: 960, velocity: 90, source: 'manual' }];
    project.bass.notes = [];
    project.bass.enabled = false;
    const range = resolveContentRange(project);
    expect(range.startTick).toBe(7680);
    expect(range.endTick).toBe(11520);
    const summary = buildShareSummary(project, range, { includeChords: true, includeMotifs: true });
    expect(summary).toContain('第 3–3 小节');
    expect(summary).toContain('C(♭VII)');
    expect(summary).toContain('旋律：1 个音');
    expect(summary).toContain('ChordSpectrum');
    expect(demoFileName(project, 'backing', range)).toContain('_backing_bars3-3_120bpm_');
    const zip = buildShareZip({
      '说明.txt': new TextEncoder().encode('你好'),
      'demo.wav': new Uint8Array([1, 2, 3, 4]),
    });
    const bytes = Array.from(zip.slice(0, 4));
    expect(bytes).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(zip.length).toBeGreaterThan(60);
  });

  it('项目 JSON 导出往返', () => {
    const project = sampleProject();
    const parsed = parseProjectJson(serializeProject(project));
    expect(parsed.meta.name).toBe('晚风 & 前奏');
    expect(parsed.blocks).toHaveLength(2);
    expect(parsed.melody.notes).toHaveLength(3);
  });
});
