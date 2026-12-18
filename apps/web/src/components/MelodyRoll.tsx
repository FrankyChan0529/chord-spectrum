import { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useLinkedScroll } from './useLinkedScroll';
import { barTicks } from '@chordspec/core/project';
import {
  MELODY_PRESETS,
  ROLE_LABELS,
  evaluateMelodyFit,
  type MelodyRole,
} from '@chordspec/core/melody';
import { COLOR_TRAJECTORY_PRESETS } from '@chordspec/core/emotion';
import { defaultGeneratorConfig } from '@chordspec/core/project';
import type { MelodyPresetId, NoteEvent } from '@chordspec/core/project';
import { pitchToNoteName, prefersFlats } from '@chordspec/core/theory';
import { MELODY_GRID, auditionLabel, hasAuditionSelection, melodyCellOccupied, viewTotalTicks } from '../store/model';
import { Icon } from './Icon';

const RANGE_OPTIONS: { label: string; value: [number, number] }[] = [
  { label: '中低音区 C3–C5', value: [48, 72] },
  { label: '标准音区 C4–C6', value: [60, 84] },
  { label: '高音区 C5–C7', value: [72, 96] },
  { label: '宽广音域 C3–C7', value: [48, 96] },
];

const VIEW_W = 1000;
const VIEW_H = 200;
const HIGH_PITCH = 86;
const LOW_PITCH = 54;
const ROW_COUNT = HIGH_PITCH - LOW_PITCH + 1;
const PAD_TOP = 8;
const ROW_H = (VIEW_H - 16) / ROW_COUNT;

function roleColor(role: MelodyRole | undefined): string {
  if (role === 'clash') return 'var(--fit-clash)';
  if (role === 'caution') return 'var(--fit-weak)';
  if (role === 'colorTone') return 'var(--v-bright)';
  if (role === 'tensionPassing' || role === 'passingOrNeighbor') return 'var(--melody-strong)';
  return 'var(--melody)';
}

function fitClass(level: string | undefined): string {
  if (level === '非常适配') return 'good';
  if (level === '比较适配') return 'good';
  if (level === '基本适配') return 'warn';
  if (level === '略不适配' || level === '似乎不适配') return 'bad';
  return '';
}

/** 工具栏「定位」信息 + 取消区间：与和弦时间轴共享同一份选区。 */
function MelodyAuditionChip({ bar }: { bar: number }) {
  const startTick = useProjectStore((state) => state.auditionStartTick);
  const endTick = useProjectStore((state) => state.auditionEndTick);
  const clearSelection = useProjectStore((state) => state.clearAuditionSelection);
  const hasSelection = hasAuditionSelection(startTick, endTick);
  return (
    <>
      <span className="chip mono" data-tip="与和弦时间轴共享的试听/定位选区：点击卷帘上方定位尺可设置，也可在上方时间轴标尺拖动">
        定位 {auditionLabel(startTick, endTick, bar)}
      </span>
      <button
        type="button"
        className={`audition-clear${hasSelection ? ' live' : ''}`}
        data-testid="clear-audition-selection-melody"
        disabled={!hasSelection}
        data-tip="取消与和弦时间轴共享的区间/起点选择；也可双击定位尺空白处"
        onClick={clearSelection}
      >
        <Icon name="undo" size={12} />
        取消区间选择
      </button>
    </>
  );
}

export function MelodyRoll() {
  const store = useProjectStore();
  const project = store.project;
  const bar = barTicks(project.timeSignature);
  // 旋律可能长于乐句/和弦范围：以整段有内容的最远结束点为准，并支持横向滚动
  const totalTicks = Math.max(viewTotalTicks(project), 3840);
  const totalBars = Math.max(1, Math.ceil(totalTicks / bar));
  // 每小节宽度适当放大，保证 1/8（0.5 拍）音符也有足够点击宽度
  const rollWidth = Math.max(768, totalBars * 192);
  const fit = useMemo(
    () => evaluateMelodyFit(project, { startTick: 0, endTick: totalTicks }),
    [project, totalTicks],
  );
  const roleById = useMemo(() => new Map(fit.noteResults.map((result) => [result.noteId, result.role])), [fit]);
  const config = project.melody.generator ?? defaultGeneratorConfig();
  const rangeKey = `${config.range[0]}-${config.range[1]}`;
  const rangeValue = RANGE_OPTIONS.some((option) => `${option.value[0]}-${option.value[1]}` === rangeKey) ? rangeKey : '60-84';
  const preferFlats = prefersFlats(project.key);

  return (
    <section className="panel">
      <h2>
        <span>旋律轨与贴合度</span>
        <span className="row tight">
          {project.melody.notes.length === 0 ? (
            <span className="chip">未配和弦</span>
          ) : (
            <>
              <span className={`chip ${fitClass(fit.level)}`} data-testid="melody-fit-badge">
                {fit.level} · {fit.coverage === 'none' ? '未配和弦' : fit.fit}
                {fit.coverage === 'partial' ? ' · 部分未配和弦' : ''}
              </span>
              <span className="chip bad">冲突 {fit.conflictList.length}</span>
            </>
          )}
        </span>
      </h2>
      <div className="toolbar-row" role="group" aria-label="旋律生成设置">
        <span className="toolbar-label">生成设置</span>
        <label className="row tight small" data-tip="启用或关闭旋律轨（影响播放与导出；不会删除已绘制音符）">
          <input type="checkbox" checked={project.melody.enabled} onChange={store.toggleMelodyEnabled} />
          启用旋律轨
        </label>
        <label className="toolbar-field">
          预设
          <select
            aria-label="旋律预设"
            data-tip="旋律风格预设：控制节奏密度、跳进概率、最大音程与摇摆感"
            value={config.presetId}
            onChange={(event) => store.setGeneratorConfig({ presetId: event.target.value as MelodyPresetId })}
          >
            {(Object.keys(MELODY_PRESETS) as MelodyPresetId[]).map((id) => (
              <option key={id} value={id}>{MELODY_PRESETS[id].name}</option>
            ))}
          </select>
        </label>
        <label className="toolbar-field" data-tip="密度：每拍平均起音数量（0.40–2.00），越高音符越密、休止越少">
          密度 {config.density.toFixed(2)}
          <input
            type="range"
            min={0.4}
            max={2}
            step={0.05}
            value={config.density}
            onChange={(event) => store.setGeneratorConfig({ density: Number(event.target.value) })}
            style={{ width: 64, verticalAlign: 'middle' }}
          />
        </label>
        <label className="toolbar-field">
          音域
          <select
            aria-label="旋律音域"
            data-tip="生成旋律使用的音域范围；手动绘制不受此限制"
            value={rangeValue}
            onChange={(event) => {
              const found = RANGE_OPTIONS.find((option) => `${option.value[0]}-${option.value[1]}` === event.target.value);
              if (found) store.setGeneratorConfig({ range: found.value });
            }}
          >
            {RANGE_OPTIONS.map((option) => (
              <option key={option.label} value={`${option.value[0]}-${option.value[1]}`}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="toolbar-field">
          结尾
          <select
            aria-label="结尾"
            data-tip="句末落音偏好：闭合（根音/三音）/ 开放（五音等）/ 随情绪曲线"
            value={config.ending}
            onChange={(event) => store.setGeneratorConfig({ ending: event.target.value as 'closed' | 'open' | 'curve' })}
          >
            <option value="closed">闭合结尾</option>
            <option value="open">开放结尾</option>
            <option value="curve">随曲线</option>
          </select>
        </label>
        <label className="toolbar-field">
          曲线
          <select
            aria-label="生成曲线来源"
            data-tip="旋律走向参考的情绪曲线：可跟随当前项目情绪曲线，或指定色彩走向预设"
            value={config.curvePresetId ?? ''}
            onChange={(event) => store.setGeneratorConfig({ curvePresetId: event.target.value || null })}
          >
            <option value="">跟随当前情绪曲线</option>
            {COLOR_TRAJECTORY_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>{preset.name}</option>
            ))}
          </select>
        </label>
        <label className="row tight small" data-tip="生成时保留你手动添加的锚点音符（音高、位置、时值与力度不变）">
          <input
            type="checkbox"
            checked={config.keepManual}
            onChange={(event) => store.setGeneratorConfig({ keepManual: event.target.checked })}
          />
          保留手动锚点
        </label>
      </div>
      <div className="toolbar-row" role="group" aria-label="旋律操作">
        <div className="solo-group" role="group" aria-label="旋律独立试听">
          <button
            className={`icon-btn${store.playing && store.playScope === 'melody' ? ' primary' : ''}`}
            onClick={() => store.playMelodyOnly(false)}
            disabled={project.melody.notes.length === 0}
            data-tip="仅播放旋律轨（临时静音和弦与低音，不修改项目静音设置）"
          >
            <Icon name="headphones" size={14} />
            试听旋律
          </button>
          <button
            className={`icon-btn${store.playing && store.playScope === 'melody_chords' ? ' primary' : ''}`}
            onClick={() => store.playMelodyOnly(true)}
            disabled={project.melody.notes.length === 0}
            data-tip="播放旋律 + 和弦轻衬底（临时静音低音）"
          >
            旋律+和弦
          </button>
          {store.playing && (store.playScope === 'melody' || store.playScope === 'melody_chords') && (
            <button className="icon-btn ghost" onClick={store.stop} data-tip="停止试听（Esc）">
              <Icon name="stop" size={13} />
              停止
            </button>
          )}
        </div>
        <button className="primary" onClick={() => store.generateMelodyAction()} data-tip="按当前预设、密度、音域与曲线来源生成一条旋律（同参数结果确定）">
          生成旋律
        </button>
        <button onClick={store.generateAnotherMelody} data-tip="递增变体种子并重新生成，得到节奏与走向不同的一版旋律">
          换一个
        </button>
        <button onClick={store.clearGeneratedMelody} data-tip="清除生成的旋律音，保留手动添加的锚点音符">
          清空生成
        </button>
        <button onClick={store.runMelodyChords} data-tip="根据当前旋律搜索 Top 5 和弦进行方案；应用方案时旋律保持不变">
          为旋律配和弦
        </button>
        <div className="spacer" />
        <div className="spacer" />
        <MelodyAuditionChip bar={bar} />
        <button
          className="icon-btn"
          onClick={() => store.addPhraseBars(1)}
          disabled={project.phraseBars >= 32}
          data-tip={project.phraseBars >= 32 ? '已达到最大 32 小节' : '在乐句末尾追加 1 小节（卷帘、时间轴与情绪曲线同步扩展）'}
        >
          <Icon name="plus" size={13} />
          增加小节
        </button>
      </div>
      <MelodySoloBanner />
      <MelodyRollGrid notes={project.melody.notes} roleById={roleById} totalTicks={totalTicks} bar={bar} rollWidth={rollWidth} preferFlats={preferFlats} />
      <div className="row small">
        <span className="dim" data-tip="点击空格添加 1/8 音符；按住指针拖动连续写旋律；点击已有音符删除；拖动音符右边缘调整时值；悬停显示音高；红色描边为冲突音、橙色需注意、金色为色彩音">
          点击空格添加 1/8 音符，按住拖动连续写旋律；点击已有音符删除，拖动音符右边缘调整单音符时值；指针悬停显示音高与网格位置。共 {totalBars} 小节，超出乐句长度时可横向滚动。
        </span>
        {(['chordTone', 'colorTone', 'passingOrNeighbor', 'tensionPassing', 'caution', 'clash', 'unharmonized'] as MelodyRole[]).map((role) => (
          <span key={role} className="chip">
            <span style={{ width: 8, height: 8, borderRadius: 2, background: roleColor(role), display: 'inline-block' }} />
            {ROLE_LABELS[role]} {fit.roleCounts[role] ?? 0}
          </span>
        ))}
      </div>
      {fit.conflictList.length > 0 && (
        <ul className="reasons">
          {fit.conflictList.slice(0, 3).map((conflict) => (
            <li key={conflict.noteId}>{conflict.reason}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface MelodyRollGridProps {
  notes: NoteEvent[];
  roleById: Map<string, MelodyRole>;
  totalTicks: number;
  bar: number;
  rollWidth: number;
  preferFlats: boolean;
}

interface RollCell {
  pitch: number;
  tick: number;
}

interface RollHover extends RollCell {
  left: number;
  top: number;
  detail?: string;
}

interface StrokeState {
  pointerId: number;
  cells: RollCell[];
  ticks: Set<number>;
}

interface ResizeState {
  pointerId: number;
  noteId: string;
  pitch: number;
  startTick: number;
  maxDuration: number;
  durationTicks: number;
}

function cellFromPointer(event: React.PointerEvent<SVGSVGElement>, totalTicks: number): RollCell {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
  const y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
  const pitch = Math.max(LOW_PITCH, Math.min(HIGH_PITCH, HIGH_PITCH - Math.floor((y - PAD_TOP) / ROW_H)));
  const rawTick = (x / VIEW_W) * totalTicks;
  const tick = Math.max(0, Math.round(rawTick / MELODY_GRID) * MELODY_GRID);
  return { pitch, tick };
}

function hoverOffset(svg: SVGSVGElement, clientX: number, clientY: number): { left: number; top: number } {
  const container = svg.parentElement;
  if (!container) return { left: 0, top: 0 };
  const rect = container.getBoundingClientRect();
  return {
    left: clientX - rect.left + container.scrollLeft + 12,
    top: clientY - rect.top + container.scrollTop + 10,
  };
}

function beatsLabel(durationTicks: number): string {
  const beats = durationTicks / 960;
  return Number.isInteger(beats) ? String(beats) : beats.toFixed(1);
}

function RollBackground({ totalTicks, bar }: { totalTicks: number; bar: number }) {
  return (
    <>
      {Array.from({ length: ROW_COUNT }, (_, index) => {
        const pitch = HIGH_PITCH - index;
        const y = PAD_TOP + index * ROW_H;
        const black = [1, 3, 6, 8, 10].includes(pitch % 12);
        return (
          <rect
            key={pitch}
            x={0}
            y={y}
            width={VIEW_W}
            height={ROW_H}
            fill={black ? 'var(--row-black)' : 'var(--row-white)'}
            opacity={pitch % 12 === 0 ? 1 : 0.7}
          />
        );
      })}
      {Array.from({ length: Math.ceil(totalTicks / bar) + 1 }, (_, index) => (
        <line key={`b${index}`} x1={(index * bar * VIEW_W) / totalTicks} x2={(index * bar * VIEW_W) / totalTicks} y1={0} y2={VIEW_H} stroke="var(--grid-bar)" strokeWidth={1} />
      ))}
      {Array.from({ length: Math.ceil(totalTicks / 960) + 1 }, (_, index) => (
        <line key={`beat${index}`} x1={(index * 960 * VIEW_W) / totalTicks} x2={(index * 960 * VIEW_W) / totalTicks} y1={0} y2={VIEW_H} stroke="var(--grid-beat)" strokeWidth={0.6} />
      ))}
    </>
  );
}

interface RollNoteProps {
  note: NoteEvent;
  role: MelodyRole | undefined;
  totalTicks: number;
  preferFlats: boolean;
  draftDuration?: number;
  onDelete: (id: string) => void;
  onResizeStart: (event: React.PointerEvent<SVGRectElement>, note: NoteEvent) => void;
}

function RollNote({ note, role, totalTicks, preferFlats, draftDuration, onDelete, onResizeStart }: RollNoteProps) {
  const duration = draftDuration ?? note.durationTicks;
  const x = (note.startTick / totalTicks) * VIEW_W;
  const width = Math.max(5, (duration / totalTicks) * VIEW_W - 1);
  const y = PAD_TOP + (HIGH_PITCH - note.pitch) * ROW_H;
  const noteHeight = Math.max(4, ROW_H - 0.5);
  // 缩小缩放手柄占比，给 0.5 拍短音符保留足够的删除/选中点击区域
  const handleWidth = Math.min(12, Math.max(5, width * 0.28));
  const pitchName = pitchToNoteName(note.pitch, preferFlats);
  // 透明点击热区：向四周扩展，解决 0.5 拍音符过小难以点击/拖动的问题
  const hitPadX = 0.8;
  const hitPadY = 0.7;
  const hitX = Math.max(0, x - hitPadX);
  const hitY = Math.max(PAD_TOP, y - hitPadY);
  return (
    <g
      className="roll-note"
      data-note-id={note.id}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onDelete(note.id);
      }}
      style={{ cursor: 'pointer' }}
    >
      <rect
        className="note-hit-area"
        data-testid="note-hit-area"
        x={hitX}
        y={hitY}
        width={width + (x - hitX) + hitPadX}
        height={noteHeight + (y - hitY) + hitPadY}
        fill="transparent"
      />
      <rect
        x={x}
        y={y}
        width={width}
        height={noteHeight}
        rx={2}
        fill={note.source === 'manual' ? 'var(--melody-strong)' : 'var(--melody)'}
        fillOpacity={0.82}
        stroke={roleColor(role)}
        strokeWidth={role === 'clash' || role === 'caution' ? 2 : 1}
      />
      <rect
        className="note-resize-handle"
        data-testid="note-resize-handle"
        x={x + Math.max(0, width - handleWidth)}
        y={y}
        width={handleWidth}
        height={noteHeight}
        fill="transparent"
        onPointerDown={(event) => onResizeStart(event, note)}
        onClick={(event) => event.stopPropagation()}
      >
        <title>{`拖动调整时值（当前 ${beatsLabel(note.durationTicks)} 拍）`}</title>
      </rect>
      <title>{`${pitchName} · ${ROLE_LABELS[role ?? 'unharmonized'] ?? ''} · ${note.source === 'manual' ? '手动' : '生成'}（点击删除，拖动右边缘调整时值）`}</title>
    </g>
  );
}

/** 旋律定位尺：与和弦时间轴的试听标尺读写同一份选区与播放头（参考 Audition 的时间尺）。 */
function MelodyRuler({ totalTicks, bar, rollWidth }: { totalTicks: number; bar: number; rollWidth: number }) {
  const store = useProjectStore();
  const dragRef = useRef<{ pointerId: number; anchor: number } | null>(null);
  const tickAt = (event: React.PointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    return Math.max(0, Math.min(totalTicks, Math.round((ratio * totalTicks) / MELODY_GRID) * MELODY_GRID));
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
  return (
    <div className="melody-audition" style={{ width: `${rollWidth}px`, minWidth: '100%' }}>
      <div
        className="audition-track"
        data-testid="melody-audition-track"
        data-tip="旋律定位尺：单击设为试听/定位起点（播放到结尾），按住拖动选择范围；与上方和弦时间轴标尺同步，双击空白处清除"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onDoubleClick={(event) => {
          event.preventDefault();
          if (hasAuditionSelection(store.auditionStartTick, store.auditionEndTick)) store.clearAuditionSelection();
        }}
      >
        {Array.from({ length: bars }, (_, index) => (
          <span key={index} className="audition-bar" style={{ left: `${((index * bar) / totalTicks) * 100}%` }}>{index + 1}</span>
        ))}
        <div className="audition-selection" style={{ left: `${left}%`, width: `${width}%` }} />
        <div className="audition-start-handle" style={{ left: `${left}%` }} />
        <div
          className={`audition-playhead${store.playing ? ' active' : ''}`}
          style={{ left: `calc(${Math.max(0, Math.min(100, (store.playheadTick / totalTicks) * 100))}% - 0.5px)` }}
        />
      </div>
    </div>
  );
}

/** 定位尺行：独立滚动并与旋律卷帘同步；「取消区间选择」独占右侧槽位，不覆盖定位尺。 */
function MelodyRulerRow({
  totalTicks,
  bar,
  rollWidth,
  scrollRef,
}: {
  totalTicks: number;
  bar: number;
  rollWidth: number;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const byGrid = useRef<number | null>(null);
  const byRuler = useRef<number | null>(null);
  const pull = (from: HTMLDivElement, to: HTMLDivElement, mark: React.RefObject<number | null>) => {
    const value = from.scrollLeft;
    if (Math.abs(to.scrollLeft - value) <= 1) return;
    mark.current = value;
    to.scrollLeft = value;
  };
  useEffect(() => {
    const grid = scrollRef.current;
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
  }, [scrollRef]);
  return (
    <div
      className="roll-ruler-scroll"
      ref={rulerRef}
      onScroll={() => {
        const grid = scrollRef.current;
        const ruler = rulerRef.current;
        if (!grid || !ruler) return;
        if (byGrid.current !== null && Math.abs(ruler.scrollLeft - byGrid.current) <= 1) {
          byGrid.current = null;
          return;
        }
        pull(ruler, grid, byRuler);
      }}
    >
      <MelodyRuler totalTicks={totalTicks} bar={bar} rollWidth={rollWidth} />
    </div>
  );
}

function MelodyRollGrid({ notes, roleById, totalTicks, bar, rollWidth, preferFlats }: MelodyRollGridProps) {
  const deleteNote = useProjectStore((state) => state.deleteMelodyNote);
  const paintCells = useProjectStore((state) => state.paintMelodyCells);
  const resizeNote = useProjectStore((state) => state.resizeMelodyNote);
  const previewSingle = useProjectStore((state) => state.previewSingle);
  const playing = useProjectStore((state) => state.playing);
  const playheadTick = useProjectStore((state) => state.playheadTick);
  const auditionStart = useProjectStore((state) => state.auditionStartTick);
  const auditionEnd = useProjectStore((state) => state.auditionEndTick);
  const [pending, setPending] = useState<RollCell[]>([]);
  const [resizeDraft, setResizeDraft] = useState<{ id: string; durationTicks: number } | null>(null);
  const [hover, setHover] = useState<RollHover | null>(null);
  const strokeRef = useRef<StrokeState | null>(null);
  const resizeRef = useRef<ResizeState | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const reportScroll = useLinkedScroll(scrollRef, totalTicks);

  useEffect(() => {
    const el = scrollRef.current;
    if (!playing || !el) return;
    const x = (Math.min(playheadTick, totalTicks) / totalTicks) * el.scrollWidth;
    if (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = Math.max(0, x - el.clientWidth / 2);
  }, [playheadTick, playing, totalTicks]);

  const showHover = (svg: SVGSVGElement, clientX: number, clientY: number, cell: RollCell, detail?: string) => {
    const pos = hoverOffset(svg, clientX, clientY);
    setHover({ pitch: cell.pitch, tick: cell.tick, ...pos, detail });
  };

  const startResize = (event: React.PointerEvent<SVGRectElement>, note: NoteEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const svg = event.currentTarget.ownerSVGElement;
    if (!svg) return;
    svg.setPointerCapture(event.pointerId);
    const next = [...notes].sort((a, b) => a.startTick - b.startTick).find((item) => item.startTick > note.startTick);
    const current = resizeDraft?.id === note.id ? resizeDraft.durationTicks : note.durationTicks;
    const maxDuration = next ? Math.max(MELODY_GRID, next.startTick - note.startTick) : Math.max(MELODY_GRID, totalTicks - note.startTick);
    resizeRef.current = { pointerId: event.pointerId, noteId: note.id, pitch: note.pitch, startTick: note.startTick, maxDuration, durationTicks: current };
    setResizeDraft({ id: note.id, durationTicks: current });
    showHover(svg, event.clientX, event.clientY, { pitch: note.pitch, tick: note.startTick }, `${beatsLabel(current)} 拍`);
  };

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const cell = cellFromPointer(event, totalTicks);
    if (cell.tick >= totalTicks || melodyCellOccupied(notes, cell.tick)) {
      showHover(event.currentTarget, event.clientX, event.clientY, cell);
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    strokeRef.current = { pointerId: event.pointerId, cells: [cell], ticks: new Set([cell.tick]) };
    setPending([cell]);
    previewSingle(cell.pitch);
    showHover(event.currentTarget, event.clientX, event.clientY, cell, '0.5 拍');
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const cell = cellFromPointer(event, totalTicks);
    const resize = resizeRef.current;
    if (resize) {
      const raw = Math.max(MELODY_GRID, cell.tick - resize.startTick);
      const duration = Math.min(resize.maxDuration, Math.round(raw / MELODY_GRID) * MELODY_GRID);
      resize.durationTicks = duration;
      setResizeDraft({ id: resize.noteId, durationTicks: duration });
      showHover(event.currentTarget, event.clientX, event.clientY, { pitch: resize.pitch, tick: cell.tick }, `${beatsLabel(duration)} 拍`);
      return;
    }
    const stroke = strokeRef.current;
    if (stroke && stroke.pointerId === event.pointerId) {
      if (cell.tick < totalTicks && !stroke.ticks.has(cell.tick) && !melodyCellOccupied(notes, cell.tick)) {
        stroke.ticks.add(cell.tick);
        stroke.cells.push(cell);
        setPending([...stroke.cells]);
        previewSingle(cell.pitch);
      }
      showHover(event.currentTarget, event.clientX, event.clientY, cell, '0.5 拍');
      return;
    }
    const noteNode = (event.target as Element).closest?.('[data-note-id]');
    const hoveredNote = noteNode ? notes.find((item) => item.id === noteNode.getAttribute('data-note-id')) : undefined;
    showHover(event.currentTarget, event.clientX, event.clientY, cell, hoveredNote ? `${beatsLabel(hoveredNote.durationTicks)} 拍` : undefined);
  };

  const finishInteraction = (event: React.PointerEvent<SVGSVGElement>, commit: boolean) => {
    const stroke = strokeRef.current;
    if (stroke && stroke.pointerId === event.pointerId) {
      strokeRef.current = null;
      if (commit && stroke.cells.length > 0) paintCells(stroke.cells);
      setPending([]);
    }
    const resize = resizeRef.current;
    if (resize && resize.pointerId === event.pointerId) {
      resizeRef.current = null;
      if (commit) resizeNote(resize.noteId, resize.durationTicks);
      setResizeDraft(null);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const handlePointerLeave = () => {
    if (!strokeRef.current && !resizeRef.current) setHover(null);
  };

  const hoverCell = hover && hover.tick < totalTicks ? hover : null;
  const playheadPct = Math.max(0, Math.min(100, (Math.min(playheadTick, totalTicks) / totalTicks) * 100));
  const selStart = Math.min(auditionStart, totalTicks);
  const selEnd = auditionEnd === null ? totalTicks : Math.min(auditionEnd, totalTicks);

  return (
    <>
      <MelodyRulerRow totalTicks={totalTicks} bar={bar} rollWidth={rollWidth} scrollRef={scrollRef} />
      <div
        className="roll-scroll"
        ref={scrollRef}
        onScroll={reportScroll}
      >
        <svg
          className="roll"
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          data-testid="melody-roll"
          preserveAspectRatio="none"
          style={{ width: `${rollWidth}px`, minWidth: '100%' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishInteraction(event, true)}
          onPointerCancel={(event) => finishInteraction(event, false)}
          onPointerLeave={handlePointerLeave}
        >
          <RollBackground totalTicks={totalTicks} bar={bar} />
          {selEnd > selStart && (
            <rect
              x={(selStart / totalTicks) * VIEW_W}
              y={0}
              width={((selEnd - selStart) / totalTicks) * VIEW_W}
              height={VIEW_H}
              fill="var(--accent)"
              fillOpacity={0.1}
              pointerEvents="none"
            />
          )}
          {hoverCell && (
            <rect
              x={(hoverCell.tick / totalTicks) * VIEW_W}
              y={PAD_TOP + (HIGH_PITCH - hoverCell.pitch) * ROW_H}
              width={Math.max(3, (MELODY_GRID / totalTicks) * VIEW_W)}
              height={ROW_H}
              fill="var(--accent)"
              fillOpacity={0.16}
              stroke="var(--accent)"
              strokeOpacity={0.7}
              strokeWidth={1}
              pointerEvents="none"
            />
          )}
          {notes.map((note) => (
            <RollNote
              key={note.id}
              note={note}
              role={roleById.get(note.id)}
              totalTicks={totalTicks}
              preferFlats={preferFlats}
              draftDuration={resizeDraft?.id === note.id ? resizeDraft.durationTicks : undefined}
              onDelete={deleteNote}
              onResizeStart={startResize}
            />
          ))}
          {pending.map((cell) => {
            const x = (cell.tick / totalTicks) * VIEW_W;
            const y = PAD_TOP + (HIGH_PITCH - cell.pitch) * ROW_H;
            return (
              <g key={`draft-${cell.tick}`} pointerEvents="none">
                <rect
                  x={x}
                  y={y}
                  width={Math.max(5, (MELODY_GRID / totalTicks) * VIEW_W - 1)}
                  height={Math.max(4, ROW_H - 0.5)}
                  rx={2}
                  fill="var(--melody-strong)"
                  fillOpacity={0.55}
                  stroke="var(--melody)"
                  strokeWidth={1}
                />
              </g>
            );
          })}
          <line
            x1={(playheadPct / 100) * VIEW_W}
            x2={(playheadPct / 100) * VIEW_W}
            y1={0}
            y2={VIEW_H}
            stroke="var(--accent)"
            strokeWidth={2}
            opacity={playing ? 1 : 0.55}
            pointerEvents="none"
          />
        </svg>
        {hover && (
          <div className="roll-hover-badge" data-testid="melody-roll-pitch" style={{ left: hover.left, top: hover.top }}>
            {pitchToNoteName(hover.pitch, preferFlats)}
            {hover.detail ? ` · ${hover.detail}` : ''}
          </div>
        )}
      </div>
    </>
  );
}

function MelodySoloBanner() {
  const playing = useProjectStore((state) => state.playing);
  const playScope = useProjectStore((state) => state.playScope);
  const stop = useProjectStore((state) => state.stop);
  if (!playing || (playScope !== 'melody' && playScope !== 'melody_chords')) return null;
  return (
    <div className="solo-banner" role="status" data-testid="melody-solo-banner">
      <span className="status-dot live" />
      {playScope === 'melody' ? '正在独立试听旋律轨（和弦与低音已静音）' : '正在试听旋律 + 和弦轻衬底（低音已静音）'}
      <button className="link-btn" onClick={stop}>停止试听</button>
    </div>
  );
}
