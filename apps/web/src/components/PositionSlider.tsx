import { useProjectStore } from '../store/projectStore';
import { barTicks } from '@chordspec/core/project';
import { MELODY_GRID, auditionPosition, hasAuditionSelection, projectScopeTicks, trackEndTick } from '../store/model';

/** 底部定位滑块：拖动即同步移动时间轴与旋律卷帘的共享播放位置（不依赖定位尺）。 */
export function PositionSlider() {
  const store = useProjectStore();
  const project = store.project;
  const bar = barTicks(project.timeSignature);
  const max = Math.max(1, projectScopeTicks(project), trackEndTick(project));
  const value = Math.max(0, Math.min(max, store.auditionStartTick));
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const hasSelection = hasAuditionSelection(store.auditionStartTick, store.auditionEndTick);
  const totalBars = Math.max(1, Math.ceil(max / bar));
  return (
    <div className="position-slider" data-testid="position-slider" role="group" aria-label="定位滑块">
      <span className="position-slider-value mono" data-testid="position-slider-label">{auditionPosition(value, bar)}</span>
      <input
        className="position-range"
        type="range"
        min={0}
        max={max}
        step={MELODY_GRID}
        value={value}
        aria-label="定位滑块"
        data-tip="拖动定位：时间轴与旋律卷帘的播放位置同步移动（按 1/8 拍对齐）；播放中拖动会先停止"
        style={{ background: `linear-gradient(90deg, var(--accent) ${pct}%, var(--bg-input) ${pct}%)` }}
        onChange={(event) => store.seekTo(Number(event.target.value))}
      />
      <span className="position-slider-total mono">{totalBars} 小节</span>
      {hasSelection && (
        <button
          type="button"
          className="audition-clear live"
          data-testid="clear-audition-selection-slider"
          data-tip="清除当前区间/起点选择，恢复整句播放"
          onClick={store.clearAuditionSelection}
        >
          取消区间
        </button>
      )}
    </div>
  );
}
