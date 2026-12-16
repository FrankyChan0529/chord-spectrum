/**
 * 音高与音名基础表示（设计稿 4.1）。
 * 内部统一使用 MIDI 音高整数 0–127 与音级 pc 0–11；显示名采用 ASCII 升降记号（b / #）存储，
 * 另提供 pretty 转换给界面展示。
 */

export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

export const LETTERS: readonly Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const LETTER_PC: Readonly<Record<Letter, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};
export const PC_COUNT = 12;

/** 取音级（0–11），对负数与越界值安全取模。 */
export function pcOf(pitch: number): number {
  return ((pitch % PC_COUNT) + PC_COUNT) % PC_COUNT;
}

/** MIDI 音高转频率（Hz），f(m) = 440 × 2^((m − 69) / 12)（设计稿 2.1）。 */
export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export interface NoteName {
  letter: Letter;
  /** 变音记号：-2 重降、-1 降、0 还原、+1 升、+2 重升 */
  accidental: number;
  pc: number;
}

function accidentalToken(token: string): number | null {
  if (token === '') return 0;
  if (token === '#' || token === '♯') return 1;
  if (token === 'b' || token === '♭') return -1;
  if (token === '##' || token === '♯♯' || token === '𝄪') return 2;
  if (token === 'bb' || token === '♭♭' || token === '𝄫') return -2;
  return null;
}

/**
 * 解析不含八度的音名（如 'C'、'Bb'、'F#'、'E♭'、'G𝄪'）。
 * @throws 音名非法时抛出可读错误。
 */
export function parseNoteName(name: string): NoteName {
  const match = /^([A-Ga-g])([#b♯♭𝄪𝄫]{0,2})$/u.exec(name.trim());
  if (!match) throw new Error(`无法解析音名：${name}`);
  const letter = match[1]?.toUpperCase() as Letter;
  const accidental = accidentalToken(match[2] ?? '');
  if (accidental === null) throw new Error(`无法解析变音记号：${name}`);
  const base = LETTER_PC[letter];
  return { letter, accidental, pc: pcOf(base + accidental) };
}

/** 解析音名得到音级 0–11。 */
export function noteNameToPc(name: string): number {
  return parseNoteName(name).pc;
}

/** 解析带八度的音名（如 'C4'、'Bb3'、'F#5'）为 MIDI 音高；C4 = 60。 */
export function pitchFromNoteName(name: string): number {
  const match = /^([A-Ga-g][#b♯♭𝄪𝄫]{0,2})(-?\d+)$/u.exec(name.trim());
  if (!match) throw new Error(`无法解析带八度音名：${name}`);
  const note = parseNoteName(match[1] ?? '');
  const octave = Number(match[2]);
  return 12 * (octave + 1) + LETTER_PC[note.letter] + note.accidental;
}

/** 变音记号转 ASCII 字符串（-2 → 'bb'，+1 → '#'）。 */
export function accidentalToAscii(accidental: number): string {
  if (accidental >= 0) return '#'.repeat(accidental);
  return 'b'.repeat(-accidental);
}

/** 变音记号转界面展示符号（-2 → '♭♭'，+1 → '♯'）。 */
export function accidentalToPretty(accidental: number): string {
  if (accidental >= 0) return '♯'.repeat(accidental);
  return '♭'.repeat(-accidental);
}

/** 把 ASCII 音名/和弦名中的 b、# 转为 ♭、♯（仅用于拼写结果展示，不做任意文本替换）。 */
export function withPrettyAccidentals(ascii: string): string {
  return ascii.replace(/bb/g, '♭♭').replace(/##/g, '♯♯').replace(/b/g, '♭').replace(/#/g, '♯');
}

/** 音级 + 拼写字母得到音名（ASCII）。 */
export function spellPcOnLetter(pc: number, letter: Letter): string {
  const base = LETTER_PC[letter];
  let accidental = pcOf(pc - base);
  if (accidental > 6) accidental -= 12;
  if (accidental < -6) accidental += 12;
  return `${letter}${accidentalToAscii(accidental)}`;
}

/** 界面展示：音名去 ASCII 化。 */
export function prettyNote(name: string): string {
  return withPrettyAccidentals(name);
}

const DEFAULT_SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const DEFAULT_FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** 按升/降偏好拼写音级（ASCII）。 */
export function defaultSpellPc(pc: number, preferFlats = false): string {
  const table = preferFlats ? DEFAULT_FLAT_NAMES : DEFAULT_SHARP_NAMES;
  return table[pcOf(pc)] ?? 'C';
}

/** MIDI 音高转带八度的展示音名；默认升号拼写，可切换降号。 */
export function pitchToNoteName(pitch: number, preferFlats = false): string {
  const pc = pcOf(pitch);
  const name = defaultSpellPc(pc, preferFlats);
  const parsed = parseNoteName(name);
  const octave = Math.floor((pitch - (LETTER_PC[parsed.letter] + parsed.accidental)) / 12) - 1;
  return `${name}${octave}`;
}
