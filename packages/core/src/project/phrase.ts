/**
 * 乐句切分（关键小节，设计约束：关键小节与首和弦等价）。
 * 切分基点 = 第 1 小节与所有关键小节；关键小节起始处开新乐句，
 * 其前面的所有和弦不会被并入该乐句，两段在推荐/切分逻辑上互相独立。
 */
import { barTicks } from './defaults';
import type { Project } from './types';

/** 归一化关键小节：只保留 [0, phraseBars-1] 内的整数，升序去重。 */
export function normalizeKeyBars(bars: readonly number[] | undefined, phraseBars: number): number[] {
  if (!Array.isArray(bars) || !(phraseBars >= 1)) return [];
  const unique = new Set<number>();
  for (const value of bars) {
    if (!Number.isFinite(value)) continue;
    const index = Math.round(value);
    if (index < 0 || index > phraseBars - 1) continue;
    unique.add(index);
  }
  return [...unique].sort((a, b) => a - b);
}

/** 关键小节对应的起始 tick（含第 1 小节）。 */
export function phraseBoundaryTicks(project: Project): number[] {
  const bar = barTicks(project.timeSignature);
  const bars = normalizeKeyBars(project.phraseKeyBars, project.phraseBars);
  const starts = new Set<number>([0]);
  for (const index of bars) starts.add(index * bar);
  return [...starts].sort((a, b) => a - b);
}

/** 乐句总长 tick（乐句长度与内容结束的较大值）。 */
export function phraseEndTick(project: Project): number {
  const bar = barTicks(project.timeSignature);
  const phraseTicks = project.phraseBars * bar;
  const contentEnd = project.blocks.reduce((max, block) => Math.max(max, block.startTick + block.durationTicks), 0);
  return Math.max(phraseTicks, contentEnd);
}

/** tick 所在乐句的区间 [startTick, endTick)；关键小节起始处即为新乐句开头。 */
export function phraseRangeAt(project: Project, tick: number): { startTick: number; endTick: number; isKeyBarStart: boolean } {
  const boundaries = phraseBoundaryTicks(project);
  const end = phraseEndTick(project);
  const safeTick = Math.max(0, Math.round(tick));
  let startTick = boundaries[0] ?? 0;
  for (const boundary of boundaries) {
    if (boundary <= safeTick) startTick = boundary;
    else break;
  }
  const nextBoundary = boundaries.find((boundary) => boundary > safeTick);
  const endTick = Math.max(startTick + 1, Math.min(end, nextBoundary ?? end));
  return { startTick, endTick, isKeyBarStart: startTick === safeTick && boundaries.includes(startTick) };
}

/** 完整乐句切分列表（从第 1 小节起，到乐句末尾结束）。 */
export function phraseSegments(project: Project): { startTick: number; endTick: number; keyBar: number }[] {
  const bar = barTicks(project.timeSignature);
  const boundaries = phraseBoundaryTicks(project);
  const end = phraseEndTick(project);
  return boundaries
    .filter((boundary) => boundary < end)
    .map((boundary, index) => ({
      startTick: boundary,
      endTick: Math.min(end, boundaries[index + 1] ?? end),
      keyBar: boundary / bar,
    }));
}

/** 指定小节是否为关键小节。 */
export function isKeyBar(project: Project, barIndex: number): boolean {
  return normalizeKeyBars(project.phraseKeyBars, project.phraseBars).includes(Math.round(barIndex));
}
