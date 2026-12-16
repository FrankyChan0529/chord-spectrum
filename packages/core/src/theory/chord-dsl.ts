/**
 * 和弦品质 DSL 与三档品质表（设计稿 2.3、4.2.1）。
 * 所有和弦 = 根音 × 品质 × 色彩修饰 × 斜线低音；三档通过同一模型的可见范围控制。
 * 表的版本号记录在 QUALITY_TABLE_VERSION，调整表时需同步 docs/calibration 记录。
 */
import { pcOf } from './pitch';
import type { Tier } from './key';

export const QUALITY_TABLE_VERSION = 'v1.1';

export type ToneRole =
  | 'root'
  | 'third'
  | 'suspension'
  | 'fifth'
  | 'seventh'
  | 'extension'
  | 'alteredFifth'
  | 'alteredExtension';

export type QualityFamily =
  | 'triad'
  | 'suspended'
  | 'added'
  | 'sixth'
  | 'seventh'
  | 'extended'
  | 'altered'
  | 'omit';

export interface ToneDef {
  /** 和弦音级数：1、2、3、4、5、6、7、9、11、13 */
  degree: number;
  /** 相对根音的半音数（九音 14、十一音 17、十三音 21） */
  semitones: number;
  role: ToneRole;
}

export interface QualityDef {
  /** ASCII 标识，如 'maj' | 'm7' | '7b9' */
  id: string;
  /** 展示后缀（已含 ♭♯° 等符号），如 '' | 'maj7' | 'm7♭5' | '7♭9' */
  suffix: string;
  tier: Tier;
  family: QualityFamily;
  tones: readonly ToneDef[];
  /** 属功能和弦（大三音 + 小七音、属三和弦或变化属），用于副属/副导判定 */
  dominant: boolean;
}

/** 各度数在自然三度叠置下的标准半音数；偏离即为变化音或挂留。 */
const DEGREE_SEMITONES: Readonly<Record<number, number>> = {
  1: 0,
  2: 2,
  3: 4,
  4: 5,
  5: 7,
  6: 9,
  7: 11,
  9: 14,
  11: 17,
  13: 21,
};

function deriveRole(degree: number, semitones: number): ToneRole {
  if (degree === 1) return 'root';
  if (degree === 2 || degree === 4) return 'suspension';
  if (degree === 3) return 'third';
  if (degree === 5) return semitones === 7 ? 'fifth' : 'alteredFifth';
  if (degree === 7) return 'seventh';
  const standard = DEGREE_SEMITONES[degree] ?? semitones;
  return semitones === standard ? 'extension' : 'alteredExtension';
}

function parseTones(spec: string): ToneDef[] {
  return spec.split(',').map((part) => {
    const [degreeText, semitonesText] = part.split(':');
    const degree = Number(degreeText);
    const semitones = Number(semitonesText);
    return { degree, semitones, role: deriveRole(degree, semitones) };
  });
}

type QualityRow = readonly [id: string, suffix: string, tier: Tier, family: QualityFamily, tones: string, dominant?: true];

/**
 * 三档品质表（基础 8 种 + 扩展 14 种 + 高阶 48 种 = 70 种）。
 * 顺序与设计稿 2.3.2 / 2.1 一致；变化属与 omit 变体位列高阶档。
 */
const QUALITY_ROWS: readonly QualityRow[] = [
  // ── 基础档（8）──
  ['maj', '', 'basic', 'triad', '1:0,3:4,5:7'],
  ['min', 'm', 'basic', 'triad', '1:0,3:3,5:7'],
  ['dim', '°', 'basic', 'triad', '1:0,3:3,5:6'],
  ['aug', '+', 'basic', 'triad', '1:0,3:4,5:8'],
  ['sus2', 'sus2', 'basic', 'suspended', '1:0,2:2,5:7'],
  ['sus4', 'sus4', 'basic', 'suspended', '1:0,4:5,5:7'],
  ['add9', 'add9', 'basic', 'added', '1:0,3:4,5:7,9:14'],
  ['6', '6', 'basic', 'sixth', '1:0,3:4,5:7,6:9'],
  // ── 扩展档（14）──
  ['maj7', 'maj7', 'extended', 'seventh', '1:0,3:4,5:7,7:11'],
  ['m7', 'm7', 'extended', 'seventh', '1:0,3:3,5:7,7:10'],
  ['7', '7', 'extended', 'seventh', '1:0,3:4,5:7,7:10', true],
  ['m7b5', 'm7♭5', 'extended', 'seventh', '1:0,3:3,5:6,7:10'],
  ['dim7', '°7', 'extended', 'seventh', '1:0,3:3,5:6,7:9'],
  ['mMaj7', 'mMaj7', 'extended', 'seventh', '1:0,3:3,5:7,7:11'],
  ['maj9', 'maj9', 'extended', 'extended', '1:0,3:4,5:7,7:11,9:14'],
  ['m9', 'm9', 'extended', 'extended', '1:0,3:3,5:7,7:10,9:14'],
  ['9', '9', 'extended', 'extended', '1:0,3:4,5:7,7:10,9:14', true],
  ['m11', 'm11', 'extended', 'extended', '1:0,3:3,5:7,7:10,9:14,11:17'],
  ['13', '13', 'extended', 'extended', '1:0,3:4,5:7,7:10,9:14,13:21', true],
  ['69', '6/9', 'extended', 'sixth', '1:0,3:4,5:7,6:9,9:14'],
  ['7sus4', '7sus4', 'extended', 'seventh', '1:0,4:5,5:7,7:10', true],
  ['m6', 'm6', 'extended', 'sixth', '1:0,3:3,5:7,6:9'],
  // ── 高阶档：变化属（20）──
  ['7b9', '7♭9', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:13', true],
  ['7#9', '7♯9', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:15', true],
  ['7#11', '7♯11', 'advanced', 'altered', '1:0,3:4,5:7,7:10,11:18', true],
  ['7b13', '7♭13', 'advanced', 'altered', '1:0,3:4,5:7,7:10,13:20', true],
  ['7alt', '7alt', 'advanced', 'altered', '1:0,3:4,7:10,9:13,9:15,13:20', true],
  ['7b5', '7♭5', 'advanced', 'altered', '1:0,3:4,5:6,7:10', true],
  ['7#5', '7♯5', 'advanced', 'altered', '1:0,3:4,5:8,7:10', true],
  ['9b13', '9♭13', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:14,13:20', true],
  ['13b9', '13♭9', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:13,13:21', true],
  ['13#9', '13♯9', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:15,13:21', true],
  ['9#11', '9♯11', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:14,11:18', true],
  ['13#11', '13♯11', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:14,11:18,13:21', true],
  ['7b9b13', '7♭9♭13', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:13,13:20', true],
  ['7#9b13', '7♯9♭13', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:15,13:20', true],
  ['7b9#11', '7♭9♯11', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:13,11:18', true],
  ['7#9#11', '7♯9♯11', 'advanced', 'altered', '1:0,3:4,5:7,7:10,9:15,11:18', true],
  ['7b13#11', '7♭13♯11', 'advanced', 'altered', '1:0,3:4,5:7,7:10,13:20,11:18', true],
  ['7sus4b9', '7sus4♭9', 'advanced', 'seventh', '1:0,4:5,5:7,7:10,9:13'],
  ['9sus4', '9sus4', 'advanced', 'extended', '1:0,4:5,5:7,7:10,9:14', true],
  ['13sus4', '13sus4', 'advanced', 'extended', '1:0,4:5,5:7,7:10,9:14,13:21', true],
  // ── 高阶档：大/小扩展与特殊色彩（9）──
  ['maj7#11', 'maj7♯11', 'advanced', 'extended', '1:0,3:4,5:7,7:11,11:18'],
  ['maj9#11', 'maj9♯11', 'advanced', 'extended', '1:0,3:4,5:7,7:11,9:14,11:18'],
  ['maj13', 'maj13', 'advanced', 'extended', '1:0,3:4,5:7,7:11,9:14,13:21'],
  ['maj13#11', 'maj13♯11', 'advanced', 'extended', '1:0,3:4,5:7,7:11,9:14,11:18,13:21'],
  ['mMaj9', 'mMaj9', 'advanced', 'extended', '1:0,3:3,5:7,7:11,9:14'],
  ['m69', 'm6/9', 'advanced', 'sixth', '1:0,3:3,5:7,6:9,9:14'],
  ['madd9', 'm(add9)', 'advanced', 'added', '1:0,3:3,5:7,9:14'],
  ['madd11', 'm(add11)', 'advanced', 'added', '1:0,3:3,5:7,11:17'],
  ['augMaj7', '+maj7', 'advanced', 'seventh', '1:0,3:4,5:8,7:11'],
  // ── 高阶档：omit 变体（14）──
  ['maj7no5', 'maj7(no5)', 'advanced', 'omit', '1:0,3:4,7:11'],
  ['7no5', '7(no5)', 'advanced', 'omit', '1:0,3:4,7:10', true],
  ['m7no5', 'm7(no5)', 'advanced', 'omit', '1:0,3:3,7:10'],
  ['maj9no5', 'maj9(no5)', 'advanced', 'omit', '1:0,3:4,7:11,9:14'],
  ['m9no5', 'm9(no5)', 'advanced', 'omit', '1:0,3:3,7:10,9:14'],
  ['9no5', '9(no5)', 'advanced', 'omit', '1:0,3:4,7:10,9:14', true],
  ['13no5', '13(no5)', 'advanced', 'omit', '1:0,3:4,7:10,9:14,13:21', true],
  ['9sus4no5', '9sus4(no5)', 'advanced', 'omit', '1:0,4:5,7:10,9:14', true],
  ['69no5', '6/9(no5)', 'advanced', 'omit', '1:0,3:4,6:9,9:14'],
  ['7sus4no5', '7sus4(no5)', 'advanced', 'omit', '1:0,4:5,7:10', true],
  ['add9no5', 'add9(no5)', 'advanced', 'omit', '1:0,3:4,9:14'],
  ['6no5', '6(no5)', 'advanced', 'omit', '1:0,3:4,6:9'],
  ['madd9no5', 'm(add9,no5)', 'advanced', 'omit', '1:0,3:3,9:14'],
  ['maj13no9', 'maj13(no9)', 'advanced', 'omit', '1:0,3:4,5:7,7:11,13:21'],
  // ── 高阶档：其他变化色彩（5）──
  ['7#5b9', '7♯5♭9', 'advanced', 'altered', '1:0,3:4,5:8,7:10,9:13', true],
  ['7#5#9', '7♯5♯9', 'advanced', 'altered', '1:0,3:4,5:8,7:10,9:15', true],
  ['7b5b9', '7♭5♭9', 'advanced', 'altered', '1:0,3:4,5:6,7:10,9:13', true],
  ['m7b5add11', 'm7♭5(add11)', 'advanced', 'extended', '1:0,3:3,5:6,7:10,11:17'],
  ['dimMaj7', '°maj7', 'advanced', 'seventh', '1:0,3:3,5:6,7:11'],
];

export const ALL_QUALITIES: readonly QualityDef[] = QUALITY_ROWS.map((row) => ({
  id: row[0],
  suffix: row[1],
  tier: row[2],
  family: row[3],
  tones: parseTones(row[4]),
  dominant: row[5] === true,
}));

const QUALITY_BY_ID: ReadonlyMap<string, QualityDef> = new Map(ALL_QUALITIES.map((quality) => [quality.id, quality]));

/** 按 id 查询品质定义；未知 id 抛出可读错误。 */
export function qualityById(id: string): QualityDef {
  const quality = QUALITY_BY_ID.get(id);
  if (!quality) throw new Error(`未知和弦品质：${id}`);
  return quality;
}

/** 返回某档位可见的完整品质列表（三档累计：基础 ⊂ 扩展 ⊂ 高阶）。 */
export function qualitiesForTier(tier: Tier): QualityDef[] {
  if (tier === 'basic') return ALL_QUALITIES.filter((quality) => quality.tier === 'basic');
  if (tier === 'extended') return ALL_QUALITIES.filter((quality) => quality.tier !== 'advanced');
  return [...ALL_QUALITIES];
}

/** 和弦音相对根音的半音集合（去重、升序）。 */
export function qualitySemitonePcs(quality: QualityDef): number[] {
  const set = new Set<number>();
  for (const tone of quality.tones) set.add(pcOf(tone.semitones));
  return [...set].sort((a, b) => a - b);
}

/** 是否含小三度（用于罗马数字大小写与关系判断）。 */
export function qualityHasMinorThird(quality: QualityDef): boolean {
  return quality.tones.some((tone) => tone.degree === 3 && tone.semitones === 3);
}

/** 是否减类和弦（含减五音且无纯五音）。 */
export function qualityIsDiminished(quality: QualityDef): boolean {
  return !quality.tones.some((tone) => tone.degree === 5 && tone.semitones === 7);
}

/** 基础三和弦的大三性质（用于副属判定）。 */
export function qualityIsMajorTriad(quality: QualityDef): boolean {
  return quality.id === 'maj';
}

/** 扩展音数 + 变化音数，用于 Score 中的复杂度项（设计稿 4.2.2）。 */
export function qualityColorCounts(quality: QualityDef): { extensions: number; alterations: number } {
  let extensions = 0;
  let alterations = 0;
  for (const tone of quality.tones) {
    if (tone.role === 'extension') extensions += 1;
    if (tone.role === 'alteredFifth' || tone.role === 'alteredExtension') alterations += 1;
  }
  return { extensions, alterations };
}
