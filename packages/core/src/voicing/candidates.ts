/**
 * 和弦排列候选生成（设计稿 4.3.1）：三/七/扩展和弦、转位、风格（smooth/close/open/rootless）、音域约束。
 */
import {
  pcOf,
  qualityById,
  qualityColorCounts,
  type ChordSymbol,
  type QualityDef,
  type ToneDef,
} from '../theory';
import type { VoicingStyle } from '../project';
import { DEFAULT_VOICING_RANGE, VOICING_COST } from './tables';

export interface VoicingOptions {
  style?: VoicingStyle;
  inversion?: number | 'auto';
  range?: [number, number];
  /** 候选数量上限（默认 6） */
  maxCandidates?: number;
}

function selectTones(quality: QualityDef, rootless: boolean): ToneDef[] {
  const tones = [...quality.tones];
  let selected: ToneDef[];
  if (rootless && quality.id !== 'maj' && quality.id !== 'min') {
    selected = tones.filter((tone) => tone.degree !== 1);
  } else {
    selected = tones;
  }
  // 超过 4 音时优先省略纯五音（低权重）
  if (selected.length > 4) {
    const withoutFifth = selected.filter((tone) => !(tone.degree === 5 && tone.semitones === 7));
    if (withoutFifth.length >= 3) selected = withoutFifth;
  }
  if (selected.length > VOICING_COST.maxVoices) {
    selected = prioritizeTones(selected, quality);
  }
  if (selected.length < 3 && !rootless) return tones.slice(0, 3);
  return selected;
}

function prioritizeTones(tones: ToneDef[], quality: QualityDef): ToneDef[] {
  const priority = (tone: ToneDef): number => {
    if (tone.degree === 1) return 0;
    if (tone.degree === 3 || tone.degree === 2 || tone.degree === 4) return 1;
    if (tone.degree === 7) return 2;
    if (tone.role === 'alteredExtension' || tone.role === 'alteredFifth') return 3;
    if (tone.role === 'extension') return 4;
    return 5;
  };
  const sorted = [...tones].sort((a, b) => priority(a) - priority(b));
  const chosen = sorted.slice(0, VOICING_COST.maxVoices);
  if (!chosen.some((tone) => tone.degree === 1) && quality.id !== 'maj') {
    // 根音非必选时保持原集合
  }
  return chosen.sort((a, b) => a.semitones - b.semitones);
}

function triadSpreadOffsets(tones: ToneDef[]): number[] {
  if (tones.length !== 3) return tones.map((tone) => tone.semitones);
  const [root, third, fifth] = [...tones].sort((a, b) => a.semitones - b.semitones);
  if (!root || !third || !fifth) return tones.map((tone) => tone.semitones);
  // 设计稿 4.3.1：三和弦 4 声部 = 根音、五音、根音（高八度）、三音（高八度）
  return [0, fifth.semitones, 12, 12 + third.semitones];
}

function placeInRange(basePitch: number, offsets: number[], range: [number, number]): number[] | null {
  let shift = 0;
  while (basePitch + shift < range[0]) shift += 12;
  while (basePitch + shift > range[1]) shift -= 12;
  let pitches = offsets.map((offset) => basePitch + shift + offset);
  while (pitches.some((pitch) => pitch > range[1]) && pitches.every((pitch) => pitch - 12 >= range[0])) {
    pitches = pitches.map((pitch) => pitch - 12);
  }
  while (pitches.some((pitch) => pitch < range[0]) && pitches.every((pitch) => pitch + 12 <= range[1])) {
    pitches = pitches.map((pitch) => pitch + 12);
  }
  if (pitches.some((pitch) => pitch < range[0] || pitch > range[1])) return null;
  return [...new Set(pitches)].sort((a, b) => a - b);
}

function applyInversion(pitches: number[], inversion: number | 'auto', chord: ChordSymbol, quality: QualityDef, range: [number, number]): number[] {
  if (inversion === 'auto') return pitches;
  const ordered = [...quality.tones].sort((a, b) => a.semitones - b.semitones);
  const picked = ordered[inversion];
  if (!picked) return pitches;
  const targetPc = pcOf(chord.rootPc + picked.semitones);
  const pcs = [...new Set(pitches.map((pitch) => pcOf(pitch)))];
  if (!pcs.includes(targetPc)) return pitches;
  const others = pcs
    .filter((pc) => pc !== targetPc)
    .sort((a, b) => pcOf(a - targetPc) - pcOf(b - targetPc));
  let bass = range[0] + pcOf(targetPc - range[0]);
  const built: number[] = [bass];
  for (const pc of others) {
    const last = built[built.length - 1] ?? bass;
    const step = pcOf(pc - pcOf(last));
    built.push(last + (step === 0 ? 12 : step));
  }
  while (Math.max(...built) > range[1] && Math.min(...built) - 12 >= range[0]) {
    bass -= 12;
    built.splice(0, built.length, ...built.map((pitch) => pitch - 12));
  }
  if (built.some((pitch) => pitch < range[0] || pitch > range[1])) return pitches;
  return [...new Set(built)].sort((a, b) => a - b);
}

function shiftNearCenter(pitches: number[], center: number, range: [number, number]): number[] {
  let best = pitches;
  let bestDistance = Math.abs(average(best) - center);
  for (const shift of [-12, 12]) {
    const moved = pitches.map((pitch) => pitch + shift);
    if (moved.some((pitch) => pitch < range[0] || pitch > range[1])) continue;
    const distance = Math.abs(average(moved) - center);
    if (distance < bestDistance) {
      best = moved;
      bestDistance = distance;
    }
  }
  return best;
}

export function average(pitches: readonly number[]): number {
  if (pitches.length === 0) return 0;
  return pitches.reduce((sum, pitch) => sum + pitch, 0) / pitches.length;
}

function openVariants(pitches: number[], range: [number, number]): number[][] {
  const variants: number[][] = [];
  const topIndex = pitches.length - 1;
  const raised = pitches.map((pitch, index) => (index === topIndex ? pitch + 12 : pitch));
  if (raised.every((pitch) => pitch <= range[1])) variants.push(raised);
  const open = pitches.map((pitch, index) => (index % 2 === 1 ? pitch + 12 : pitch));
  if (open.every((pitch) => pitch <= range[1])) variants.push([...new Set(open)].sort((a, b) => a - b));
  return variants;
}

/** 生成一个和弦的排列候选（去重、确定性排序）；至少返回 1 个候选。 */
export function voicingCandidates(chord: ChordSymbol, options: VoicingOptions = {}): number[][] {
  const quality = qualityById(chord.quality);
  const range = options.range ?? DEFAULT_VOICING_RANGE;
  const style = options.style ?? 'smooth';
  const inversion = options.inversion ?? 'auto';
  const rootless = style === 'rootless';
  const selected = selectTones(quality, rootless);
  const offsets = selected.length === 3 && !rootless ? triadSpreadOffsets(selected) : selected.map((tone) => tone.semitones);
  const rootMidi = range[0] + ((pcOf(chord.rootPc) - range[0]) % 12);
  const base = placeInRange(rootMidi, offsets, range);
  const center = VOICING_COST.center;
  const results: number[][] = [];
  if (base) {
    let main = shiftNearCenter(base, style === 'open' ? center - 6 : center, range);
    main = applyInversion(main, inversion, chord, quality, range);
    let variants: number[][] = [main];
    if (style === 'open' || style === 'smooth') variants = [...variants, ...openVariants(main, range)];
    if (style === 'close') variants = [main, ...openVariants(main, range).slice(0, 1)];
    for (const variant of variants) results.push(variant);
    // 备用：低八度/高八度位置
    for (const shift of [-12, 12]) {
      const moved = main.map((pitch) => pitch + shift);
      if (!moved.some((pitch) => pitch < range[0] || pitch > range[1])) results.push(moved);
    }
  }
  if (results.length === 0) {
    // 兜底：若音域过窄导致无候选，取和弦根音与三音/五音强制折叠入域
    const fallback = offsets.map((offset) => Math.min(range[1], Math.max(range[0], rootMidi + offset)));
    results.push([...new Set(fallback)].sort((a, b) => a - b));
  }
  const unique = dedupe(results);
  const limit = options.maxCandidates ?? 6;
  return unique.slice(0, limit);
}

function dedupe(lists: number[][]): number[][] {
  const seen = new Set<string>();
  const out: number[][] = [];
  for (const list of lists) {
    if (list.length < 2) continue;
    const key = list.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(list);
  }
  return out;
}

/** 取单个最佳排列（默认 smooth/auto；首块取最接近音域中心者）。 */
export function bestVoicing(chord: ChordSymbol, options: VoicingOptions = {}): number[] {
  const candidates = voicingCandidates(chord, options);
  return candidates[0] ?? [];
}

/** 供推荐/情绪模块使用的排列复杂度估计（0–1，越小越简洁）。 */
export function chordComplexity(chord: ChordSymbol): number {
  const quality = qualityById(chord.quality);
  const { extensions, alterations } = qualityColorCounts(quality);
  const tierRank = quality.tier === 'basic' ? 0 : quality.tier === 'extended' ? 1 : 2;
  return Math.min(1, 0.2 * (extensions + alterations) + 0.1 * tierRank);
}
