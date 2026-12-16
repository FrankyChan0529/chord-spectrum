/**
 * @chordspec/core/emotion 公开入口（设计稿 2.5、3.8、4.4）。
 */
export {
  EMOTION_TABLE_VERSION,
  EMOTION_FORMULA,
  FIT_PARAMS,
  QUADRANT_THRESHOLDS,
  Q_V,
  DISSONANCE_D,
  DIATONIC_U,
  INSTRUMENT_COLOR_BIAS,
  V_LABELS,
  T_LABELS,
  TONIC_MODE_LABELS,
} from './tables';
export {
  inherentEmotion,
  dissonanceOf,
  valenceOffsetOf,
  scoreChord,
  quadrantLabel,
  labelForV,
  labelForT,
  uncertaintyForChord,
  type InherentBreakdown,
  type EmotionContext,
  type EmotionScore,
} from './score';
export {
  monotoneInterpolate,
  decayForU,
  buildRealizedPoints,
  buildRealizedCurves,
  resolveTargetCurves,
  sampleProjectCurves,
  computeFitFromSamples,
  emotionAt,
  presetToTarget,
  defaultEmotionScope,
  type CurvePoint,
  type SampledCurves,
} from './curves';
export { COLOR_TRAJECTORY_PRESETS, COLOR_PRESET_FAMILY_NAMES, getColorPreset } from './presets';
