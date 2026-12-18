/**
 * 首和弦推荐与下一步推荐（设计稿 4.5.2–4.5.3），含旋律权重混合与可解释理由。
 */
import {
  analyzeChord,
  formatChordSymbol,
  functionLabel,
  type ChordSymbol,
} from '../theory';
import {
  barTicks,
  phraseRangeAt,
  type ChordBlock,
  type EndingMode,
  type KeySig,
  type Project,
} from '../project';
import { inherentEmotion, resolveTargetCurves, scoreChord, type EmotionScore } from '../emotion';
import { voicingCandidates } from '../voicing';
import {
  melodyFitForCandidate,
  type CandidateFit,
  type FitLevel,
  type MelodyNoteResult,
} from '../melody';
import {
  colorFit,
  functionTransition,
  openingPrior,
  cadenceBias,
  candidatePool,
  qualityComplexity,
  rootMotion,
  chordKey,
} from './helpers';
import {
  NEXT_WEIGHTS,
  NOVELTY_RECENCY,
  OPENING_DEFAULT_TARGET,
  OPENING_WEIGHTS,
  PATH_WEIGHTS,
  MELODY_WEIGHT_MAX,
  DEFAULT_NEXT_LIMIT,
  FOCUS_WEIGHTS,
  OPENING_FOCUS_WEIGHTS,
  focusMelodyWeight,
  type RecommendFocus,
} from './tables';

export interface RecommendationMelodyFit {
  value: number;
  level: FitLevel;
  worstNotes: MelodyNoteResult[];
}

export interface Recommendation {
  chord: ChordSymbol;
  voicing: number[];
  roman: string;
  relation: string;
  functionLabel: string;
  predicted: { valence: number; tension: number };
  colorFit: number;
  delta: { valence: number; tension: number };
  directionLabel: string;
  score: number;
  breakdown: Record<string, number>;
  melodyFit: RecommendationMelodyFit | null;
  reasons: string[];
}

function voiceMovement(prev: readonly number[], next: readonly number[]): number {
  if (prev.length === 0) return 0;
  const count = Math.min(prev.length, next.length);
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    total += Math.abs((next[next.length - 1 - i] ?? 0) - (prev[prev.length - 1 - i] ?? 0));
  }
  total += Math.abs(prev.length - next.length) * 2;
  return total / Math.max(1, count);
}

function chooseVoicing(chord: ChordSymbol, prevVoicing: number[] | null | undefined): number[] {
  const candidates = voicingCandidates(chord, { style: 'smooth' });
  if (candidates.length === 0) return [];
  if (!prevVoicing || prevVoicing.length === 0) return candidates[0] ?? [];
  let best = candidates[0] ?? [];
  let bestCost = Infinity;
  for (const candidate of candidates) {
    const cost = voiceMovement(prevVoicing, candidate);
    if (cost < bestCost) {
      bestCost = cost;
      best = candidate;
    }
  }
  return best;
}

function averageOf(pitches: readonly number[]): number {
  if (pitches.length === 0) return 60;
  return pitches.reduce((sum, pitch) => sum + pitch, 0) / pitches.length;
}

function noveltyOf(chord: ChordSymbol, recent: readonly ChordSymbol[], seen: ReadonlySet<string>): number {
  const key = chordKey(chord);
  let penalty = 0;
  for (let i = recent.length - 1; i >= Math.max(0, recent.length - 4); i -= 1) {
    const item = recent[i];
    if (!item || chordKey(item) !== key) continue;
    const distance = recent.length - i;
    if (distance === 1) penalty = Math.max(penalty, NOVELTY_RECENCY.last1);
    else if (distance === 2) penalty = Math.max(penalty, NOVELTY_RECENCY.last2);
    else penalty = Math.max(penalty, NOVELTY_RECENCY.last4);
  }
  const firstUse = seen.has(key) ? 0 : NOVELTY_RECENCY.firstUse;
  return Math.min(1, Math.max(0, 1 - penalty + firstUse));
}

function weightedScore(exploration: number): { wColor: number; wFunc: number; wVL: number; wNovelty: number; wSimple: number } {
  const e = Math.min(1, Math.max(0, exploration));
  return {
    wColor: NEXT_WEIGHTS.colorBase + NEXT_WEIGHTS.colorExplore * e,
    wFunc: NEXT_WEIGHTS.func,
    wVL: NEXT_WEIGHTS.voiceLead,
    wNovelty: NEXT_WEIGHTS.noveltyBase + NEXT_WEIGHTS.noveltyExplore * e,
    wSimple: NEXT_WEIGHTS.simple,
  };
}

function resolveNextWeights(exploration: number, focus?: RecommendFocus) {
  if (!focus || focus === 'balanced') return weightedScore(exploration);
  const preset = FOCUS_WEIGHTS[focus];
  return { wColor: preset.color, wFunc: preset.func, wVL: preset.voiceLead, wNovelty: preset.novelty, wSimple: preset.simple };
}

function describeRootMotion(prev: ChordSymbol, next: ChordSymbol): string {
  const diff = (next.rootPc - prev.rootPc + 12) % 12;
  if (diff === 5) return '向下五度进行';
  if (diff === 2 || diff === 10) return '级进进行';
  if (diff === 3 || diff === 4) return '上行三度色彩变化';
  if (diff === 8 || diff === 9) return '下行三度柔和衔接';
  if (diff === 6) return '三全音意外转折';
  return diff === 0 ? '同根音色彩变化' : '非功能根音进行';
}

function directionLabel(prev: EmotionScore | null, current: EmotionScore): string {
  if (!prev) return '建立基调';
  const dt = current.tension - prev.tension;
  const dv = current.valence - prev.valence;
  if (dt >= 10) return '推向高潮';
  if (dt <= -10) return '释放';
  if (dv >= 8) return '转亮';
  if (dv <= -8) return '转暗';
  return '平稳衔接';
}

function buildFactorReasons(
  factors: { text: string; weight: number }[],
  extra: string[] = [],
): string[] {
  return [...factors].sort((a, b) => b.weight - a.weight).slice(0, 3).map((item) => item.text).concat(extra).slice(0, 4);
}

function toMelodyFit(candidate: CandidateFit | null): RecommendationMelodyFit | null {
  if (!candidate) return null;
  return { value: candidate.value, level: candidate.level, worstNotes: candidate.worstNotes };
}

function findPrevBlock(project: Project, slotStartTick: number): ChordBlock | null {
  // 关键小节等价于首和弦：只看同一乐句内（关键小节之后）的前一个和弦
  const phraseStart = phraseRangeAt(project, slotStartTick).startTick;
  const sorted = [...project.blocks].sort((a, b) => a.startTick - b.startTick);
  let prev: ChordBlock | null = null;
  for (const block of sorted) {
    if (block.startTick < phraseStart) continue;
    if (block.startTick + block.durationTicks <= slotStartTick || block.startTick < slotStartTick) {
      prev = block;
    }
  }
  return prev;
}

function recentChords(project: Project, slotStartTick: number, limit = 4): ChordSymbol[] {
  // 近期和弦同样限定在当前乐句内，不把前置乐句的和弦当作上下文
  const phraseStart = phraseRangeAt(project, slotStartTick).startTick;
  return [...project.blocks]
    .filter((block) => block.startTick >= phraseStart && block.startTick < slotStartTick)
    .sort((a, b) => a.startTick - b.startTick)
    .slice(-limit)
    .map((block) => block.chord);
}

function seenChordKeys(project: Project): Set<string> {
  return new Set([...project.blocks].map((block) => chordKey(block.chord)));
}

export interface OpeningOptions {
  targetV?: number;
  targetT?: number;
  melodyWeight?: number;
  focus?: RecommendFocus;
  limit?: number;
  slotStartTick?: number;
  slotDurationTicks?: number;
}

export interface OpeningResult {
  targetV: number;
  targetT: number;
  recommendations: Recommendation[];
}

/** 首和弦推荐（设计稿 4.5.2）。 */
export function recommendOpeningChords(project: Project, options: OpeningOptions = {}): OpeningResult {
  const key = project.key;
  const targetV = options.targetV ?? OPENING_DEFAULT_TARGET.v;
  const targetT = options.targetT ?? OPENING_DEFAULT_TARGET.t;
  const focus = options.focus;
  const focusWeights = focus && focus !== 'balanced' ? OPENING_FOCUS_WEIGHTS[focus] : OPENING_WEIGHTS;
  const pool = candidatePool(key, project.tier);
  const scored = pool.map((chord) => {
    const inherent = inherentEmotion(chord, key);
    const cf = colorFit(inherent.baseV, inherent.baseT, targetV, targetT);
    const prior = openingPrior(chord, key);
    const simple = 1 - qualityComplexity(chord);
    const novelty = 1 - prior;
    const approx =
      focusWeights.color * cf +
      focusWeights.prior * prior +
      focusWeights.simple * simple +
      focusWeights.novelty * novelty;
    return { chord, approx };
  });
  scored.sort((a, b) => b.approx - a.approx || chordKey(a.chord).localeCompare(chordKey(b.chord)));
  const shortlist = scored.slice(0, 60);
  const slotStart = options.slotStartTick ?? 0;
  const slotDuration = options.slotDurationTicks ?? barTicks(project.timeSignature);
  const melodyWeight = Math.min(MELODY_WEIGHT_MAX, options.melodyWeight ?? focusMelodyWeight(focus, PATH_WEIGHTS.openMelodyWeight));
  const results: Recommendation[] = [];
  for (const entry of shortlist) {
    const chord = entry.chord;
    const inherent = inherentEmotion(chord, key);
    const voicing = chooseVoicing(chord, null);
    const predicted = scoreChord(chord, { key, instrumentId: project.chords.instrumentId, voicing, durationBeats: slotDuration / 960 });
    const cf = colorFit(predicted.valence, predicted.tension, targetV, targetT);
    const prior = openingPrior(chord, key);
    const simple = 1 - qualityComplexity(chord);
    const novelty = 1 - prior;
    let score =
      focusWeights.color * cf +
      focusWeights.prior * prior +
      focusWeights.simple * simple +
      focusWeights.novelty * novelty;
    const melodyFitRaw = melodyFitForCandidate(project, { startTick: slotStart, durationTicks: slotDuration }, chord, {});
    const melodyFit = toMelodyFit(melodyFitRaw);
    if (melodyFitRaw) score = (1 - melodyWeight) * score + melodyWeight * melodyFitRaw.value;
    const analysis = analyzeChord(chord.rootPc, chord.quality, key);
    const factors = [
      { text: `贴合目标 V${Math.round(targetV)}/T${Math.round(targetT)}（色彩贴合 ${Math.round(cf * 100)}%）`, weight: focusWeights.color * cf },
      { text: `开场先验：${analysis.roman} 适合作为乐句起点（${Math.round(prior * 100)}%）`, weight: focusWeights.prior * prior },
      { text: `简洁度 ${Math.round(simple * 100)}%，开场新颖度 ${Math.round(novelty * 100)}%`, weight: focusWeights.simple * simple },
    ];
    const extra: string[] = [];
    if (melodyFit) extra.push(`旋律贴合：${melodyFit.level}（${Math.round(melodyFit.value * 100)}）`);
    results.push({
      chord,
      voicing,
      roman: analysis.roman,
      relation: analysis.relation,
      functionLabel: `${functionLabel(chord.rootPc, chord.quality, key)} · ${analysis.roman}`,
      predicted: { valence: predicted.valence, tension: predicted.tension },
      colorFit: cf,
      delta: { valence: predicted.valence - inherent.baseV, tension: predicted.tension - inherent.baseT },
      directionLabel: '建立基调',
      score,
      breakdown: {
        colorFit: cf,
        openingPrior: prior,
        simplicity: simple,
        novelty,
        melodyFit: melodyFit ? melodyFit.value : 0,
        melodyWeight: melodyFit ? melodyWeight : 0,
      },
      melodyFit,
      reasons: buildFactorReasons(factors, extra),
    });
  }
  results.sort((a, b) => b.score - a.score || formatChordSymbol(a.chord).localeCompare(formatChordSymbol(b.chord)));
  return { targetV, targetT, recommendations: results.slice(0, options.limit ?? DEFAULT_NEXT_LIMIT) };
}

interface NextReasonInput {
  chord: ChordSymbol;
  prevChord: ChordSymbol | null;
  nextChord: ChordSymbol | null;
  key: KeySig;
  predicted: EmotionScore;
  targetV: number;
  targetT: number;
  cf: number;
  fn: number;
  nf: number;
  avgMove: number;
  voiceLead: number;
  novelty: number;
  cad: number;
  wColor: number;
  wVL: number;
  wNovelty: number;
  wPrev: number;
  wNext: number;
  melodyFit: CandidateFit | null;
}

/** 续接推荐的可解释理由（含「前后都看」时的后向衔接）。 */
function buildNextReasons(input: NextReasonInput): string[] {
  const { chord, prevChord, nextChord, key, predicted, targetV, targetT, cf, fn, nf, avgMove, voiceLead } = input;
  const factors = [
    { text: `张力 ${predicted.tension}，贴合目标 V${Math.round(targetV)}/T${Math.round(targetT)}（贴合度 ${Math.round(cf * 100)}%）`, weight: input.wColor * cf },
    prevChord
      ? { text: `${formatChordSymbol(prevChord)}→${formatChordSymbol(chord)}：${describeRootMotion(prevChord, chord)}，${functionLabel(chord.rootPc, chord.quality, key)}`, weight: input.wPrev * fn }
      : { text: `开场先验 ${Math.round(openingPrior(chord, key) * 100)}%`, weight: input.wPrev * fn },
    { text: `上方声部平均移动 ${avgMove.toFixed(1)} 个半音`, weight: input.wVL * voiceLead },
    { text: `近 4 块新颖度 ${Math.round(input.novelty * 100)}%`, weight: input.wNovelty * input.novelty },
  ];
  if (input.cad !== 0) factors.push({ text: input.cad > 0 ? '位于句末，获得终止偏好' : '位于句末，不稳定性略降', weight: Math.abs(input.cad) + 0.2 });
  if (nextChord) {
    factors.push({
      text: `接后续 ${formatChordSymbol(nextChord)}：${describeRootMotion(chord, nextChord)}（衔接 ${Math.round(nf * 100)}%）`,
      weight: input.wNext * nf,
    });
  }
  const extra: string[] = [];
  if (input.melodyFit) {
    const worst = input.melodyFit.worstNotes[0];
    extra.push(`旋律贴合：${input.melodyFit.level}（${Math.round(input.melodyFit.value * 100)}）${worst ? `；${worst.reason}` : ''}`);
  }
  return buildFactorReasons(factors, extra);
}



/** 续接推荐的上下文算法。 */
export type RecommendContext = 'prevOnly' | 'bothSides';

/** 槽位之后最近的既有和弦（用于「前后都看」；不跨越关键小节边界）。 */
function findNextChord(project: Project, slotEndTick: number): ChordSymbol | null {
  const phraseEnd = phraseRangeAt(project, slotEndTick).endTick;
  const next = [...project.blocks]
    .filter((block) => block.startTick >= slotEndTick && block.startTick < phraseEnd)
    .sort((a, b) => a.startTick - b.startTick)[0];
  return next?.chord ?? null;
}

/** 两个和弦之间的衔接度（根音进行 + 功能转移）。 */
function transitionFit(from: ChordSymbol, to: ChordSymbol, key: KeySig): number {
  return 0.5 * rootMotion(from.rootPc, to.rootPc) + 0.5 * functionTransition(from, to, key);
}

export interface NextOptions {
  slotStartTick: number;
  slotDurationTicks: number;
  isLastSlot?: boolean;
  exploration?: number;
  melodyWeight?: number;
  focus?: RecommendFocus;
  ending?: EndingMode;
  limit?: number;
  maxCandidates?: number;
  /** 上下文算法：只看前面（默认）或前后都看（利用槽位之后的既有和弦）。 */
  context?: RecommendContext;
}

export interface NextResult {
  targetV: number;
  targetT: number;
  recommendations: Recommendation[];
  warning?: string;
}

interface NextWeights {
  wColor: number;
  wFunc: number;
  wVL: number;
  wNovelty: number;
  wSimple: number;
}

interface NextShortlistInput {
  targetV: number;
  targetT: number;
  prevChord: ChordSymbol | null;
  weights: NextWeights;
  wPrev: number;
  wNext: number;
  nextFitOf: (chord: ChordSymbol) => number;
  recent: ChordSymbol[];
  seen: ReadonlySet<string>;
  ending: EndingMode;
  isLastSlot: boolean;
}

/** 续接推荐的粗排短名单（含后向衔接近似分）。 */
function buildNextShortlist(project: Project, key: KeySig, input: NextShortlistInput) {
  return candidatePool(key, project.tier)
    .map((chord) => {
      const inherent = inherentEmotion(chord, key);
      const cf = colorFit(inherent.baseV, inherent.baseT, input.targetV, input.targetT);
      const fn = input.prevChord
        ? 0.5 * rootMotion(input.prevChord.rootPc, chord.rootPc) + 0.5 * functionTransition(input.prevChord, chord, key)
        : openingPrior(chord, key);
      const novelty = noveltyOf(chord, input.recent, input.seen);
      const simple = 1 - qualityComplexity(chord);
      const cad = input.isLastSlot ? cadenceBias(chord, key, input.ending) : 0;
      const nf = input.nextFitOf(chord);
      const approx =
        input.weights.wColor * cf +
        input.wPrev * fn +
        input.wNext * nf +
        input.weights.wVL * 0.85 +
        input.weights.wNovelty * novelty +
        input.weights.wSimple * simple +
        cad;
      return { chord, approx, inherent, cf, fn, nf, novelty, simple, cad };
    })
    .sort((a, b) => b.approx - a.approx || chordKey(a.chord).localeCompare(chordKey(b.chord)))
    .slice(0, 70);
}

/** 下一步推荐（设计稿 4.5.3）。 */
export function recommendNextChords(project: Project, options: NextOptions): NextResult {
  const key = project.key;
  const slotStart = options.slotStartTick;
  const slotDuration = options.slotDurationTicks;
  const targets = resolveTargetCurves(project);
  const targetV = targets.valence(slotStart);
  const targetT = targets.tension(slotStart);
  const prevBlock = findPrevBlock(project, slotStart);
  const prevChord = prevBlock?.chord ?? null;
  const prevVoicing = prevBlock ? chooseVoicing(prevBlock.chord, null) : null;
  const prevEmotion = prevChord
    ? scoreChord(prevChord, { key, instrumentId: project.chords.instrumentId, voicing: prevVoicing ?? undefined })
    : null;
  const weights = resolveNextWeights(options.exploration ?? project.recommend.exploration, options.focus);
  // 「前后都看」：把后续既有和弦纳入评分；权重从前向衔接中分出一部分给后向衔接
  const nextChord = options.context === 'bothSides' ? findNextChord(project, slotStart + slotDuration) : null;
  const wPrev = nextChord ? weights.wFunc * 0.62 : weights.wFunc;
  const wNext = nextChord ? weights.wFunc * 0.38 : 0;
  const nextFitOf = (chord: ChordSymbol): number => (nextChord ? transitionFit(chord, nextChord, key) : 0);
  const recent = recentChords(project, slotStart);
  const seen = seenChordKeys(project);
  const ending = options.ending ?? project.recommend.ending;
  const shortlist = buildNextShortlist(project, key, {
    targetV,
    targetT,
    prevChord,
    weights,
    wPrev,
    wNext,
    nextFitOf,
    recent,
    seen,
    ending,
    isLastSlot: options.isLastSlot === true,
  });
  const melodyWeight = Math.min(MELODY_WEIGHT_MAX, options.melodyWeight ?? focusMelodyWeight(options.focus, project.recommend.melodyWeight));
  const results: Recommendation[] = [];
  let melodyNotesCount = 0;
  for (const entry of shortlist) {
    const chord = entry.chord;
    const voicing = chooseVoicing(chord, prevVoicing);
    const predicted = scoreChord(chord, {
      key, instrumentId: project.chords.instrumentId, voicing, prevChord, durationBeats: slotDuration / 960,
    });
    const cf = colorFit(predicted.valence, predicted.tension, targetV, targetT);
    const avgMove = prevVoicing ? voiceMovement(prevVoicing, voicing) : 0;
    const voiceLead = prevVoicing ? Math.exp(-avgMove / 3) : Math.exp(-Math.abs(averageOf(voicing) - 60) / 12);
    const fn = prevChord
      ? 0.5 * rootMotion(prevChord.rootPc, chord.rootPc) + 0.5 * functionTransition(prevChord, chord, key)
      : openingPrior(chord, key);
    let baseScore =
      weights.wColor * cf +
      wPrev * fn +
      wNext * entry.nf +
      weights.wVL * voiceLead +
      weights.wNovelty * entry.novelty +
      weights.wSimple * entry.simple +
      entry.cad;
    const melodyFitRaw = melodyFitForCandidate(project, { startTick: slotStart, durationTicks: slotDuration }, chord, {
      isLastSlot: options.isLastSlot === true,
    });
    if (melodyFitRaw) melodyNotesCount = melodyFitRaw.noteResults.length;
    const melodyFit = toMelodyFit(melodyFitRaw);
    if (melodyFitRaw) baseScore = (1 - melodyWeight) * baseScore + melodyWeight * melodyFitRaw.value;
    const analysis = analyzeChord(chord.rootPc, chord.quality, key);
    const reasons = buildNextReasons({
      chord,
      prevChord,
      nextChord,
      key,
      predicted,
      targetV,
      targetT,
      cf,
      fn,
      nf: entry.nf,
      avgMove,
      voiceLead,
      novelty: entry.novelty,
      cad: entry.cad,
      wColor: weights.wColor,
      wVL: weights.wVL,
      wNovelty: weights.wNovelty,
      wPrev,
      wNext,
      melodyFit: melodyFitRaw,
    });
    results.push({
      chord,
      voicing,
      roman: analysis.roman,
      relation: analysis.relation,
      functionLabel: `${functionLabel(chord.rootPc, chord.quality, key)} · ${analysis.roman}`,
      predicted: { valence: predicted.valence, tension: predicted.tension },
      colorFit: cf,
      delta: { valence: predicted.valence - entry.inherent.baseV, tension: predicted.tension - entry.inherent.baseT },
      directionLabel: directionLabel(prevEmotion, predicted),
      score: baseScore,
      breakdown: {
        colorFit: cf,
        functional: fn,
        nextFit: entry.nf,
        rootMotion: prevChord ? rootMotion(prevChord.rootPc, chord.rootPc) : 0,
        functionTransition: prevChord ? functionTransition(prevChord, chord, key) : 0,
        voiceLead,
        avgVoiceMovement: avgMove,
        novelty: entry.novelty,
        simplicity: entry.simple,
        cadenceBias: entry.cad,
        melodyFit: melodyFitRaw ? melodyFitRaw.value : 0,
        melodyWeight: melodyFitRaw ? melodyWeight : 0,
        wColor: weights.wColor,
        wFunc: wPrev,
        wNext,
        wVL: weights.wVL,
        wNovelty: weights.wNovelty,
        wSimple: weights.wSimple,
      },
      melodyFit,
      reasons,
    });
  }
  results.sort((a, b) => b.score - a.score || formatChordSymbol(a.chord).localeCompare(formatChordSymbol(b.chord)));
  const warning = melodyNotesCount === 1 ? '旋律贴合依据 1 个旋律音' : undefined;
  return { targetV, targetT, recommendations: results.slice(0, options.limit ?? DEFAULT_NEXT_LIMIT), warning };
}
