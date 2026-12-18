import { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import { barTicks } from '@chordspec/core/project';
import { analyzeChord, formatChordSymbol, pcOf, pitchToNoteName, prefersFlats, qualityById } from '@chordspec/core/theory';
import { scoreChord } from '@chordspec/core/emotion';
import { BASS_PRESETS, PATTERN_PRESETS } from '@chordspec/core/patterns';
import { buildTemplateChords, templatesForMode, type ChordTemplateDef } from '@chordspec/core/recommend';
import { auditionLabel, hasAuditionSelection, viewTotalTicks } from '../store/model';
import { useLinkedScroll, usePlayheadFollow } from './useLinkedScroll';
import { Icon } from './Icon';

const INVERSION_LABELS = ['原位', '第一转位', '第二转位', '第三转位'];

/** 时间轴每小节宽度：与旋律卷帘一致（192px/小节），两处内容总宽相同，横向滚动才能同步到底。 */
const BAR_WIDTH = 192;

/** 情绪标签文案：把 V/T 分值换成两个短词，供和弦块在富余空间里直接展示。 */
function emotionWords(v: number, t: number): { valence: string; tension: string } {
  return {
    valence: v >= 62 ? '明亮' : v >= 42 ? '中性' : '暗淡',
    tension: t >= 62 ? '张力强' : t >= 40 ? '张力适中' : '张力低',
  };
}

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

/** 常用和弦模板选择器：和弦区为空时直接套用；已有和弦时先弹出替换提示。 */
function ChordTemplateBar() {
  const store = useProjectStore();
  const project = store.project;
  const templates = useMemo(() => templatesForMode(project.key.mode), [project.key.mode]);
  const [templateId, setTemplateId] = useState('');
  const [pending, setPending] = useState<ChordTemplateDef | null>(null);
  const activeTemplate = templates.find((item) => item.id === templateId) ?? templates[0];
  const preview = useMemo(
    () => (activeTemplate ? buildTemplateChords(activeTemplate, project.key).map((item) => formatChordSymbol(item.chord)) : []),
    [activeTemplate, project.key],
  );
  const pendingPreview = useMemo(
    () => (pending ? buildTemplateChords(pending, project.key).map((item) => formatChordSymbol(item.chord)) : []),
    [pending, project.key],
  );
  const requestApply = (template: ChordTemplateDef) => {
    if (project.blocks.length > 0) {
      setPending(template);
      return;
    }
    store.applyChordTemplate(template);
  };
  const confirmReplace = () => {
    if (!pending) return;
    store.applyChordTemplate(pending);
    setPending(null);
  };
  if (!activeTemplate) return null;
  return (
    <>
      <div className="timeline-toolbar template-toolbar" role="group" aria-label="和弦模板">
        <span className="toolbar-label">模板</span>
        <select
          aria-label="和弦模板"
          data-testid="chord-template-select"
          data-tip="常用和弦进行模板（卡农、流行 4536251 等，长度 4/8/16 小节）；按当前调性自动移调，下拉选择后点击「套用模板」"
          value={activeTemplate.id}
          onChange={(event) => setTemplateId(event.target.value)}
        >
          {templates.map((template) => (
            <option key={template.id} value={template.id}>{template.name}</option>
          ))}
        </select>
        <button
          className="primary"
          data-testid="apply-chord-template"
          data-tip={project.blocks.length > 0 ? `当前已有 ${project.blocks.length} 个和弦：套用会先弹出替换确认` : '和弦区为空：直接写入模板和弦并自动排列、填充伴奏'}
          onClick={() => requestApply(activeTemplate)}
        >
          套用模板
        </button>
        <span className="dim template-preview" data-tip={`${activeTemplate.description}：${preview.join(' – ')}`}>
          {activeTemplate.description} · {activeTemplate.bars} 小节 · {preview.join(' – ')}
        </span>
      </div>
      {pending && (
        <div className="modal-backdrop" role="presentation" onClick={() => setPending(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-dialog-title"
            data-testid="template-confirm-dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="template-dialog-title">替换当前和弦？</h3>
            <p>
              当前和弦区已有 <b>{project.blocks.length}</b> 个和弦。套用「{pending.name}」（{pending.bars} 小节 · {pending.events.length} 个和弦）将替换全部现有和弦；旋律轨、音色与音量设置保持不变，可用撤销恢复。
            </p>
            <div className="modal-preview">{pendingPreview.join(' – ')}</div>
            <div className="modal-actions">
              <button data-testid="template-confirm-cancel" onClick={() => setPending(null)}>取消</button>
              <button className="primary" data-testid="template-confirm-replace" onClick={confirmReplace}>替换并套用</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const AUDITION_GRID = 480;

/** 时间轴试听选择标尺：点击设为起点（到结尾），按住拖动选择试听范围（1/8 拍对齐）。 */
function TimelineAudition({ totalTicks, bar, minWidth }: { totalTicks: number; bar: number; minWidth: number }) {
  const store = useProjectStore();
  const dragRef = useRef<{ pointerId: number; anchor: number } | null>(null);
  const tickAt = (event: React.PointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    return Math.max(0, Math.min(totalTicks, Math.round((ratio * totalTicks) / AUDITION_GRID) * AUDITION_GRID));
  };
  const handleDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const tick = tickAt(event);
    dragRef.current = { pointerId: event.pointerId, anchor: tick };
    store.setAuditionRange(tick, null);
  };
  const handleMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const tick = tickAt(event);
    if (tick > drag.anchor) store.setAuditionRange(drag.anchor, tick);
    else if (tick < drag.anchor) store.setAuditionRange(tick, drag.anchor);
    else store.setAuditionRange(drag.anchor, null);
  };
  const handleUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const start = Math.min(store.auditionStartTick, Math.max(0, totalTicks - 1));
  const end = store.auditionEndTick === null ? null : Math.min(store.auditionEndTick, totalTicks);
  const left = (start / totalTicks) * 100;
  const width = end === null ? Math.max(0, 100 - left) : Math.max(0.8, ((end - start) / totalTicks) * 100);
  const bars = Math.max(1, Math.ceil(totalTicks / bar));
  const hasSelection = hasAuditionSelection(store.auditionStartTick, store.auditionEndTick);
  return (
    <div className="timeline-audition" style={{ minWidth: `${minWidth}px` }}>
      <div
        className="audition-track"
        data-testid="audition-track"
        data-tip="试听选择：点击设为起点（播放到结尾）；按住拖动选择试听范围；按 1/8 拍对齐"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onDoubleClick={(event) => {
          event.preventDefault();
          if (hasSelection) store.clearAuditionSelection();
        }}
      >
        {Array.from({ length: bars }, (_, index) => (
          <span key={index} className="audition-bar" style={{ left: `${((index * bar) / totalTicks) * 100}%` }}>{index + 1}</span>
        ))}
        <div className="audition-selection" style={{ left: `${left}%`, width: `${width}%` }} />
        <div className="audition-start-handle" style={{ left: `${left}%` }} />
        <div
          className={`audition-playhead${store.playing ? ' active' : ''}`}
          data-testid="audition-playhead"
          style={{ left: `calc(${Math.max(0, Math.min(100, (store.playheadTick / totalTicks) * 100))}% - 0.5px)` }}
        />
      </div>
    </div>
  );
}

/** 定位尺行：横向独立滚动并与音轨保持同步，整行宽度留给刻度。 */
function TimelineRulerRow({
  totalTicks,
  bar,
  gridRef,
}: {
  totalTicks: number;
  bar: number;
  gridRef: React.RefObject<HTMLDivElement | null>;
}) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  // 记录「自己写入对方」的位置：由这次写入回弹的 scroll 事件不能反写回来，
  // 否则快速拖动时一帧的时序差会把轨道拉回上一次的位置。
  const byGrid = useRef<number | null>(null);
  const byRuler = useRef<number | null>(null);
  const bars = Math.max(1, Math.ceil(totalTicks / bar));
  const pull = (from: HTMLDivElement, to: HTMLDivElement, mark: React.RefObject<number | null>) => {
    const value = from.scrollLeft;
    if (Math.abs(to.scrollLeft - value) <= 1) return;
    mark.current = value;
    to.scrollLeft = value;
  };
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return undefined;
    const handler = () => {
      const ruler = rulerRef.current;
      if (!ruler) return;
      if (byRuler.current !== null && Math.abs(grid.scrollLeft - byRuler.current) <= 1) {
        byRuler.current = null;
        return;
      }
      pull(grid, ruler, byGrid);
    };
    grid.addEventListener('scroll', handler, { passive: true });
    return () => grid.removeEventListener('scroll', handler);
  }, [gridRef]);
  return (
    <div
      className="timeline-ruler-scroll"
      ref={rulerRef}
      onScroll={() => {
        const grid = gridRef.current;
        const ruler = rulerRef.current;
        if (!grid || !ruler) return;
        if (byGrid.current !== null && Math.abs(ruler.scrollLeft - byGrid.current) <= 1) {
          byGrid.current = null;
          return;
        }
        pull(ruler, grid, byRuler);
      }}
    >
      <TimelineAudition totalTicks={totalTicks} bar={bar} minWidth={Math.max(640, bars * BAR_WIDTH)} />
    </div>
  );
}

function TimelineHeader() {
  const store = useProjectStore();
  const project = store.project;
  const bar = barTicks(project.timeSignature);
  const hasSelection = hasAuditionSelection(store.auditionStartTick, store.auditionEndTick);
  const melodySolo = store.playing && (store.playScope === 'melody' || store.playScope === 'melody_chords');
  const bumpVariant = () => {
    const nextVariant = store.fillVariant + 1;
    useProjectStore.setState({ fillVariant: nextVariant });
    store.runFill({ presetId: store.fillPatternId, withBass: true, variant: nextVariant });
  };
  return (
    <>
      <div className="stage-head">
        <div className="stage-title">
          <span className="stage-kicker">Arrangement</span>
          <h2>和弦时间轴</h2>
        </div>
        <div className="row tight stage-actions">
          <button
            className="primary icon-btn"
            data-testid="timeline-play"
            onClick={() => (store.playing ? store.stop() : store.play())}
            data-tip={hasSelection ? '播放 / 停止试听选择（快捷键 Space）；清除选择后恢复整句播放' : '播放 / 停止整句（快捷键 Space；可在下方标尺选择起点或范围）'}
          >
            <Icon name={store.playing ? 'stop' : 'play'} size={14} />
            {store.playing ? '停止' : hasSelection ? '播放选择' : '播放整句'}
          </button>
          <span className="chip mono accent" data-tip="当前写入槽位；点击时间轴空白小节可切换">
            槽位 · 第 {Math.floor(store.activeSlotStart / bar) + 1} 小节
          </span>
          <button
            className="icon-btn"
            data-tip="从下方试听标尺选择的起点/范围开始播放；未选择范围时播放到结尾"
            onClick={store.playSelection}
          >
            <Icon name="play" size={13} />
            从此处试听
          </button>
          <span className="chip mono" data-tip="点击或拖动下方试听标尺选择起点/范围（按 1/8 拍对齐）">
            {auditionLabel(store.auditionStartTick, store.auditionEndTick, bar)}
          </span>
          <button
            type="button"
            className={`audition-clear${hasSelection ? ' live' : ''}`}
            data-testid="clear-audition-selection"
            disabled={!hasSelection}
            data-tip={hasSelection ? '取消区间/起点选择并恢复整句播放；也可双击定位尺空白处' : '当前没有试听区间选择'}
            onClick={store.clearAuditionSelection}
          >
            <Icon name="undo" size={12} />
            取消区间选择
          </button>
          {melodySolo && <span className="chip accent" data-tip="正在单独试听旋律，和弦与低音已被临时静音">乐器独立试听中</span>}
          <button
            className="icon-btn"
            onClick={() => store.addPhraseBars(1)}
            disabled={project.phraseBars >= 32}
            data-tip={project.phraseBars >= 32 ? '已达到最大 32 小节' : '在乐句末尾追加 1 小节（时间轴、旋律卷帘与情绪曲线同步扩展）'}
          >
            <Icon name="plus" size={13} />
            增加小节
          </button>
          <button className="icon-btn" onClick={store.arrangeAll} data-tip="根据声部进行、转位与避让旋律规则，重新计算全部和弦块的排列">
            自动排列
          </button>
        </div>
      </div>
      <ChordTemplateBar />
      <div className="timeline-toolbar" role="group" aria-label="伴奏与低音控制">
        <span className="toolbar-label">伴奏</span>
        <select
          aria-label="伴奏型"
          data-tip="伴奏型：4 种柱式（长音/二分/四分/切分）或 4 种分解（上/下行/上下行/阿尔贝蒂）"
          value={store.fillPatternId}
          onChange={(event) => store.setFillPattern(event.target.value)}
        >
          {PATTERN_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>{preset.name}</option>
          ))}
        </select>
        <button
          className="primary"
          data-tip="按所选伴奏型为全部未锁定和弦块生成伴奏；若开启低音轨会同步生成低音，不改写旋律"
          onClick={() => store.runFill({ presetId: store.fillPatternId, withBass: true, variant: store.fillVariant })}
        >
          一键填充伴奏
        </button>
        <button data-tip="换一个伴奏变体（确定性随机），立即重新填充" onClick={bumpVariant}>
          换一个
        </button>
        <span className="toolbar-sep" />
        <span className="toolbar-label">低音</span>
        <label className="row tight small" data-tip="启用/关闭独立低音轨；低音会跟随转位与斜线低音">
          <input type="checkbox" checked={project.bass.enabled} onChange={store.toggleBass} />
          低音轨
        </label>
        <select
          aria-label="低音预设"
          data-tip="低音型：长根音 / 根-五交替 / 四分推进；自动跟随和弦实际低音（含转位）"
          value={project.bass.presetId}
          onChange={(event) => store.setBassPreset(event.target.value)}
          style={{ opacity: project.bass.enabled ? 1 : 0.5 }}
        >
          {BASS_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>{preset.name}</option>
          ))}
        </select>
        <span className="toolbar-sep" />
        <label className="row tight small" data-tip="开启后：含旋律的小节里和弦排列重心下移，并避免高于旋律或与旋律形成小二度长音碰撞">
          <input type="checkbox" checked={project.chords.avoidMelody} onChange={store.toggleAvoidMelody} />
          避让旋律
        </label>
      </div>
    </>
  );
}

export function ChordTimeline() {
  const store = useProjectStore();
  const project = store.project;
  const bar = barTicks(project.timeSignature);
  const totalTicks = viewTotalTicks(project);
  const bars = Math.ceil(totalTicks / bar);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const reportScroll = useLinkedScroll(scrollRef, totalTicks);
  const sortedBlocks = useMemo(() => [...project.blocks].sort((a, b) => a.startTick - b.startTick), [project.blocks]);
  const useFlats = prefersFlats(project.key);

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

  // 与旋律卷帘共享同一播放位置：播放时自动横向滚动，保证定位条可见（参考 Audition 跟播）
  usePlayheadFollow(scrollRef, store.playheadTick, totalTicks, store.playing);

  const selectionStart = Math.min(store.auditionStartTick, totalTicks);
  const selectionEnd = store.auditionEndTick === null ? totalTicks : Math.min(store.auditionEndTick, totalTicks);

  return (
    <section className="panel timeline-panel">
      <TimelineHeader />
      <TimelineRulerRow totalTicks={totalTicks} bar={bar} gridRef={scrollRef} />
      <div
        className="timeline-scroll"
        ref={scrollRef}
        onScroll={reportScroll}
      >
      <div className="timeline" data-testid="chord-timeline" style={{ minWidth: `${Math.max(640, bars * BAR_WIDTH)}px` }}>
        {Array.from({ length: bars }, (_, index) => {
          // 以真实小节长度排布槽位：拍号变化或旋律超出乐句时仍与和弦块对齐
          const tick = index * bar;
          return (
            <button
              key={index}
              type="button"
              className={`timeline-slot${store.activeSlotStart === tick ? ' active' : ''}`}
              aria-label={`第 ${index + 1} 小节槽位`}
              data-tip={`第 ${index + 1} 小节槽位 · 点击设为写入槽位`}
              style={{ left: `${(tick / totalTicks) * 100}%`, width: `${(bar / totalTicks) * 100}%` }}
              onClick={() => store.setActiveSlot(tick)}
            >
              <span className="dim mono" style={{ position: 'absolute', left: 4, top: 3 }}>{index + 1}</span>
            </button>
          );
        })}
        {selectionEnd > selectionStart && (
          <div
            className="timeline-selection"
            data-testid="timeline-selection"
            style={{
              left: `${(selectionStart / totalTicks) * 100}%`,
              width: `${((selectionEnd - selectionStart) / totalTicks) * 100}%`,
            }}
            data-tip="与旋律卷帘共享的试听/定位选区"
          />
        )}
        {sortedBlocks.map((block) => {
          const info = blockScores.get(block.id);
          const words = info ? emotionWords(info.v, info.t) : null;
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
              data-tip={`${formatChordSymbol(block.chord)}：单击选中并在和弦库同步；双击在和弦库中编辑根音与品质`}
              style={{ left: `${left}%`, width: `calc(${width}% - 4px)` }}
              onClick={() => store.selectBlock(block.id)}
              onDoubleClick={(event) => {
                event.stopPropagation();
                store.selectBlock(block.id);
                useUiStore.getState().setLeftPlugin('library');
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') store.selectBlock(block.id);
              }}
            >
              <span className="chord-name block-chord-name" style={{ fontSize: 14 }}>{formatChordSymbol(block.chord)}</span>
              <span className="dim mono block-meta">
                {info?.roman}
                {(() => {
                  const inv = blockInversionLabel(block);
                  return inv ? ` · ${inv}` : '';
                })()}
              </span>
              {block.notes.length > 0 && (
                <span className="block-voicing mono" data-tip="该和弦块的实际排列音（低到高）">
                  {[...new Set(block.notes.map((note) => note.pitch))]
                    .sort((a, b) => a - b)
                    .map((pitch) => pitchToNoteName(pitch, useFlats))
                    .join(' ')}
                </span>
              )}
              {words && (
                <span className="block-tags">
                  <span className="block-tag" data-tip={`情绪亮度 V=${info?.v ?? 0}`}>
                    <i className="dot v" />
                    {words.valence}
                  </span>
                  <span className="block-tag" data-tip={`情绪张力 T=${info?.t ?? 0}`}>
                    <i className="dot t" />
                    {words.tension}
                  </span>
                </span>
              )}
              <div className="block-actions" onDoubleClick={(event) => event.stopPropagation()}>
                {/* 2×2：上排左锁右删；下排左从头试听、右试听当前块 */}
                <button
                  type="button"
                  className={`block-action-btn${block.locked ? ' locked' : ''}`}
                  aria-label={block.locked ? '解锁该和弦块' : '锁定该和弦块'}
                  data-tip={block.locked ? '已锁定：点击解锁' : '未锁定：点击锁定该和弦块'}
                  onClick={(event) => {
                    event.stopPropagation();
                    store.toggleLock(block.id);
                  }}
                >
                  <Icon name={block.locked ? 'lock' : 'unlock'} size={11} />
                </button>
                <button
                  type="button"
                  className="block-action-btn"
                  aria-label="删除该和弦块"
                  data-tip="删除该和弦块（不删除旋律轨）"
                  onClick={(event) => {
                    event.stopPropagation();
                    store.deleteBlock(block.id);
                  }}
                >
                  <Icon name="trash" size={11} />
                </button>
                <button
                  type="button"
                  className="block-action-btn"
                  data-testid={`play-from-start-${block.startTick}`}
                  aria-label="从头试听到此处"
                  data-tip="从头（第 1 小节）试听到本和弦块结束"
                  onClick={(event) => {
                    event.stopPropagation();
                    store.playFromStartTo(block.startTick + block.durationTicks);
                  }}
                >
                  <Icon name="skipBack" size={11} />
                </button>
                <button
                  type="button"
                  className="block-action-btn"
                  aria-label="试听该和弦块排列"
                  data-tip="试听该和弦块的实际排列（含伴奏型）"
                  onClick={(event) => {
                    event.stopPropagation();
                    const pitches = [...new Set(block.notes.map((note) => note.pitch))].sort((a, b) => a - b);
                    store.previewChord(pitches.length > 0 ? pitches : [48, 55, 60, 64]);
                  }}
                >
                  <Icon name="play" size={10} />
                </button>
              </div>
              <div className="block-bars" title={`V ${info?.v ?? '-'} / T ${info?.t ?? '-'}`}>
                <span className="v" style={{ width: `${info?.v ?? 0}%` }} />
                <span className="t" style={{ width: `${info?.t ?? 0}%` }} />
              </div>
            </div>
          );
        })}
        <div
          className={`playhead${store.playing ? ' active' : ''}`}
          data-testid="timeline-playhead"
          style={{ left: `calc(${Math.max(0, Math.min(100, (store.playheadTick / totalTicks) * 100))}% - 1px)` }}
        />
      </div>
      </div>
      <div className="timeline-foot">
        <span>点击空白小节选择写入槽位；单击和弦块查看检视器；双击和弦块在和弦库中编辑该和弦；「增加小节」追加乐句；下方曲线节点可拖拽编辑目标。</span>
        <span className="mono">{bars} 小节 · {Math.round(totalTicks / 960)} 拍</span>
      </div>
    </section>
  );
}
