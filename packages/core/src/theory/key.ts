/**
 * 调性、调式、调号与音阶（设计稿 2.2、4.1）。
 */
import { LETTER_PC, LETTERS, parseNoteName, pcOf, type Letter } from './pitch';

export type Tier = 'basic' | 'extended' | 'advanced';
export type Mode =
  | 'major'
  | 'minor'
  | 'ionian'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'aeolian'
  | 'locrian';

export const TIER_ORDER: Readonly<Record<Tier, number>> = {
  basic: 0,
  extended: 1,
  advanced: 2,
};

export const TIERS: readonly Tier[] = ['basic', 'extended', 'advanced'];

export interface KeySig {
  /** 主音音级 0–11 */
  tonicPc: number;
  /** 主音拼写（ASCII），如 'C' | 'Db' | 'F#' */
  tonicName: string;
  mode: Mode;
}

/** 各调式相对主音的半音结构（7 个音级）。 */
export const MODE_INTERVALS: Readonly<Record<Mode, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
};

/** 各调式相对同名大调的五度圈偏移（用于由主音推出调号升降数）。 */
const MODE_FIFTHS_ADJ: Readonly<Record<Mode, number>> = {
  major: 0,
  ionian: 0,
  dorian: 2,
  phrygian: 4,
  lydian: -1,
  mixolydian: 1,
  minor: 3,
  aeolian: 3,
  locrian: 5,
};

const MODE_NAMES: Readonly<Record<Mode, string>> = {
  major: '大调',
  minor: '小调',
  ionian: 'Ionian',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  aeolian: 'Aeolian',
  locrian: 'Locrian',
};

/** 自然大调各字母对应的五度圈基准值（C=0, G=1, D=2, A=3, E=4, B=5, F=−1）。 */
const MAJOR_FIFTHS_BY_LETTER: Readonly<Record<Letter, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: -1,
  G: 1,
  A: 3,
  B: 5,
};

export function modeDisplayName(mode: Mode): string {
  return MODE_NAMES[mode];
}

/** 由主音名（ASCII 或 Unicode 升降记号均可）与调式创建调性；校验调号范围（−7..+7）。 */
export function createKey(tonicName: string, mode: Mode = 'major'): KeySig {
  const parsed = parseNoteName(tonicName);
  const key: KeySig = {
    tonicPc: parsed.pc,
    tonicName: `${parsed.letter}${parsed.accidental >= 0 ? '#'.repeat(parsed.accidental) : 'b'.repeat(-parsed.accidental)}`,
    mode,
  };
  const fifths = keyFifths(key);
  if (fifths < -7 || fifths > 7) {
    throw new Error(`调号超出范围（${fifths}）：${tonicName} ${mode}`);
  }
  return key;
}

/** 调号升降数：正数为升号数，负数为降号数。 */
export function keyFifths(key: KeySig): number {
  const parsed = parseNoteName(key.tonicName);
  return MAJOR_FIFTHS_BY_LETTER[parsed.letter] + parsed.accidental * 7 - MODE_FIFTHS_ADJ[key.mode];
}

/** 调性拼写是否优先降号（降号调与中性调中带降号主音）。 */
export function prefersFlats(key: KeySig): boolean {
  const fifths = keyFifths(key);
  if (fifths < 0) return true;
  if (fifths > 0) return false;
  return /b/.test(key.tonicName);
}

/** 调式音阶的 7 个音级（升序主音起始）。 */
export function scalePcs(key: KeySig): number[] {
  return MODE_INTERVALS[key.mode].map((interval) => pcOf(key.tonicPc + interval));
}

/** 小调时返回和声小调音阶（升高第七级），用于 V / vii° 的调内判定；非小调返回 null。 */
export function harmonicMinorPcs(key: KeySig): number[] | null {
  if (key.mode !== 'minor' && key.mode !== 'aeolian') return null;
  const pcs = scalePcs(key);
  const last = pcs[6];
  if (last === undefined) return pcs;
  pcs[6] = pcOf(last + 1);
  return pcs;
}

/** 调性显示名，如「C 大调」「A 小调」「D Dorian」。 */
export function keyDisplayName(key: KeySig): string {
  const pretty = key.tonicName.replace(/b/g, '♭').replace(/#/g, '♯');
  const mode = MODE_NAMES[key.mode];
  return mode === '大调' || mode === '小调' ? `${pretty} ${mode}` : `${pretty} ${mode}`;
}

/**
 * 把音级映射到相对主音的大调参考级数：返回级数 1–7 与相对大调音阶的变音数。
 * 例：C 大调中 Ab → { degree: 6, accidental: -1 }（♭VI）。
 */
export function majorDegreeOfPc(tonicPc: number, pc: number): { degree: number; accidental: number } {
  const offset = pcOf(pc - tonicPc);
  const table: readonly { degree: number; accidental: number }[] = [
    { degree: 1, accidental: 0 },
    { degree: 2, accidental: -1 },
    { degree: 2, accidental: 0 },
    { degree: 3, accidental: -1 },
    { degree: 3, accidental: 0 },
    { degree: 4, accidental: 0 },
    { degree: 5, accidental: -1 },
    { degree: 5, accidental: 0 },
    { degree: 6, accidental: -1 },
    { degree: 6, accidental: 0 },
    { degree: 7, accidental: -1 },
    { degree: 7, accidental: 0 },
  ];
  return table[offset] ?? { degree: 1, accidental: 0 };
}

/** 取主音字母在字母表中的下标（C=0…B=6）。 */
export function tonicLetterIndex(key: KeySig): number {
  return LETTERS.indexOf(parseNoteName(key.tonicName).letter);
}

/** 字母下标转字母（对 0–6 取模）。 */
export function letterAt(index: number): Letter {
  const letter = LETTERS[((index % 7) + 7) % 7];
  if (!letter) throw new Error(`非法字母下标：${index}`);
  return letter;
}

/** 某音级相对调号自然拼写时对应的字母（用于调内音与借用和弦的拼写）。 */
export function diatonicLetterForPc(pc: number, key: KeySig): Letter | null {
  for (const interval of MODE_INTERVALS[key.mode]) {
    if (pcOf(key.tonicPc + interval) === pcOf(pc)) {
      const degreeIndex = MODE_INTERVALS[key.mode].indexOf(interval);
      return letterAt(tonicLetterIndex(key) + degreeIndex);
    }
  }
  return null;
}

/** 音级在某字母上的自然拼写（供和声拼写使用）。 */
export function letterPcOf(letter: Letter): number {
  return LETTER_PC[letter];
}
