import type {
  ChordBlock,
  KeySig,
  MelodyGeneratorConfig,
  Project,
  Tier,
  TimeSignature,
} from '@chordspec/core/project';
import type { ChordSymbol } from '@chordspec/core/theory';
import type { RecognitionCandidate, RecognitionResult } from '@chordspec/core/recognition';
import type { ChordTemplateDef, PlanResult, Recommendation } from '@chordspec/core/recommend';

export type RecMode = 'none' | 'opening' | 'next' | 'reharmonize' | 'melodyChords';
export type PlayScope = 'full' | 'melody' | 'melody_chords' | null;

export interface ToastMessage {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'error';
}

/** 在检视器中临时分析的左栏和弦选项（不写入项目，用于与当前小节和弦对比）。 */
export interface InspectedChord {
  chord: ChordSymbol;
  label: string;
  source: 'recognition' | 'reference' | 'library' | 'recommendation';
}

export interface AppState {
  project: Project;
  past: Project[];
  future: Project[];
  selectedBlockId: string | null;
  activeSlotStart: number;
  /** 用户是否显式选中小节/和弦块（用于双击快速添加时区分「选中小节」与「首个空小节」） */
  slotPinned: boolean;
  inspectedChord: InspectedChord | null;
  /** 和弦库当前根音；点击已有和弦的小节时会同步为该和弦根音。 */
  libraryRoot: string;
  /** 和弦库当前品质；双击时间轴和弦块时会同步为该块的品质。 */
  libraryQuality: string;
  /** 时间轴试听选择：起点 tick；结束为 null 表示播放到乐句结尾。 */
  auditionStartTick: number;
  auditionEndTick: number | null;
  selectedPitches: number[];
  recognition: RecognitionResult | null;
  recMode: RecMode;
  recommendations: Recommendation[];
  plans: PlanResult[];
  recommendStale: boolean;
  recommendFocus: 'balanced' | 'curve' | 'melody' | 'connection' | 'novelty';
  /** 续接推荐的上下文算法：只看前面，或前后都看（利用后续既有和弦）。 */
  recommendContext: 'prevOnly' | 'bothSides';
  /** 由当前槽位自动推导：前面没有和弦=首和弦，否则=续接。 */
  recommendAutoMode: 'opening' | 'next';
  recommendSlotStart: number;
  recommendSlotDuration: number;
  toast: ToastMessage | null;
  playing: boolean;
  playScope: PlayScope;
  playheadTick: number;
  curveEditMode: boolean;
  fillPatternId: string;
  fillVariant: number;
  lastAppliedPlanSnapshot: Project | null;

  commit: (updater: (project: Project) => Project) => void;
  undo: () => void;
  redo: () => void;
  newBlankProject: () => void;
  loadStarterProject: () => void;
  importProjectText: (text: string) => string | null;
  importProjectObject: (project: Project, message?: string) => void;
  setName: (name: string) => void;
  setKey: (tonicName: string, mode: KeySig['mode']) => void;
  setTempo: (tempo: number) => void;
  setTimeSignature: (sig: TimeSignature) => void;
  setTier: (tier: Tier) => void;
  setPhraseBars: (bars: number) => void;
  addPhraseBars: (count?: number) => void;
  setActiveSlot: (tick: number) => void;
  selectBlock: (id: string | null) => void;
  inspectChord: (chord: ChordSymbol, label: string, source: InspectedChord['source']) => void;
  clearInspectedChord: () => void;
  setLibraryRoot: (root: string) => void;
  setLibraryQuality: (quality: string) => void;
  setAuditionRange: (startTick: number, endTick: number | null) => void;
  clearAuditionSelection: () => void;
  playRange: (startTick: number, endTick: number) => void;
  playSelection: () => void;
  /** 从头（第 1 小节）试听到指定 tick，并同步可见的试听选区。 */
  playFromStartTo: (endTick: number) => void;

  togglePitch: (pitch: number) => void;
  clearPitches: () => void;
  adoptCandidate: (candidate: RecognitionCandidate) => void;

  addChordToActiveSlot: (chord: ChordSymbol, inversion?: number | 'auto') => void;
  addChordToQuickSlot: (chord: ChordSymbol, inversion?: number | 'auto') => void;
  applyChordTemplate: (template: ChordTemplateDef) => void;
  applyChordAtSlot: (startTick: number, durationTicks: number, chord: ChordSymbol, blockId?: string) => string | null;
  deleteBlock: (id: string) => void;
  toggleLock: (id: string) => void;
  updateVoicing: (id: string, patch: Partial<ChordBlock['voicing']>) => void;
  shiftBlockOctave: (id: string, direction: -1 | 1) => void;
  arrangeAll: () => void;
  runFill: (options?: { presetId?: string; withBass?: boolean; variant?: number }) => void;
  toggleBass: () => void;
  setBassPreset: (presetId: string) => void;
  toggleAvoidMelody: () => void;
  setFillPattern: (presetId: string) => void;
  setTrackInstrument: (role: 'chords' | 'melody' | 'bass', instrumentId: string) => void;
  setTrackGain: (role: 'chords' | 'melody' | 'bass', gainDb: number) => void;
  toggleTrackMuted: (role: 'chords' | 'melody' | 'bass') => void;

  applyCurvePreset: (presetId: string) => void;
  setTargetCurves: (valence: { tick: number; value: number }[], tension: { tick: number; value: number }[]) => void;
  syncTargetToRealized: () => void;
  toggleCurveEditMode: () => void;

  runOpeningRecommendations: () => void;
  runNextRecommendations: (silent?: boolean) => void;
  /** 按当前选中小节自动选择首和弦/续接算法并给出推荐；silent 时不弹警告提示。 */
  runSlotRecommendations: (options?: { silent?: boolean }) => void;
  /** 把当前选中小节设为/取消关键小节（与首和弦等价，参与乐句切分）。 */
  toggleKeyBar: () => void;
  setRecommendFocus: (focus: 'balanced' | 'curve' | 'melody' | 'connection' | 'novelty') => void;
  setRecommendContext: (mode: 'prevOnly' | 'bothSides') => void;
  applyRecommendation: (rec: Recommendation) => void;
  runReharmonize: () => void;
  runMelodyChords: () => void;
  applyPlan: (plan: PlanResult) => void;
  revertLastPlan: () => void;

  toggleMelodyEnabled: () => void;
  toggleMelodyCell: (pitch: number, tick: number) => void;
  paintMelodyCells: (cells: { pitch: number; tick: number }[]) => void;
  resizeMelodyNote: (id: string, durationTicks: number) => void;
  deleteMelodyNote: (id: string) => void;
  clearGeneratedMelody: () => void;
  generateMelodyAction: (patch?: Partial<MelodyGeneratorConfig>) => void;
  generateAnotherMelody: () => void;
  setGeneratorConfig: (patch: Partial<MelodyGeneratorConfig>) => void;

  play: () => void;
  playMelodyOnly: (withChords?: boolean) => void;
  stop: () => void;
  previewChord: (pitches: number[]) => void;
  previewSingle: (pitch: number) => void;
  syncPlayhead: () => void;

  showToast: (text: string, kind?: ToastMessage['kind']) => void;
  clearToast: () => void;
}

export type { ChordSymbol };
