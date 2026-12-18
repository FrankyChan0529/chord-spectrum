/**
 * 项目默认值、时间辅助与默认配置（设计稿 4.1、4.8）。
 */
import { PPQ, SCHEMA_VERSION, type ChordBlock, type MelodyGeneratorConfig, type NoteEvent, type PatternConfig, type Project, type TimeSignature, type VoicingConfig } from './types';
import { createChord, createKey, type ChordSymbol, type KeySig, type Tier } from '../theory';

export function barTicks(sig: TimeSignature): number {
  return sig.numerator * ((4 * PPQ) / sig.denominator);
}

/** 小节起点 tick（0 基）。 */
export function barStartTick(barIndex: number, sig: TimeSignature): number {
  return barIndex * barTicks(sig);
}

/** 把 tick 吸附到最近的网格；网格为 0 时原样返回。 */
export function snapTick(tick: number, gridTicks: number): number {
  if (gridTicks <= 0) return Math.round(tick);
  return Math.round(tick / gridTicks) * gridTicks;
}

/** 拍号下「第几拍」的 tick 位置：以四分音符计；6/8 以八分音符分组显示（设计稿 4.1）。 */
export function beatTicks(): number {
  return PPQ;
}

export function defaultVoicing(): VoicingConfig {
  return {
    mode: 'auto',
    style: 'smooth',
    inversion: 'auto',
    range: [48, 84],
    lockedNotes: false,
  };
}

export function defaultPattern(): PatternConfig {
  return {
    presetId: 'arp_up_down',
    variant: 0,
    subdivision: '1/8',
    accent: 'even',
    gate: 0.9,
    swing: 0.5,
    humanizeMs: 4,
    humanizeVel: 6,
    octaveShift: 0,
  };
}

export function defaultGeneratorConfig(): MelodyGeneratorConfig {
  return {
    presetId: 'lyrical',
    range: [60, 84],
    density: 0.75,
    followCurve: true,
    curvePresetId: null,
    motifBars: 2,
    motifRepeat: 0.6,
    novelty: 0.4,
    ending: 'closed',
    keepManual: true,
    variantSeed: 0,
  };
}

/** 简单唯一 id（浏览器/Node 均可）；仅为 UI 与项目标识，不参与算法确定性。 */
export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36);
  return `${prefix}_${time}${rand}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function defaultProject(options: { name?: string; key?: KeySig; tier?: Tier; phraseBars?: number } = {}): Project {
  const key = options.key ?? createKey('C', 'major');
  const timestamp = nowIso();
  return {
    schemaVersion: SCHEMA_VERSION,
    appVersion: '1.0.0',
    meta: {
      id: createId('prj'),
      name: options.name ?? '未命名乐句',
      createdAt: timestamp,
      updatedAt: timestamp,
      seed: 184273,
    },
    ppq: PPQ,
    key,
    keyChanges: [],
    tempo: 96,
    timeSignature: { numerator: 4, denominator: 4 },
    phraseBars: options.phraseBars ?? 8,
    phraseKeyBars: [],
    tier: options.tier ?? 'extended',
    chords: {
      instrumentId: 'acoustic_grand_lite',
      gainDb: -3,
      pan: 0,
      muted: false,
      avoidMelody: true,
    },
    melody: {
      enabled: true,
      instrumentId: 'electric_piano',
      gainDb: -2,
      pan: 0,
      muted: false,
      notes: [],
      generator: null,
    },
    bass: {
      enabled: false,
      instrumentId: 'finger_bass',
      presetId: 'bass_root_fifth',
      gainDb: -6,
      pan: 0,
      muted: false,
      gate: 0.95,
      swing: 0.5,
      humanizeMs: 4,
      humanizeVel: 6,
      notes: [],
    },
    blocks: [],
    emotion: {
      target: { valence: { points: [] }, tension: { points: [] }, presetId: null },
      userEdited: false,
    },
    recommend: {
      exploration: 0.35,
      ending: 'closed',
      melodyWeight: 0.25,
    },
    exportDefaults: {
      midiPpq: 960,
      sampleRate: 48000,
      bitDepth: 24,
      tailBars: 2,
      normalizeLufs: false,
    },
  };
}

export interface NewBlockOptions {
  startTick: number;
  durationTicks: number;
  chord: ChordSymbol;
  id?: string;
}

export function createBlock(options: NewBlockOptions): ChordBlock {
  return {
    id: options.id ?? createId('blk'),
    startTick: options.startTick,
    durationTicks: options.durationTicks,
    locked: false,
    chord: options.chord,
    voicing: defaultVoicing(),
    pattern: defaultPattern(),
    notes: [],
  };
}

/** 项目总时长：乐句长度、最后和弦块/旋律/低音结束的最大值。 */
export function projectTotalTicks(project: Project): number {
  const phraseTicks = project.phraseBars * barTicks(project.timeSignature);
  const blockEnd = project.blocks.reduce((max, block) => Math.max(max, block.startTick + block.durationTicks), 0);
  const melodyEnd = project.melody.notes.reduce((max, note) => Math.max(max, note.startTick + note.durationTicks), 0);
  const bassEnd = project.bass.notes.reduce((max, note) => Math.max(max, note.startTick + note.durationTicks), 0);
  return Math.max(phraseTicks, blockEnd, melodyEnd, bassEnd);
}

/** 找到 tick 处生效的和弦块（区间左闭右开）；无则返回 null。 */
export function chordBlockAt(blocks: readonly ChordBlock[], tick: number): ChordBlock | null {
  for (const block of blocks) {
    if (tick >= block.startTick && tick < block.startTick + block.durationTicks) return block;
  }
  return null;
}

/** 把音符列表按开始时间排序并返回新数组（不修改原数组）。 */
export function sortNotes<T extends NoteEvent>(notes: readonly T[]): T[] {
  return [...notes].sort((a, b) => (a.startTick === b.startTick ? a.pitch - b.pitch : a.startTick - b.startTick));
}

/** 简单的确定性整数伪随机（用于默认创建并不参与生成算法）。 */
export function nextSeed(seed: number): number {
  return (seed * 1664525 + 1013904223) >>> 0;
}

/** 默认新项目模板中的旋律预设（仅用于 UI 初始值）。 */
export function defaultChordSymbol(rootName = 'C', quality = 'maj'): ChordSymbol {
  return createChord(rootName, quality);
}

/** tick → 秒（BPM 以四分音符计）。 */
export function tickToSeconds(tick: number, tempo: number, ppq: number = PPQ): number {
  return tick / ppq * (60 / tempo);
}

/** 秒 → tick。 */
export function secondsToTick(seconds: number, tempo: number, ppq: number = PPQ): number {
  return Math.round(seconds * (tempo / 60) * ppq);
}
