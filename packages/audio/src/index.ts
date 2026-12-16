/**
 * @chordspec/audio 公开入口（设计稿 5.1、5.2、7.9）。
 */
export {
  INSTRUMENT_PROFILES,
  DEFAULT_CHORD_INSTRUMENT,
  DEFAULT_MELODY_INSTRUMENT,
  DEFAULT_BASS_INSTRUMENT,
  instrumentProfile,
  effectiveInstrument,
  type InstrumentProfile,
} from './instruments';
export {
  renderOffline,
  peakOf,
  limitChannels,
  type TrackRole,
  type OfflineRenderOptions,
  type RenderedPcm,
} from './synth';
export { WebAudioEngine, collectPlayableNotes, type TickRange, type PreviewChordOptions } from './engine';
