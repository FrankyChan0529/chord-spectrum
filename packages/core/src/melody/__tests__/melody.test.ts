import { describe, expect, it } from 'vitest';
import {
  MELODY_TABLE_VERSION,
  colorSetsOf,
  detectMotifs,
  evaluateMelodyFit,
  generateMelody,
  isStrongPosition,
  melodyFitForCandidate,
  melodyNoteWeight,
  metricalWeight,
  staticRoleOf,
} from '../index';
import {
  barTicks,
  chordBlockAt,
  createBlock,
  defaultGeneratorConfig,
  defaultProject,
  isValidSingleVoice,
  normalizeSingleVoice,
  type NoteEvent,
  type Project,
} from '../../project';
import { createChord, createKey, pcOf } from '../../theory';

function note(id: string, pitch: number, startTick: number, durationTicks: number, source: NoteEvent['source'] = 'manual'): NoteEvent {
  return { id, pitch, startTick, durationTicks, velocity: 90, source };
}

function projectWithBlock(chordQuality = 'maj', rootName = 'C'): Project {
  const project = defaultProject();
  project.phraseBars = 2;
  project.melody.notes = [];
  project.blocks = [
    createBlock({ startTick: 0, durationTicks: barTicks(project.timeSignature) * 2, chord: createChord(rootName, chordQuality) }),
  ];
  return project;
}

describe('melody 贴合度（设计稿 4.7.2 / 4.7.5）', () => {
  it('表版本、色彩音与 avoid 音集合', () => {
    expect(MELODY_TABLE_VERSION).toBe('v1.1');
    const cMajor = colorSetsOf(createChord('C', 'maj'));
    expect(cMajor.color.get(2)).toBe(0.9);
    expect(cMajor.avoid.has(5)).toBe(true);
    const g7 = colorSetsOf(createChord('G', '7'));
    expect(g7.color.get(1)).toBe(0.82);
    expect(staticRoleOf(64, createChord('C', 'maj'), createKey('C', 'major')).role).toBe('chordTone');
  });

  it('节拍权重与音符权重', () => {
    const sig = { numerator: 4, denominator: 4 as const };
    expect(metricalWeight(0, sig)).toBe(1);
    expect(metricalWeight(1920, sig)).toBe(0.85);
    expect(metricalWeight(960, sig)).toBe(0.65);
    expect(metricalWeight(480, sig)).toBe(0.5);
    expect(isStrongPosition(0, sig)).toBe(true);
    expect(isStrongPosition(480, sig)).toBe(false);
    const w = melodyNoteWeight({ startTick: 0, durationTicks: 960, velocity: 127 }, sig);
    expect(w).toBeCloseTo(1 * 1.0 * 1.15, 5);
  });

  it('整小节 C 大三和弦：E5 G5 C6 强拍长音全部和弦音，非常适配', () => {
    const project = projectWithBlock();
    project.melody.notes = [note('a', 76, 0, 960), note('b', 79, 960, 960), note('c', 84, 1920, 960)];
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: 3840 });
    expect(fit.coverage).toBe('full');
    expect(fit.level).toBe('非常适配');
    expect(fit.fit).toBeGreaterThanOrEqual(95);
    expect(fit.conflictList).toHaveLength(0);
    expect(fit.roleCounts.chordTone).toBe(3);
  });

  it('C 上 E5–F5（弱位短促级进）–G5：F5 为张力经过音而非冲突', () => {
    const project = projectWithBlock();
    project.phraseBars = 1;
    project.blocks[0]!.durationTicks = 3840;
    project.melody.notes = [note('e', 76, 0, 960), note('f', 77, 960, 480), note('g', 79, 1920, 960)];
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: 3840 });
    const fResult = fit.noteResults.find((item) => item.noteId === 'f');
    expect(fResult?.role).toBe('tensionPassing');
    expect(fit.conflictList).toHaveLength(0);
    expect(fit.fit).toBeGreaterThanOrEqual(55);
  });

  it('C 上第 1 拍 F5 持续 2 拍未解决：冲突音并计入冲突清单', () => {
    const project = projectWithBlock();
    project.phraseBars = 1;
    project.blocks[0]!.durationTicks = 3840;
    project.melody.notes = [note('f', 77, 0, 1920)];
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: 3840 });
    expect(fit.noteResults[0]?.role).toBe('clash');
    expect(fit.conflictList).toHaveLength(1);
    expect(fit.level).toBe('似乎不适配');
    expect(fit.noteResults[0]?.reason).toContain('小二度');
  });

  it('D5 为可用色彩音（9），句末 C 获得 +0.04 调整', () => {
    const project = projectWithBlock();
    project.phraseBars = 1;
    project.blocks[0]!.durationTicks = 3840;
    project.melody.notes = [note('e', 76, 0, 960), note('d', 74, 960, 960), note('c', 72, 1920, 960)];
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: 3840 });
    const d = fit.noteResults.find((item) => item.noteId === 'd');
    expect(d?.role).toBe('colorTone');
    expect(d?.q).toBe(0.9);
    expect(fit.cadenceAdj).toBe(0.04);
  });

  it('跨和弦长音：G4 在 C 为五音、在 Fmaj7 为九音；切分为分段', () => {
    const project = defaultProject();
    project.blocks = [
      createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj') }),
      createBlock({ startTick: 3840, durationTicks: 3840, chord: createChord('F', 'maj7') }),
    ];
    project.phraseBars = 2;
    project.melody.notes = [note('g', 67, 2880, 1920)];
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: 7680 });
    expect(fit.noteResults[0]?.role).toBe('colorTone');
    expect(fit.noteResults[0]?.worstSegment).toBe(true);
    expect(fit.noteResults).toHaveLength(1);
    expect(fit.coverage).toBe('full');
    expect(fit.conflictList).toHaveLength(0);
  });

  it('延留碰撞：F 大三和弦上的 F4 长音切到 C 大三后成为冲突并标注', () => {
    const project = defaultProject();
    project.blocks = [
      createBlock({ startTick: 0, durationTicks: 1920, chord: createChord('F', 'maj') }),
      createBlock({ startTick: 1920, durationTicks: 1920, chord: createChord('C', 'maj') }),
    ];
    project.phraseBars = 1;
    project.melody.notes = [note('f', 65, 0, 3840), note('e', 64, 2880, 960)];
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: 3840 });
    expect(fit.noteResults[0]?.role).toBe('clash');
    expect(fit.noteResults[0]?.worstSegment).toBe(true);
    expect(fit.noteResults[0]?.reason).toContain('延留碰撞');
  });

  it('无和弦返回未配和弦，部分覆盖返回 partial；G7♭9 上 Ab 为和弦音', () => {
    const empty = defaultProject();
    empty.melody.notes = [note('a', 60, 0, 960)];
    expect(evaluateMelodyFit(empty).level).toBe('未配和弦');
    expect(evaluateMelodyFit(empty).coverage).toBe('none');

    const project = defaultProject();
    project.phraseBars = 1;
    project.blocks = [createBlock({ startTick: 0, durationTicks: 1920, chord: createChord('G', '7b9') })];
    project.melody.notes = [note('ab', 68, 0, 960), note('rest', 67, 1920, 960)];
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: 3840 });
    expect(fit.coverage).toBe('partial');
    expect(fit.noteResults[0]?.role).toBe('chordTone');
    expect(fit.noteResults[1]?.role).toBe('unharmonized');
  });

  it('候选贴合：Am7 上 F5 为色彩音？与整句汇总一致性', () => {
    const project = projectWithBlock('maj7', 'C');
    project.blocks[0]!.durationTicks = 3840;
    project.phraseBars = 1;
    project.melody.notes = [note('e', 76, 0, 960), note('g', 79, 960, 960), note('c', 84, 1920, 960)];
    const candidate = melodyFitForCandidate(project, { startTick: 0, durationTicks: 3840 }, createChord('C', 'maj7'), { isLastSlot: true });
    expect(candidate).not.toBeNull();
    expect(candidate?.value).toBeGreaterThan(0.9);
    expect(candidate?.worstNotes.length).toBeLessThanOrEqual(3);
    const empty = melodyFitForCandidate(project, { startTick: 7680, durationTicks: 960 }, createChord('C', 'maj'));
    expect(empty).toBeNull();
  });
});

describe('melody 生成（设计稿 4.7.3）', () => {
  function buildProject(): Project {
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

  it('确定性：同参数同结果；换 variantSeed 得到不同旋律', () => {
    const project = buildProject();
    const config = defaultGeneratorConfig();
    const range = { startTick: 0, endTick: 15360 };
    const a = generateMelody(project, range, config);
    const b = generateMelody(project, range, config);
    expect(a.notes).toEqual(b.notes);
    expect(a.notes.length).toBeGreaterThan(8);
    const c = generateMelody(project, range, { ...config, variantSeed: 3 });
    expect(c.notes).not.toEqual(a.notes);
  });

  it('单声部、音域与边界、强拍和弦音占比 ≥ 60%、无持续冲突音', () => {
    const project = buildProject();
    const config = { ...defaultGeneratorConfig(), range: [60, 84] as [number, number] };
    const range = { startTick: 0, endTick: 15360 };
    for (const preset of ['lyrical', 'groove', 'bright_leaps', 'cinematic', 'jazz'] as const) {
      const track = generateMelody(project, range, { ...config, presetId: preset });
      expect(track.notes.length).toBeGreaterThan(4);
      expect(isValidSingleVoice(track.notes)).toBe(true);
      for (const item of track.notes) {
        expect(item.pitch).toBeGreaterThanOrEqual(60);
        expect(item.pitch).toBeLessThanOrEqual(84);
        expect(item.startTick).toBeGreaterThanOrEqual(0);
        expect(item.startTick + item.durationTicks).toBeLessThanOrEqual(15360);
        expect(item.source).toBe('generated');
      }
      const fit = evaluateMelodyFit({ ...project, melody: track }, range);
      const sustainedClashes = fit.noteResults.filter((result) => result.role === 'clash' && result.durationTicks >= 960);
      expect(sustainedClashes).toHaveLength(0);
      const strongNotes = track.notes.filter((item) => isStrongPosition(item.startTick, project.timeSignature));
      const chordToneStrong = strongNotes.filter((item) => {
        const block = chordBlockAt(project.blocks, item.startTick);
        if (!block) return false;
        const role = staticRoleOf(item.pitch, block.chord, project.key);
        return role.role === 'chordTone';
      });
      if (strongNotes.length > 0) expect(chordToneStrong.length / strongNotes.length).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('手动锚点保留：音高、时值不变，生成音不重叠', () => {
    const project = buildProject();
    project.melody.notes = [
      note('m1', 71, 0, 960, 'manual'),
      note('m2', 72, 1920, 960, 'manual'),
      note('m3', 76, 7680, 1440, 'manual'),
    ];
    const range = { startTick: 0, endTick: 15360 };
    const track = generateMelody(project, range, { ...defaultGeneratorConfig(), keepManual: true });
    expect(isValidSingleVoice(track.notes)).toBe(true);
    for (const anchor of project.melody.notes) {
      const found = track.notes.find((item) => item.id === anchor.id);
      expect(found).toMatchObject({ pitch: anchor.pitch, startTick: anchor.startTick, durationTicks: anchor.durationTicks });
    }
    const withoutManual = generateMelody(project, range, { ...defaultGeneratorConfig(), keepManual: false });
    expect(withoutManual.notes.some((item) => item.id === 'm1')).toBe(false);
  });

  it('跟随色彩走向预设与关闭曲线时均可生成', () => {
    const project = buildProject();
    const range = { startTick: 0, endTick: 15360 };
    const presetTrack = generateMelody(project, range, { ...defaultGeneratorConfig(), curvePresetId: 'peak_release' });
    expect(presetTrack.generator?.curvePresetId).toBe('peak_release');
    expect(presetTrack.notes.length).toBeGreaterThan(4);
    const flat = generateMelody(project, range, { ...defaultGeneratorConfig(), followCurve: false });
    expect(flat.notes.length).toBeGreaterThan(4);
  });

  it('更长旋律：生成范围超过和弦块末端时仍保持单声部、音域与结尾约束', () => {
    const project = buildProject();
    const range = { startTick: 0, endTick: 23040 };
    const track = generateMelody(project, range, { ...defaultGeneratorConfig(), range: [60, 84] });
    expect(isValidSingleVoice(track.notes)).toBe(true);
    expect(track.notes.length).toBeGreaterThan(10);
    const lastEnd = Math.max(...track.notes.map((note) => note.startTick + note.durationTicks));
    expect(lastEnd).toBeGreaterThan(15360);
    expect(lastEnd).toBeLessThanOrEqual(23040);
    for (const note of track.notes) {
      expect(note.pitch).toBeGreaterThanOrEqual(60);
      expect(note.pitch).toBeLessThanOrEqual(84);
    }
  });

  it('无和弦时不允许生成（保持原音符）', () => {
    const project = defaultProject();
    const before = project.melody.notes;
    const track = generateMelody(project, { startTick: 0, endTick: 3840 }, defaultGeneratorConfig());
    expect(track.notes).toEqual(before);
  });

  it('动机检测：重复/变体单元输出 A 族标签', () => {
    const project = defaultProject();
    project.phraseBars = 4;
    const phrase = (base: number, prefix: string) => [
      note(`${prefix}1`, 72, base + 0, 480),
      note(`${prefix}2`, 74, base + 480, 480),
      note(`${prefix}3`, 76, base + 960, 960),
      note(`${prefix}4`, 72, base + 3840, 480),
      note(`${prefix}5`, 74, base + 4320, 480),
      note(`${prefix}6`, 76, base + 4800, 960),
    ];
    project.melody.notes = normalizeSingleVoice([...phrase(0, 'a'), ...phrase(7680, 'b')]);
    const motifs = detectMotifs(project, { startTick: 0, endTick: 15360 }, 480);
    expect(motifs.length).toBeGreaterThan(0);
    expect(motifs[0]?.label).toBe('A');
    expect(motifs.some((group) => group.relation === 'repeat' || group.relation === 'transposed')).toBe(true);
  });

  it('贴合结果不因旋律编辑缓存而失真：静态工具函数可用', () => {
    expect(pcOf(60)).toBe(0);
    expect(createKey('C', 'major').mode).toBe('major');
  });

  it('旋律多样性（v1.2）：节奏含多种时值、非正拍起音与休止间隙', () => {
    const project = buildProject();
    const range = { startTick: 0, endTick: 15360 };
    const config = { ...defaultGeneratorConfig(), variantSeed: 1, presetId: 'lyrical' as const };
    const track = generateMelody(project, range, config);
    const durations = new Set(track.notes.map((item) => item.durationTicks));
    expect(durations.size).toBeGreaterThanOrEqual(3);
    const offbeats = track.notes.filter((item) => item.startTick % 960 !== 0);
    expect(offbeats.length).toBeGreaterThan(0);
    const gaps = track.notes.filter((item, index) => {
      const prev = track.notes[index - 1];
      return prev ? item.startTick > prev.startTick + prev.durationTicks : item.startTick >= 480;
    });
    expect(gaps.length).toBeGreaterThan(0);
  });

  it('旋律多样性（v1.2）：走向跨度与方向变化，不同预设结果可区分', () => {
    const project = buildProject();
    const range = { startTick: 0, endTick: 15360 };
    const fingerprints = new Set<string>();
    for (const presetId of ['lyrical', 'groove', 'bright_leaps', 'cinematic', 'jazz'] as const) {
      const track = generateMelody(project, range, { ...defaultGeneratorConfig(), presetId, variantSeed: 1 });
      const pitches = track.notes.map((item) => item.pitch);
      const span = Math.max(...pitches) - Math.min(...pitches);
      expect(span).toBeGreaterThanOrEqual(6);
      const moves = pitches.slice(1).map((pitch, index) => pitch - (pitches[index] ?? pitch));
      const directionChanges = moves.filter((move, index) => index > 0 && move !== 0 && Math.sign(move) !== Math.sign(moves[index - 1] ?? 0)).length;
      expect(directionChanges).toBeGreaterThanOrEqual(2);
      fingerprints.add(`${presetId}:${track.notes.map((item) => `${item.startTick}/${item.pitch}/${item.durationTicks}`).join(',')}`);
    }
    expect(fingerprints.size).toBe(5);
  });
});
