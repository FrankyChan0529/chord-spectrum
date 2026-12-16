/**
 * 设计稿 4.2.3 典型样例回归（黄金样例第一批）。
 * 说明：设计稿「主要备选」列为教学上的等价/近似读法，不保证按评分公式严格排第 2；
 * 本文件对首选做严格断言，对同音组两解（C6/Am7/C、Am7/C6/A）额外断言备选位于前三。
 */
import { describe, expect, it } from 'vitest';
import { recognizeChord, type RecognitionResult } from '../index';
import { formatChordSymbol, type Tier } from '../../theory';
import { KEY_C, notes } from './fixtures';

function topName(result: RecognitionResult): string | null {
  return result.top ? formatChordSymbol(result.top.chord) : null;
}

function run(text: string, tier: Tier, extra: { allowRootOmission?: boolean; maxCandidates?: number; key?: typeof KEY_C } = {}) {
  return recognizeChord(notes(text), {
    key: extra.key ?? KEY_C,
    tier,
    allowRootOmission: extra.allowRootOmission,
    maxCandidates: extra.maxCandidates,
  });
}

describe('设计稿 4.2.3 典型识别样例', () => {
  const cases: [label: string, text: string, tier: Tier, expectedTop: string][] = [
    ['C4 E4 G4 → C', 'C4 E4 G4', 'basic', 'C'],
    ['E3 G3 C4 → C/E', 'E3 G3 C4', 'basic', 'C/E'],
    ['C4 E4 G4 A4 → C6', 'C4 E4 G4 A4', 'extended', 'C6'],
    ['A2 C4 E4 G4 → Am7', 'A2 C4 E4 G4', 'extended', 'Am7'],
    ['C4 E4 G4 B4 → Cmaj7', 'C4 E4 G4 B4', 'extended', 'Cmaj7'],
    ['C4 E4 G4 Bb4 D5 → C9', 'C4 E4 G4 Bb4 D5', 'extended', 'C9'],
    ['C4 D4 G4 → Csus2', 'C4 D4 G4', 'basic', 'Csus2'],
    ['C4 F4 G4 → Csus4', 'C4 F4 G4', 'basic', 'Csus4'],
    ['C4 E4 G#4 → C+', 'C4 E4 G#4', 'basic', 'C+'],
    ['C4 Eb4 Gb4 Bb4 → Cm7♭5', 'C4 Eb4 Gb4 Bb4', 'extended', 'Cm7♭5'],
    ['B3 D4 F4 Ab4 → B°7', 'B3 D4 F4 Ab4', 'extended', 'B°7'],
    ['C4 E4 G4 D5 → Cadd9', 'C4 E4 G4 D5', 'basic', 'Cadd9'],
  ];

  it.each(cases)('%s', (_label, text, tier, expectedTop) => {
    const result = run(text, tier);
    expect(result.status).toBe('named');
    expect(topName(result)).toBe(expectedTop);
    expect(result.top?.reasons.length).toBeGreaterThanOrEqual(2);
    expect(result.candidates.length).toBeGreaterThanOrEqual(1);
  });

  it('候选置信度随排序单调不增（界面提示一致）', () => {
    const result = run('C4 E4 G4', 'basic');
    const confidences = result.candidates.map((candidate) => candidate.confidence);
    expect(confidences.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < confidences.length; i += 1) {
      expect(confidences[i] ?? 0).toBeLessThanOrEqual(confidences[i - 1] ?? 1);
    }
  });

  it('同一音组两解：C E G A 首选 C6，Am7/C 位于其次', () => {
    const result = run('C4 E4 G4 A4', 'extended', { maxCandidates: 5 });
    const names = result.candidates.map((candidate) => formatChordSymbol(candidate.chord));
    expect(names[0]).toBe('C6');
    expect(names[1]).toBe('Am7/C');
    expect(result.top?.confidence).toBeGreaterThan(0.7);
    expect(result.top?.confidence).toBeLessThan(0.9);
    expect(result.candidates[1]?.coverage).toBe(1);
  });

  it('同一音组两解：A C E G 首选 Am7，C6/A 位于其次', () => {
    const result = run('A2 C4 E4 G4', 'extended', { maxCandidates: 5 });
    const names = result.candidates.map((candidate) => formatChordSymbol(candidate.chord));
    expect(names[0]).toBe('Am7');
    expect(names[1]).toBe('C6/A');
  });

  it('冲突三音不命名（C4 E4 Eb4 G4）', () => {
    const result = run('C4 E4 Eb4 G4', 'basic');
    expect(result.status).toBe('conflict');
    expect(result.top).toBeNull();
    expect(result.candidates).toHaveLength(0);
    expect(result.conflictNotes).toEqual(['E', 'Eb']);
    expect(result.message).toContain('无法唯一命名');
  });

  it('两个音级信息不足并给出 C / Cm 低置信度预览', () => {
    const result = run('C4 G4', 'basic');
    expect(result.status).toBe('insufficient');
    expect(result.top).toBeNull();
    expect(result.candidates.map((candidate) => candidate.chord.quality).sort()).toEqual(['maj', 'min']);
    for (const candidate of result.candidates) {
      expect(candidate.preview).toBe(true);
      expect(candidate.confidence).toBeLessThanOrEqual(0.3);
    }
    expect(result.message).toContain('缺少三音');
  });

  it('零个与一个音级返回信息不足', () => {
    const empty = recognizeChord([], { key: KEY_C, tier: 'basic' });
    expect(empty.status).toBe('insufficient');
    expect(empty.message).toContain('至少 3 个音');
    const single = recognizeChord(notes('C4'), { key: KEY_C, tier: 'basic' });
    expect(single.status).toBe('insufficient');
    expect(single.candidates).toHaveLength(0);
    expect(single.message).toContain('C4');
  });

  it('扩展档 6 音含 F# 提示切到高阶为 Cmaj9♯11', () => {
    const extended = run('C4 E4 G4 B4 D5 F#5', 'extended');
    expect(topName(extended)).toBe('Cmaj9');
    expect(extended.hint).toBe('切到高阶档可识别为 Cmaj9♯11');
    const advanced = run('C4 E4 G4 B4 D5 F#5', 'advanced');
    expect(topName(advanced)).toBe('Cmaj9♯11');
    expect(advanced.candidates[0]?.extras).toBe(0);
    expect(advanced.hint).toBeNull();
  });

  it('基础档 Cmaj7 音组：以 C 加额外音呈现，并提示切到扩展档', () => {
    const basic = run('C4 E4 G4 B4', 'basic');
    expect(topName(basic)).toBe('C');
    expect(basic.top?.extraNotes).toEqual(['B']);
    expect(basic.hint).toBe('切到扩展档可识别为 Cmaj7');
  });

  it('高阶开启根音省略：Em7♭5 仍为首选，C9(no root) 作为备选说明', () => {
    const result = run('E3 G3 Bb3 D4', 'advanced', { allowRootOmission: true, maxCandidates: 40 });
    expect(topName(result)).toBe('Em7♭5');
    const rootless = result.candidates.find((candidate) => candidate.rootless);
    expect(rootless).toBeDefined();
    expect(rootless?.chord.quality).toBe('9');
    expect(rootless?.chord.rootPc).toBe(0);
    expect(rootless?.reasons.join('')).toContain('根音省略');
  });

  it('默认关闭根音省略时没有 rootless 候选', () => {
    const result = run('E3 G3 Bb3 D4', 'advanced', { maxCandidates: 40 });
    expect(result.candidates.some((candidate) => candidate.rootless)).toBe(false);
  });

  it('同一输入重复调用结果完全一致（确定性）', () => {
    const first = run('C4 E4 G4 Bb4 D5 F#5', 'advanced', { maxCandidates: 10 });
    const second = run('C4 E4 G4 Bb4 D5 F#5', 'advanced', { maxCandidates: 10 });
    expect(second).toEqual(first);
  });
});
