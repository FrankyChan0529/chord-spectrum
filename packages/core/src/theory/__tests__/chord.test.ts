import { describe, expect, it } from 'vitest';
import {
  ALL_QUALITIES,
  QUALITY_TABLE_VERSION,
  analyzeChord,
  chordPcs,
  chordQuality,
  chordsEqual,
  createChord,
  createKey,
  formatChordAscii,
  formatChordSymbol,
  functionLabel,
  qualityById,
  qualityColorCounts,
  qualitiesForTier,
  spellChordTones,
  spellPcInKey,
  transposeChord,
} from '../index';

describe('chord-dsl 三档品质表', () => {
  it('品质数量与档位覆盖符合设计（基础 8 / 扩展累计 22 / 高阶累计 70）', () => {
    expect(QUALITY_TABLE_VERSION).toBe('v1.1');
    expect(ALL_QUALITIES).toHaveLength(70);
    expect(qualitiesForTier('basic')).toHaveLength(8);
    expect(qualitiesForTier('extended')).toHaveLength(22);
    expect(qualitiesForTier('advanced')).toHaveLength(70);
    expect(qualityById('maj7').suffix).toBe('maj7');
    expect(qualityById('m7b5').suffix).toBe('m7♭5');
    expect(() => qualityById('nope')).toThrow();
  });

  it('复杂度的扩展音数 + 变化音数计数', () => {
    expect(qualityColorCounts(qualityById('maj'))).toEqual({ extensions: 0, alterations: 0 });
    expect(qualityColorCounts(qualityById('9'))).toEqual({ extensions: 1, alterations: 0 });
    expect(qualityColorCounts(qualityById('7b9'))).toEqual({ extensions: 0, alterations: 1 });
    expect(qualityColorCounts(qualityById('7alt'))).toEqual({ extensions: 0, alterations: 3 });
  });
});

describe('和弦符号', () => {
  it('命名、斜线低音与 ASCII/美化输出', () => {
    expect(formatChordSymbol(createChord('C', 'maj7'))).toBe('Cmaj7');
    expect(formatChordSymbol(createChord('B', 'dim7'))).toBe('B°7');
    expect(formatChordSymbol(createChord('C', 'm7b5'))).toBe('Cm7♭5');
    expect(formatChordSymbol(createChord('C', 'maj', { bassPc: 4 }))).toBe('C/E');
    expect(formatChordSymbol(createChord('C', '69'))).toBe('C6/9');
    expect(formatChordSymbol(createChord('C', '7b9'))).toBe('C7♭9');
    expect(formatChordAscii(createChord('C', '7b9'))).toBe('C7b9');
    expect(formatChordAscii(createChord('C', 'maj', { bassPc: 4 }))).toBe('C/E');
  });

  it('组成音、移调与相等比较', () => {
    expect(chordPcs(createChord('C', 'maj7'))).toEqual([0, 4, 7, 11]);
    expect(chordPcs(createChord('C', 'm7b5'))).toEqual([0, 3, 6, 10]);
    expect(chordPcs(createChord('C', '7alt'))).toEqual([0, 1, 3, 4, 8, 10]);
    const g = transposeChord(createChord('C', 'maj7'), 7, false);
    expect(g.rootName).toBe('G');
    expect(g.rootPc).toBe(7);
    expect(chordQuality(g).id).toBe('maj7');
    expect(chordsEqual(createChord('C', 'maj'), createChord('C', 'maj'))).toBe(true);
    expect(chordsEqual(createChord('C', 'maj'), createChord('C', 'min'))).toBe(false);
    expect(chordsEqual(createChord('C', 'maj', { bassPc: 4 }), createChord('C', 'maj', { bassPc: 4 }))).toBe(true);
  });
});

describe('spelling 拼写引擎', () => {
  it('调内和弦按调号拼写，三度叠置字母正确', () => {
    const bDim7 = spellChordTones(11, 'B', qualityById('dim7'));
    expect(bDim7.map((tone) => tone.name)).toEqual(['B', 'D', 'F', 'Ab']);
    const cMaj9Sharp11 = spellChordTones(0, 'C', qualityById('maj9#11'));
    expect(cMaj9Sharp11.map((tone) => tone.name)).toEqual(['C', 'E', 'G', 'B', 'D', 'F#']);
    const c7alt = spellChordTones(0, 'C', qualityById('7alt'));
    expect(c7alt.map((tone) => tone.name)).toEqual(['C', 'E', 'Bb', 'Db', 'D#', 'Ab']);
  });

  it('调外根音：♭II 一律降号，降号调优先降号、升号调优先升号', () => {
    const cMajor = createKey('C', 'major');
    expect(spellPcInKey(1, cMajor)).toBe('Db');
    expect(spellPcInKey(8, cMajor)).toBe('Ab');
    expect(spellPcInKey(6, cMajor)).toBe('F#');
    expect(spellPcInKey(3, createKey('F', 'major'))).toBe('Eb');
    expect(spellPcInKey(1, createKey('F', 'major'))).toBe('Db');
    expect(spellPcInKey(3, createKey('G', 'major'))).toBe('D#');
    // D 大调中 pc 3 是 ♭II（三全音替代），一律按降号记
    expect(spellPcInKey(3, createKey('D', 'major'))).toBe('Eb');
  });

  it('调内音拼写稳定（D 大调 F#、Bb 大调 Bb）', () => {
    expect(spellPcInKey(6, createKey('D', 'major'))).toBe('F#');
    expect(spellPcInKey(10, createKey('Bb', 'major'))).toBe('Bb');
    expect(spellPcInKey(3, createKey('Bb', 'major'))).toBe('Eb');
  });
});

describe('roman 调性关系与级数分析', () => {
  const cMajor = createKey('C', 'major');

  it('调内和弦与罗马数字', () => {
    expect(analyzeChord(0, 'maj', cMajor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'I' });
    expect(analyzeChord(2, 'min', cMajor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'ii' });
    expect(analyzeChord(7, '7', cMajor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'V7' });
    expect(analyzeChord(9, 'min', cMajor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'vi' });
    expect(analyzeChord(11, 'dim', cMajor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'vii°' });
    expect(analyzeChord(5, 'maj7', cMajor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'IVmaj7' });
    expect(analyzeChord(0, 'maj7', cMajor).roman).toBe('Imaj7');
    expect(analyzeChord(4, 'min', cMajor).roman).toBe('iii');
  });

  it('副属、副导、借用、三全音替代与变化属', () => {
    expect(analyzeChord(2, '7', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'secondaryDominant', roman: 'V/V' });
    expect(analyzeChord(0, '7', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'secondaryDominant', roman: 'V/IV' });
    expect(analyzeChord(4, '7', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'secondaryDominant', roman: 'V/vi' });
    expect(analyzeChord(6, 'dim', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'secondaryLeadingTone', roman: 'vii°/V' });
    expect(analyzeChord(8, 'maj', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'borrowed', roman: '♭VI' });
    expect(analyzeChord(5, 'min', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'borrowed', roman: 'iv' });
    expect(analyzeChord(1, '7', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'tritoneSub', roman: '♭II7' });
    expect(analyzeChord(7, '7b9', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'alteredDominant', roman: 'V7♭9' });
    expect(analyzeChord(11, 'dim7', cMajor)).toMatchObject({ keyFit: 0.6, relation: 'borrowed', roman: 'vii°7' });
    expect(analyzeChord(0, 'maj7#11', cMajor)).toMatchObject({ keyFit: 0.3, relation: 'chromatic' });
    expect(analyzeChord(4, 'm7b5', cMajor)).toMatchObject({ keyFit: 0.3, relation: 'chromatic' });
  });

  it('小调的和声小调 V 与 vii° 视为调内', () => {
    const aMinor = createKey('A', 'minor');
    expect(analyzeChord(4, 'maj', aMinor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'V' });
    expect(analyzeChord(8, 'dim', aMinor)).toMatchObject({ keyFit: 1, relation: 'diatonic', roman: 'vii°' });
    expect(analyzeChord(8, 'dim7', aMinor)).toMatchObject({ keyFit: 1, relation: 'diatonic' });
    expect(analyzeChord(9, 'min', aMinor)).toMatchObject({ keyFit: 1, roman: 'i' });
  });

  it('功能角色标签', () => {
    expect(functionLabel(0, 'maj', cMajor)).toBe('主功能 T');
    expect(functionLabel(5, 'maj', cMajor)).toBe('下属功能 S');
    expect(functionLabel(7, '7', cMajor)).toBe('属功能 D');
    expect(functionLabel(0, 'maj', cMajor)).toBe('主功能 T');
  });
});
