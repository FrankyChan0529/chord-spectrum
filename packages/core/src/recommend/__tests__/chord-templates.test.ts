import { describe, expect, it } from 'vitest';
import {
  CHORD_TEMPLATES,
  buildTemplateChords,
  templateChordSymbols,
  templatesForMode,
} from '../index';
import { ALL_QUALITIES, createKey } from '../../theory';

const qualityIds = new Set(ALL_QUALITIES.map((quality) => quality.id));

describe('常用和弦模板', () => {
  it('包含卡农、流行 4536251 与 4/8/16 多种长度', () => {
    const ids = CHORD_TEMPLATES.map((template) => template.id);
    expect(ids).toContain('canon_8');
    expect(ids).toContain('pop_4536251_8');
    expect(new Set(CHORD_TEMPLATES.map((template) => template.bars))).toEqual(new Set([4, 8, 16]));
    expect(CHORD_TEMPLATES.every((template) => template.events.every((event) => qualityIds.has(event.quality)))).toBe(true);
    expect(CHORD_TEMPLATES.every((template) => template.bars === template.events.reduce((sum, event) => sum + (event.bars ?? 1), 0))).toBe(true);
  });

  it('C 大调下卡农与流行 4536251 生成正确和弦与长度', () => {
    const key = createKey('C', 'major');
    const canon = CHORD_TEMPLATES.find((template) => template.id === 'canon_8');
    expect(canon?.bars).toBe(8);
    expect(canon ? templateChordSymbols(canon, key) : []).toEqual(['C', 'G', 'Am', 'Em', 'F', 'C', 'F', 'G']);
    const pop = CHORD_TEMPLATES.find((template) => template.id === 'pop_4536251_8');
    expect(pop?.bars).toBe(8);
    expect(pop ? templateChordSymbols(pop, key) : []).toEqual(['F', 'G', 'Em7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'Cmaj7']);
    const jazz = CHORD_TEMPLATES.find((template) => template.id === 'jazz_251_4');
    const built = jazz ? buildTemplateChords(jazz, key) : [];
    expect(built.map((item) => item.durationBars)).toEqual([1, 1, 2]);
    expect(built.reduce((sum, item) => sum + item.durationBars, 0)).toBe(4);
  });

  it('按当前调性移调（D 大调）', () => {
    const key = createKey('D', 'major');
    const canon = CHORD_TEMPLATES.find((template) => template.id === 'canon_8');
    expect(canon ? templateChordSymbols(canon, key) : []).toEqual(['D', 'A', 'Bm', 'F♯m', 'G', 'D', 'G', 'A']);
    const feel = CHORD_TEMPLATES.find((template) => template.id === 'minor_feel_6415_4');
    expect(feel ? templateChordSymbols(feel, key) : []).toEqual(['Bm', 'G', 'D', 'A']);
  });

  it('小调调式返回小调模板并生成对应和弦', () => {
    const list = templatesForMode('minor');
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list.every((template) => template.family === 'minor')).toBe(true);
    const key = createKey('A', 'minor');
    const base = list.find((template) => template.id === 'minor_6415_4');
    expect(base ? templateChordSymbols(base, key) : []).toEqual(['Am', 'F', 'C', 'G']);
    const canon = list.find((template) => template.id === 'minor_canon_8');
    expect(canon ? templateChordSymbols(canon, key) : []).toEqual(['Am', 'Em', 'F', 'C', 'Dm', 'Am', 'Dm', 'E']);
    expect(templatesForMode('major').every((template) => template.family === 'major')).toBe(true);
  });
});
