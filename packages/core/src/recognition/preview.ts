/**
 * 信息不足与冲突提示（设计稿 4.2.4）：
 * 0/1 个音级不给和弦；2 个音级给出低置信度三和弦方向预览；同时有大/小三度判定冲突。
 */
import { PREVIEW_CONFIDENCE_CAP } from './tables';
import { evaluateTemplate } from './score';
import { toRecognitionCandidate } from './reasons';
import type { RecognitionResult } from './types';
import { pcOf, pitchToNoteName, prefersFlats, qualityById, spellPcInKey, withPrettyAccidentals, type KeySig } from '../theory';

export interface TwoPcPreviewArgs {
  pitches: number[];
  pcs: number[];
  bassPc: number;
  key: KeySig;
  maxCandidates: number;
}

/** 为 2 个音级生成大/小三七和弦低置信度预览（以最低音为根音方向）。 */
export function buildTwoPcPreview(args: TwoPcPreviewArgs): RecognitionResult {
  const { pitches, pcs, bassPc, key, maxCandidates } = args;
  const inputSet = new Set(pcs);
  const previews = (['maj', 'min'] as const)
    .map((qualityId) => {
      const raw = evaluateTemplate({
        inputPcs: inputSet,
        bassPc,
        rootPc: bassPc,
        quality: qualityById(qualityId),
        key,
        rootless: false,
        allowSlash: false,
      });
      if (!raw) return null;
      const confidence = Math.min(PREVIEW_CONFIDENCE_CAP, 0.7 * Math.max(0, raw.coverage - 0.28 * raw.extras));
      return toRecognitionCandidate(raw, pcs, key, { confidence, preview: true });
    })
    .filter((candidate) => candidate !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCandidates);

  const noteNames = pitches.map((pitch) => pitchToNoteName(pitch, prefersFlats(key))).join('、');
  const majorThird = withPrettyAccidentals(spellPcInKey(pcOf(bassPc + 4), key));
  const minorThird = withPrettyAccidentals(spellPcInKey(pcOf(bassPc + 3), key));
  return {
    status: 'insufficient',
    candidates: previews,
    top: null,
    pitchClasses: pcs,
    bassPc,
    conflictNotes: [],
    hint: null,
    message: `仅选中 2 个音级（${noteNames}），缺少三音信息，无法确定和弦；可补选 ${majorThird}（大三和弦方向）或 ${minorThird}（小三和弦方向）`,
    confidenceLevel: 'low',
  };
}

export interface ConflictInfo {
  rootPc: number;
  majorThird: string;
  minorThird: string;
}

/**
 * 检测低音（根音位置）是否同时存在大三度与小三度（设计稿 4.2.3 冲突样例）。
 * 只针对低音判定，避免把变化属或扩展和弦内部的其他音程误判为冲突三音。
 */
export function detectThirdConflict(pcs: readonly number[], key: KeySig, bassPc: number): ConflictInfo | null {
  const set = new Set(pcs);
  const major = pcOf(bassPc + 4);
  const minor = pcOf(bassPc + 3);
  if (!set.has(major) || !set.has(minor)) return null;
  // 变化属的 ♯9 与大三音同时出现属于合法变化和弦（如 7♯9 / 7alt）：
  // 判定为「根音 + 大三音 + 小七音」同时存在时交由正常评分识别。
  if (set.has(pcOf(bassPc + 10))) return null;
  return {
    rootPc: bassPc,
    majorThird: spellPcInKey(major, key),
    minorThird: spellPcInKey(minor, key),
  };
}

/** 构造冲突结果：不命名，给出冲突音说明。 */
export function buildConflictResult(pcs: number[], bassPc: number, conflict: ConflictInfo): RecognitionResult {
  const major = withPrettyAccidentals(conflict.majorThird);
  const minor = withPrettyAccidentals(conflict.minorThird);
  return {
    status: 'conflict',
    candidates: [],
    top: null,
    pitchClasses: pcs,
    bassPc,
    conflictNotes: [conflict.majorThird, conflict.minorThird],
    hint: null,
    message: `同时包含大三度与小三度（${major} 与 ${minor}），无法唯一命名；请检查是否有冲突音`,
    confidenceLevel: null,
  };
}
