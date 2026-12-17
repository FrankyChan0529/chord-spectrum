import { useProjectStore } from '../store/projectStore';
import { formatChordSymbol } from '@chordspec/core/theory';
import { barTicks } from '@chordspec/core/project';

export function RecommendPanel() {
  const store = useProjectStore();
  const { recommendations, plans, recMode } = store;
  const hasResults = recommendations.length > 0 || plans.length > 0;
  const bar = barTicks(store.project.timeSignature);

  return (
    <section className="panel">
      <h2>
        <span>推荐与重配</span>
        <span className="hint">
          {recMode === 'opening' && '首和弦推荐'}
          {recMode === 'next' && `下一和弦推荐（第 ${Math.floor(store.recommendSlotStart / bar) + 1} 小节）`}
          {recMode === 'reharmonize' && '按曲线重配方案'}
          {recMode === 'melodyChords' && '为旋律配和弦方案'}
        </span>
      </h2>
      <div className="toolbar-row" role="group" aria-label="单步推荐">
        <span className="toolbar-label">单步推荐</span>
        <button onClick={store.runOpeningRecommendations} data-tip="根据当前调性、开场目标色彩与常见开场方式，推荐 Top 5 起始和弦">
          首和弦推荐
        </button>
        <button onClick={store.runNextRecommendations} data-tip="在当前选中/激活和弦之后推荐 Top 5 下一和弦，含预测 V/T、方向与理由">
          下一和弦推荐
        </button>
      </div>
      <div className="toolbar-row" role="group" aria-label="整句生成与重配">
        <span className="toolbar-label">整句生成</span>
        <button onClick={store.runReharmonize} data-tip="按目标情绪曲线用束搜索重配整句和弦（需先编辑目标曲线或应用色彩走向预设）">
          按曲线重配
        </button>
        <button onClick={store.runMelodyChords} data-tip="根据旋律轨的音符与和弦贴合度搜索 Top 5 配和弦方案；应用时旋律不变">
          为旋律配和弦
        </button>
        {store.lastAppliedPlanSnapshot && (
          <button className="ghost small" onClick={store.revertLastPlan} data-tip="撤销上一次应用的整句方案，回到应用前的和弦进行（方便 A/B 对比）">
            还原应用前的和弦（A/B 对比）
          </button>
        )}
      </div>
      {!hasResults && (
        <div className="dim" data-tip="推荐结果只提供参考：采用前可先试听与查看理由；锁定块不会在整句重配中被改动">
          先在时间轴写入和弦：用「首和弦推荐 / 下一和弦推荐」单步搭建，或用「按曲线重配 / 为旋律配和弦」生成整句方案（应用前可试听与查看理由）。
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
                  <span className="chip accent" style={{ marginLeft: 4 }} data-tip="相对上一和弦或目标色彩的变化方向">{rec.directionLabel}</span>
                </div>
                <span className="dim mono" data-tip="综合评分（色彩、根音进行、功能、声部、新颖度与旋律贴合）">{Math.round(rec.score * 100)}%</span>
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
                <button
                  className={index === 0 ? 'primary small' : 'small'}
                  onClick={() => store.applyRecommendation(rec)}
                  data-tip="采用该和弦并写入推荐槽位，同时应用其候选排列"
                >
                  采用该和弦
                </button>
                <button
                  className="small ghost"
                  onClick={() => store.previewChord(rec.voicing.length > 0 ? rec.voicing : [60, 64, 67])}
                  data-tip="试听该推荐的候选排列"
                >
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
                <button
                  className={index === 0 ? 'primary small' : 'small'}
                  onClick={() => store.applyPlan(plan)}
                  data-tip="应用整句方案：替换未锁定和弦块并自动重排/填充伴奏，旋律轨保持不变"
                >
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
