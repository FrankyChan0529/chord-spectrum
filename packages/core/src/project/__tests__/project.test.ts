import { describe, expect, it } from 'vitest';
import {
  barTicks,
  chordBlockAt,
  createBlock,
  defaultProject,
  insertMelodyNote,
  isValidSingleVoice,
  normalizeSingleVoice,
  parseProjectJson,
  projectTotalTicks,
  sanitizeFileName,
  serializeProject,
  validateProject,
  type NoteEvent,
} from '../index';
import { createChord, createKey } from '../../theory';

function note(id: string, pitch: number, startTick: number, durationTicks: number): NoteEvent {
  return { id, pitch, startTick, durationTicks, velocity: 90, source: 'manual' };
}

describe('project 数据模型', () => {
  it('默认项目满足 schema 校验与基础时间模型', () => {
    const project = defaultProject({ key: createKey('D', 'major'), tier: 'basic' });
    expect(project.schemaVersion).toBe(1);
    expect(project.ppq).toBe(960);
    expect(project.tier).toBe('basic');
    expect(project.key.tonicName).toBe('D');
    expect(validateProject(project)).toEqual([]);
    expect(barTicks({ numerator: 4, denominator: 4 })).toBe(3840);
    expect(barTicks({ numerator: 6, denominator: 8 })).toBe(2880);
    expect(projectTotalTicks(project)).toBe(8 * 3840);
  });

  it('和弦块创建与查找', () => {
    const project = defaultProject();
    const block = createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj7') });
    project.blocks.push(block);
    expect(chordBlockAt(project.blocks, 0)?.chord.quality).toBe('maj7');
    expect(chordBlockAt(project.blocks, 3839)?.id).toBe(block.id);
    expect(chordBlockAt(project.blocks, 3840)).toBeNull();
  });

  it('单声部不变量：重叠裁剪与零时长丢弃', () => {
    const notes = [
      note('a', 60, 0, 960),
      note('b', 62, 480, 960),
      note('c', 64, 2000, 480),
    ];
    expect(isValidSingleVoice(notes)).toBe(false);
    const normalized = normalizeSingleVoice(notes);
    expect(normalized.map((item) => [item.id, item.durationTicks])).toEqual([
      ['a', 480],
      ['b', 960],
      ['c', 480],
    ]);
    expect(isValidSingleVoice(normalized)).toBe(true);
  });

  it('插入旋律音后自动裁剪并保持单声部', () => {
    const existing = [note('a', 60, 0, 1920)];
    const next = insertMelodyNote(existing, note('b', 64, 960, 960));
    expect(isValidSingleVoice(next)).toBe(true);
    expect(next[0]?.durationTicks).toBe(960);
    expect(next[1]?.startTick).toBe(960);
  });

  it('JSON 往返与非法输入报错', () => {
    const project = defaultProject({ name: '晚风前奏' });
    project.blocks.push(createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj7') }));
    const parsed = parseProjectJson(serializeProject(project));
    expect(parsed.meta.name).toBe('晚风前奏');
    expect(parsed.blocks).toHaveLength(1);
    expect(parsed.melody.notes).toEqual([]);
    expect(() => parseProjectJson('{bad')).toThrow(/解析失败/);
    expect(() => parseProjectJson('{}')).toThrow(/缺少 melody/);
    expect(sanitizeFileName('a/b:c*?.json')).toBe('a_b_c__.json');
  });

  it('结构校验能发现非法字段', () => {
    const project = defaultProject();
    project.tempo = 0;
    project.timeSignature = { numerator: 4, denominator: 8 };
    project.melody.notes = [note('a', 60, 0, 1920), note('b', 62, 960, 960)];
    const errors = validateProject(project);
    expect(errors.join('')).toContain('BPM');
    expect(errors.join('')).toContain('单声部');
  });
});
