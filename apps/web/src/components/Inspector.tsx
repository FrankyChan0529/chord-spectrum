import { useMemo } from 'react';
import { useProjectStore } from '../store/projectStore';
import { analyzeChord, formatChordSymbol, functionLabel, pitchToNoteName, prefersFlats } from '@chordspec/core/theory';
import { scoreChord } from '@chordspec/core/emotion';
import { evaluateMelodyFit } from '@chordspec/core/melody';
import { projectScopeTicks } from '../store/model';

export function Inspector() {
  const store = useProjectStore();
  const project = store.project;
  const block = store.selectedBlockId ? project.blocks.find((item) => item.id === store.selectedBlockId) ?? null : null;

  const score = useMemo(() => {
    if (!block) return null;
    const sorted = [...project.blocks].sort((a, b) => a.startTick - b.startTick);
    const index = sorted.findIndex((item) => item.id === block.id);
    return scoreChord(block.chord, {
      key: project.key,
      instrumentId: project.chords.instrumentId,
      voicing: block.notes.length > 0 ? block.notes.map((note) => note.pitch) : undefined,
      prevChord: index > 0 ? sorted[index - 1]?.chord ?? null : null,
      durationBeats: block.durationTicks / 960,
    });
  }, [block, project.blocks, project.key, project.chords.instrumentId]);

  const summaryFit = useMemo(() => evaluateMelodyFit(project, { startTick: 0, endTick: projectScopeTicks(project) }), [project]);

  if (!block) {
    return (
      <section className="panel">
        <h2><span>和弦检视器</span><span className="hint">未选中和弦块</span></h2>
        <div className="dim">
          选择时间轴上的和弦块查看 V/T、排列与原因；或点击空白小节选择槽位。
        </div>
        <div className="grid-2">
          <div className="candidate">
            <span className="dim">和弦块</span>
            <span className="chord-name">{project.blocks.length}</span>
          </div>
          <div className="candidate">
            <span className="dim">旋律音</span>
            <span className="chord-name">{project.melody.notes.length}</span>
          </div>
          <div className="candidate">
            <span className="dim">旋律贴合</span>
            <span className="chord-name" style={{ fontSize: 14 }}>{summaryFit.coverage === 'none' ? '未配和弦' : `${summaryFit.level} · ${summaryFit.fit}`}</span>
          </div>
          <div className="candidate">
            <span className="dim">旋律冲突音</span>
            <span className="chord-name">{summaryFit.conflictList.length}</span>
          </div>
        </div>
        <ul className="reasons">
          <li>快捷流程：选音识别 → 采用 → 推荐下一和弦 → 一键填充 → 生成旋律 → 导出。</li>
          <li>和弦块锁定后，「按曲线重配 / 为旋律配和弦」会保留该块。</li>
          <li>旋律轨与和弦轨共享时间轴，所有方案都不会改写旋律。</li>
        </ul>
      </section>
    );
  }

  const roman = analyzeChord(block.chord.rootPc, block.chord.quality, project.key).roman;
  const fnLabel = functionLabel(block.chord.rootPc, block.chord.quality, project.key);
  const pitches = [...new Set(block.notes.map((note) => note.pitch))].sort((a, b) => a - b);

  return (
    <section className="panel">
      <h2>
        <span>和弦检视器</span>
        <span className="hint mono">第 {Math.floor(block.startTick / (3840 * (project.timeSignature.numerator / 4) / (project.timeSignature.denominator / 4))) + 1} 小节</span>
      </h2>
      <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
        <span className="chord-name big">{formatChordSymbol(block.chord)}</span>
        <span className="chip accent mono">{roman}</span>
      </div>
      <div className="row tight">
        <span className="chip">{fnLabel}</span>
        {score && <span className="chip">{score.quadrant}</span>}
        {block.locked && <span className="chip warn">已锁定</span>}
        {block.voicing.mode === 'manual' && <span className="chip warn">手动排列</span>}
      </div>
      {score && (
        <>
          <div className="meter">
            <span>V</span>
            <div className="bar-track"><div className="bar-fill v" style={{ width: `${score.valence}%` }} /></div>
            <span className="mono">{score.valence}</span>
          </div>
          <div className="meter">
            <span>T</span>
            <div className="bar-track"><div className="bar-fill t" style={{ width: `${score.tension}%` }} /></div>
            <span className="mono">{score.tension}</span>
          </div>
          <div className="small muted">{score.label}（语境修正 ΔV {score.deltaV >= 0 ? '+' : ''}{score.deltaV} / ΔT {score.deltaT >= 0 ? '+' : ''}{score.deltaT}）</div>
          <div className="section-title">为什么是这个颜色</div>
          <ul className="reasons">
            {score.why.slice(0, 4).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
      <div className="grid-2">
        <label className="field">
          排列风格
          <select
            value={block.voicing.style}
            onChange={(event) => store.updateVoicing(block.id, { style: event.target.value as typeof block.voicing.style })}
          >
            <option value="smooth">平滑 (smooth)</option>
            <option value="close">密集 (close)</option>
            <option value="open">开放 (open)</option>
            <option value="rootless">根音省略 (rootless)</option>
          </select>
        </label>
        <label className="field">
          转位
          <select
            value={String(block.voicing.inversion)}
            onChange={(event) =>
              store.updateVoicing(block.id, {
                inversion: event.target.value === 'auto' ? 'auto' : Number(event.target.value),
              })
            }
          >
            <option value="auto">自动</option>
            <option value={0}>原位</option>
            <option value={1}>第一转位</option>
            <option value={2}>第二转位</option>
            <option value={3}>第三转位</option>
          </select>
        </label>
      </div>
      <div className="dim">
        当前排列音高：{pitches.length === 0 ? '（尚未排列）' : pitches.map((pitch) => pitchToNoteName(pitch, prefersFlats(project.key))).join(' · ')}
      </div>
      <div className="row">
        <button onClick={() => store.updateVoicing(block.id, {})}>重排当前块</button>
        <button onClick={() => store.previewChord(pitches.length > 0 ? pitches : [48, 55, 60, 64])}>试听</button>
        <button onClick={() => store.toggleLock(block.id)}>{block.locked ? '解锁' : '锁定'}</button>
        <button onClick={() => store.deleteBlock(block.id)}>删除</button>
      </div>
    </section>
  );
}
