import { useProjectStore } from '../store/projectStore';
import { formatChordSymbol } from '@chordspec/core/theory';

export function RecommendPanel() {
  const store = useProjectStore();
  const { recommendations, plans, recMode } = store;
  const hasResults = recommendations.length > 0 || plans.length > 0;

  return (
    <section className="panel">
      <h2>
        <span>推荐与重配</span>
        <span className="hint">
          {recMode === 'opening' && '首和弦'}
          {recMode === 'next' && `下一和弦（第 ${Math.floor(store.recommendSlotStart / 3840) + 1} 小节）`}
          {recMode === 'reharmonize' && '按曲线重配'}
          {recMode === 'melodyChords' && '为旋律配和弦'}
        </span>
      </h2>
      <div className="row">
        <button onClick={store.runOpeningRecommendations}>首和弦推荐</button>
        <button onClick={store.runNextRecommendations}>下一和弦推荐</button>
        <button onClick={store.runReharmonize}>按曲线重配</button>
        <button onClick={store.runMelodyChords}>为旋律配和弦</button>
      </div>
      {store.lastAppliedPlanSnapshot && (
        <button className="ghost small" onClick={store.revertLastPlan}>还原应用前的和弦（A/B 对比）</button>
      )}
      {!hasResults && (
        <div className="dim">
          在已有和弦末尾继续推荐下一步，或应用色彩走向预设后按曲线重配整句；绘制旋律后可「为旋律配和弦」。
        </div>
      )}
      {recommendations.length > 0 && (
        <div className="scroll-y" data-testid="recommend-list">
          {recommendations.map((rec, index) => (
            <div key={`${rec.chord.rootPc}-${rec.chord.quality}-${index}`} className="candidate">
              <div className="candidate-head">
                <div>
                  <span className="chord-name" style={{ fontSize: 15 }}>{formatChordSymbol(rec.chord)}</span>
                  <span className="chip" style={{ marginLeft: 6 }}>{rec.roman}</span>
                  <span className="chip accent" style={{ marginLeft: 4 }}>{rec.directionLabel}</span>
                </div>
                <span className="dim mono">{Math.round(rec.score * 100)}%</span>
              </div>
              <div className="dim">
                V {rec.predicted.valence} / T {rec.predicted.tension} · 色彩贴合 {Math.round(rec.colorFit * 100)}%
                {rec.melodyFit ? ` · 旋律贴合 ${rec.melodyFit.level} ${Math.round(rec.melodyFit.value * 100)}` : ''}
              </div>
              <ul className="reasons">
                {rec.reasons.slice(0, 3).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <div className="row">
                <button className={index === 0 ? 'primary small' : 'small'} onClick={() => store.applyRecommendation(rec)}>
                  采用该和弦
                </button>
                <button className="small ghost" onClick={() => store.previewChord(rec.voicing.length > 0 ? rec.voicing : [60, 64, 67])}>
                  试听
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {plans.length > 0 && (
        <div className="scroll-y" data-testid="plan-list">
          {plans.map((plan, index) => (
            <div key={plan.id} className="plan-card">
              <div className="candidate-head">
                <span className="plan-chords">{plan.chords.map(formatChordSymbol).join(' – ')}</span>
                <span className="dim mono">{Math.round(plan.score * 100)}%</span>
              </div>
              <div className="row tight">
                <span className="chip good">情绪贴合 {plan.emotionFit}%</span>
                {plan.melodyFit !== null && <span className="chip accent">旋律 {plan.melodyLevel} · {Math.round(plan.melodyFit * 100)}</span>}
                <span className="chip tension">峰值 T {Math.round(plan.peakTension.value)}（槽 {plan.peakTension.slotIndex + 1}）</span>
                <span className="chip">变化 {plan.changedSlotCount} 槽</span>
              </div>
              <ul className="reasons">
                {plan.reasons.slice(0, 3).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <div className="row">
                <button className={index === 0 ? 'primary small' : 'small'} onClick={() => store.applyPlan(plan)}>
                  应用方案
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
