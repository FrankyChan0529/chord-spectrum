/**
 * 项目数据模型（设计稿 4.8.1）。与设计稿字段对齐；派生数据（情绪曲线、贴合度等）不入库。
 */
import type { ChordSymbol, KeySig, Mode, Tier } from '../theory';

export const PPQ = 960;
export const BEAT_TICKS = PPQ;
export const SCHEMA_VERSION = 1;
export const APP_VERSION = '1.0.0';

export type NoteSource = 'generated' | 'manual';

export interface NoteEvent {
  id: string;
  /** MIDI 0–127 */
  pitch: number;
  /** PPQ 960 刻度 */
  startTick: number;
  durationTicks: number;
  /** 1–127 */
  velocity: number;
  source: NoteSource;
}

export type VoicingStyle = 'smooth' | 'close' | 'open' | 'rootless';

export interface VoicingConfig {
  mode: 'auto' | 'manual';
  style: VoicingStyle;
  inversion: number | 'auto';
  range: [number, number];
  lockedNotes: boolean;
}

export interface PatternConfig {
  presetId: string;
  variant: number;
  subdivision: '1/4' | '1/8' | '1/8t' | '1/16';
  accent: 'even' | 'strong-weak' | 'syncopated';
  /** 0.4..1 */
  gate: number;
  /** 0.5..0.66（0.5 为平直） */
  swing: number;
  /** 0..20 ms */
  humanizeMs: number;
  /** 0..25 */
  humanizeVel: number;
  octaveShift: -1 | 0 | 1;
}

export interface ChordBlock {
  id: string;
  startTick: number;
  durationTicks: number;
  locked: boolean;
  chord: ChordSymbol;
  voicing: VoicingConfig;
  pattern: PatternConfig;
  notes: NoteEvent[];
  recognizedFrom?: { midiNotes: number[]; confidence: number };
}

export interface EmotionCurve {
  points: { tick: number; value: number }[];
}

export type CurvePresetFamily = 'bright' | 'arc' | 'lightdark' | 'ambient';
export type EndingMode = 'closed' | 'open' | 'any';

export interface ColorTrajectoryPreset {
  id: string;
  name: string;
  family: CurvePresetFamily;
  version: number;
  v: { pos: number; value: number }[];
  t: { pos: number; value: number }[];
  defaultEnding: 'closed' | 'open' | 'curve';
  melodyBias?: Record<string, number>;
}

export type MelodyPresetId = 'lyrical' | 'groove' | 'bright_leaps' | 'cinematic' | 'jazz';

export interface MelodyGeneratorConfig {
  presetId: MelodyPresetId;
  range: [number, number];
  /** 0.4..2.0 音符/拍 */
  density: number;
  followCurve: boolean;
  curvePresetId: string | null;
  motifBars: 1 | 2;
  /** 0..1 */
  motifRepeat: number;
  /** 0..1 */
  novelty: number;
  ending: 'closed' | 'open' | 'curve';
  keepManual: boolean;
  variantSeed: number;
}

export interface MelodyTrack {
  enabled: boolean;
  instrumentId: string;
  gainDb: number;
  pan: number;
  muted: boolean;
  /** 单声部：按 startTick 升序，任意两音不重叠 */
  notes: NoteEvent[];
  generator: MelodyGeneratorConfig | null;
}

export interface BassTrack {
  enabled: boolean;
  instrumentId: string;
  presetId: string;
  gainDb: number;
  pan: number;
  muted: boolean;
  gate: number;
  swing: number;
  humanizeMs: number;
  humanizeVel: number;
  notes: NoteEvent[];
}

export interface TimeSignature {
  numerator: number;
  denominator: 4 | 8;
}

export interface Project {
  schemaVersion: number;
  appVersion?: string;
  meta: { id: string; name: string; createdAt: string; updatedAt: string; seed: number };
  ppq: typeof PPQ;
  key: KeySig;
  keyChanges: { startTick: number; key: KeySig }[];
  tempo: number;
  timeSignature: TimeSignature;
  phraseBars: number;
  /** 关键小节（0 基小节序号，升序去重）：与首和弦等价，作为乐句切分基点，前置和弦不并入该乐句。 */
  phraseKeyBars: number[];
  tier: Tier;
  chords: {
    instrumentId: string;
    gainDb: number;
    pan: number;
    muted: boolean;
    avoidMelody: boolean;
  };
  melody: MelodyTrack;
  bass: BassTrack;
  blocks: ChordBlock[];
  emotion: {
    target: {
      valence: EmotionCurve;
      tension: EmotionCurve;
      presetId: string | null;
    };
    userEdited: boolean;
  };
  recommend: {
    exploration: number;
    ending: EndingMode;
    melodyWeight: number;
  };
  exportDefaults: {
    midiPpq: 480 | 960;
    sampleRate: 44100 | 48000;
    bitDepth: 16 | 24;
    tailBars: 0 | 1 | 2;
    normalizeLufs: boolean;
  };
  // 保留未知字段以便未来扩展；V1 校验时丢弃未知字段（设计稿 4.8.3）
}

export type { ChordSymbol, KeySig, Mode, Tier };
