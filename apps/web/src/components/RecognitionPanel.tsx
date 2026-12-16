import { useMemo } from 'react';
import { useProjectStore } from '../store/projectStore';
import { formatChordSymbol, pitchToNoteName, withPrettyAccidentals } from '@chordspec/core/theory';

const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);
// 两八度 C3–B4（14 白键 + 10 黑键），适配 312px 侧栏宽度并保留常用识别音区
const LOW = 48;
const HIGH = 71;

interface KeyLayout {
  pitch: number;
  whiteIndex: number;
  isWhite: boolean;
}

function buildKeys(): { keys: KeyLayout[]; whiteCount: number } {
  const keys: KeyLayout[] = [];
  let whiteIndex = 0;
  for (let pitch = LOW; pitch <= HIGH; pitch += 1) {
    const isWhite = WHITE_PCS.has(pitch % 12);
    keys.push({ pitch, whiteIndex: isWhite ? whiteIndex++ : whiteIndex, isWhite });
  }
  return { keys, whiteCount: whiteIndex };
}

function noteLabel(pitch: number): string {
  return withPrettyAccidentals(pitchToNoteName(pitch));
}

export function RecognitionPanel() {
  const store = useProjectStore();
  const { keys, whiteCount } = useMemo(() => buildKeys(), []);
  const result = store.recognition;
  const selectedSet = useMemo(() => new Set(store.selectedPitches), [store.selectedPitches]);
  const whiteWidth = 100 / whiteCount;
  const blackWidth = whiteWidth * 0.62;

  return (
    <section className="panel">
      <h2>
        <span>选音识别</span>
        <span className="hint">{store.selectedPitches.length} 个音级</span>
      </h2>
      <div className="keyboard" role="group" aria-label="屏幕钢琴键盘">
        {keys
          .filter((key) => key.isWhite)
          .map((key) => (
            <button
              key={key.pitch}
              type="button"
              aria-label={noteLabel(key.pitch)}
              className={`key-white${selectedSet.has(key.pitch) ? ' active' : ''}`}
              style={{ left: `${key.whiteIndex * whiteWidth}%`, width: `${whiteWidth}%` }}
              onClick={() => {
                store.togglePitch(key.pitch);
                store.previewSingle(key.pitch);
              }}
            >
              {key.pitch % 12 === 0 ? noteLabel(key.pitch) : ''}
            </button>
          ))}
        {keys
          .filter((key) => !key.isWhite)
          .map((key) => (
            <button
              key={key.pitch}
              type="button"
              aria-label={noteLabel(key.pitch)}
              className={`key-black${selectedSet.has(key.pitch) ? ' active' : ''}`}
              style={{ left: `${key.whiteIndex * whiteWidth - blackWidth / 2}%`, width: `${blackWidth}%` }}
              onClick={() => {
                store.togglePitch(key.pitch);
                store.previewSingle(key.pitch);
              }}
            />
          ))}
      </div>
      <div className="row tight">
        {store.selectedPitches.length === 0 ? (
          <span className="dim">在键盘上点选 3 个以上音，实时识别 Top 3</span>
        ) : (
          store.selectedPitches.map((pitch) => (
            <span key={pitch} className="chip accent mono">{noteLabel(pitch)}</span>
          ))
        )}
        {store.selectedPitches.length > 0 && (
          <button className="ghost small" onClick={store.clearPitches}>清空</button>
        )}
      </div>
      {result && (
        <>
          <div className={`candidate${result.status === 'named' ? ' selected' : ''}`} data-testid="recognition-result">
            <div className="small mono" style={{ color: result.status === 'named' ? 'var(--text-1)' : 'var(--warning)' }}>
              {result.message}
            </div>
            {result.hint && <div className="dim">{result.hint}</div>}
            {result.conflictNotes.length > 0 && (
              <div className="dim">冲突音：{result.conflictNotes.map(withPrettyAccidentals).join(' / ')}</div>
            )}
          </div>
          {result.candidates.map((candidate, index) => (
            <div key={`${candidate.chord.rootPc}-${candidate.chord.quality}-${index}`} className="candidate">
              <div className="candidate-head">
                <div>
                  <span className="chord-name">{formatChordSymbol(candidate.chord)}</span>
                  <span className="chip" style={{ marginLeft: 6 }}>{candidate.roman}</span>
                  {candidate.preview && <span className="chip warn" style={{ marginLeft: 4 }}>预览</span>}
                </div>
                <span className="dim mono">{Math.round(candidate.confidence * 100)}%</span>
              </div>
              <div className="dim">
                覆盖 {Math.round(candidate.coverage * 100)}% · 额外音 {candidate.extras}
                {candidate.missingNotes.length > 0 ? ` · 缺 ${candidate.missingNotes.join(' ')}` : ''}
              </div>
              <ul className="reasons">
                {candidate.reasons.slice(0, 3).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <div className="row">
                <button
                  className={index === 0 ? 'primary small' : 'small'}
                  onClick={() => store.adoptCandidate(candidate)}
                >
                  采用到当前槽位
                </button>
                <button className="small ghost" onClick={() => store.previewChord([48 + candidate.chord.rootPc, 52 + candidate.chord.rootPc, 55 + candidate.chord.rootPc])}>
                  试听
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
