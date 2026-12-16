/**
 * 和弦识别模块的公开类型（设计稿 4.2、7.9）。
 */
import type { ChordSymbol, KeySig, KeyRelation, Tier } from '../theory';

export interface RecognitionCandidate {
  chord: ChordSymbol;
  /** 罗马数字标记，如 'V7'、'♭VI'、'vi' */
  roman: string;
  /** 0–1；用于界面高可信/多解/信息不足提示，不改变排序 */
  confidence: number;
  /** 模板被输入音级覆盖的权重比例 0–1 */
  coverage: number;
  /** 输入中不属于该和弦模板的音级数 */
  extras: number;
  reasons: string[];
  missingNotes: string[];
  extraNotes: string[];
  /** 模板综合得分（设计稿 4.2.2 公式） */
  score: number;
  bassFit: number;
  keyFit: number;
  complexity: number;
  /** 是否无根音排列（高阶 + 允许根音省略） */
  rootless: boolean;
  /** 信息不足（2 个音级）时的低置信度教学预览 */
  preview: boolean;
  /** 调性关系分类 */
  relation: KeyRelation;
}

export type RecognitionStatus = 'named' | 'insufficient' | 'conflict' | 'nonTertian';

export type ConfidenceLevel = 'high' | 'ambiguous' | 'low';

export interface RecognizeOptions {
  key: KeySig;
  tier: Tier;
  /** 仅高阶档生效：允许根音不在输入中的候选参与排序（设计稿 4.2.2） */
  allowRootOmission?: boolean;
  /** 返回候选上限，默认 3（界面 Top 3） */
  maxCandidates?: number;
}

export interface RecognitionResult {
  status: RecognitionStatus;
  candidates: RecognitionCandidate[];
  top: RecognitionCandidate | null;
  pitchClasses: number[];
  bassPc: number | null;
  /** 冲突三音的音名（如 ['E', 'Eb']），仅 conflict 时有值 */
  conflictNotes: string[];
  /** 更高档位可识别结果的提示（不泄露完整排序），无则为 null */
  hint: string | null;
  message: string;
  confidenceLevel: ConfidenceLevel | null;
}
