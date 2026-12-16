/**
 * @chordspec/core/voicing 公开入口（设计稿 4.3）。
 */
export { VOICING_TABLE_VERSION, VOICING_COST, DEFAULT_VOICING_RANGE } from './tables';
export {
  voicingCandidates,
  bestVoicing,
  chordComplexity,
  average,
  type VoicingOptions,
} from './candidates';
export {
  arrangeBlocks,
  bestArrangementForBlock,
  transitionCost,
  singleBlockCost,
  type ArrangeBlockInput,
  type ArrangeOptions,
} from './arrange';
