/**
 * 项目单声部不变量与编辑辅助（设计稿 4.7.1）。
 * 所有编辑在写入前调用 normalizeSingleVoice 裁剪重叠，保证任意相邻两音 end ≤ next.start。
 */
import type { NoteEvent, Project } from './types';
import { sortNotes } from './defaults';
import { normalizeKeyBars } from './phrase';

/** 判断音符数组是否满足单声部不变量（已排序且无重叠）。 */
export function isValidSingleVoice(notes: readonly NoteEvent[]): boolean {
  for (let index = 0; index < notes.length; index += 1) {
    const current = notes[index];
    if (!current) continue;
    if (current.durationTicks <= 0) return false;
    const next = notes[index + 1];
    if (!next) continue;
    if (next.startTick < current.startTick) return false;
    if (current.startTick + current.durationTicks > next.startTick) return false;
  }
  return true;
}

/**
 * 规范化单声部音符：排序、裁剪与后音重叠的时值、丢弃零时长音符。
 * 结果满足 `startTick + durationTicks ≤ next.startTick`；不修改入参。
 */
export function normalizeSingleVoice(notes: readonly NoteEvent[]): NoteEvent[] {
  const sorted = sortNotes(notes);
  const result: NoteEvent[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const note = sorted[index];
    if (!note || note.durationTicks <= 0) continue;
    const next = sorted[index + 1];
    let duration = note.durationTicks;
    if (next) {
      const maxDuration = next.startTick - note.startTick;
      if (maxDuration <= 0) continue;
      duration = Math.min(duration, maxDuration);
    }
    result.push({ ...note, durationTicks: duration });
  }
  return result;
}

/** 在已有旋律中插入一个音符：先裁剪/切掉重叠区间或拒绝；返回规范化后的新数组。 */
export function insertMelodyNote(notes: readonly NoteEvent[], note: NoteEvent): NoteEvent[] {
  const normalized = normalizeSingleVoice(notes);
  const next = [...normalized, { ...note }];
  return normalizeSingleVoice(next);
}

/** 删除与给定音符 id 对应的旋律音。 */
export function removeMelodyNotes(notes: readonly NoteEvent[], ids: readonly string[]): NoteEvent[] {
  const set = new Set(ids);
  return notes.filter((note) => !set.has(note.id));
}

/** 标记某些旋律音为手动（移动/改写后调用）。 */
export function markManual(notes: readonly NoteEvent[], ids: readonly string[]): NoteEvent[] {
  const set = new Set(ids);
  return notes.map((note) => (set.has(note.id) ? { ...note, source: 'manual' as const } : note));
}

/** 校验 Project 结构最小集，返回错误列表（空 = 有效）。 */
export function validateProject(project: Project): string[] {
  const errors: string[] = [];
  if (project.schemaVersion !== 1) errors.push('schemaVersion 必须为 1');
  if (project.ppq !== 960) errors.push('ppq 必须为 960');
  if (!project.key || typeof project.key.tonicPc !== 'number') errors.push('缺少有效调性');
  if (!(project.tempo > 0 && project.tempo <= 300)) errors.push('BPM 超出范围（0–300）');
  if (!project.timeSignature || ![4, 8].includes(project.timeSignature.denominator)) {
    errors.push('拍号分母仅支持 4 或 8');
  }
  if (!(project.phraseBars >= 1)) errors.push('乐句长度必须 ≥ 1 小节');
  if (!Array.isArray(project.blocks)) errors.push('blocks 必须为数组');
  else {
    for (const block of project.blocks) {
      if (block.startTick < 0) errors.push(`和弦块 ${block.id} 起始 tick 为负`);
      if (block.durationTicks <= 0) errors.push(`和弦块 ${block.id} 时长为 0`);
      if (!block.chord || typeof block.chord.rootPc !== 'number') errors.push(`和弦块 ${block.id} 缺少和弦`);
    }
  }
  if (!project.melody || !isValidSingleVoice(project.melody.notes)) {
    errors.push('旋律轨违反单声部不变量');
  }
  return errors;
}

/** 丢弃未知字段并补齐缺省旋律轨（设计稿 4.8.3：V1 严格校验 + 丢弃未知字段）。 */
export function sanitizeProject(project: Project): Project {
  return {
    ...project,
    melody: {
      ...project.melody,
      enabled: project.melody.enabled ?? false,
      notes: normalizeSingleVoice(project.melody.notes ?? []),
      generator: project.melody.generator ?? null,
    },
    bass: { ...project.bass, notes: sortNotes(project.bass.notes ?? []) },
    blocks: [...project.blocks].sort((a, b) => a.startTick - b.startTick),
    // 旧版项目没有关键小节字段：统一补为空数组并裁剪越界值
    phraseKeyBars: normalizeKeyBars(project.phraseKeyBars, project.phraseBars),
  };
}
