import {
  barTicks,
  chordBlockAt,
  createBlock,
  createId,
  defaultGeneratorConfig,
  defaultProject,
  insertMelodyNote,
  normalizeSingleVoice,
  parseProjectJson,
  phraseRangeAt,
  projectTotalTicks,
  sortNotes,
  type NoteEvent,
  type Project,
} from '@chordspec/core/project';
import { createChord, createKey, qualityById, type ChordSymbol } from '@chordspec/core/theory';
import { getColorPreset, presetToTarget } from '@chordspec/core/emotion';
import { buildTemplateChords, type ChordTemplateDef } from '@chordspec/core/recommend';
import { fillAccompaniment } from '@chordspec/core/patterns';
import { generateMelody } from '@chordspec/core/melody';

export const STORAGE_KEY = 'chordspec:project:v1';
export const MELODY_GRID = 480;

/** 和弦库根音下拉/根音钢琴使用的统一拼写顺序。 */
export const ROOT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** 把和弦根音映射到和弦库使用的规范拼写（如 C# → Db、Gb → F#）。 */
export function libraryRootForChord(chord: ChordSymbol): string {
  return ROOT_NAMES[chord.rootPc] ?? 'C';
}

/** 是否存在时间轴试听选择：起点大于 0 或设置了结束区间。 */
export function hasAuditionSelection(startTick: number, endTick: number | null): boolean {
  return startTick > 0 || endTick !== null;
}

/** 把 tick 描述为「第 N 小节 · 第 M 拍」，供时间轴与旋律卷帘共用同一套定位文案。 */
export function auditionPosition(tick: number, bar: number): string {
  const barIndex = Math.floor(tick / bar) + 1;
  const inBar = tick % bar;
  if (inBar < 1) return `第 ${barIndex} 小节`;
  const beat = inBar / 960 + 1;
  return `第 ${barIndex} 小节 · 第 ${Number.isInteger(beat) ? beat : beat.toFixed(1)} 拍`;
}

/** 试听/定位文案：与时间轴、旋律卷帘的共享选区保持一致。 */
export function auditionLabel(start: number, end: number | null, bar: number): string {
  if (end === null) return start > 0 ? `从 ${auditionPosition(start, bar)} 到结尾` : '试听整句';
  return `${auditionPosition(start, bar)} → ${auditionPosition(end, bar)}`;
}

/** 推荐槽位：跟随时间轴选中的小节/和弦块，并判断其前面是否已有和弦（即是否为首和弦）。 */
export function recommendSlotFor(project: Project, tick: number): { start: number; duration: number; hasPrev: boolean; isKeyBar: boolean } {
  const bar = barTicks(project.timeSignature);
  const block = chordBlockAt(project.blocks, tick) ?? project.blocks.find((item) => item.startTick === tick) ?? null;
  const start = block?.startTick ?? Math.floor(Math.max(0, tick) / bar) * bar;
  const duration = block?.durationTicks ?? bar;
  // 关键小节等价于首和弦：只把同一乐句内（乐句起点之后）的和弦算作前置上下文
  const phrase = phraseRangeAt(project, start);
  const hasPrev = project.blocks.some((item) => item.startTick >= phrase.startTick && item.startTick < start);
  return { start, duration, hasPrev, isKeyBar: phrase.startTick === start };
}

/** 88 键钢琴常见音域 A0–C8。 */
export const PIANO_RANGE: [number, number] = [21, 108];

/** 计算和弦排列音域上下移八度后的范围；超出常见钢琴音域返回 null。 */
export function octaveShiftedRange(range: [number, number], direction: -1 | 1): [number, number] | null {
  const shift = direction * 12;
  const next: [number, number] = [range[0] + shift, range[1] + shift];
  if (next[0] < PIANO_RANGE[0] || next[1] > PIANO_RANGE[1]) return null;
  return next;
}

export function persistProject(project: Project): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // 本地存储不可用时忽略（隐私模式等）
  }
}

export function loadStoredProject(): Project | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parseProjectJson(raw);
  } catch {
    return null;
  }
}

/** 首次打开/示例：C–Am–F–G 四小节，含伴奏、低音、目标曲线与生成旋律。 */
export function createStarterProject(): Project {
  const base = defaultProject({ name: '晚风前奏', phraseBars: 4 });
  base.tempo = 96;
  base.tier = 'extended';
  base.blocks = [
    createBlock({ startTick: 0, durationTicks: 3840, chord: createChord('C', 'maj7') }),
    createBlock({ startTick: 3840, durationTicks: 3840, chord: createChord('A', 'm7') }),
    createBlock({ startTick: 7680, durationTicks: 3840, chord: createChord('F', 'maj7') }),
    createBlock({ startTick: 11520, durationTicks: 3840, chord: createChord('G', '7') }),
  ];
  base.bass.enabled = true;
  let project = fillAccompaniment(base, { patternPresetId: 'block_half', includeBass: true });
  const preset = getColorPreset('peak_release');
  const total = project.phraseBars * barTicks(project.timeSignature);
  if (preset) {
    project = { ...project, emotion: { target: presetToTarget(preset, 0, total), userEdited: true } };
  }
  const config = { ...defaultGeneratorConfig(), variantSeed: 1 };
  const track = generateMelody(project, { startTick: 0, endTick: total }, config);
  project = { ...project, melody: { ...project.melody, enabled: true, notes: track.notes, generator: track.generator } };
  return project;
}

export function projectScopeTicks(project: Project): number {
  return Math.max(project.phraseBars * barTicks(project.timeSignature), projectTotalTicks(project));
}

/** 编曲视图统一长度：时间轴与旋律卷帘共用，保证同一 tick 在两处落在同一小节。 */
export function viewTotalTicks(project: Project): number {
  return Math.max(projectScopeTicks(project), trackEndTick(project), barTicks(project.timeSignature));
}

export function blockAt(project: Project, tick: number): ReturnType<typeof chordBlockAt> {
  return chordBlockAt(project.blocks, tick);
}

export function firstEmptyBar(project: Project): number {
  const bar = barTicks(project.timeSignature);
  for (let index = 0; index < project.phraseBars; index += 1) {
    const tick = index * bar;
    if (!chordBlockAt(project.blocks, tick) && !project.blocks.some((block) => block.startTick === tick)) return tick;
  }
  return project.blocks.reduce((max, block) => Math.max(max, block.startTick + block.durationTicks), 0);
}

/** 双击快速添加的目标槽位：显式选中小节时用选中小节，否则用首个空小节。 */
export function resolveQuickAddTick(project: Project, slotPinned: boolean, activeSlotStart: number): number {
  return slotPinned ? activeSlotStart : firstEmptyBar(project);
}

export interface SlotApplyResult {
  project: Project;
  blockId: string;
}

/** 在指定槽位写入/替换和弦并自动排列（保留占位音符；不改旋律）。inversion 省略时沿用原块设置。 */
export function applyChordAtTick(
  project: Project,
  startTick: number,
  durationTicks: number,
  chord: ChordSymbol,
  existingId?: string,
  inversion?: number | 'auto',
): SlotApplyResult {
  const existing = existingId ? project.blocks.find((block) => block.id === existingId) : project.blocks.find((block) => block.startTick === startTick);
  let blocks;
  let blockId: string;
  if (existing) {
    blockId = existing.id;
    blocks = project.blocks.map((block) =>
      block.id === existing.id
        ? {
            ...block,
            chord,
            recognizedFrom: undefined,
            voicing: inversion === undefined ? block.voicing : { ...block.voicing, inversion },
          }
        : block,
    );
  } else {
    const block = createBlock({ startTick, durationTicks, chord });
    if (inversion !== undefined) block.voicing = { ...block.voicing, inversion };
    blockId = block.id;
    blocks = [...project.blocks, block].sort((a, b) => a.startTick - b.startTick);
  }
  // 写入和弦后自动生成伴奏（与低音轨开关同步），无需再手动点击「一键填充伴奏」
  const next = fillAccompaniment({ ...project, blocks }, { includeBass: project.bass.enabled });
  return { project: next, blockId };
}

/** 从识别候选的斜线/转位低音推导 voicing 转位序号；低音为根音或非和弦音时返回 'auto'。 */
export function inversionFromChord(chord: ChordSymbol): number | 'auto' {
  if (chord.bassPc === undefined || chord.bassPc === null || chord.bassPc === chord.rootPc) return 'auto';
  const ordered = [...qualityById(chord.quality).tones].sort((a, b) => a.semitones - b.semitones);
  const index = ordered.findIndex((tone) => (chord.rootPc + tone.semitones) % 12 === chord.bassPc);
  return index > 0 ? index : 'auto';
}

/** 套用和弦进行模板：替换全部和弦块（不改旋律），按模板长度扩展乐句，并重新排列/填充伴奏与低音。 */
export function applyChordTemplate(project: Project, template: ChordTemplateDef): Project {
  const built = buildTemplateChords(template, project.key);
  const bar = barTicks(project.timeSignature);
  let cursor = 0;
  const blocks = built.map((entry) => {
    const durationTicks = entry.durationBars * bar;
    const block = createBlock({ startTick: cursor, durationTicks, chord: entry.chord });
    cursor += durationTicks;
    return block;
  });
  const templateBars = Math.max(1, built.reduce((sum, entry) => sum + entry.durationBars, 0));
  const next: Project = {
    ...project,
    phraseBars: Math.min(32, Math.max(project.phraseBars, templateBars)),
    blocks,
  };
  return fillAccompaniment(next, { includeBass: next.bass.enabled });
}

/** 删除和弦块。 */
export function removeBlock(project: Project, id: string): Project {
  return { ...project, blocks: project.blocks.filter((block) => block.id !== id) };
}

export function patchBlock(project: Project, id: string, patch: Partial<Project['blocks'][number]>): Project {
  return { ...project, blocks: project.blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)) };
}

/** 在旋律卷帘中切换一个 1/8 网格音符（存在则删除，否则插入并保持单声部）。 */
export function toggleMelodyCell(project: Project, pitch: number, tick: number): Project {
  const quantized = Math.max(0, Math.round(tick / MELODY_GRID) * MELODY_GRID);
  const existing = project.melody.notes.find((note) => note.pitch === pitch && Math.abs(note.startTick - quantized) < MELODY_GRID / 2);
  let notes: NoteEvent[];
  if (existing) {
    notes = project.melody.notes.filter((note) => note.id !== existing.id);
  } else {
    const note: NoteEvent = { id: createId('mel'), pitch, startTick: quantized, durationTicks: MELODY_GRID, velocity: 90, source: 'manual' };
    notes = insertMelodyNote(project.melody.notes, note);
  }
  return { ...project, melody: { ...project.melody, notes: normalizeSingleVoice(notes) } };
}

/** 判断某个 1/8 网格时值区间是否已被旋律音占用（用于拖动写旋律时跳过已有内容）。 */
export function melodyCellOccupied(notes: readonly NoteEvent[], tick: number): boolean {
  const quantized = Math.max(0, Math.round(tick / MELODY_GRID) * MELODY_GRID);
  return notes.some((note) => note.startTick < quantized + MELODY_GRID && note.startTick + note.durationTicks > quantized);
}

/** 拖动写旋律：批量写入 1/8 手动音符（跳过已被占用的网格，只提交一次撤销快照）。 */
export function paintMelodyCells(project: Project, cells: readonly { pitch: number; tick: number }[]): Project {
  const notes = [...project.melody.notes];
  for (const cell of cells) {
    const quantized = Math.max(0, Math.round(cell.tick / MELODY_GRID) * MELODY_GRID);
    if (melodyCellOccupied(notes, quantized)) continue;
    notes.push({
      id: createId('mel'),
      pitch: Math.max(0, Math.min(127, Math.round(cell.pitch))),
      startTick: quantized,
      durationTicks: MELODY_GRID,
      velocity: 90,
      source: 'manual',
    });
  }
  return { ...project, melody: { ...project.melody, notes: normalizeSingleVoice(notes) } };
}

/** 调整单个旋律音的时值：按 1/8 网格量化，最小 1/8，最大到下一个音符起点；编辑后标记为手动锚点。 */
export function resizeMelodyNote(project: Project, noteId: string, durationTicks: number): Project {
  const note = project.melody.notes.find((item) => item.id === noteId);
  if (!note) return project;
  const quantized = Math.max(MELODY_GRID, Math.round(durationTicks / MELODY_GRID) * MELODY_GRID);
  const ordered = sortNotes(project.melody.notes);
  const index = ordered.findIndex((item) => item.id === noteId);
  const next = index >= 0 ? ordered[index + 1] : undefined;
  const maxDuration = next ? Math.max(MELODY_GRID, next.startTick - note.startTick) : quantized;
  const finalDuration = Math.min(quantized, maxDuration);
  const notes = project.melody.notes.map((item) =>
    item.id === noteId ? { ...item, durationTicks: finalDuration, source: 'manual' as const } : item,
  );
  return { ...project, melody: { ...project.melody, notes: normalizeSingleVoice(notes) } };
}

/** 清空生成的旋律音，保留手动音符。 */
export function clearGeneratedNotes(project: Project): Project {
  return {
    ...project,
    melody: { ...project.melody, notes: sortNotes(project.melody.notes.filter((note) => note.source !== 'generated')) },
  };
}

export function applyTargetPreset(project: Project, presetId: string): Project {
  const preset = getColorPreset(presetId);
  if (!preset) return project;
  const end = projectScopeTicks(project);
  const target = presetToTarget(preset, 0, end);
  return {
    ...project,
    emotion: { target, userEdited: true },
  };
}

export function createBlankProject(): Project {
  return defaultProject({ name: '未命名乐句', phraseBars: 8 });
}

export function keyFromSelection(tonicName: string, mode: Parameters<typeof createKey>[1]): ReturnType<typeof createKey> {
  try {
    return createKey(tonicName, mode);
  } catch {
    return createKey('C', 'major');
  }
}

export type MixTrackRole = 'chords' | 'melody' | 'bass';

export interface TrackMixPatch {
  instrumentId?: string;
  gainDb?: number;
  muted?: boolean;
}

/** 更新指定音轨的音色/音量/静音设置（不修改其他轨与音符）。 */
export function patchTrackMix(project: Project, role: MixTrackRole, patch: TrackMixPatch): Project {
  const normalized: TrackMixPatch = { ...patch };
  if (normalized.gainDb !== undefined) normalized.gainDb = Math.min(6, Math.max(-24, Math.round(normalized.gainDb)));
  if (role === 'chords') return { ...project, chords: { ...project.chords, ...normalized } };
  if (role === 'melody') return { ...project, melody: { ...project.melody, ...normalized } };
  return { ...project, bass: { ...project.bass, ...normalized } };
}

export function trackEndTick(project: Project): number {
  return Math.max(project.phraseBars * barTicks(project.timeSignature), projectTotalTicks(project));
}

/**
 * 生成「仅旋律」试听用的项目视图（不修改原项目）：
 * 静音和弦与低音轨（可选保留和弦轻衬底），并强制旋律轨启用且不静音。
 */
export function melodySoloPreviewProject(project: Project, withChords = false): Project {
  return {
    ...project,
    chords: { ...project.chords, muted: !withChords },
    bass: { ...project.bass, muted: true },
    melody: { ...project.melody, enabled: true, muted: false },
  };
}
