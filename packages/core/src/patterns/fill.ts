/**
 * 一键填充：根据项目状态更新和弦轨伴奏与低音轨，不改写旋律轨（设计稿 3.10、4.6）。
 */
import { barTicks, type ChordBlock, type Project } from '../project';
import { arrangeBlocks, type ArrangeBlockInput } from '../voicing';
import { generateBassNotes } from './bass';
import { generatePatternNotes, voicingNotes } from './generate';

export interface FillOptions {
  /** 覆盖所有未锁定块的伴奏型（省略则保持各自 pattern.presetId） */
  patternPresetId?: string;
  /** 对未锁定块统一设置变体号（「换一个」时递增） */
  variant?: number;
  /** 是否同时生成低音（默认保持项目 bass.enabled） */
  includeBass?: boolean;
  /** 是否仅做排列（写持续和弦音）而不套用分解/柱式步进 */
  arrangementOnly?: boolean;
  /** 保护手动音符：锁定/手动块不改动 */
  seed?: number;
}

function toArrangeInputs(project: Project): { inputs: ArrangeBlockInput[]; fixed: Set<string> } {
  const fixed = new Set<string>();
  const sorted = [...project.blocks].sort((a, b) => a.startTick - b.startTick);
  const inputs = sorted.map((block): ArrangeBlockInput => {
    const isFixed = block.locked || block.voicing.mode === 'manual' || block.voicing.lockedNotes;
    if (isFixed) fixed.add(block.id);
    const fixedNotes = isFixed && block.notes.length > 0 ? uniqueVoicingPitches(block) : undefined;
    return {
      id: block.id,
      chord: block.chord,
      startTick: block.startTick,
      durationTicks: block.durationTicks,
      style: block.voicing.style,
      inversion: block.voicing.inversion,
      range: block.voicing.range,
      locked: isFixed,
      fixedNotes,
      melodyNotes: project.melody.enabled ? project.melody.notes : [],
      avoidMelody: project.chords.avoidMelody,
    };
  });
  return { inputs, fixed };
}

function uniqueVoicingPitches(block: ChordBlock): number[] {
  // 从已有音符中取起始时刻的声部音高（持续和弦或伴奏首音）作为锁定排列
  const pitches = block.notes.map((note) => note.pitch);
  return [...new Set(pitches)].sort((a, b) => a - b).slice(0, 5);
}

/** 重新排列未锁定块并把排列写入 notes（持续和弦音）；锁定/手动块保持原样。 */
export function arrangeProject(project: Project): Project {
  const { inputs, fixed } = toArrangeInputs(project);
  const arranged = arrangeBlocks(inputs, { key: project.key });
  const blocks = project.blocks.map((block) => {
    if (fixed.has(block.id)) return block;
    const pitches = arranged[block.id] ?? [];
    if (pitches.length === 0) return block;
    const notes = voicingNotes(pitches, block);
    return { ...block, notes };
  });
  return { ...project, blocks };
}

/** 一键伴奏填充：更新未锁定块的和弦音符与低音轨；不改写旋律轨。 */
export function fillAccompaniment(project: Project, options: FillOptions = {}): Project {
  const seed = options.seed ?? project.meta.seed;
  const { inputs, fixed } = toArrangeInputs(project);
  const arranged = arrangeBlocks(inputs, { key: project.key });
  const blocks = project.blocks.map((block) => {
    if (fixed.has(block.id)) return block;
    const pitches = arranged[block.id] ?? [];
    if (pitches.length === 0) return block;
    const pattern = {
      ...block.pattern,
      presetId: options.patternPresetId ?? block.pattern.presetId,
      variant: options.variant ?? block.pattern.variant,
    };
    const notes = options.arrangementOnly
      ? voicingNotes(pitches, block)
      : generatePatternNotes(pitches, { id: block.id, pattern, startTick: block.startTick, durationTicks: block.durationTicks }, seed, project.timeSignature);
    return { ...block, pattern, notes };
  });
  const withBlocks: Project = { ...project, blocks };
  const includeBass = options.includeBass ?? project.bass.enabled;
  if (!includeBass) return withBlocks;
  const bassNotes = generateBassNotes(withBlocks.blocks, withBlocks.bass.presetId, {
    seed,
    timeSignature: withBlocks.timeSignature,
    gate: withBlocks.bass.gate,
    humanizeMs: withBlocks.bass.humanizeMs,
    humanizeVel: withBlocks.bass.humanizeVel,
  });
  return { ...withBlocks, bass: { ...withBlocks.bass, enabled: true, notes: bassNotes } };
}

/** 按块逐个套用排列（用于单个和弦变化或重排单块）。 */
export function setBlockChord(project: Project, blockId: string, chord: ChordBlock['chord']): Project {
  return {
    ...project,
    blocks: project.blocks.map((block) => (block.id === blockId ? { ...block, chord, recognizedFrom: undefined } : block)),
  };
}

/** 新建槽位的默认时长：一小节。 */
export function slotDurationTicks(project: Project): number {
  return barTicks(project.timeSignature);
}
