/**
 * @chordspec/export 公开入口（设计稿 5.3、3.14）。
 */
export { writeMidi, gmProgram, collectChordMarkers, type MidiExportOptions } from './midi';
export { importMidiProject, parseChordText, type MidiImportOptions } from './midi-import';
export { encodeWav, parseWavHeader, limitPeak, normalizePeak, type WavEncodeOptions } from './wav';
export { buildMusicXml } from './musicxml';
export {
  resolveContentRange,
  buildShareSummary,
  demoFileName,
  buildShareZip,
  type ShareRange,
  type ShareSummaryOptions,
} from './share';
export { serializeProject, parseProjectJson, sanitizeFileName } from '@chordspec/core/project';
