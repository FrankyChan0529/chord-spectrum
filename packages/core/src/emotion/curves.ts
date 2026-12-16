/**
 * 情绪曲线：单调三次插值、实际/目标曲线采样与贴合度（设计稿 2.5.6、3.8）。
 */
import { barTicks, projectTotalTicks, type ColorTrajectoryPreset, type EmotionCurve, type Project } from '../project';
import { EMOTION_FORMULA, FIT_PARAMS } from './tables';
import { scoreChord, uncertaintyForChord } from './score';

export interface CurvePoint {
  tick: number;
  value: number;
}

export interface SampledCurves {
  ticks: number[];
  realizedV: number[];
  realizedT: number[];
  targetV: number[];
  targetT: number[];
  totalTicks: number;
  fit: number;
}

/** 单调三次 Hermite 插值（Fritsch–Carlson），不过冲；输入点按 x 去重排序。 */
export function monotoneInterpolate(points: readonly CurvePoint[]): (x: number) => number {
  const cleaned = [...points].sort((a, b) => a.tick - b.tick);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const point of cleaned) {
    if (xs.length > 0 && xs[xs.length - 1] === point.tick) {
      ys[ys.length - 1] = point.value;
    } else {
      xs.push(point.tick);
      ys.push(point.value);
    }
  }
  const n = xs.length;
  if (n === 0) return () => 50;
  if (n === 1) return () => ys[0] ?? 50;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    slopes.push(((ys[i + 1] ?? 0) - (ys[i] ?? 0)) / ((xs[i + 1] ?? 0) - (xs[i] ?? 0)));
  }
  const tangents: number[] = new Array<number>(n).fill(0);
  tangents[0] = slopes[0] ?? 0;
  tangents[n - 1] = slopes[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i += 1) {
    const prev = slopes[i - 1] ?? 0;
    const next = slopes[i] ?? 0;
    tangents[i] = prev * next <= 0 ? 0 : (prev + next) / 2;
    if (prev !== 0 && Math.abs(tangents[i] ?? 0) > 3 * Math.abs(prev)) tangents[i] = 3 * prev;
  }
  return (x: number): number => {
    if (x <= (xs[0] ?? 0)) return ys[0] ?? 50;
    if (x >= (xs[n - 1] ?? 0)) return ys[n - 1] ?? 50;
    let index = 0;
    while (index < n - 2 && x > (xs[index + 1] ?? Infinity)) index += 1;
    const x0 = xs[index] ?? 0;
    const x1 = xs[index + 1] ?? x0 + 1;
    const y0 = ys[index] ?? 0;
    const y1 = ys[index + 1] ?? y0;
    const m0 = tangents[index] ?? 0;
    const m1 = tangents[index + 1] ?? 0;
    const h = x1 - x0;
    const t = (x - x0) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return Math.min(100, Math.max(0, h00 * y0 + h10 * h * m0 + h01 * y1 + h11 * h * m1));
  };
}

/** 沉降衰减值：按功能不稳定度 U 分段（设计稿 2.5.6）。 */
export function decayForU(u: number): number {
  if (u <= 10) return 10;
  if (u < 50) return 6;
  return 2;
}

/** 由和弦块、排列与前后关系生成实际曲线的控制点。 */
export function buildRealizedPoints(project: Project): CurvePoint[] {
  const sorted = [...project.blocks].sort((a, b) => a.startTick - b.startTick);
  const points: CurvePoint[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const block = sorted[index];
    if (!block) continue;
    const prev = index > 0 ? sorted[index - 1]?.chord ?? null : null;
    const next = sorted[index + 1]?.chord ?? null;
    const voicing = block.notes.length > 0 ? block.notes.map((note) => note.pitch) : undefined;
    const score = scoreChord(block.chord, {
      key: project.key,
      instrumentId: project.chords.instrumentId,
      voicing,
      prevChord: prev,
      nextChord: next,
      durationBeats: block.durationTicks / 960,
    });
    points.push({ tick: block.startTick, value: score.valence }, { tick: block.startTick + 0.0001, value: score.tension });
    // 为避免 V/T 混在一个控制点数组，直接用两个数组在下游分开处理；此处仅用于真实点概念
    const u = uncertaintyForChord(block.chord, project.key);
    const settleTick = block.startTick + Math.round(block.durationTicks * EMOTION_FORMULA.settleRatio);
    if (block.durationTicks >= EMOTION_FORMULA.settleMinBeats * 960) {
      const settleT = Math.max(0, score.tension - decayForU(u));
      points[points.length - 1] = { tick: settleTick, value: settleT };
    }
    void next;
  }
  return points;
}

/** 分别构建实际 V 与实际 T 的控制点序列。 */
export function buildRealizedCurves(project: Project): { valence: CurvePoint[]; tension: CurvePoint[] } {
  const sorted = [...project.blocks].sort((a, b) => a.startTick - b.startTick);
  const valence: CurvePoint[] = [];
  const tension: CurvePoint[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const block = sorted[index];
    if (!block) continue;
    const prev = index > 0 ? sorted[index - 1]?.chord ?? null : null;
    const next = sorted[index + 1]?.chord ?? null;
    const voicing = block.notes.length > 0 ? block.notes.map((note) => note.pitch) : undefined;
    const score = scoreChord(block.chord, {
      key: project.key,
      instrumentId: project.chords.instrumentId,
      voicing,
      prevChord: prev,
      nextChord: next,
      durationBeats: block.durationTicks / 960,
    });
    valence.push({ tick: block.startTick, value: score.valence });
    tension.push({ tick: block.startTick, value: score.tension });
    if (block.durationTicks >= EMOTION_FORMULA.settleMinBeats * 960) {
      const u = uncertaintyForChord(block.chord, project.key);
      const settleTick = block.startTick + Math.round(block.durationTicks * EMOTION_FORMULA.settleRatio);
      tension.push({ tick: settleTick, value: Math.max(0, score.tension - decayForU(u)) });
      valence.push({ tick: settleTick, value: score.valence });
    }
  }
  return { valence, tension };
}

function normalizedCurve(curve: EmotionCurve | undefined): CurvePoint[] {
  if (!curve || curve.points.length === 0) return [];
  return curve.points.map((point) => ({ tick: point.tick, value: point.value }));
}

/** 当前目标曲线（未手动编辑时跟随实际曲线）。 */
export function resolveTargetCurves(project: Project): { valence: (x: number) => number; tension: (x: number) => number } {
  const realized = buildRealizedCurves(project);
  if (!project.emotion.userEdited) {
    return {
      valence: monotoneInterpolate(realized.valence),
      tension: monotoneInterpolate(realized.tension),
    };
  }
  const targetV = normalizedCurve(project.emotion.target.valence);
  const targetT = normalizedCurve(project.emotion.target.tension);
  return {
    valence: monotoneInterpolate(targetV.length > 0 ? targetV : realized.valence),
    tension: monotoneInterpolate(targetT.length > 0 ? targetT : realized.tension),
  };
}

/** 采样 0..totalTicks 的实际与目标曲线（1/4 拍步长），并计算贴合度。 */
export function sampleProjectCurves(project: Project, fromTick = 0, toTick?: number): SampledCurves {
  const total = Math.max(1, projectTotalTicks(project));
  const end = toTick ?? total;
  const realized = buildRealizedCurves(project);
  const realizedV = monotoneInterpolate(realized.valence);
  const realizedT = monotoneInterpolate(realized.tension);
  const targets = resolveTargetCurves(project);
  const step = EMOTION_FORMULA.sampleTicks;
  const ticks: number[] = [];
  const realizedVArr: number[] = [];
  const realizedTArr: number[] = [];
  const targetVArr: number[] = [];
  const targetTArr: number[] = [];
  for (let tick = fromTick; tick < end; tick += step) {
    ticks.push(tick);
    realizedVArr.push(round1(realizedV(tick)));
    realizedTArr.push(round1(realizedT(tick)));
    targetVArr.push(round1(targets.valence(tick)));
    targetTArr.push(round1(targets.tension(tick)));
  }
  const fit = computeFitFromSamples(realizedVArr, realizedTArr, targetVArr, targetTArr);
  return {
    ticks,
    realizedV: realizedVArr,
    realizedT: realizedTArr,
    targetV: targetVArr,
    targetT: targetTArr,
    totalTicks: total,
    fit,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** 根据采样数组计算 0–100 贴合度（RMSE 指数公式）。 */
export function computeFitFromSamples(
  realizedV: readonly number[],
  realizedT: readonly number[],
  targetV: readonly number[],
  targetT: readonly number[],
): number {
  const n = Math.min(realizedV.length, realizedT.length, targetV.length, targetT.length);
  if (n === 0) return 100;
  let sumV = 0;
  let sumT = 0;
  for (let i = 0; i < n; i += 1) {
    const dv = (realizedV[i] ?? 0) - (targetV[i] ?? 0);
    const dt = (realizedT[i] ?? 0) - (targetT[i] ?? 0);
    sumV += dv * dv;
    sumT += dt * dt;
  }
  const rmseV = Math.sqrt(sumV / n);
  const rmseT = Math.sqrt(sumT / n);
  const exponent = (rmseV / FIT_PARAMS.vScale) ** 2 + (rmseT / FIT_PARAMS.tScale) ** 2;
  return Math.round(100 * Math.exp(-FIT_PARAMS.coeff * exponent));
}

/** 指定 tick 处的实际/目标 V、T 值。 */
export function emotionAt(project: Project, tick: number): { realizedV: number; realizedT: number; targetV: number; targetT: number } {
  const realized = buildRealizedCurves(project);
  const targets = resolveTargetCurves(project);
  const rv = monotoneInterpolate(realized.valence);
  const rt = monotoneInterpolate(realized.tension);
  return {
    realizedV: rv(tick),
    realizedT: rt(tick),
    targetV: targets.valence(tick),
    targetT: targets.tension(tick),
  };
}

/** 把色彩走向预设锚点映射到作用域 tick，生成可写入 emotion.target 的对象。 */
export function presetToTarget(
  preset: ColorTrajectoryPreset,
  startTick: number,
  endTick: number,
): { valence: EmotionCurve; tension: EmotionCurve; presetId: string } {
  const span = Math.max(1, endTick - startTick);
  const mapAnchors = (anchors: { pos: number; value: number }[]): EmotionCurve => ({
    points: anchors.map((anchor) => ({
      tick: Math.round(startTick + anchor.pos * span),
      value: Math.round(anchor.value),
    })),
  });
  return { valence: mapAnchors(preset.v), tension: mapAnchors(preset.t), presetId: preset.id };
}

/** 作用域默认结束位置：乐句总长或最后块结束。 */
export function defaultEmotionScope(project: Project): { startTick: number; endTick: number } {
  const end = Math.max(projectTotalTicks(project), barTicks(project.timeSignature));
  return { startTick: 0, endTick: end };
}
