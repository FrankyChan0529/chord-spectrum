import { describe, expect, it } from 'vitest';
import {
  COLOR_TRAJECTORY_PRESETS,
  EMOTION_TABLE_VERSION,
  decayForU,
  emotionAt,
  getColorPreset,
  inherentEmotion,
  monotoneInterpolate,
  presetToTarget,
  sampleProjectCurves,
  scoreChord,
} from '../index';
import { createBlock, defaultProject, type Project } from '../../project';
import { createChord, createKey } from '../../theory';

const keyC = createKey('C', 'major');

function baseScore(quality: string, rootName = 'C'): { v: number; t: number } {
  const result = inherentEmotion(createChord(rootName, quality), keyC);
  return { v: result.baseV, t: result.baseT };
}

describe('emotion 固有评分（设计稿 2.5.3 / 2.5.4）', () => {
  it('表版本与预设数量', () => {
    expect(EMOTION_TABLE_VERSION).toBe('v1.1');
    expect(COLOR_TRAJECTORY_PRESETS).toHaveLength(12);
    expect(getColorPreset('peak_release')?.name).toBe('高潮释放');
  });

  it('设计稿手算样例匹配', () => {
    expect(baseScore('maj')).toEqual({ v: 80, t: 8 });
    expect(baseScore('maj7')).toEqual({ v: 84, t: 24 });
    expect(baseScore('m7', 'A')).toEqual({ v: 60, t: 24 });
    expect(baseScore('min', 'A')).toEqual({ v: 56, t: 13 });
    expect(baseScore('maj7', 'F')).toEqual({ v: 86, t: 32 });
    expect(baseScore('7', 'G').v).toBe(81);
    expect(baseScore('7', 'G').t).toBe(60);
    expect(baseScore('min', 'F')).toEqual({ v: 54, t: 37 });
    for (const root of ['Ab', 'Eb', 'Bb']) {
      const borrowed = baseScore('maj', root);
      expect(borrowed.t).toBeGreaterThanOrEqual(28);
      expect(borrowed.t).toBeLessThanOrEqual(38);
    }
    expect(baseScore('maj', 'Ab').v).toBe(72);
    expect(baseScore('maj', 'Eb').v).toBe(70);
    expect(baseScore('maj', 'Bb').v).toBe(80);
    expect(baseScore('7', 'Db')).toEqual({ v: 73, t: 76 });
    expect(baseScore('7b9', 'G')).toEqual({ v: 73, t: 85 });
  });

  it('常见级数与七和弦目标值', () => {
    expect(baseScore('maj').v).toBe(80);
    expect(baseScore('min', 'D')).toEqual({ v: 56, t: 20 });
    expect(baseScore('m7', 'D')).toEqual({ v: 60, t: 30 });
    expect(baseScore('m7', 'E')).toEqual({ v: 60, t: 28 });
    expect(baseScore('dim', 'B').v).toBe(46);
    expect(baseScore('m7b5', 'B').v).toBe(50);
    expect(baseScore('dim7', 'B').v).toBe(42);
    expect(baseScore('7', 'D').v).toBe(83);
    expect(baseScore('aug').v).toBe(68);
  });

  it('象限、标签与解释', () => {
    const score = scoreChord(createChord('G', '7'), { key: keyC });
    expect(score.quadrant).toBe('辉煌 · 戏剧');
    expect(score.why.length).toBeGreaterThan(0);
    expect(score.valence).toBe(81);
    expect(score.tension).toBe(60);
  });
});

describe('emotion 语境修正与曲线', () => {
  it('音区、开放排列、转位与进行修正', () => {
    const low = scoreChord(createChord('C', 'maj'), { key: keyC, voicing: [24, 36, 40, 43] });
    expect(low.deltaV).toBeLessThan(0);
    expect(low.deltaT).toBeGreaterThan(0);
    const high = scoreChord(createChord('C', 'maj'), { key: keyC, voicing: [72, 76, 79, 84] });
    expect(high.deltaV).toBeGreaterThan(0);
    const tritone = scoreChord(createChord('F#', 'maj'), { key: keyC, prevChord: createChord('C', 'maj') });
    expect(tritone.why.join('')).toContain('三全音');
    const resolution = scoreChord(createChord('C', 'maj'), { key: keyC, prevChord: createChord('G', '7') });
    expect(resolution.deltaT).toBeLessThan(0);
    const electric = scoreChord(createChord('C', 'maj'), { key: keyC, instrumentId: 'electric_piano' });
    expect(electric.deltaV).toBe(2);
  });

  it('单调三次插值不过冲且端点稳定', () => {
    const fn = monotoneInterpolate([
      { tick: 0, value: 20 },
      { tick: 1000, value: 80 },
      { tick: 2000, value: 20 },
    ]);
    expect(fn(0)).toBe(20);
    expect(fn(2000)).toBe(20);
    expect(fn(500)).toBeGreaterThan(20);
    expect(fn(500)).toBeLessThan(80);
    expect(fn(1000)).toBeCloseTo(80, 5);
    for (let t = 0; t <= 2000; t += 50) {
      expect(fn(t)).toBeGreaterThanOrEqual(20);
      expect(fn(t)).toBeLessThanOrEqual(80);
    }
    expect(decayForU(8)).toBe(10);
    expect(decayForU(30)).toBe(6);
    expect(decayForU(60)).toBe(2);
  });

  it('实际曲线、目标预设与贴合度', () => {
    const project: Project = defaultProject();
    project.blocks = [
      createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj7') }),
      createBlock({ startTick: 3840, durationTicks: 3840, chord: createChord('G', '7') }),
    ];
    project.phraseBars = 2;
    const auto = sampleProjectCurves(project);
    expect(auto.fit).toBe(100);
    expect(auto.ticks.length).toBeGreaterThan(10);
    expect(emotionAt(project, 0).realizedV).toBeGreaterThan(70);

    const preset = getColorPreset('peak_release')!;
    const target = presetToTarget(preset, 0, 7680);
    project.emotion.target = target;
    project.emotion.userEdited = true;
    const edited = sampleProjectCurves(project);
    expect(edited.fit).toBeLessThan(100);
    expect(edited.targetT[Math.floor(edited.targetT.length / 2)]).toBeGreaterThan(60);
  });
});
