import { describe, expect, it } from 'vitest';
import {
  barTicks,
  createBlock,
  defaultProject,
  normalizeKeyBars,
  phraseBoundaryTicks,
  phraseEndTick,
  phraseRangeAt,
  phraseSegments,
  sanitizeProject,
} from '../index';
import { createChord } from '../../theory';

function projectWithBars(bars: number) {
  const base = defaultProject({ phraseBars: bars });
  const bar = barTicks(base.timeSignature);
  base.blocks = Array.from({ length: bars }, (_, index) =>
    createBlock({ startTick: index * bar, durationTicks: bar, chord: createChord('C', 'maj7') }));
  return base;
}

describe('关键小节与乐句切分', () => {
  it('关键小节归一化：去重、排序、裁剪越界', () => {
    expect(normalizeKeyBars([2, 0, 2, 9, -1, 1.4], 4)).toEqual([0, 1, 2]);
    expect(normalizeKeyBars(undefined, 4)).toEqual([]);
    expect(normalizeKeyBars([5], 4)).toEqual([]);
  });

  it('关键小节成为新的乐句边界，前置和弦不并入该乐句', () => {
    const project = { ...projectWithBars(4), phraseKeyBars: [2] };
    const bar = barTicks(project.timeSignature);
    expect(phraseBoundaryTicks(project)).toEqual([0, 2 * bar]);

    const first = phraseRangeAt(project, bar);
    expect(first.startTick).toBe(0);
    expect(first.endTick).toBe(2 * bar);

    const second = phraseRangeAt(project, 2 * bar);
    expect(second.startTick).toBe(2 * bar);
    expect(second.endTick).toBe(phraseEndTick(project));
    expect(second.isKeyBarStart).toBe(true);

    const segments = phraseSegments(project);
    expect(segments).toHaveLength(2);
    expect(segments[1]?.startTick).toBe(2 * bar);
  });

  it('没有关键小节时整段为一条乐句', () => {
    const project = projectWithBars(4);
    expect(phraseSegments(project)).toHaveLength(1);
    expect(phraseRangeAt(project, 2 * barTicks(project.timeSignature)).startTick).toBe(0);
  });

  it('旧项目缺少 phraseKeyBars 时补为空数组', () => {
    const project = projectWithBars(2);
    delete (project as { phraseKeyBars?: number[] }).phraseKeyBars;
    expect(sanitizeProject(project).phraseKeyBars).toEqual([]);
  });
});
