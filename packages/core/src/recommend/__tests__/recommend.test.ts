import { describe, expect, it } from 'vitest';
import {
  applyPlanChords,
  cadenceBias,
  colorFit,
  functionTransition,
  harmonizeMelody,
  openingPrior,
  recommendNextChords,
  recommendOpeningChords,
  reharmonizeByCurve,
  rootMotion,
  searchPlans,
  uniformSlots,
} from '../index';
import {
  barTicks,
  createBlock,
  defaultProject,
  type Project,
  type NoteEvent,
} from '../../project';
import { createChord, createKey, formatChordSymbol } from '../../theory';
import { getColorPreset, presetToTarget } from '../../emotion';

function fourChordProject(): Project {
  const project = defaultProject();
  project.phraseBars = 4;
  project.blocks = [
    createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj7') }),
    createBlock({ startTick: 3840, durationTicks: 3840, chord: createChord('A', 'm7') }),
    createBlock({ startTick: 7680, durationTicks: 3840, chord: createChord('F', 'maj7') }),
    createBlock({ startTick: 11520, durationTicks: 3840, chord: createChord('G', '7') }),
  ];
  return project;
}

describe('recommend 基础评分', () => {
  it('色彩贴合、根音进行、功能转移、开场先验与终止偏好', () => {
    expect(colorFit(75, 20, 75, 20)).toBe(1);
    expect(colorFit(87, 20, 75, 20)).toBeLessThan(1);
    expect(rootMotion(7, 0)).toBe(1);
    expect(rootMotion(2, 7)).toBe(1);
    expect(rootMotion(0, 2)).toBe(0.72);
    expect(rootMotion(0, 4)).toBe(0.64);
    expect(rootMotion(0, 6)).toBe(0.35);
    expect(rootMotion(0, 0)).toBe(0.2);
    const key = createKey('C', 'major');
    expect(functionTransition(createChord('G', '7'), createChord('C', 'maj7'), key)).toBe(1);
    expect(functionTransition(createChord('G', '7'), createChord('A', 'min'), key)).toBe(0.8);
    expect(functionTransition(createChord('D', 'm7'), createChord('G', '7'), key)).toBe(0.95);
    expect(functionTransition(createChord('C', 'maj7'), createChord('F', 'maj7'), key)).toBe(0.85);
    expect(openingPrior(createChord('C', 'maj7'), key)).toBe(0.9);
    expect(openingPrior(createChord('A', 'min'), key)).toBe(0.55);
    expect(openingPrior(createChord('G', '7'), key)).toBe(0.25);
    expect(openingPrior(createChord('Ab', 'maj'), key)).toBe(0.1);
    expect(cadenceBias(createChord('C', 'maj'), key, 'closed')).toBeGreaterThan(0);
    expect(cadenceBias(createChord('G', '7'), key, 'open')).toBeGreaterThan(0);
    expect(cadenceBias(createChord('C', 'maj'), key, 'any')).toBe(0);
  });
});

describe('recommend 首和弦与下一步', () => {
  it('首和弦推荐：默认目标 75/20 偏向主功能，带理由与分解明细', () => {
    const project = fourChordProject();
    project.blocks = [];
    const result = recommendOpeningChords(project);
    expect(result.targetV).toBe(75);
    expect(result.targetT).toBe(20);
    expect(result.recommendations.length).toBeGreaterThanOrEqual(3);
    const top = result.recommendations[0]!;
    expect(['maj', 'maj7', 'add9', '6', '69', 'min']).toContain(top.chord.quality);
    expect(top.predicted.valence).toBeGreaterThan(60);
    expect(top.reasons.length).toBeGreaterThanOrEqual(2);
    expect(top.breakdown).toHaveProperty('colorFit');
    expect(top.breakdown).toHaveProperty('openingPrior');
    // 开场新颖度应随和弦不同而变化，而不是固定常量
    expect(new Set(result.recommendations.map((rec) => rec.breakdown.novelty)).size).toBeGreaterThan(1);
  });

  it('下一步推荐：确定性排序、Top 5、槽内旋律时混合旋律权重', () => {
    const project = fourChordProject();
    const options = { slotStartTick: 15360, slotDurationTicks: 3840, exploration: 0.35 };
    const a = recommendNextChords(project, options);
    const b = recommendNextChords(project, options);
    expect(b.recommendations).toEqual(a.recommendations);
    expect(a.recommendations).toHaveLength(5);
    for (const rec of a.recommendations) {
      expect(rec.voicing.length).toBeGreaterThanOrEqual(3);
      expect(rec.reasons.length).toBeGreaterThanOrEqual(2);
      expect(rec.score).toBeGreaterThan(0);
      expect(rec.breakdown).toHaveProperty('voiceLead');
      expect(rec.breakdown).toHaveProperty('functional');
    }
    // 末尾槽位（闭合结尾）倾向主和弦
    const calm = getColorPreset('bright_calm')!;
    const endingProject: Project = {
      ...project,
      emotion: { userEdited: true, target: presetToTarget(calm, 0, 4 * barTicks(project.timeSignature)) },
    };
    const ending = recommendNextChords(endingProject, { ...options, isLastSlot: true, ending: 'closed' });
    expect(['C', 'Cmaj7']).toContain(formatChordSymbol(ending.recommendations[0]!.chord).replace('♭', 'b'));

    // 添加槽内旋律音后，候选应显示旋律贴合
    project.melody.notes = [{ id: 'm', pitch: 76, startTick: 15360, durationTicks: 1920, velocity: 100, source: 'manual' }];
    const withMelody = recommendNextChords(project, { ...options, melodyWeight: 0.4 });
    expect(withMelody.recommendations[0]?.melodyFit).not.toBeNull();
    expect(withMelody.recommendations[0]?.reasons.join('')).toContain('旋律贴合');

    // 推荐依据可切换：曲线优先 / 衔接优先使用不同权重
    const curve = recommendNextChords(project, { ...options, focus: 'curve' });
    const connection = recommendNextChords(project, { ...options, focus: 'connection' });
    expect(curve.recommendations[0]?.breakdown.wColor).toBeCloseTo(0.62, 5);
    expect(connection.recommendations[0]?.breakdown.wFunc).toBeCloseTo(0.36, 5);
    expect(connection.recommendations[0]?.breakdown.wVL).toBeCloseTo(0.28, 5);
  });

  it('上下文算法：单边只看前面，前后都看会纳入后续既有和弦', () => {
    const project = fourChordProject();
    const slot = { slotStartTick: 3840, slotDurationTicks: 3840 };
    const prevOnly = recommendNextChords(project, { ...slot, context: 'prevOnly' });
    const bothSides = recommendNextChords(project, { ...slot, context: 'bothSides' });
    expect(prevOnly.recommendations[0]?.breakdown.nextFit).toBe(0);
    expect(prevOnly.recommendations[0]?.breakdown.wNext).toBe(0);
    expect(bothSides.recommendations[0]?.breakdown.nextFit).toBeGreaterThan(0);
    expect(bothSides.recommendations[0]?.breakdown.wNext).toBeGreaterThan(0);
    // 前向权重被让出一部分给后向衔接，二者之和仍为原功能权重
    const w = bothSides.recommendations[0]?.breakdown;
    expect((w?.wFunc ?? 0) + (w?.wNext ?? 0)).toBeCloseTo(prevOnly.recommendations[0]?.breakdown.wFunc ?? 0, 5);
  });
});

describe('recommend 束搜索：曲线重配与为旋律配和弦', () => {
  it('按曲线重配：返回多方案、锁定块保留、确定性、应用只改和弦', () => {
    const project = fourChordProject();
    project.blocks[1]!.locked = true;
    const preset = getColorPreset('peak_release')!;
    project.emotion.target = presetToTarget(preset, 0, 4 * barTicks(project.timeSignature));
    project.emotion.userEdited = true;
    const plans = reharmonizeByCurve(project);
    expect(plans.length).toBeGreaterThanOrEqual(1);
    expect(plans.length).toBeLessThanOrEqual(5);
    expect(plans[0]!.chords).toHaveLength(4);
    expect(plans[0]!.slots[1]?.fixedChord?.quality).toBe('m7');
    expect(plans[0]!.emotionFit).toBeGreaterThan(0);
    expect(plans[0]!.peakTension.value).toBeGreaterThan(0);
    expect(plans[0]!.reasons.length).toBeGreaterThanOrEqual(2);
    const again = reharmonizeByCurve(project);
    expect(again[0]!.chords.map((chord) => formatChordSymbol(chord))).toEqual(plans[0]!.chords.map((chord) => formatChordSymbol(chord)));

    const applied = applyPlanChords(project, plans[0]!);
    expect(applied.blocks).toHaveLength(4);
    expect(applied.blocks[1]?.locked).toBe(true);
    expect(applied.blocks[1]?.chord.quality).toBe('m7');
    expect(applied.melody.notes).toEqual(project.melody.notes);
  });

  it('为旋律配和弦（旋律先行）：无和弦时生成整套方案且给定旋律权重生效', () => {
    const project = defaultProject();
    project.phraseBars = 4;
    project.blocks = [];
    project.melody.notes = [
      { id: 'm1', pitch: 76, startTick: 0, durationTicks: 1920, velocity: 100, source: 'manual' },
      { id: 'm2', pitch: 81, startTick: 3840, durationTicks: 1920, velocity: 100, source: 'manual' },
      { id: 'm3', pitch: 79, startTick: 7680, durationTicks: 1920, velocity: 100, source: 'manual' },
      { id: 'm4', pitch: 74, startTick: 11520, durationTicks: 1920, velocity: 100, source: 'manual' },
    ];
    const plans = harmonizeMelody(project);
    expect(plans.length).toBeGreaterThanOrEqual(1);
    const top = plans[0]!;
    expect(top.chords).toHaveLength(4);
    expect(top.melodyLevel).not.toBeNull();
    expect(top.breakdown.melodyWeight).toBeCloseTo(0.45, 5);
    expect(top.reasons.some((reason) => reason.includes('旋律贴合'))).toBe(true);
    const applied = applyPlanChords(project, top);
    expect(applied.blocks).toHaveLength(4);
    expect(applied.melody.notes).toEqual(project.melody.notes);
    const withTarget = { ...project, emotion: { ...project.emotion, userEdited: true } };
    const plans2 = harmonizeMelody(withTarget);
    expect(plans2[0]!.breakdown.melodyWeight).toBeCloseTo(0.3, 5);
  });

  it('束搜索对 8 小节在性能预算内完成，并遵守多样性去重', () => {
    const project = defaultProject();
    project.phraseBars = 8;
    project.blocks = Array.from({ length: 8 }, (_, index) =>
      createBlock({
        startTick: index * 3840,
        durationTicks: 3840,
        chord: createChord(['C', 'A', 'F', 'G'][index % 4]!, index % 2 === 0 ? 'maj7' : 'm7'),
      }),
    );
    project.melody.notes = Array.from({ length: 16 }, (_, index): NoteEvent => ({
      id: `m${index}`,
      pitch: [72, 76, 79, 74][index % 4]!,
      startTick: index * 1920,
      durationTicks: 960,
      velocity: 95,
      source: 'manual',
    }));
    const slots = uniformSlots(project, 0, 8 * 3840, 1);
    const started = performance.now();
    const plans = searchPlans(project, { slots, melodyWeight: 0.3, limit: 5 });
    const elapsed = performance.now() - started;
    expect(plans.length).toBeGreaterThanOrEqual(1);
    expect(elapsed).toBeLessThan(5000);
    if (plans.length >= 2) {
      const first = plans[0]!.chords.map((chord) => `${chord.rootPc}:${chord.quality}`);
      const second = plans[1]!.chords.map((chord) => `${chord.rootPc}:${chord.quality}`);
      const diff = first.filter((item, index) => item !== second[index]).length;
      expect(diff).toBeGreaterThanOrEqual(1);
    }
  });
});
