import { useMemo, useRef } from 'react';
import { useProjectStore } from '../store/projectStore';
import { emotionAt, sampleProjectCurves } from '@chordspec/core/emotion';
import { COLOR_PRESET_FAMILY_NAMES, COLOR_TRAJECTORY_PRESETS } from '@chordspec/core/emotion';
import { barTicks } from '@chordspec/core/project';
import { projectScopeTicks } from '../store/model';

const WIDTH = 1000;
const HEIGHT = 220;
const PAD_L = 30;
const PAD_R = 10;
const PAD_T = 10;
const PAD_B = 16;
const ANCHORS = [0, 0.25, 0.5, 0.75, 1];

function xOf(tick: number, total: number): number {
  return PAD_L + (tick / Math.max(1, total)) * (WIDTH - PAD_L - PAD_R);
}

function yOf(value: number): number {
  return PAD_T + (1 - value / 100) * (HEIGHT - PAD_T - PAD_B);
}

function pointsToPolyline(ticks: number[], values: number[], total: number): string {
  return ticks.map((tick, index) => `${xOf(tick, total).toFixed(1)},${yOf(values[index] ?? 50).toFixed(1)}`).join(' ');
}

function fitLabel(fit: number): string {
  if (fit >= 85) return '非常贴合';
  if (fit >= 70) return '比较贴合';
  if (fit >= 55) return '基本贴合';
  if (fit >= 35) return '略偏离';
  return '明显偏离';
}

export function CurveEditor() {
  const store = useProjectStore();
  const project = store.project;
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef<{ kind: 'v' | 't'; index: number } | null>(null);
  const end = projectScopeTicks(project);
  // 使用真实拍号小节长度，旋律/和弦超出乐句长度时按实际小节数扩展并横向滚动
  const bar = Math.max(1, barTicks(project.timeSignature));

  const sampled = useMemo(() => sampleProjectCurves(project, 0, end), [project, end]);
  const anchors = useMemo(
    () =>
      ANCHORS.map((pos) => {
        const tick = Math.round(pos * end);
        const value = emotionAt(project, tick);
        return { pos, tick, v: value.targetV, t: value.targetT };
      }),
    [project, end],
  );

  const updateAnchor = (kind: 'v' | 't', index: number, value: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    const nextV = anchors.map((anchor, i) => ({ tick: anchor.tick, value: kind === 'v' && i === index ? clamped : anchor.v }));
    const nextT = anchors.map((anchor, i) => ({ tick: anchor.tick, value: kind === 't' && i === index ? clamped : anchor.t }));
    store.setTargetCurves(nextV, nextT);
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragging.current;
    const svg = svgRef.current;
    if (!drag || !svg) return;
    const rect = svg.getBoundingClientRect();
    const relativeY = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    const innerHeight = HEIGHT - PAD_T - PAD_B;
    const value = 100 * (1 - (relativeY - PAD_T) / innerHeight);
    updateAnchor(drag.kind, drag.index, value);
  };

  const endDrag = () => {
    dragging.current = null;
  };

  const barCount = Math.max(1, Math.ceil(end / Math.max(1, bar)));

  return (
    <section className="panel">
      <h2>
        <span>情绪曲线（明暗 V × 张力 T）</span>

        <span className="row tight">
          <span className="chip bright mono">V 明暗</span>
          <span className="chip tension mono">T 张力</span>
          <span className="chip good mono">贴合度 {sampled.fit} · {fitLabel(sampled.fit)}</span>
        </span>
      </h2>
      <div className="toolbar-row" role="group" aria-label="情绪曲线操作">
        <div className="segmented" role="group" aria-label="曲线模式">
          <button
            className={!store.curveEditMode ? 'primary' : ''}
            onClick={() => store.curveEditMode && store.toggleCurveEditMode()}
            data-tip="只读查看：显示实际曲线（实线）与目标曲线（虚线）"
          >
            查看
          </button>
          <button
            className={store.curveEditMode ? 'primary' : ''}
            onClick={() => !store.curveEditMode && store.toggleCurveEditMode()}
            data-tip="进入编辑模式后可上下拖动 5 个目标锚点（0% / 25% / 50% / 75% / 100%）"
          >
            编辑目标
          </button>
        </div>
        <label className="toolbar-field">
          色彩走向
          <select
            aria-label="色彩走向预设"
            data-tip="12 个色彩走向预设：一键设置整句的明暗 V 与张力 T 目标曲线，并作为旋律生成参考"
            value={project.emotion.target.presetId ?? ''}
            onChange={(event) => {
              if (event.target.value) store.applyCurvePreset(event.target.value);
            }}
          >
            <option value="">色彩走向预设 ▾</option>
            {(['bright', 'arc', 'lightdark', 'ambient'] as const).map((family) => (
              <optgroup key={family} label={COLOR_PRESET_FAMILY_NAMES[family]}>
                {COLOR_TRAJECTORY_PRESETS.filter((preset) => preset.family === family).map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button
          onClick={store.syncTargetToRealized}
          data-tip="将目标曲线设为与当前实际曲线一致，并关闭手动编辑状态"
        >
          同步目标到实际
        </button>
        <button
          onClick={store.runReharmonize}
          data-tip="按当前目标曲线搜索 Top 5 和弦进行方案（锁定块保留；需先编辑目标或应用预设）"
        >
          按曲线重配
        </button>
        <span className="dim" data-tip={project.emotion.userEdited ? '目标曲线与实线不同；可在编辑模式下拖动节点微调' : '尚未手动编辑目标；目标曲线会实时跟随实际曲线'}>
          {project.emotion.userEdited ? '目标曲线：手动/预设（可拖动 5 个锚点）' : '目标曲线：自动跟随实际'}
        </span>
      </div>
      <div className="curve-scroll">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        style={{
          width: '100%',
          minWidth: `${Math.max(620, barCount * 104)}px`,
          height: 220,
          background: 'var(--bg-input)',
          borderRadius: 6,
          border: '1px solid var(--border)',
          touchAction: 'none',
          display: 'block',
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        data-testid="curve-editor"
      >
        {[0, 50, 100].map((value) => (
          <g key={value}>
            <line x1={PAD_L} x2={WIDTH - PAD_R} y1={yOf(value)} y2={yOf(value)} stroke="var(--grid-beat)" strokeWidth={1} />
            <text x={4} y={yOf(value) + 4} fontSize={10} fill="var(--text-3)">{value}</text>
          </g>
        ))}
        {Array.from({ length: barCount + 1 }, (_, index) => {
          const barTicksValue = end / barCount;
          const x = xOf(index * barTicksValue, end);
          return <line key={index} x1={x} x2={x} y1={PAD_T} y2={HEIGHT - PAD_B} stroke="var(--grid-bar)" strokeWidth={1} opacity={0.6} />;
        })}
        <polyline points={pointsToPolyline(sampled.ticks, sampled.realizedV, end)} fill="none" stroke="var(--v-bright)" strokeWidth={2} />
        <polyline points={pointsToPolyline(sampled.ticks, sampled.realizedT, end)} fill="none" stroke="var(--t-tension)" strokeWidth={2} />
        <polyline points={pointsToPolyline(sampled.ticks, sampled.targetV, end)} fill="none" stroke="var(--v-bright)" strokeWidth={1.5} strokeDasharray="6 5" />
        <polyline points={pointsToPolyline(sampled.ticks, sampled.targetT, end)} fill="none" stroke="var(--t-tension)" strokeWidth={1.5} strokeDasharray="6 5" />
        {anchors.map((anchor, index) => (
          <g key={index}>
            <circle
              cx={xOf(anchor.tick, end)}
              cy={yOf(anchor.v)}
              r={6}
              fill="var(--bg-panel)"
              stroke="var(--v-bright)"
              strokeWidth={2}
              style={{ cursor: store.curveEditMode ? 'ns-resize' : 'default' }}
              onPointerDown={(event) => {
                if (!store.curveEditMode) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                dragging.current = { kind: 'v', index };
              }}
            />
            <circle
              cx={xOf(anchor.tick, end)}
              cy={yOf(anchor.t)}
              r={6}
              fill="var(--bg-panel)"
              stroke="var(--t-tension)"
              strokeWidth={2}
              style={{ cursor: store.curveEditMode ? 'ns-resize' : 'default' }}
              onPointerDown={(event) => {
                if (!store.curveEditMode) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                dragging.current = { kind: 't', index };
              }}
            />
          </g>
        ))}
        <line
          x1={xOf(Math.max(0, Math.min(end, store.playheadTick)), end)}
          x2={xOf(Math.max(0, Math.min(end, store.playheadTick)), end)}
          y1={PAD_T}
          y2={HEIGHT - PAD_B}
          stroke="var(--accent)"
          strokeWidth={2}
          opacity={store.playing ? 1 : 0.55}
        />
      </svg>
      </div>
      <div className="dim" data-tip="金色为明暗 V、红色为张力 T；实线为实际值、虚线为目标值；可横向滚动查看更长乐句">
        实线 = 实际曲线；虚线 = 目标曲线；{store.curveEditMode ? '拖动空心节点可修改目标曲线（吸附 1/4 拍，限制 0–100）' : '切换「编辑目标」后可拖动节点，或在上方应用 12 个色彩走向预设'}
      </div>
    </section>
  );
}
