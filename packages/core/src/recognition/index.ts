/**
 * @chordspec/core/recognition 公开入口（设计稿 4.2、7.11.2）。
 */

export { recognizeChord, candidateName } from './recognize';
export { buildRawCandidates, computeConfidence, attachConfidence, type CandidateSearchArgs } from './candidates';
export { evaluateTemplate, templateComplexity, type RawCandidate, type EvaluateArgs } from './score';
export {
  RECOGNITION_TABLE_VERSION,
  SCORE_WEIGHTS,
  BASS_FIT,
  ROOTLESS_ROOT_WEIGHT,
  ROOTLESS_PRIOR,
  CONFIDENCE_WEIGHTS,
  TONE_WEIGHTS,
  PREVIEW_CONFIDENCE_CAP,
  CONFIDENCE_HIGH_MIN,
  CONFIDENCE_AMBIGUOUS_MIN,
  NON_TERTIAN_COVERAGE_MIN,
  DEFAULT_MAX_CANDIDATES,
} from './tables';
export type {
  RecognitionCandidate,
  RecognitionResult,
  RecognitionStatus,
  ConfidenceLevel,
  RecognizeOptions,
} from './types';
