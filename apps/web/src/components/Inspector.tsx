import { useMemo } from 'react';
import { useProjectStore } from '../store/projectStore';
import { analyzeChord, chordPcs, formatChordSymbol, functionLabel, pitchToNoteName, prefersFlats } from '@chordspec/core/theory';
import { scoreChord } from '@chordspec/core/emotion';
import { evaluateMelodyFit } from '@chordspec/core/melody';
import { barTicks } from '@chordspec/core/project';
import { voicingCandidates } from '@chordspec/core/voicing';
import { octaveShiftedRange, projectScopeTicks } from '../store/model';
import type { Project } from '@chordspec/core/project';
import type { InspectedChord } from '../store/types';

type Block = Project['blocks'][number];

function EmptyInspector({ project }: { project: Project }) {
  const summaryFit = useMemo(() => evaluateMelodyFit(project, { startTick: 0, endTick: projectScopeTicks(project) }), [project]);
  return (
    <section className="panel">
      <h2><span>和弦检视器</span><span className="hint">未选中和弦块</span></h2>
      <div className="dim">
        选择时间轴上的和弦块查看 V/T、排列与原因；或点击左侧识别候选/和弦库选项，在检视器下方分析并对比。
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

function BlockInspector({ block, project }: { block: Block; project: Project }) {
  const store = useProjectStore();
  const score = useMemo(() => {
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
  const roman = analyzeChord(block.chord.rootPc, block.chord.quality, project.key).roman;
  const fnLabel = functionLabel(block.chord.rootPc, block.chord.quality, project.key);
  const pitches = [...new Set(block.notes.map((note) => note.pitch))].sort((a, b) => a - b);
  const canShiftDown = octaveShiftedRange(block.voicing.range, -1) !== null;
  const canShiftUp = octaveShiftedRange(block.voicing.range, 1) !== null;
  return (
    <div className="inspector-section">
      <div className="section-title">当前小节和弦</div>
      <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
        <span className="chord-name big">{formatChordSymbol(block.chord)}</span>
        <span className="chip accent mono">{roman}</span>
      </div>
      <div className="row tight">
        <span className="chip">{fnLabel}</span>
        <span className="chip">{score.quadrant}</span>
        {block.locked && <span className="chip warn">已锁定</span>}
        {block.voicing.mode === 'manual' && <span className="chip warn">手动排列</span>}
      </div>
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
      <div className="row tight octave-controls" data-testid="octave-controls">
        <span className="toolbar-label">八度</span>
        <button
          className="icon-btn small"
          data-testid="octave-down"
          data-tip="将当前和弦排列整体降低 1 个八度（不超出常见钢琴音域）"
          disabled={!canShiftDown}
          onClick={() => store.shiftBlockOctave(block.id, -1)}
        >
          −1
        </button>
        <button
          className="icon-btn small"
          data-testid="octave-up"
          data-tip="将当前和弦排列整体升高 1 个八度（不超出常见钢琴音域）"
          disabled={!canShiftUp}
          onClick={() => store.shiftBlockOctave(block.id, 1)}
        >
          +1
        </button>
        <span className="dim mono">
          排列音域 {pitchToNoteName(block.voicing.range[0], prefersFlats(project.key))}–{pitchToNoteName(block.voicing.range[1], prefersFlats(project.key))}
          {' '}· 常见钢琴音域 A0–C8
        </span>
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
    </div>
  );
}

const SOURCE_LABELS: Record<InspectedChord['source'], string> = {
  recognition: '识别候选',
  reference: '和弦库参考',
  library: '和弦库',
  recommendation: '推荐与方案',
};

function CandidateInspector({ item, block, project }: { item: InspectedChord; block: Block | null; project: Project }) {
  const store = useProjectStore();
  const candidatePitches = useMemo(() => voicingCandidates(item.chord)[0] ?? [48, 52, 55, 59], [item.chord]);
  const score = useMemo(
    () =>
      scoreChord(item.chord, {
        key: project.key,
        instrumentId: project.chords.instrumentId,
        voicing: candidatePitches,
        prevChord: block?.chord ?? null,
        durationBeats: block ? block.durationTicks / 960 : 4,
      }),
    [item.chord, project.key, project.chords.instrumentId, candidatePitches, block],
  );
  const blockScore = useMemo(() => {
    if (!block) return null;
    const sorted = [...project.blocks].sort((a, b) => a.startTick - b.startTick);
    const index = sorted.findIndex((entry) => entry.id === block.id);
    return scoreChord(block.chord, {
      key: project.key,
      instrumentId: project.chords.instrumentId,
      voicing: block.notes.length > 0 ? block.notes.map((note) => note.pitch) : undefined,
      prevChord: index > 0 ? sorted[index - 1]?.chord ?? null : null,
      durationBeats: block.durationTicks / 960,
    });
  }, [block, project.blocks, project.key, project.chords.instrumentId]);
  const roman = analyzeChord(item.chord.rootPc, item.chord.quality, project.key).roman;
  const fnLabel = functionLabel(item.chord.rootPc, item.chord.quality, project.key);
  const sameChord = block !== null
    && block.chord.rootPc === item.chord.rootPc
    && block.chord.quality === item.chord.quality
    && (block.chord.bassPc ?? null) === (item.chord.bassPc ?? null);
  const commonTones = block
    ? chordPcs(item.chord).filter((pc) => chordPcs(block.chord).includes(pc)).length
    : 0;
  const deltaV = blockScore ? score.valence - blockScore.valence : 0;
  const deltaT = blockScore ? score.tension - blockScore.tension : 0;
  return (
    <div className="inspector-section candidate-inspector" data-testid="inspected-chord">
      <div className="inspector-section-head">
        <div>
          <div className="section-title">检视候选 · {SOURCE_LABELS[item.source]}</div>
          <div className="dim">{item.label}</div>
        </div>
        <button className="icon-btn tiny" data-tip="关闭候选检视" onClick={store.clearInspectedChord}>×</button>
      </div>
      <div className="row" style={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
        <span className="chord-name big">{formatChordSymbol(item.chord)}</span>
        <span className="chip accent mono">{roman}</span>
      </div>
      <div className="row tight">
        <span className="chip">{fnLabel}</span>
        <span className="chip">{score.quadrant}</span>
        {sameChord && <span className="chip good">与当前小节相同</span>}
      </div>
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
      <div className="small muted">{score.label}（候选预测；语境修正 ΔV {score.deltaV >= 0 ? '+' : ''}{score.deltaV} / ΔT {score.deltaT >= 0 ? '+' : ''}{score.deltaT}）</div>
      <div className="section-title">与当前小节对比</div>
      {block && blockScore ? (
        <div className="inspector-compare" data-testid="inspected-compare">
          <span className="chip mono">ΔV {deltaV >= 0 ? '+' : ''}{deltaV}</span>
          <span className="chip mono">ΔT {deltaT >= 0 ? '+' : ''}{deltaT}</span>
          <span className="chip">共同音 {commonTones} / {chordPcs(item.chord).length}</span>
        </div>
      ) : (
        <span className="dim">未选中时间轴和弦块；点击时间轴的和弦块即可与当前小节对比。</span>
      )}
      <div className="section-title">候选分析</div>
      <ul className="reasons">
        {score.why.slice(0, 3).map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="dim">
        候选排列：{candidatePitches.map((pitch) => pitchToNoteName(pitch, prefersFlats(project.key))).join(' · ')}
      </div>
      <div className="row">
        <button onClick={() => store.previewChord(candidatePitches)}>试听候选排列</button>
        <button className="ghost" onClick={store.clearInspectedChord}>关闭检视</button>
      </div>
    </div>
  );
}

export function Inspector() {
  const store = useProjectStore();
  const project = store.project;
  const block = store.selectedBlockId ? project.blocks.find((item) => item.id === store.selectedBlockId) ?? null : null;
  const inspected = store.inspectedChord;
  if (!block && !inspected) return <EmptyInspector project={project} />;
  return (
    <section className="panel">
      <h2>
        <span>和弦检视器</span>
        <span className="hint mono">
          {block ? `第 ${Math.floor(block.startTick / barTicks(project.timeSignature)) + 1} 小节` : '候选分析'}
          {inspected ? ' · 候选' : ''}
        </span>
      </h2>
      {block ? (
        <BlockInspector block={block} project={project} />
      ) : (
        <div className="dim">未选中时间轴和弦块；点击时间轴和弦块可显示「当前小节和弦」并与候选对比。</div>
      )}
      {inspected && <CandidateInspector item={inspected} block={block} project={project} />}
    </section>
  );
}
