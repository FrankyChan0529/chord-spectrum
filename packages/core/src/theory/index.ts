/**
 * @chordspec/core/theory 公开入口（设计稿 7.2 / 7.11.2）。
 * 音高、音程、调式与调号、和弦 DSL 与三档品质表、拼写与级数分析。
 */

export {
  PC_COUNT,
  LETTERS,
  LETTER_PC,
  pcOf,
  midiToFrequency,
  parseNoteName,
  noteNameToPc,
  pitchFromNoteName,
  accidentalToAscii,
  accidentalToPretty,
  withPrettyAccidentals,
  spellPcOnLetter,
  prettyNote,
  defaultSpellPc,
  pitchToNoteName,
  type Letter,
  type NoteName,
} from './pitch';

export { intervalName } from './interval';

export {
  TIER_ORDER,
  TIERS,
  MODE_INTERVALS,
  modeDisplayName,
  createKey,
  keyFifths,
  prefersFlats,
  scalePcs,
  harmonicMinorPcs,
  keyDisplayName,
  majorDegreeOfPc,
  tonicLetterIndex,
  letterAt,
  diatonicLetterForPc,
  type Tier,
  type Mode,
  type KeySig,
} from './key';

export {
  QUALITY_TABLE_VERSION,
  ALL_QUALITIES,
  qualityById,
  qualitiesForTier,
  qualitySemitonePcs,
  qualityHasMinorThird,
  qualityIsDiminished,
  qualityIsMajorTriad,
  qualityColorCounts,
  type ToneRole,
  type QualityFamily,
  type ToneDef,
  type QualityDef,
} from './chord-dsl';

export {
  spellOnLetter,
  spellDiatonicPc,
  spellPcInKey,
  letterOfRootName,
  toneLetter,
  spellChordTones,
  keySignatureAccidentals,
  spellScale,
  type SpelledTone,
} from './spelling';

export {
  createChord,
  chordPcs,
  chordPcSet,
  formatChordSymbol,
  formatChordAscii,
  transposeChord,
  chordsEqual,
  chordQuality,
  type ChordSymbol,
  type CreateChordOptions,
} from './chord';

export { analyzeChord, functionLabel, type ChordRelation, type KeyRelation } from './roman';
