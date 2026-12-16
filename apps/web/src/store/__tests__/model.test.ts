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
});
