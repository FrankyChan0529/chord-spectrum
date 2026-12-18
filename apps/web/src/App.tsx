import { useEffect } from 'react';
import { useProjectStore } from './store/projectStore';
import { useUiStore } from './store/uiStore';
import { TopBar } from './components/TopBar';
import { RecognitionPanel } from './components/RecognitionPanel';
import { ChordLibrary } from './components/ChordLibrary';
import { MixPanel } from './components/MixPanel';
import { ChordTimeline } from './components/ChordTimeline';
import { CurveEditor } from './components/CurveEditor';
import { MelodyRoll } from './components/MelodyRoll';
import { Inspector } from './components/Inspector';
import { RecommendPanel } from './components/RecommendPanel';
import { ShareExportPanel } from './components/ShareExportPanel';
import { Icon, type IconName } from './components/Icon';
import { TooltipLayer } from './components/TooltipLayer';
import { evaluateMelodyFit } from '@chordspec/core/melody';
import { projectScopeTicks } from './store/model';
import { barTicks } from '@chordspec/core/project';

function describeFit(level: string | undefined, fit: number, coverage: string): string {
  if (!level || coverage === 'none') return '未配和弦';
  return `${level} ${fit}`;
}

export default function App() {
  const project = useProjectStore((state) => state.project);
  const toast = useProjectStore((state) => state.toast);
  const playing = useProjectStore((state) => state.playing);
  const playScope = useProjectStore((state) => state.playScope);
  const recommendations = useProjectStore((state) => state.recommendations);
  const plans = useProjectStore((state) => state.plans);

  const ui = useUiStore();

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => useProjectStore.getState().syncPlayhead(), 60);
    return () => clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || target?.isContentEditable) return;
      if (event.code === 'Space') {
        event.preventDefault();
        const state = useProjectStore.getState();
        if (state.playing) state.stop();
        else state.play();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        const state = useProjectStore.getState();
        if (event.shiftKey) state.redo();
        else state.undo();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        useProjectStore.getState().redo();
      }
      if (event.key === 'Escape') useProjectStore.getState().stop();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const fit = project.melody.enabled && project.melody.notes.length > 0
    ? evaluateMelodyFit(project, { startTick: 0, endTick: projectScopeTicks(project) })
    : null;
  const recCount = recommendations.length + plans.length;
  const bar = barTicks(project.timeSignature);
  const scope = storeScopeLabel(playScope);

  const plugins: { id: 'recognize' | 'library' | 'mix'; label: string; icon: IconName; hint: string }[] = [
    { id: 'recognize', label: '识别', icon: 'piano', hint: '选音识别' },
    { id: 'library', label: '和弦库', icon: 'library', hint: '和弦库' },
    { id: 'mix', label: '音色', icon: 'sliders', hint: '音色与音量' },
  ];
  const dockTabs: { id: 'curve' | 'melody' | 'recommend'; label: string; icon: IconName; badge?: string }[] = [
    { id: 'curve', label: '情绪曲线', icon: 'curve' },
    { id: 'melody', label: '旋律与贴合', icon: 'melody', badge: fit ? describeFit(fit.level, fit.fit, fit.coverage) : undefined },
    { id: 'recommend', label: '推荐与重配', icon: 'spark', badge: recCount > 0 ? String(recCount) : undefined },
  ];

  return (
    <div className="app host-shell">
      <TopBar />
      <div className={`host-body${ui.leftCollapsed ? ' is-left-collapsed' : ''}${ui.rightCollapsed ? ' is-right-collapsed' : ''}`}>
        <nav className="plugin-rail" aria-label="插件栏">
          <div className="rail-group">
            {plugins.map((plugin) => (
              <button
                key={plugin.id}
                type="button"
                className={`rail-btn${ui.leftPlugin === plugin.id && !ui.leftCollapsed ? ' active' : ''}`}
                onClick={() => ui.setLeftPlugin(plugin.id)}
                title={plugin.hint}
                aria-label={plugin.hint}
              >
                <Icon name={plugin.icon} size={18} />
                <span>{plugin.label}</span>
              </button>
            ))}
          </div>
          <div className="rail-group rail-bottom">
            <button
              type="button"
              className="rail-btn"
              onClick={ui.toggleLeft}
              title={ui.leftCollapsed ? '展开插件面板' : '收起插件面板'}
              aria-label="切换插件面板"
            >
              <Icon name={ui.leftCollapsed ? 'chevronRight' : 'chevronLeft'} size={18} />
              <span>{ui.leftCollapsed ? '展开' : '收起'}</span>
            </button>
          </div>
        </nav>

        {!ui.leftCollapsed && (
          <aside className="left-dock" aria-label="插件面板">
            <div className="dock-caption">
              <span>插件 · {ui.leftPlugin === 'recognize' ? '选音识别' : ui.leftPlugin === 'library' ? '和弦库' : '音色与音量'}</span>
              <button className="icon-btn tiny" onClick={ui.toggleLeft} data-tip="收起插件面板">
                <Icon name="chevronLeft" size={14} />
              </button>
            </div>
            <div className="panel-scroll">
              {ui.leftPlugin === 'recognize' && <RecognitionPanel />}
              {ui.leftPlugin === 'library' && <ChordLibrary />}
              {ui.leftPlugin === 'mix' && <MixPanel />}
            </div>
          </aside>
        )}

        <main className="stage">
          <ChordTimeline />
          <section className={`dock${ui.dockCollapsed ? ' collapsed' : ''}`} aria-label="底部停靠面板">
            <div className="dock-tabs" role="tablist">
              {dockTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={ui.dockTab === tab.id}
                  className={`dock-tab${ui.dockTab === tab.id ? ' active' : ''}`}
                  onClick={() => ui.setDockTab(tab.id)}
                >
                  <Icon name={tab.icon} size={15} />
                  <span>{tab.label}</span>
                  {tab.badge && <span className="tab-badge">{tab.badge}</span>}
                </button>
              ))}
              <div className="spacer" />
              <button className="icon-btn tiny" onClick={ui.toggleDock} title={ui.dockCollapsed ? '展开停靠面板' : '收起停靠面板'}>
                <Icon name={ui.dockCollapsed ? 'chevronDown' : 'chevronLeft'} size={14} />
              </button>
            </div>
            {!ui.dockCollapsed && (
              <div className="dock-body panel-scroll">
                {ui.dockTab === 'curve' && <CurveEditor />}
                {ui.dockTab === 'melody' && <MelodyRoll />}
                {ui.dockTab === 'recommend' && <RecommendPanel />}
              </div>
            )}
          </section>
        </main>

        {!ui.rightCollapsed && (
          <aside className={`right-drawer${ui.rightCollapsed ? ' collapsed' : ''}`} aria-label="右侧抽屉">
            <div className="drawer-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={ui.rightTab === 'inspector'}
                className={`drawer-tab${ui.rightTab === 'inspector' ? ' active' : ''}`}
                onClick={() => ui.setRightTab('inspector')}
              >
                <Icon name="sliders" size={14} />
                <span>检视器</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ui.rightTab === 'export'}
                className={`drawer-tab${ui.rightTab === 'export' ? ' active' : ''}`}
                onClick={() => ui.setRightTab('export')}
              >
                <Icon name="share" size={14} />
                <span>导出与分享</span>
              </button>
              <button className="icon-btn tiny" onClick={ui.toggleRight} title="收起右侧抽屉">
                <Icon name="chevronRight" size={14} />
              </button>
            </div>
            <div className="panel-scroll drawer-body">
              {ui.rightTab === 'inspector' ? <Inspector /> : <ShareExportPanel />}
            </div>
          </aside>
        )}
      </div>
      <footer className="statusbar">
        <span className="status-item">
          <span className="status-dot" />
          本地已保存
        </span>
        <span className="status-item">{project.key.tonicName.replace('b', '♭')} {project.key.mode} · {project.tempo} BPM · {project.timeSignature.numerator}/{project.timeSignature.denominator}</span>
        <span className="status-item">{project.blocks.length} 个和弦块 / {project.phraseBars} 小节（{Math.round((project.phraseBars * bar) / 960)} 拍）</span>
        <span className="status-item">旋律 {project.melody.notes.length} 音 · {fit ? describeFit(fit.level, fit.fit, fit.coverage) : '未配和弦'}</span>
        <span className="status-item">{scope ?? '空格：播放/停止'} · Ctrl+Z 撤销 · Esc 停止</span>
        <div className="spacer" />
        <span className="status-item dim">ChordSpectrum v1.2.6 · 本地生成</span>
      </footer>
      {toast && (
        <div className={`toast${toast.kind === 'error' ? ' error' : ''}`} role="status" data-testid="toast">
          {toast.text}
        </div>
      )}
      <TooltipLayer />
    </div>
  );
}

function storeScopeLabel(scope: string | null): string | null {
  if (scope === 'melody') return '正在试听旋律';
  if (scope === 'melody_chords') return '正在试听旋律 + 和弦';
  if (scope === 'full') return '正在播放整句';
  return null;
}
