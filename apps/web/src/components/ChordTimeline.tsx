import { useMemo } from 'react';
import { useProjectStore } from '../store/projectStore';
import { barTicks, projectTotalTicks } from '@chordspec/core/project';
import { analyzeChord, formatChordSymbol } from '@chordspec/core/theory';
import { scoreChord } from '@chordspec/core/emotion';
import { PATTERN_PRESETS } from '@chordspec/core/patterns';

export function ChordTimeline() {
  const store = useProjectStore();
  const project = store.project;
  const bar = barTicks(project.timeSignature);
  const totalTicks = Math.max(project.phraseBars * bar, projectTotalTicks(project), bar);
  const bars = Math.ceil(totalTicks / bar);
  const sortedBlocks = useMemo(() => [...project.blocks].sort((a, b) => a.startTick - b.startTick), [project.blocks]);

  const blockScores = useMemo(() => {
    const map = new Map<string, { roman: string; v: number; t: number }>();
    sortedBlocks.forEach((block, index) => {
      const prev = index > 0 ? sortedBlocks[index - 1]?.chord ?? null : null;
      const score = scoreChord(block.chord, {
        key: project.key,
        instrumentId: project.chords.instrumentId,
        voicing: block.notes.length > 0 ? block.notes.map((note) => note.pitch) : undefined,
        prevChord: prev,
        durationBeats: block.durationTicks / 960,
      });
      map.set(block.id, {
        roman: analyzeChord(block.chord.rootPc, block.chord.quality, project.key).roman,
        v: score.valence,
        t: score.tension,
      });
    });
    return map;
  }, [sortedBlocks, project.key, project.chords.instrumentId]);

  const playheadLeft = `${(store.playheadTick / totalTicks) * 100}%`;

  return (
    <section className="panel">
      <h2>
        <span>和弦时间轴</span>
        <span className="hint">点击空白小节选择槽位；点击和弦块查看检视器</span>
      </h2>
      <div className="row">
        <button className={store.playing ? 'primary' : 'primary'} onClick={() => (store.playing ? store.stop() : store.play())}>
          {store.playing ? '停止' : '播放整句'}
        </button>
        <button onClick={store.stop} disabled={!store.playing}>停止</button>
        <span className="chip mono">第 {Math.floor(store.activeSlotStart / bar) + 1} 小节槽位</span>
        <div className="spacer" />
        <select aria-label="伴奏型" value={store.fillPatternId} onChange={(event) => store.setFillPattern(event.target.value)}>
          {PATTERN_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>{preset.name}</option>
          ))}
        </select>
        <button
          className="primary"
          onClick={() => store.runFill({ presetId: store.fillPatternId, withBass: true, variant: store.fillVariant })}
        >
          一键填充伴奏
        </button>
        <button
          onClick={() => {
            const nextVariant = store.fillVariant + 1;
            useProjectStore.setState({ fillVariant: nextVariant });
            store.runFill({ presetId: store.fillPatternId, withBass: true, variant: nextVariant });
          }}
        >
          换一个
        </button>
        <label className="row tight small">
          <input type="checkbox" checked={project.bass.enabled} onChange={store.toggleBass} />
          低音轨
        </label>
        <button onClick={store.arrangeAll}>自动排列</button>
      </div>
      <div className="timeline" data-testid="chord-timeline">
        {Array.from({ length: bars }, (_, index) => {
          const tick = Math.floor(totalTicks / bars) * index;
          const width = 100 / bars;
          return (
            <button
              key={index}
              type="button"
              className={`timeline-slot${store.activeSlotStart === tick ? ' active' : ''}`}
              aria-label={`第 ${index + 1} 小节槽位`}
              style={{ left: `${index * width}%`, width: `${width}%` }}
              onClick={() => store.setActiveSlot(tick)}
            >
              <span className="dim mono" style={{ position: 'absolute', left: 4, top: 3 }}>{index + 1}</span>
            </button>
          );
        })}
        {sortedBlocks.map((block) => {
          const info = blockScores.get(block.id);
          const left = (block.startTick / totalTicks) * 100;
          const width = (block.durationTicks / totalTicks) * 100;
          const selected = store.selectedBlockId === block.id;
          return (
            <div
              key={block.id}
              role="button"
              tabIndex={0}
              className={`block${selected ? ' selected' : ''}${block.locked ? ' locked' : ''}`}
              data-testid={`chord-block-${block.startTick}`}
              style={{ left: `${left}%`, width: `calc(${width}% - 4px)` }}
              onClick={() => store.selectBlock(block.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') store.selectBlock(block.id);
              }}
            >
              <span className="chord-name" style={{ fontSize: 14 }}>{formatChordSymbol(block.chord)}</span>
              <span className="dim mono">
                {info?.roman} {block.locked ? '· 已锁定' : ''}
              </span>
              <div className="block-bars" title={`V ${info?.v ?? '-'} / T ${info?.t ?? '-'}`}>
                <span className="v" style={{ width: `${info?.v ?? 0}%` }} />
                <span className="t" style={{ width: `${info?.t ?? 0}%` }} />
              </div>
              <div className="block-actions">
                <button
                  type="button"
                  title="试听该块"
                  onClick={(event) => {
                    event.stopPropagation();
                    const pitches = [...new Set(block.notes.map((note) => note.pitch))].sort((a, b) => a - b);
                    store.previewChord(pitches.length > 0 ? pitches : [48, 55, 60, 64]);
                  }}
                >
                  ▶
                </button>
                <button
                  type="button"
                  title={block.locked ? '解锁' : '锁定（重配/重排时保留）'}
                  onClick={(event) => {
                    event.stopPropagation();
                    store.toggleLock(block.id);
                  }}
                >
                  {block.locked ? '解' : '锁'}
                </button>
                <button
                  type="button"
                  title="删除块"
                  onClick={(event) => {
                    event.stopPropagation();
                    store.deleteBlock(block.id);
                  }}
                >
                  ×
                </button>
              </div>
            </div>
          );
        })}
        {store.playing && <div className="playhead" style={{ left: playheadLeft }} />}
      </div>
    </section>
  );
}
