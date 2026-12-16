/**
 * 调性关系、级数与功能分析（设计稿 2.2、4.2.2）。
 * 负责识别/推荐所需的 keyFit、关系分类与罗马数字标记。
 */
import { pcOf } from './pitch';
import { harmonicMinorPcs, majorDegreeOfPc, scalePcs, type KeySig } from './key';
import {
  qualityById,
  qualityHasMinorThird,
  qualityIsDiminished,
  qualityIsMajorTriad,
  qualitySemitonePcs,
  type QualityDef,
} from './chord-dsl';

export type KeyRelation =
  | 'diatonic'
  | 'secondaryDominant'
  | 'secondaryLeadingTone'
  | 'tritoneSub'
  | 'alteredDominant'
  | 'borrowed'
  | 'chromatic';

export interface ChordRelation {
  /** 调性契合度：调内 1.00 / 常见借用、副属、变化 0.60 / 其它 0.30（设计稿 4.2.2） */
  keyFit: number;
  relation: KeyRelation;
  /** 罗马数字标记（Unicode，如 'V7'、'♭VI'、'V/V'、'vii°7'） */
  roman: string;
}

const ROMAN_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'] as const;

const KEY_FIT: Readonly<Record<KeyRelation, number>> = {
  diatonic: 1.0,
  secondaryDominant: 0.6,
  secondaryLeadingTone: 0.6,
  tritoneSub: 0.6,
  alteredDominant: 0.6,
  borrowed: 0.6,
  chromatic: 0.3,
};

function qualityChordPcs(rootPc: number, quality: QualityDef): number[] {
  return qualitySemitonePcs(quality).map((semitones) => pcOf(rootPc + semitones));
}

function allInScale(pcs: number[], scale: number[]): boolean {
  const set = new Set(scale);
  return pcs.every((pc) => set.has(pc));
}

function isMinorKey(key: KeySig): boolean {
  return key.mode === 'minor' || key.mode === 'aeolian';
}

function isMajorFamily(mode: KeySig['mode']): boolean {
  return mode === 'major' || mode === 'ionian' || mode === 'lydian' || mode === 'mixolydian';
}

/** 小调中来自和声小调的调内 V 与 vii°（设计稿 2.2 / 4.2.2）。 */
function isHarmonicMinorDiatonic(rootPc: number, quality: QualityDef, pcs: number[], key: KeySig): boolean {
  const harmonic = harmonicMinorPcs(key);
  if (!harmonic || !allInScale(pcs, harmonic)) return false;
  const isDominantDegree = pcOf(rootPc) === pcOf(key.tonicPc + 7);
  const isLeadingToneDegree = pcOf(rootPc) === pcOf(key.tonicPc + 11);
  const isDominantChord = quality.dominant || qualityIsMajorTriad(quality);
  const isDiminishedChord = qualityIsDiminished(quality) && qualityHasMinorThird(quality);
  return (isDominantDegree && isDominantChord) || (isLeadingToneDegree && isDiminishedChord);
}

/** 在调内音阶中查找目标根音对应的级数下标（0–6）；无则返回 −1。 */
function diatonicDegreeIndex(pc: number, key: KeySig): number {
  const scale = scalePcs(key);
  return scale.findIndex((scalePc) => scalePc === pcOf(pc));
}

function diatonicTriadRoman(index: number, key: KeySig): string {
  const natural = isMinorKey(key) ? ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'] : ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
  return natural[index] ?? '';
}

function isLeadingToneQuality(quality: QualityDef): boolean {
  return quality.id === 'dim' || quality.id === 'dim7';
}

/** 副属（V/x）与副导（vii°/x）目标级数；返回目标级数下标与类型。 */
function findSecondaryTarget(
  rootPc: number,
  quality: QualityDef,
  key: KeySig,
): { kind: 'dominant' | 'leadingTone'; targetIndex: number } | null {
  const scale = scalePcs(key);
  const canBeDominant = quality.dominant || qualityIsMajorTriad(quality);
  const canBeLeadingTone = isLeadingToneQuality(quality);
  for (let index = 0; index < scale.length; index += 1) {
    const targetRoot = scale[index];
    if (targetRoot === undefined || targetRoot === pcOf(key.tonicPc)) continue;
    if (canBeDominant && pcOf(rootPc) === pcOf(targetRoot + 7)) {
      return { kind: 'dominant', targetIndex: index };
    }
    if (canBeLeadingTone && pcOf(rootPc) === pcOf(targetRoot - 1)) {
      return { kind: 'leadingTone', targetIndex: index };
    }
  }
  return null;
}

function isBorrowed(
  rootPc: number,
  quality: QualityDef,
  pcs: number[],
  key: KeySig,
  scale: number[],
): boolean {
  // 同主音平行调（大调↔自然小调）借用
  const parallelMode = isMajorFamily(key.mode) ? 'aeolian' : 'ionian';
  const parallel = scalePcs({ ...key, mode: parallelMode });
  if (allInScale(pcs, parallel) && !allInScale(pcs, scale)) return true;
  // 那不勒斯 ♭II
  if (pcOf(rootPc) === pcOf(key.tonicPc + 1) && qualityIsMajorTriad(quality)) return true;
  // 和声小调导音减七（大调中的 B°7 借用）
  if (
    pcOf(rootPc) === pcOf(key.tonicPc + 11) &&
    (quality.id === 'dim7' || quality.id === 'm7b5') &&
    !allInScale(pcs, scale)
  ) {
    return true;
  }
  return false;
}

/** 是否变化属和弦（含变化延伸音的属和弦；挂留类和弦不算变化属）。 */
function isAlteredDominant(quality: QualityDef): boolean {
  if (!quality.dominant) return false;
  if (quality.family === 'altered') return true;
  return quality.tones.some((tone) => tone.role === 'alteredExtension');
}

/** 罗马数字后缀中不规则/易歧义的品质映射。 */
const SPECIAL_ROMAN_SUFFIX: Readonly<Record<string, string>> = {
  maj: '',
  min: '',
  dim: '°',
  dim7: '°7',
  dimMaj7: '°maj7',
  m7b5: 'ø7',
  mMaj7: 'mMaj7',
  mMaj9: 'mMaj9',
  aug: '+',
  augMaj7: '+maj7',
};

/** 罗马数字后缀（根据品质；大小写由 isMinorThird 决定）。 */
function romanSuffix(quality: QualityDef): string {
  const special = SPECIAL_ROMAN_SUFFIX[quality.id];
  if (special !== undefined) return special;
  let suffix = quality.suffix;
  if (qualityHasMinorThird(quality) && suffix.startsWith('m')) suffix = suffix.slice(1);
  if (suffix.startsWith('(') && suffix.endsWith(')')) suffix = suffix.slice(1, -1);
  return suffix;
}

/** 生成基础罗马数字（不含副属斜线）。 */
function baseRoman(rootPc: number, quality: QualityDef, key: KeySig): string {
  const { degree, accidental } = majorDegreeOfPc(key.tonicPc, rootPc);
  const minorish = qualityHasMinorThird(quality);
  const numeral = minorish ? ROMAN_LOWER[degree - 1] : ROMAN_UPPER[degree - 1];
  return `${accidental === 0 ? '' : accidental < 0 ? '♭'.repeat(-accidental) : '♯'.repeat(accidental)}${numeral ?? 'I'}${romanSuffix(quality)}`;
}

/** 分析和弦在当前调中的关系、keyFit 与罗马数字。 */
export function analyzeChord(rootPc: number, qualityId: string, key: KeySig): ChordRelation {
  const quality = qualityById(qualityId);
  const root = pcOf(rootPc);
  const pcs = qualityChordPcs(root, quality);
  const scale = scalePcs(key);
  const relation = classifyRelation(root, quality, pcs, key, scale);
  return {
    keyFit: KEY_FIT[relation],
    relation,
    roman: buildRoman(root, quality, key, relation),
  };
}

function classifyRelation(
  rootPc: number,
  quality: QualityDef,
  pcs: number[],
  key: KeySig,
  scale: number[],
): KeyRelation {
  if (allInScale(pcs, scale)) return 'diatonic';
  if (isHarmonicMinorDiatonic(rootPc, quality, pcs, key)) return 'diatonic';
  if (isAlteredDominant(quality)) return 'alteredDominant';
  if (quality.dominant && pcOf(rootPc) === pcOf(key.tonicPc + 1)) return 'tritoneSub';
  const secondary = findSecondaryTarget(rootPc, quality, key);
  if (secondary) {
    return secondary.kind === 'dominant' ? 'secondaryDominant' : 'secondaryLeadingTone';
  }
  if (isBorrowed(rootPc, quality, pcs, key, scale)) return 'borrowed';
  return 'chromatic';
}

function buildRoman(rootPc: number, quality: QualityDef, key: KeySig, relation: KeyRelation): string {
  if (relation === 'secondaryDominant' || relation === 'secondaryLeadingTone') {
    const target = findSecondaryTarget(rootPc, quality, key);
    if (target) {
      const targetRoman = diatonicTriadRoman(target.targetIndex, key).replace(/[°+]/g, '');
      return relation === 'secondaryDominant' ? `V/${targetRoman}` : `vii°/${targetRoman}`;
    }
  }
  return baseRoman(rootPc, quality, key);
}

/** 供推荐/情绪模块使用：返回和弦在调中的功能角色（T/S/D/色彩）。 */
export function functionLabel(rootPc: number, qualityId: string, key: KeySig): string {
  const quality = qualityById(qualityId);
  const pcs = qualityChordPcs(rootPc, quality);
  const scale = scalePcs(key);
  const degree = diatonicDegreeIndex(rootPc, key);
  if (allInScale(pcs, scale) || isHarmonicMinorDiatonic(rootPc, quality, pcs, key)) {
    if (degree === 0 || degree === 2 || degree === 5) return '主功能 T';
    if (degree === 1 || degree === 3) return '下属功能 S';
    if (degree === 4 || degree === 6) return '属功能 D';
  }
  if (quality.id === 'sus2' || quality.id === 'sus4' || quality.id === '7sus4') return '悬置 sus';
  return '色彩 / 经过';
}
