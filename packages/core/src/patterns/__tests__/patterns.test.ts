import { describe, expect, it } from 'vitest';
import {
  PATTERN_PRESETS,
  arrangeProject,
  fillAccompaniment,
  generateBassNotes,
  generatePatternNotes,
  voicingNotes,
} from '../index';
import {
  barTicks,
  createBlock,
  defaultPattern,
  defaultProject,
  isValidSingleVoice,
  type Project,
} from '../../project';
import { createChord } from '../../theory';

function projectWithChords(): Project {
  const project = defaultProject();
  project.phraseBars = 2;
  project.blocks = [
    createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj7') }),
    createBlock({ startTick: 3840, durationTicks: 3840, chord: createChord('F', 'maj7') }),
  ];
  return project;
}

describe('patterns 伴奏与低音生成（设计稿 4.6）', () => {
  it('预览包含 4 种柱式与 4 种分解预设', () => {
    expect(PATTERN_PRESETS.filter((item) => item.kind === 'block')).toHaveLength(4);
    expect(PATTERN_PRESETS.filter((item) => item.kind === 'arp')).toHaveLength(4);
  });

  it('柱式与分解生成确定性音符、不越界、不超出块范围', () => {
    const voicing = [48, 55, 60, 64];
    const sig = { numerator: 4, denominator: 4 as const };
    for (const preset of PATTERN_PRESETS) {
      const pattern = { ...defaultPattern(), presetId: preset.id, subdivision: '1/8' as const, swing: 0.56 };
      const block = { id: 'blk', pattern, startTick: 0, durationTicks: barTicks(sig) };
      const a = generatePatternNotes(voicing, block, 42, sig);
      const b = generatePatternNotes(voicing, block, 42, sig);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(0);
      for (const item of a) {
        expect(item.startTick).toBeGreaterThanOrEqual(0);
        expect(item.startTick + item.durationTicks).toBeLessThanOrEqual(3840);
        expect(item.velocity).toBeGreaterThanOrEqual(1);
        expect(item.velocity).toBeLessThanOrEqual(127);
        expect(item.pitch).toBeGreaterThanOrEqual(36);
        expect(item.source).toBe('generated');
      }
    }
  });

  it('variant 改变分解序列与柱式变体', () => {
    const sig = { numerator: 4, denominator: 4 as const };
    const pattern = { ...defaultPattern(), presetId: 'arp_up', variant: 0 };
    const base = generatePatternNotes([48, 55, 60, 64], { id: 'b', pattern, startTick: 0, durationTicks: 3840 }, 7, sig);
    const other = generatePatternNotes([48, 55, 60, 64], { id: 'b', pattern: { ...pattern, variant: 1 }, startTick: 0, durationTicks: 3840 }, 7, sig);
    expect(base.map((item) => item.pitch)).not.toEqual(other.map((item) => item.pitch));
  });

  it('voicingNotes 持续整块时长', () => {
    const notes = voicingNotes([48, 55, 60, 64], { id: 'b', startTick: 0, durationTicks: 3840 });
    expect(notes).toHaveLength(4);
    expect(notes.every((item) => item.durationTicks === 3840)).toBe(true);
  });

  it('低音三预设：音域 28–60、长根音/根五交替/四分推进结构正确', () => {
    const project = projectWithChords();
    const options = { seed: 1, timeSignature: project.timeSignature };
    const long = generateBassNotes(project.blocks, 'bass_root_long', options);
    expect(long).toHaveLength(2);
    const firstBass = long[0];
    expect(firstBass ? firstBass.pitch % 12 : -1).toBe(0);
    const fifth = generateBassNotes(project.blocks, 'bass_root_fifth', options);
    expect(fifth.length).toBeGreaterThanOrEqual(4);
    const pulse = generateBassNotes(project.blocks, 'bass_quarter_pulse', options);
    expect(pulse).toHaveLength(8);
    for (const item of [...long, ...fifth, ...pulse]) {
      expect(item.pitch).toBeGreaterThanOrEqual(28);
      expect(item.pitch).toBeLessThanOrEqual(60);
    }
  });

  it('低音轨跟随和弦转位低音：C/E 第一转位低音取 E', () => {
    const project = projectWithChords();
    const first = project.blocks[0]!;
    project.blocks[0] = { ...first, voicing: { ...first.voicing, inversion: 1 } };
    const notes = generateBassNotes(project.blocks, 'bass_root_long', { seed: 1, timeSignature: project.timeSignature });
    expect(notes).toHaveLength(2);
    expect((notes[0]?.pitch ?? -1) % 12).toBe(4);
    expect((notes[1]?.pitch ?? -1) % 12).toBe(5);
  });

  it('arrangeProject 写入排列；fillAccompaniment 不改写旋律且锁定块保持', () => {
    const project = projectWithChords();
    project.melody.notes = [{ id: 'mel', pitch: 72, startTick: 0, durationTicks: 960, velocity: 90, source: 'manual' }];
    const arranged = arrangeProject(project);
    expect(arranged.blocks[0]?.notes.length).toBeGreaterThanOrEqual(3);
    const filled = fillAccompaniment(project, { patternPresetId: 'arp_up_down', includeBass: true });
    expect(filled.blocks[0]?.pattern.presetId).toBe('arp_up_down');
    expect(filled.blocks[0]?.notes.length).toBeGreaterThan(4);
    expect(filled.melody.notes).toEqual(project.melody.notes);
    expect(filled.bass.enabled).toBe(true);
    expect(filled.bass.notes.length).toBeGreaterThan(0);
    expect(isValidSingleVoice(filled.melody.notes)).toBe(true);

    const locked = { ...project, blocks: project.blocks.map((block, index) => (index === 0 ? { ...block, locked: true, notes: [{ id: 'x', pitch: 48, startTick: 0, durationTicks: 3840, velocity: 80, source: 'generated' as const }] } : block)) };
    const after = fillAccompaniment(locked, { patternPresetId: 'block_quarter' });
    expect(after.blocks[0]?.notes).toEqual(locked.blocks[0]?.notes);
    expect(after.blocks[1]?.notes.length).toBeGreaterThan(0);
  });
});
