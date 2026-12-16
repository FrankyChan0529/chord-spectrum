/**
 * @chordspec/core/melody 公开入口（设计稿 4.7）。
 */
export {
  MELODY_TABLE_VERSION,
  MELODY_WEIGHTS,
  ROLE_Q,
  ROLE_LABELS,
  FIT_LEVELS,
  GENERATOR_WEIGHTS,
  MELODY_PRESETS,
  STATIC_COLOR_SETS,
  TENSION_COLOR_PCS,
  fitLevelOf,
  type FitLevel,
  type MelodyPresetDef,
  type ColorSets,
} from './tables';
export {
  colorSetsOf,
  staticRoleOf,
  metricalWeight,
  isStrongPosition,
  isWeakPosition,
  melodyNoteWeight,
  classifyFragment,
  evaluateMelodyFit,
  melodyFitForCandidate,
  type MelodyRole,
  type MelodyNoteResult,
  type MelodyFitResult,
  type CandidateFit,
  type TickRange,
  type FitSlot,
} from './fit';
export { generateMelody, rand01 } from './generate';
export { detectMotifs, type MotifGroup } from './motif';
