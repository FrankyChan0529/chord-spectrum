import { useMemo } from 'react';
import { useProjectStore } from '../store/projectStore';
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
import { trackEndTick } from '../store/model';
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

export function MelodyRoll() {
  const store = useProjectStore();
  const project = store.project;
  const bar = barTicks(project.timeSignature);
  // 旋律可能长于乐句/和弦范围：以整段有内容的最远结束点为准，并支持横向滚动
  const totalTicks = Math.max(trackEndTick(project), 3840);
  const totalBars = Math.max(1, Math.ceil(totalTicks / bar));
  const rollWidth = Math.max(560, totalBars * 112);
  const fit = useMemo(
    () => evaluateMelodyFit(project, { startTick: 0, endTick: totalTicks }),
    [project, totalTicks],
  );
  const roleById = useMemo(() => new Map(fit.noteResults.map((result) => [result.noteId, result.role])), [fit]);
  const config = project.melody.generator ?? defaultGeneratorConfig();
  const rangeKey = `${config.range[0]}-${config.range[1]}`;
  const rangeValue = RANGE_OPTIONS.some((option) => `${option.value[0]}-${option.value[1]}` === rangeKey) ? rangeKey : '60-84';

  const handleSvgClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    const pitch = Math.max(LOW_PITCH, Math.min(HIGH_PITCH, HIGH_PITCH - Math.floor((y - PAD_TOP) / ROW_H)));
    const tick = Math.max(0, Math.round(((x / VIEW_W) * totalTicks) / 480) * 480);
    if (tick >= totalTicks) return;
    store.toggleMelodyCell(pitch, tick);
    store.previewSingle(pitch);
  };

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
      <MelodyRollGrid notes={project.melody.notes} roleById={roleById} totalTicks={totalTicks} bar={bar} rollWidth={rollWidth} onClick={handleSvgClick} />
      <div className="row small">
        <span className="dim" data-tip="点击空格添加 1/8 音符，点击已有音符删除；红色描边为冲突音、橙色需注意、金色为色彩音；可横向滚动">
          在卷帘中点击空格添加 1/8 音符（手动锚点），点击已有音符删除；共 {totalBars} 小节，超出乐句长度时可横向滚动查看更长旋律。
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
  onClick: (event: React.MouseEvent<SVGSVGElement>) => void;
}

function MelodyRollGrid({ notes, roleById, totalTicks, bar, rollWidth, onClick }: MelodyRollGridProps) {
  const deleteNote = useProjectStore((state) => state.deleteMelodyNote);
  const playing = useProjectStore((state) => state.playing);
  const playheadTick = useProjectStore((state) => state.playheadTick);
  return (
    <div className="roll-scroll">
      <svg
        className="roll"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onClick={onClick}
        data-testid="melody-roll"
        preserveAspectRatio="none"
        style={{ width: `${rollWidth}px`, minWidth: '100%' }}
      >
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
        {notes.map((note) => {
          const x = (note.startTick / totalTicks) * VIEW_W;
          const width = Math.max(4, (note.durationTicks / totalTicks) * VIEW_W - 1.5);
          const y = PAD_TOP + (HIGH_PITCH - note.pitch) * ROW_H;
          const role = roleById.get(note.id);
          return (
            <g
              key={note.id}
              onClick={(event) => {
                event.stopPropagation();
                deleteNote(note.id);
              }}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={x}
                y={y}
                width={width}
                height={Math.max(4, ROW_H - 1)}
                rx={2}
                fill={note.source === 'manual' ? 'var(--melody-strong)' : 'var(--melody)'}
                fillOpacity={0.82}
                stroke={roleColor(role)}
                strokeWidth={role === 'clash' || role === 'caution' ? 2 : 1}
              />
              <title>{`${ROLE_LABELS[role ?? 'unharmonized'] ?? ''} · ${note.source === 'manual' ? '手动' : '生成'}（点击删除）`}</title>
            </g>
          );
        })}
        {playing && (
          <line x1={((playheadTick % totalTicks) / totalTicks) * VIEW_W} x2={((playheadTick % totalTicks) / totalTicks) * VIEW_W} y1={0} y2={VIEW_H} stroke="var(--accent)" strokeWidth={2} />
        )}
      </svg>
    </div>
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
