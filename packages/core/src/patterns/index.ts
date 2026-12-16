/**
 * @chordspec/core/patterns 公开入口（设计稿 4.6）。
 */
export {
  PATTERNS_TABLE_VERSION,
  SUBDIVISION_TICKS,
  PATTERN_PRESETS,
  BASS_PRESETS,
  BASS_RANGE,
  BASS_CENTER,
  PATTERN_BASE_VELOCITY,
  type PatternPreset,
} from './tables';
export { generatePatternNotes, voicingNotes } from './generate';
export { generateBassNotes, bassRootPc, fifthPc, type BassGenerateOptions } from './bass';
export {
  arrangeProject,
  fillAccompaniment,
  setBlockChord,
  slotDurationTicks,
  type FillOptions,
} from './fill';
