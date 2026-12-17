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
} from '../model';
import { barTicks } from '@chordspec/core/project';
import { createChord } from '@chordspec/core/theory';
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

  it('空白项目与槽位写入、自动排列', () => {
    const blank = createBlankProject();
    expect(blank.blocks).toHaveLength(0);
    expect(firstEmptyBar(blank)).toBe(0);
    const result = applyChordAtTick(blank, 0, barTicks(blank.timeSignature), createChord('C', 'maj7'));
    expect(result.project.blocks).toHaveLength(1);
    const block = result.project.blocks[0];
    expect(block?.chord.quality).toBe('maj7');
    expect(block?.notes.length).toBeGreaterThanOrEqual(3);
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
