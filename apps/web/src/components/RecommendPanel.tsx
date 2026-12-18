import { useEffect, useRef } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type RecommendTab } from '../store/uiStore';
import { formatChordSymbol } from '@chordspec/core/theory';
import { barTicks } from '@chordspec/core/project';
import type { PlanResult, Recommendation } from '@chordspec/core/recommend';
import { inspectChordOption } from '../store/inspect';

type Focus = 'balanced' | 'curve' | 'melody' | 'connection' | 'novelty';

const FOCUS_OPTIONS: { id: Focus; label: string; hint: string }[] = [
  { id: 'balanced', label: '均衡', hint: '色彩、功能、声部、新颖度均衡参考' },
  { id: 'curve', label: '曲线优先', hint: '优先贴合目标 V/T 情绪曲线' },
  { id: 'melody', label: '旋律优先', hint: '提高旋律—和弦贴合权重（最高 0.5）' },
  { id: 'connection', label: '衔接优先', hint: '优先与上一个和弦的根音进行、功能与声部衔接' },
  { id: 'novelty', label: '新颖优先', hint: '减少重复，优先近 4 个和弦中未出现的色彩' },
];

function scoreOf(value: number | undefined): number {
  return Math.max(0, Math.min(100, Math.round((value ?? 0) * 100)));
}

function SingleResultCard({
  rec,
  index,
  onApply,
  onPreview,
  onInspect,
}: {
  rec: Recommendation;
  index: number;
  onApply: () => void;
  onPreview: () => void;
  onInspect: () => void;
}) {
  const functional = rec.breakdown.functional ?? rec.breakdown.openingPrior;
  return (
    <div
      className="candidate pickable"
      data-testid={`recommend-candidate-${index}`}
      data-tip="单击在右侧检视器分析；双击采用该和弦（与和弦库参考卡一致）"
      onClick={onInspect}
      onDoubleClick={onApply}
    >
      <div className="candidate-head">
        <div>
          <span className="chord-name" style={{ fontSize: 15 }}>{formatChordSymbol(rec.chord)}</span>
          <span className="chip" style={{ marginLeft: 6 }}>{rec.roman}</span>
          <span className="chip accent" style={{ marginLeft: 4 }}>{rec.directionLabel}</span>
        </div>
        <span className="chip accent mono" data-tip="统一推荐分（0–100），各模式采用同一展示口径">推荐分 {scoreOf(rec.score)}</span>
      </div>
      <div className="row tight">
        <span className="chip">色彩 {scoreOf(rec.breakdown.colorFit)}</span>
        <span className="chip">功能 {scoreOf(functional)}</span>
        <span className="chip">声部 {scoreOf(rec.breakdown.voiceLead)}</span>
        <span className="chip">新颖 {scoreOf(rec.breakdown.novelty)}</span>
        {(rec.breakdown.nextFit ?? 0) > 0 && <span className="chip good">后接 {scoreOf(rec.breakdown.nextFit)}</span>}
        {rec.melodyFit && <span className="chip accent">旋律 {scoreOf(rec.melodyFit.value)}</span>}
      </div>
      <div className="dim">V {rec.predicted.valence} / T {rec.predicted.tension} · 色彩贴合 {Math.round(rec.colorFit * 100)}%</div>
      <ul className="reasons">
        {rec.reasons.slice(0, 3).map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="row" onDoubleClick={(event) => event.stopPropagation()}>
        <button
          className={index === 0 ? 'primary small' : 'small'}
          onClick={(event) => { event.stopPropagation(); onApply(); }}
          data-tip="采用该和弦并写入推荐槽位，同时应用其候选排列"
        >
          采用该和弦
        </button>
        <button className="small ghost" onClick={(event) => { event.stopPropagation(); onPreview(); }} data-tip="试听该推荐的候选排列">试听</button>
        <button className="small ghost" onClick={(event) => { event.stopPropagation(); onInspect(); }} data-tip="在右侧检视器分析并与当前小节和弦对比">检视</button>
      </div>
    </div>
  );
}

function PlanResultCard({
  plan,
  index,
  stale,
  onApply,
  onInspect,
}: {
  plan: PlanResult;
  index: number;
  stale: boolean;
  onApply: () => void;
  onInspect: (chordIndex: number) => void;
}) {
  return (
    <div
      className="plan-card pickable"
      data-testid={`plan-card-${index}`}
      data-tip="单击和弦名可在检视器单独分析；双击整张方案卡直接应用（与和弦库双击快速添加一致）"
      onDoubleClick={onApply}
    >
      <div className="plan-chords" onDoubleClick={(event) => event.stopPropagation()}>
        {plan.chords.map((chord, chordIndex) => (
          <span key={`${plan.id}-${chordIndex}`}>
            <button type="button" className="plan-chord-btn" data-tip="在检视器分析该方案中的和弦" onClick={() => onInspect(chordIndex)}>
              {formatChordSymbol(chord)}
            </button>
            {chordIndex < plan.chords.length - 1 ? ' – ' : ''}
          </span>
        ))}
      </div>
      <div className="candidate-head">
        <span className="chip accent mono" data-tip="整句统一推荐分（与单步推荐同一展示口径）">推荐分 {scoreOf(plan.score)}</span>
        <span className="chip good">情绪贴合 {plan.emotionFit}%</span>
      </div>
      <div className="row tight">
        <span className="chip">色彩 {scoreOf(plan.breakdown.colorMean)}</span>
        <span className="chip">功能 {scoreOf(plan.breakdown.functionalMean)}</span>
        <span className="chip">声部 {scoreOf(plan.breakdown.voiceLeadMean)}</span>
        {plan.melodyFit !== null && <span className="chip accent">旋律 {plan.melodyLevel} {scoreOf(plan.melodyFit)}</span>}
        <span className="chip tension">峰值 T {Math.round(plan.peakTension.value)}（槽 {plan.peakTension.slotIndex + 1}）</span>
        <span className="chip">变化 {plan.changedSlotCount} 槽</span>
      </div>
      <ul className="reasons">
        {plan.reasons.slice(0, 3).map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="row" onDoubleClick={(event) => event.stopPropagation()}>
        <button
          className={index === 0 ? 'primary small' : 'small'}
          disabled={stale}
          onClick={onApply}
          data-tip={stale ? '上下文已变化，请重新生成方案' : '应用整句方案：替换未锁定和弦块并自动重排/填充伴奏，旋律轨保持不变'}
        >
          应用方案
        </button>
      </div>
    </div>
  );
}

export function RecommendPanel() {
  const store = useProjectStore();
  const { recommendations, plans, recMode, recommendStale, recommendFocus } = store;
  const tab = useUiStore((state) => state.recommendTab);
  const setTab = useUiStore((state) => state.setRecommendTab);
  const bar = barTicks(store.project.timeSignature);
  const slotBar = Math.floor(store.recommendSlotStart / bar) + 1;
  const autoOpening = store.recommendAutoMode === 'opening';
  const slotIsKeyBar = (store.project.phraseKeyBars ?? []).includes(slotBar - 1);
  const runSlotRecommendations = store.runSlotRecommendations;
  const primedRef = useRef(false);
  // 单步推荐不提示「上下文已变化」：项目一改就按最新上下文静默重算；
  // 打开单步推荐页时若还没有候选，也自动为当前小节补一次推荐。
  useEffect(() => {
    if (tab !== 'single') {
      primedRef.current = false;
      return;
    }
    if (recommendations.length > 0) {
      if (recommendStale && (recMode === 'opening' || recMode === 'next')) runSlotRecommendations({ silent: true });
      return;
    }
    if (primedRef.current) return;
    primedRef.current = true;
    runSlotRecommendations({ silent: true });
  }, [tab, recommendStale, recommendations.length, recMode, runSlotRecommendations]);
  const hint =
    recMode === 'opening' ? `首和弦推荐（第 ${slotBar} 小节）` :
    recMode === 'next' ? `续接推荐（第 ${slotBar} 小节 · ${store.recommendContext === 'bothSides' ? '前后都看' : '只看前面'}）` :
    recMode === 'reharmonize' ? '按曲线重配方案' :
    recMode === 'melodyChords' ? '为旋律配和弦方案' : `槽位 · 第 ${slotBar} 小节`;
  const inspect = (chord: Parameters<typeof inspectChordOption>[0], label: string) => inspectChordOption(chord, label, 'recommendation');
  const run = (next: RecommendTab, action: () => void) => {
    setTab(next);
    action();
  };
  return (
    <section className="panel">
      <div className="panel-head">
        <h2><span>推荐与重配</span><span className="hint">{hint}</span></h2>
        <div className="segmented" role="tablist" aria-label="推荐类型">
          <button role="tab" aria-selected={tab === 'single'} className={tab === 'single' ? 'active' : ''} onClick={() => setTab('single')}>单步推荐</button>
          <button role="tab" aria-selected={tab === 'plans'} className={tab === 'plans' ? 'active' : ''} onClick={() => setTab('plans')}>整句重配</button>
        </div>
        {tab === 'single' ? (
          <>
            <div className="row tight" role="group" aria-label="推荐依据">
              <span className="toolbar-label">依据</span>
              {FOCUS_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  className={recommendFocus === option.id ? 'primary small' : 'small'}
                  aria-pressed={recommendFocus === option.id}
                  data-tip={option.hint}
                  onClick={() => store.setRecommendFocus(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="row tight recommend-slot-row" role="group" aria-label="推荐槽位与上下文">
              <span className="chip mono" data-tip="推荐槽位跟随时间轴选中的小节/和弦块（点击小节即可切换）">
                槽位 · 第 {slotBar} 小节
              </span>
              <span className={`chip${autoOpening ? ' accent' : ''}`} data-tip="同一乐句内前面没有和弦（或本小节是关键小节）时按首和弦算法；否则按续接算法">
                {autoOpening ? '首和弦' : '续接'}
              </span>
              <button
                className={`small${slotIsKeyBar ? ' primary' : ''}`}
                data-testid="toggle-key-bar"
                aria-pressed={slotIsKeyBar}
                disabled={slotBar <= 1}
                data-tip={slotBar <= 1 ? '第 1 小节本身就是乐句起点' : slotIsKeyBar ? '取消该小节的关键小节标记' : '把该小节设为关键小节：与首和弦等价，前面的和弦不再并入该乐句'}
                onClick={store.toggleKeyBar}
              >
                {slotIsKeyBar ? '取消关键小节' : '设为关键小节'}
              </button>
              {!autoOpening && (
                <>
                  <button
                    className={`small${store.recommendContext === 'prevOnly' ? ' primary' : ''}`}
                    aria-pressed={store.recommendContext === 'prevOnly'}
                    data-tip="单边推荐：只看前面的和弦，延续已写好的和声走向"
                    onClick={() => store.setRecommendContext('prevOnly')}
                  >
                    只看前面
                  </button>
                  <button
                    className={`small${store.recommendContext === 'bothSides' ? ' primary' : ''}`}
                    aria-pressed={store.recommendContext === 'bothSides'}
                    data-tip="前后都看：同时兼顾后续既有和弦的衔接（把后一个和弦纳入评分）"
                    onClick={() => store.setRecommendContext('bothSides')}
                  >
                    前后都看
                  </button>
                </>
              )}
            </div>
            <div className="dim small">选中小节后自动给出 Top 5 候选，无需手动触发；点击空白小节可从该处续写。</div>
          </>
        ) : (
          <div className="row tight" role="group" aria-label="整句生成与重配">
            <button onClick={() => run('plans', store.runReharmonize)} data-tip="按目标情绪曲线用束搜索重配整句和弦（需先编辑目标曲线或应用色彩走向预设）">按曲线重配</button>
            <button onClick={() => run('plans', store.runMelodyChords)} data-tip="根据旋律轨的音符与和弦贴合度搜索 Top 5 配和弦方案；应用时旋律不变">为旋律配和弦</button>
            {store.lastAppliedPlanSnapshot && (
              <button className="ghost small" onClick={store.revertLastPlan} data-tip="撤销上次应用的整句方案，方便 A/B 对比">还原应用前</button>
            )}
          </div>
        )}
      </div>
      {recommendStale && tab === 'plans' && (
        <div className="candidate" data-testid="recommend-stale">
          <span className="chip warn">上下文已变化</span>
          <span className="dim">项目已修改，当前方案可能已过期；请重新生成后再应用。</span>
        </div>
      )}
      {tab === 'single' ? (
        recommendations.length === 0 ? (
          <div className="dim">在时间轴写入和弦后，用首和弦/下一和弦推荐单步搭建；单击候选卡在右侧检视器对比，双击候选卡直接采用（与和弦库一致）。</div>
        ) : (
          <div className="recommend-scroll" data-testid="recommend-list">
            {recommendations.map((rec, index) => (
              <SingleResultCard
                key={`${rec.chord.rootPc}-${rec.chord.quality}-${index}`}
                rec={rec}
                index={index}
                onApply={() => store.applyRecommendation(rec)}
                onPreview={() => store.previewChord(rec.voicing.length > 0 ? rec.voicing : [60, 64, 67])}
                onInspect={() => inspect(rec.chord, `推荐 ${index + 1}`)}
              />
            ))}
          </div>
        )
      ) : (
        plans.length === 0 ? (
          <div className="dim">先编辑目标曲线，或先绘制/生成旋律，再生成整句方案；单击方案中的和弦名可在检视器分析，双击方案卡直接应用（与和弦库双击快速添加一致）。</div>
        ) : (
          <div className="recommend-scroll" data-testid="plan-list">
            {plans.map((plan, index) => (
              <PlanResultCard
                key={plan.id}
                plan={plan}
                index={index}
                stale={recommendStale}
                onApply={() => store.applyPlan(plan)}
                onInspect={(chordIndex) => inspect(plan.chords[chordIndex]!, `方案 ${index + 1} · 第 ${chordIndex + 1} 和弦`)}
              />
            ))}
          </div>
        )
      )}
    </section>
  );
}
