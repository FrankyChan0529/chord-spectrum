import { useMemo } from 'react';
import { useProjectStore } from '../store/projectStore';
import { barTicks, projectTotalTicks } from '@chordspec/core/project';
import { analyzeChord, formatChordSymbol, pcOf, qualityById } from '@chordspec/core/theory';
import { scoreChord } from '@chordspec/core/emotion';
import { BASS_PRESETS, PATTERN_PRESETS } from '@chordspec/core/patterns';
import { Icon } from './Icon';

const INVERSION_LABELS = ['原位', '第一转位', '第二转位', '第三转位'];

/** 根据块的 voicing.inversion（或实际最低音）推导转位标签，用于时间轴提示。 */
function blockInversionLabel(block: { chord: { rootPc: number; quality: string }; voicing: { inversion: number | 'auto' }; notes: { pitch: number }[] }): string {
  const ordered = [...qualityById(block.chord.quality).tones].sort((a, b) => a.semitones - b.semitones);
  let index = 0;
  if (typeof block.voicing.inversion === 'number') {
    index = block.voicing.inversion;
  } else if (block.notes.length > 0) {
    const bassPc = pcOf(Math.min(...block.notes.map((note) => note.pitch)));
    index = ordered.findIndex((tone) => pcOf(block.chord.rootPc + tone.semitones) === bassPc);
  }
  if (index <= 0) return '';
  return INVERSION_LABELS[index] ?? `转位 ${index}`;
}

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

  const melodySolo = store.playing && (store.playScope === 'melody' || store.playScope === 'melody_chords');

  return (
    <section className="panel timeline-panel">
      <div className="stage-head">
        <div className="stage-title">
          <span className="stage-kicker">Arrangement</span>
          <h2>和弦时间轴</h2>
        </div>
        <div className="row tight">
          <button className="primary icon-btn" onClick={() => (store.playing ? store.stop() : store.play())} title="播放 / 停止整句（Space）">
            <Icon name={store.playing ? 'stop' : 'play'} size={14} />
            {store.playing ? '停止' : '播放整句'}
          </button>
          <span className={`chip mono${store.activeSlotStart >= 0 ? ' accent' : ''}`}>槽位 · 第 {Math.floor(store.activeSlotStart / bar) + 1} 小节</span>
          {melodySolo && <span className="chip accent">仅旋律试听中</span>}
          <div className="spacer" />
          <span className="dim">伴奏型</span>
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
            title="更换伴奏变体（确定性随机）"
            onClick={() => {
              const nextVariant = store.fillVariant + 1;
              useProjectStore.setState({ fillVariant: nextVariant });
              store.runFill({ presetId: store.fillPatternId, withBass: true, variant: nextVariant });
            }}
          >
            换一个
          </button>
          <label className="row tight small" title="启用/关闭低音轨（跟随转位低音与斜线低音）">
            <input type="checkbox" checked={project.bass.enabled} onChange={store.toggleBass} />
            低音轨
          </label>
          <select
            aria-label="低音预设"
            title="低音型：跟随和弦实际低音（含转位）"
            value={project.bass.presetId}
            onChange={(event) => store.setBassPreset(event.target.value)}
            style={{ opacity: project.bass.enabled ? 1 : 0.5 }}
          >
            {BASS_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>{preset.name}</option>
            ))}
          </select>
          <label className="row tight small" title="开启后和弦排列重心下移并避开旋律高音与半音碰撞">
            <input type="checkbox" checked={project.chords.avoidMelody} onChange={store.toggleAvoidMelody} />
            避让旋律
          </label>
          <button onClick={store.arrangeAll}>自动排列</button>
        </div>
      </div>
      <div className="timeline-scroll">
      <div className="timeline" data-testid="chord-timeline" style={{ minWidth: `${Math.max(640, bars * 112)}px` }}>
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
                {info?.roman}
                {(() => {
                  const inv = blockInversionLabel(block);
                  return inv ? ` · ${inv}` : '';
                })()}
                {block.locked ? ' · 已锁定' : ''}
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
      </div>
      <div className="timeline-foot">
        <span>点击空白小节选择写入槽位；点击和弦块查看检视器；拖拽下方曲线节点编辑目标；旋律卷帘支持点击增删音符。</span>
        <span className="mono">{bars} 小节 · {Math.round(totalTicks / 960)} 拍</span>
      </div>
    </section>
  );
}
