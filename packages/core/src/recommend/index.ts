/**
 * @chordspec/core/recommend 公开入口（设计稿 4.5）。
 */
export {
  RECOMMEND_TABLE_VERSION,
  NEXT_WEIGHTS,
  PATH_WEIGHTS,
  OPENING_WEIGHTS,
  OPENING_DEFAULT_TARGET,
  ROOT_MOTION,
  OTHER_ROOT_MOTION,
  FUNCTION_TRANSITION,
  NOVELTY_RECENCY,
  CADENCE_BIAS,
  EXPLORATION_MIN,
  EXPLORATION_MAX,
  MELODY_WEIGHT_MAX,
  DEFAULT_NEXT_LIMIT,
  DEFAULT_BEAM_WIDTH,
  CANDIDATES_PER_SLOT,
  DEFAULT_PLAN_LIMIT,
  PATH_QUALITY_IDS,
  FOCUS_WEIGHTS,
  OPENING_FOCUS_WEIGHTS,
  focusMelodyWeight,
  type RecommendFocus,
  type NextFocusWeights,
  type OpeningFocusWeights,
} from './tables';
export {
  colorFit,
  rootMotion,
  functionTransition,
  harmonicFunction,
  openingPrior,
  cadenceBias,
  candidatePool,
  qualityComplexity,
  chordKey,
  type HarmonicFunction,
} from './helpers';
export {
  rankRootQualities,
  type RootQualityOption,
  type RankRootQualitiesInput,
} from './root-qualities';
export {
  CHORD_TEMPLATES,
  templateFamilyOfMode,
  templatesForMode,
  buildTemplateChords,
  templateChordSymbols,
  type ChordTemplateEvent,
  type ChordTemplateFamily,
  type ChordTemplateDef,
  type BuiltTemplateChord,
} from './chord-templates';
export {
  recommendOpeningChords,
  recommendNextChords,
  type Recommendation,
  type RecommendationMelodyFit,
  type OpeningOptions,
  type OpeningResult,
  type NextOptions,
  type NextResult,
} from './single';
export {
  searchPlans,
  slotsFromBlocks,
  uniformSlots,
  reharmonizeByCurve,
  harmonizeMelody,
  applyPlanChords,
  type SlotSpec,
  type PlanResult,
  type SearchOptions,
  type HarmonizeOptions,
} from './paths';
