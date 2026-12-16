/**
 * 和弦符号（ChordSymbol）的构造、命名与移调（设计稿 4.8.1、附录 A）。
 * 根音与低音拼写以 ASCII 存储，展示时转换为 ♭/♯。
 */
import { defaultSpellPc, parseNoteName, pcOf, withPrettyAccidentals } from './pitch';
import type { Tier } from './key';
import { qualityById, qualitySemitonePcs, type QualityDef } from './chord-dsl';

export interface ChordSymbol {
  /** 根音音级 0–11 */
  rootPc: number;
  /** 根音拼写（ASCII），如 'C' | 'Bb' | 'F#' */
  rootName: string;
  /** 品质 id，如 'maj' | 'maj7' | 'm7b5' | '7b9' */
  quality: string;
  /** 斜线/转位低音；null 表示低音取自排列最低音（原位或由 voicing 决定） */
  bassPc?: number | null;
  bassName?: string;
  modifiers?: { add?: string[]; alter?: string[]; omit?: string[] };
  tier: Tier;
  /** 保留自由排列、不再自动重排 */
  free?: boolean;
}

export interface CreateChordOptions {
  tier?: Tier;
  bassPc?: number | null;
  bassName?: string;
  preferFlats?: boolean;
}

/** 由根音拼写 + 品质 id 创建和弦符号。 */
export function createChord(rootName: string, qualityId: string, options: CreateChordOptions = {}): ChordSymbol {
  const quality = qualityById(qualityId);
  const parsed = parseNoteName(rootName);
  const chord: ChordSymbol = {
    rootPc: parsed.pc,
    rootName: withAsciiAccidentals(rootName.trim()),
    quality: quality.id,
    tier: options.tier ?? quality.tier,
  };
  if (options.bassPc !== undefined && options.bassPc !== null) {
    chord.bassPc = pcOf(options.bassPc);
    chord.bassName = options.bassName ?? defaultSpellPc(chord.bassPc, options.preferFlats ?? false);
  } else if (options.bassPc === null) {
    chord.bassPc = null;
  }
  return chord;
}

function withAsciiAccidentals(name: string): string {
  return name.replace(/♭/g, 'b').replace(/♯/g, '#').replace(/𝄫/g, 'bb').replace(/𝄪/g, '##');
}

/** 和弦的组成音级（按品质模板，去重升序）。 */
export function chordPcs(chord: ChordSymbol): number[] {
  return qualitySemitonePcs(qualityById(chord.quality)).map((semitones) => pcOf(chord.rootPc + semitones));
}

/** 和弦的组成音级去重集合。 */
export function chordPcSet(chord: ChordSymbol): Set<number> {
  return new Set(chordPcs(chord));
}

/** 展示和弦名（界面用，♭/♯ 美化）；斜线低音仅在低音不同于根音时显示。 */
export function formatChordSymbol(chord: ChordSymbol): string {
  const quality = qualityById(chord.quality);
  let text = `${withPrettyAccidentals(chord.rootName)}${quality.suffix}`;
  if (chord.bassPc !== undefined && chord.bassPc !== null && chord.bassPc !== chord.rootPc) {
    const bassName = chord.bassName ?? defaultSpellPc(chord.bassPc, false);
    text += `/${withPrettyAccidentals(bassName)}`;
  }
  return text;
}

/** ASCII 和弦名（用于日志、导出文件名与确定性排序）。 */
export function formatChordAscii(chord: ChordSymbol): string {
  const quality = qualityById(chord.quality);
  const suffix = quality.suffix.replace(/♭/g, 'b').replace(/♯/g, '#');
  let text = `${chord.rootName}${suffix}`;
  if (chord.bassPc !== undefined && chord.bassPc !== null && chord.bassPc !== chord.rootPc) {
    text += `/${chord.bassName ?? defaultSpellPc(chord.bassPc, false)}`;
  }
  return text;
}

/** 移调和弦（保持品质，重拼根音与低音；等音重拼由 preferFlats 控制）。 */
export function transposeChord(chord: ChordSymbol, semitones: number, preferFlats?: boolean): ChordSymbol {
  const rootPc = pcOf(chord.rootPc + semitones);
  const result: ChordSymbol = {
    ...chord,
    rootPc,
    rootName: defaultSpellPc(rootPc, preferFlats ?? false),
  };
  if (chord.bassPc !== undefined && chord.bassPc !== null) {
    const bassPc = pcOf(chord.bassPc + semitones);
    result.bassPc = bassPc;
    result.bassName = defaultSpellPc(bassPc, preferFlats ?? false);
  }
  return result;
}

/** 两个和弦是否同一符号（根音、品质、低音相同；忽略 tier/free 等上下文标记）。 */
export function chordsEqual(a: ChordSymbol, b: ChordSymbol): boolean {
  const aBass = a.bassPc ?? null;
  const bBass = b.bassPc ?? null;
  return a.rootPc === b.rootPc && a.quality === b.quality && aBass === bBass;
}

/** 取和弦品质定义（带缓存查询封装）。 */
export function chordQuality(chord: ChordSymbol): QualityDef {
  return qualityById(chord.quality);
}
