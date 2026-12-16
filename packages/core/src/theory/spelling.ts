/**
 * 拼写引擎（设计稿 4.1）：调内和弦按调号拼写，调外和弦按调号升降倾向与功能选择升/降；
 * 和弦音按三度叠置的字母步数推导（三音 +2 字母、五音 +4、七音 +6、九音 +1 字母再加八度）。
 */
import { accidentalToAscii, LETTER_PC, pcOf, spellPcOnLetter, type Letter } from './pitch';
import { diatonicLetterForPc, keyFifths, letterAt, prefersFlats, scalePcs, tonicLetterIndex, type KeySig } from './key';
import type { QualityDef, ToneDef } from './chord-dsl';

const LETTER_INDEX: Readonly<Record<Letter, number>> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

/** 在指定字母上拼出音级（ASCII），变音数限制在习惯范围。 */
export function spellOnLetter(pc: number, letter: Letter): string {
  return spellPcOnLetter(pc, letter);
}

/** 调内音直接按调式音阶的字母拼写；非调内音返回 null。 */
export function spellDiatonicPc(pc: number, key: KeySig): string | null {
  const letter = diatonicLetterForPc(pcOf(pc), key);
  if (letter === null) return null;
  return spellPcOnLetter(pcOf(pc), letter);
}

const FLAT_TABLE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const SHARP_TABLE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** C 大调（调号中性）时，调外音的常见功能拼写：借用音用降号，升四级用升号。 */
const NEUTRAL_CHROMATIC: Readonly<Record<number, string>> = {
  1: 'Db',
  3: 'Eb',
  6: 'F#',
  8: 'Ab',
  10: 'Bb',
};

/**
 * 为音级选择根音/音名的拼写（ASCII）。
 * 规则（设计稿 4.1）：调内按调号；降号调优先降号，升号调优先升号；♭II（三全音替代）一律降号记。
 */
export function spellPcInKey(pc: number, key: KeySig): string {
  const p = pcOf(pc);
  const diatonic = spellDiatonicPc(p, key);
  if (diatonic !== null) return diatonic;
  if (p === pcOf(key.tonicPc + 1)) return spellPcOnLetter(p, letterAt(tonicLetterIndex(key) + 1));
  const fifths = keyFifths(key);
  if (prefersFlats(key)) return FLAT_TABLE[p] ?? 'C';
  if (fifths > 0) return SHARP_TABLE[p] ?? 'C';
  const neutral = NEUTRAL_CHROMATIC[p];
  if (neutral) return neutral;
  return SHARP_TABLE[p] ?? 'C';
}

/** 解析根音拼写得到字母；仅用于内部拼写推导。 */
export function letterOfRootName(rootName: string): Letter {
  const letter = rootName.trim().charAt(0).toUpperCase();
  if (letter === 'C' || letter === 'D' || letter === 'E' || letter === 'F' || letter === 'G' || letter === 'A' || letter === 'B') {
    return letter;
  }
  throw new Error(`无法识别的根音拼写：${rootName}`);
}

/** 和弦音的字母步长：三音 +2、五音 +4、七音 +6、九音 +1、十一音 +3、十三音 +5（按度数）。 */
export function toneLetter(letter: Letter, degree: number): Letter {
  return letterAt(LETTER_INDEX[letter] + degree - 1);
}

export interface SpelledTone {
  degree: number;
  pc: number;
  name: string;
}

/**
 * 按三度叠置拼写和弦全部组成音（ASCII）。
 * 例：C 大调 B°7 → B、D、F、Ab；G♯ 大调中的 F𝄪 属于允许的重升记号范围。
 */
export function spellChordTones(rootPc: number, rootName: string, quality: QualityDef): SpelledTone[] {
  const rootLetter = letterOfRootName(rootName);
  return quality.tones.map((tone: ToneDef): SpelledTone => {
    const pc = pcOf(rootPc + tone.semitones);
    const letter = toneLetter(rootLetter, tone.degree);
    const name = accidentalToAscii(estimateAccidental(pc, letter));
    return { degree: tone.degree, pc, name: `${letter}${name}` };
  });
}

function estimateAccidental(pc: number, letter: Letter): number {
  let diff = pcOf(pc - LETTER_PC[letter]);
  if (diff > 6) diff -= 12;
  return diff;
}

/** 调号中的升降号字符列表（便于显示与测试）。 */
export function keySignatureAccidentals(key: KeySig): string[] {
  const fifths = keyFifths(key);
  if (fifths > 0) {
    const order = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
    return order.slice(0, fifths).map((letter) => `${letter}#`);
  }
  if (fifths < 0) {
    const order = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
    return order.slice(0, -fifths).map((letter) => `${letter}b`);
  }
  return [];
}

/** 调式音阶逐级拼写（ASCII），用于教学展示与调内拼写校验。 */
export function spellScale(key: KeySig): string[] {
  const letters = scalePcs(key).map((_, degree) => letterAt(tonicLetterIndex(key) + degree));
  return scalePcs(key).map((pc, index) => {
    const letter = letters[index];
    if (!letter) return '';
    return spellPcOnLetter(pc, letter);
  });
}
