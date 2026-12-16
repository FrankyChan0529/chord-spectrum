import { useEffect } from 'react';
import { useProjectStore } from './store/projectStore';
import { TopBar } from './components/TopBar';
import { RecognitionPanel } from './components/RecognitionPanel';
import { ChordLibrary } from './components/ChordLibrary';
import { ChordTimeline } from './components/ChordTimeline';
import { CurveEditor } from './components/CurveEditor';
import { MelodyRoll } from './components/MelodyRoll';
import { Inspector } from './components/Inspector';
import { RecommendPanel } from './components/RecommendPanel';
import { ShareExportPanel } from './components/ShareExportPanel';

export default function App() {
  const store = useProjectStore();
  const toast = store.toast;
  const playing = store.playing;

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

  return (
    <div className="app">
      <TopBar />
      <main className="workspace">
        <div className="col">
          <RecognitionPanel />
          <ChordLibrary />
        </div>
        <div className="col">
          <ChordTimeline />
          <CurveEditor />
          <MelodyRoll />
        </div>
        <div className="col">
          <Inspector />
          <RecommendPanel />
          <ShareExportPanel />
        </div>
      </main>
      {toast && (
        <div className={`toast${toast.kind === 'error' ? ' error' : ''}`} role="status" data-testid="toast">
          {toast.text}
        </div>
      )}
    </div>
  );
}
