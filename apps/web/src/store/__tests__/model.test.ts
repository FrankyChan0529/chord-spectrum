import { describe, expect, it } from 'vitest';
import {
  createBlankProject,
  createStarterProject,
  firstEmptyBar,
  applyChordAtTick,
  applyTargetPreset,
  toggleMelodyCell,
  projectScopeTicks,
  melodySoloPreviewProject,
  inversionFromChord,
  trackEndTick,
  patchTrackMix,
  resolveQuickAddTick,
  paintMelodyCells,
  melodyCellOccupied,
  resizeMelodyNote,
  applyChordTemplate,
  libraryRootForChord,
  hasAuditionSelection,
  octaveShiftedRange,
  auditionLabel,
  auditionPosition,
  viewTotalTicks,
} from '../model';
import { barTicks } from '@chordspec/core/project';
import { createChord } from '@chordspec/core/theory';
import { CHORD_TEMPLATES } from '@chordspec/core/recommend';
import { evaluateMelodyFit } from '@chordspec/core/melody';

describe('web 工作台模型辅助', () => {
  it('示例项目包含 4 个和弦块、低音、目标曲线与贴合良好的旋律', () => {
    const project = createStarterProject();
    expect(project.blocks).toHaveLength(4);
    expect(project.blocks.every((block) => block.notes.length > 0)).toBe(true);
    expect(project.bass.enabled).toBe(true);
    expect(project.bass.notes.length).toBeGreaterThan(0);
    expect(project.emotion.userEdited).toBe(true);
    expect(project.emotion.target.presetId).toBe('peak_release');
    expect(project.melody.notes.length).toBeGreaterThan(4);
    const fit = evaluateMelodyFit(project, { startTick: 0, endTick: projectScopeTicks(project) });
    expect(fit.fit).toBeGreaterThanOrEqual(55);
  });

  it('和弦八度调整限制在常见钢琴音域内', () => {
    expect(octaveShiftedRange([48, 84], 1)).toEqual([60, 96]);
    expect(octaveShiftedRange([48, 84], -1)).toEqual([36, 72]);
    expect(octaveShiftedRange([72, 108], 1)).toBeNull();
    expect(octaveShiftedRange([24, 60], -1)).toBeNull();
    expect(octaveShiftedRange([60, 96], 1)).toEqual([72, 108]);
  });

  it('试听选择判定：起点为 0 且无结束区间视为整句', () => {
    expect(hasAuditionSelection(0, null)).toBe(false);
    expect(hasAuditionSelection(0, 3840)).toBe(true);
    expect(hasAuditionSelection(3840, null)).toBe(true);
    expect(hasAuditionSelection(3840, 7680)).toBe(true);
  });

  it('点击已有和弦小节时，和弦库根音按规范拼写同步', () => {
    expect(libraryRootForChord(createChord('C', 'maj7'))).toBe('C');
    expect(libraryRootForChord(createChord('C#', 'maj'))).toBe('Db');
    expect(libraryRootForChord(createChord('Gb', 'maj'))).toBe('F#');
    expect(libraryRootForChord(createChord('Bb', 'm7'))).toBe('Bb');
  });

  it('套用和弦模板：空和弦区直接写入，非空替换全部和弦并保留旋律与音色', () => {
    const blank = createBlankProject();
    const canon = CHORD_TEMPLATES.find((template) => template.id === 'canon_8');
    expect(canon).toBeDefined();
    const applied = applyChordTemplate(blank, canon!);
    expect(applied.blocks).toHaveLength(8);
    expect(applied.phraseBars).toBe(8);
    expect(applied.blocks.every((block) => block.durationTicks === barTicks(applied.timeSignature))).toBe(true);
    expect(applied.blocks.every((block) => block.notes.length > 0)).toBe(true);
    expect(applied.blocks.map((block) => `${block.chord.rootName}${block.chord.quality}`)).toEqual([
      'Cmaj', 'Gmaj', 'Amin', 'Emin', 'Fmaj', 'Cmaj', 'Fmaj', 'Gmaj',
    ]);

    const starter = createStarterProject();
    const melodyBefore = starter.melody.notes;
    const instrumentBefore = starter.chords.instrumentId;
    const pop = CHORD_TEMPLATES.find((template) => template.id === 'pop_4536251_8');
    const replaced = applyChordTemplate(starter, pop!);
    expect(replaced.blocks).toHaveLength(8);
    expect(replaced.blocks[0]?.chord.rootName).toBe('F');
    expect(replaced.blocks[1]?.chord.rootName).toBe('G');
    expect(replaced.melody.notes).toEqual(melodyBefore);
    expect(replaced.chords.instrumentId).toBe(instrumentBefore);
    expect(replaced.bass.enabled).toBe(true);
    expect(replaced.bass.notes.length).toBeGreaterThan(0);
  });

  it('拖动写旋律：批量添加 1/8 音符、跳过已占用网格并保持单声部', () => {
    const blank = createBlankProject();
    const painted = paintMelodyCells(blank, [
      { pitch: 72, tick: 0 },
      { pitch: 74, tick: 480 },
      { pitch: 76, tick: 960 },
    ]);
    expect(painted.melody.notes.map((note) => [note.pitch, note.startTick, note.durationTicks])).toEqual([
      [72, 0, 480],
      [74, 480, 480],
      [76, 960, 480],
    ]);
    expect(painted.melody.notes.every((note) => note.source === 'manual')).toBe(true);
    expect(melodyCellOccupied(painted.melody.notes, 480)).toBe(true);
    expect(melodyCellOccupied(painted.melody.notes, 1440)).toBe(false);
    // 跳过已占用网格，不覆盖已有音符
    const again = paintMelodyCells(painted, [
      { pitch: 60, tick: 480 },
      { pitch: 79, tick: 1440 },
    ]);
    expect(again.melody.notes.map((note) => note.pitch)).toEqual([72, 74, 76, 79]);
  });

  it('调整单音符长度：按 1/8 量化、不越过下一个音符并标记为手动锚点', () => {
    const blank = createBlankProject();
    const base = paintMelodyCells(blank, [
      { pitch: 72, tick: 0 },
      { pitch: 74, tick: 960 },
    ]);
    const first = base.melody.notes[0];
    expect(first).toBeDefined();
    const resized = resizeMelodyNote(base, first?.id ?? '', 1200);
    // 下一音起点为 960，时值被裁剪到 960
    expect(resized.melody.notes[0]?.durationTicks).toBe(960);
    expect(resized.melody.notes[0]?.source).toBe('manual');
    expect(resized.melody.notes[1]?.durationTicks).toBe(480);
    // 无后续音符时可延长；过短 (1) 量化到最小 480
    const second = resized.melody.notes[1];
    expect(resizeMelodyNote(resized, second?.id ?? '', 1).melody.notes[1]?.durationTicks).toBe(480);
    expect(resizeMelodyNote(resized, second?.id ?? '', 1440).melody.notes[1]?.durationTicks).toBe(1440);
    // 编辑生成的音符后会变为手动锚点
    const generated = {
      ...resized,
      melody: { ...resized.melody, notes: resized.melody.notes.map((note) => ({ ...note, source: 'generated' as const })) },
    };
    expect(resizeMelodyNote(generated, second?.id ?? '', 480).melody.notes[1]?.source).toBe('manual');
  });

  it('双击快速添加目标：未选中小节取首个空小节，选中小节时取该小节', () => {
    const starter = createStarterProject();
    // 示例项目 4 小节均已有和弦，首个空小节为第 5 小节（tick 15360）
    expect(resolveQuickAddTick(starter, false, 0)).toBe(15360);
    expect(resolveQuickAddTick(starter, true, 3840)).toBe(3840);
    const blank = createBlankProject();
    expect(resolveQuickAddTick(blank, false, 0)).toBe(0);
    // 空白项目写入第 1 小节后，未选中状态下目标推进到第 2 小节
    const after = applyChordAtTick(blank, 0, barTicks(blank.timeSignature), createChord('C', 'maj7')).project;
    expect(resolveQuickAddTick(after, false, 0)).toBe(3840);
  });

  it('时间轴与旋律卷帘共用同一套定位文案', () => {
    const bar = 3840;
    expect(auditionLabel(0, null, bar)).toBe('试听整句');
    expect(auditionLabel(0, 3840, bar)).toBe('第 1 小节 → 第 2 小节');
    expect(auditionPosition(3840, bar)).toBe('第 2 小节');
    expect(auditionPosition(4800, bar)).toBe('第 2 小节 · 第 2 拍');
    expect(auditionLabel(7680, null, bar)).toBe('从 第 3 小节 到结尾');
  });

  it('时间轴与旋律视图共用同一长度，保证同一 tick 位置一致', () => {
    const project = createStarterProject();
    project.phraseBars = 8;
    const bar = barTicks(project.timeSignature);
    const total = viewTotalTicks(project);
    expect(total).toBeGreaterThanOrEqual(8 * bar);
    expect(total).toBe(Math.max(projectScopeTicks(project), trackEndTick(project), bar));
    // 增加小节后长度同步变大，两处视图不会出现「同一 tick 落在不同小节」
    project.phraseBars = 11;
    expect(viewTotalTicks(project)).toBeGreaterThan(total);
  });

  it('空白项目与槽位写入、自动排列', () => {
    const blank = createBlankProject();
    expect(blank.blocks).toHaveLength(0);
    expect(firstEmptyBar(blank)).toBe(0);
    const result = applyChordAtTick(blank, 0, barTicks(blank.timeSignature), createChord('C', 'maj7'));
    expect(result.project.blocks).toHaveLength(1);
    const block = result.project.blocks[0];
    expect(block?.chord.quality).toBe('maj7');
    expect(block?.notes.length).toBeGreaterThanOrEqual(3);
    // 写入和弦后已自动生成伴奏型音符（多于和弦构成音）
    expect(block?.notes.length).toBeGreaterThan(new Set(block?.notes.map((note) => note.pitch)).size);
    expect(firstEmptyBar(result.project)).toBe(3840);
  });

  it('旋律卷帘点击：添加 1/8 音符、再点删除，保持单声部', () => {
    const blank = createBlankProject();
    const added = toggleMelodyCell(blank, 72, 500);
    expect(added.melody.notes).toHaveLength(1);
    expect(added.melody.notes[0]?.startTick).toBe(480);
    expect(added.melody.notes[0]?.source).toBe('manual');
    const removed = toggleMelodyCell(added, 72, 480);
    expect(removed.melody.notes).toHaveLength(0);
  });

  it('和弦转位：写入时指定转位后低音为对应和弦音，可从识别斜线低音推导转位', () => {
    const blank = createBlankProject();
    const first = applyChordAtTick(blank, 0, barTicks(blank.timeSignature), createChord('C', 'maj'), undefined, 1);
    const block = first.project.blocks[0];
    expect(block?.voicing.inversion).toBe(1);
    const pitches = (block?.notes ?? []).map((note) => note.pitch).sort((a, b) => a - b);
    expect(pitches.length).toBeGreaterThanOrEqual(3);
    expect((pitches[0] ?? 0) % 12).toBe(4); // 第一转位：E 在低音

    const second = applyChordAtTick(blank, 0, barTicks(blank.timeSignature), createChord('C', 'maj'), undefined, 2);
    const secondPitches = (second.project.blocks[0]?.notes ?? []).map((note) => note.pitch).sort((a, b) => a - b);
    expect((secondPitches[0] ?? 0) % 12).toBe(7); // 第二转位：G 在低音

    expect(inversionFromChord(createChord('C', 'maj', { bassPc: 4 }))).toBe(1);
    expect(inversionFromChord(createChord('C', 'maj7', { bassPc: 11 }))).toBe(3);
    expect(inversionFromChord(createChord('C', 'maj'))).toBe('auto');
    expect(inversionFromChord(createChord('C', 'maj', { bassPc: 2 }))).toBe('auto'); // C/D 非和弦音斜线低音不映射为转位
  });

  it('更长旋律：整段范围随超出乐句的旋律音符延伸', () => {
    const project = createStarterProject();
    project.phraseBars = 1;
    const baseEnd = trackEndTick(project);
    project.melody.notes = [
      ...project.melody.notes.filter((note) => note.startTick < 3840),
      { id: 'long', pitch: 76, startTick: 20000, durationTicks: 960, velocity: 90, source: 'manual' },
    ];
    expect(trackEndTick(project)).toBeGreaterThan(baseEnd);
    expect(trackEndTick(project)).toBeGreaterThanOrEqual(20960);
    expect(projectScopeTicks(project)).toBeGreaterThanOrEqual(20960);
  });

  it('旋律独立试听视图：仅旋律静音和弦与低音，旋律+和弦保留和弦', () => {
    const project = createStarterProject();
    project.melody.muted = true;
    project.melody.enabled = false;
    const melodyOnly = melodySoloPreviewProject(project, false);
    expect(melodyOnly.chords.muted).toBe(true);
    expect(melodyOnly.bass.muted).toBe(true);
    expect(melodyOnly.melody.enabled).toBe(true);
    expect(melodyOnly.melody.muted).toBe(false);
    expect(melodyOnly.melody.notes).toHaveLength(project.melody.notes.length);
    // 原项目不被修改
    expect(project.chords.muted).toBe(false);
    expect(project.melody.enabled).toBe(false);
    const withChords = melodySoloPreviewProject(project, true);
    expect(withChords.chords.muted).toBe(false);
    expect(withChords.bass.muted).toBe(true);
  });

  it('应用色彩走向预设生成 5 个锚点', () => {
    const project = applyTargetPreset(createBlankProject(), 'bright_calm');
    expect(project.emotion.userEdited).toBe(true);
    expect(project.emotion.target.presetId).toBe('bright_calm');
    expect(project.emotion.target.valence.points).toHaveLength(5);
    expect(project.emotion.target.tension.points).toHaveLength(5);
  });

  it('音轨音色/音量/静音修改：仅影响目标轨并限制音量范围', () => {
    const project = createStarterProject();
    const originalInstrument = project.melody.instrumentId;
    const originalGain = project.melody.gainDb;
    const changed = patchTrackMix(project, 'melody', { instrumentId: 'warm_pad', gainDb: -12, muted: true });
    expect(changed.melody.instrumentId).toBe('warm_pad');
    expect(changed.melody.gainDb).toBe(-12);
    expect(changed.melody.muted).toBe(true);
    expect(changed.chords.instrumentId).toBe(project.chords.instrumentId);
    expect(changed.bass.gainDb).toBe(project.bass.gainDb);
    expect(project.melody.instrumentId).toBe(originalInstrument);
    expect(project.melody.gainDb).toBe(originalGain);
    expect(patchTrackMix(project, 'chords', { gainDb: 99 }).chords.gainDb).toBe(6);
    expect(patchTrackMix(project, 'bass', { gainDb: -99 }).bass.gainDb).toBe(-24);
  });
});
