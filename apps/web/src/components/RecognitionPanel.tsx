import { useEffect, useMemo, useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import { chordPcs, formatChordSymbol, pitchToNoteName, qualityById, withPrettyAccidentals, type ChordSymbol } from '@chordspec/core/theory';
import { inspectChordOption } from '../store/inspect';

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

/** 用实际和弦音构造试听排列（根音落在 C3–B3，延伸音向上排列），避免预览只播三和弦。 */
function candidatePreviewPitches(chord: ChordSymbol): number[] {
  const base = 48 + chord.rootPc;
  const pitches = new Set<number>([base]);
  for (const tone of qualityById(chord.quality).tones) pitches.add(base + tone.semitones);
  if (chord.bassPc !== undefined && chord.bassPc !== null && chord.bassPc !== chord.rootPc) pitches.add(48 + chord.bassPc);
  return [...pitches].sort((a, b) => a - b);
}

export function RecognitionPanel() {
  const store = useProjectStore();
  const { keys, whiteCount } = useMemo(() => buildKeys(), []);
  const result = store.recognition;
  const selectedSet = useMemo(() => new Set(store.selectedPitches), [store.selectedPitches]);
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const resultKey = result
    ? `${result.status}:${store.selectedPitches.join(',')}:${result.candidates.map((candidate) => formatChordSymbol(candidate.chord)).join('|')}`
    : '';
  useEffect(() => {
    setPickedIndex(null);
  }, [resultKey]);
  const pickedCandidate = pickedIndex !== null ? result?.candidates[pickedIndex] ?? null : null;
  const chordTonePcs = useMemo(() => {
    const pcs = new Set<number>(pickedCandidate ? chordPcs(pickedCandidate.chord) : []);
    if (pickedCandidate?.chord.bassPc !== undefined && pickedCandidate?.chord.bassPc !== null) pcs.add(pickedCandidate.chord.bassPc);
    return pcs;
  }, [pickedCandidate]);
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
          .map((key) => {
            const isChordTone = chordTonePcs.has(key.pitch % 12);
            return (
              <button
                key={key.pitch}
                type="button"
                aria-label={`${noteLabel(key.pitch)}${isChordTone ? '（所选和弦音）' : ''}`}
                data-tip={`${noteLabel(key.pitch)} · 点击${selectedSet.has(key.pitch) ? '取消选择' : '选择'}`}
                className={`key-white${selectedSet.has(key.pitch) ? ' active' : ''}${isChordTone ? ' chord-tone' : ''}`}
                style={{ left: `${key.whiteIndex * whiteWidth}%`, width: `${whiteWidth}%` }}
                onClick={() => {
                  store.togglePitch(key.pitch);
                  store.previewSingle(key.pitch);
                }}
              >
                {isChordTone && <span className="key-dot" data-testid={`key-dot-${key.pitch}`} />}
                {key.pitch % 12 === 0 ? noteLabel(key.pitch) : ''}
              </button>
            );
          })}
        {keys
          .filter((key) => !key.isWhite)
          .map((key) => {
            const isChordTone = chordTonePcs.has(key.pitch % 12);
            return (
              <button
                key={key.pitch}
                type="button"
                aria-label={`${noteLabel(key.pitch)}${isChordTone ? '（所选和弦音）' : ''}`}
                data-tip={`${noteLabel(key.pitch)} · 点击${selectedSet.has(key.pitch) ? '取消选择' : '选择'}`}
                className={`key-black${selectedSet.has(key.pitch) ? ' active' : ''}${isChordTone ? ' chord-tone' : ''}`}
                style={{ left: `${key.whiteIndex * whiteWidth - blackWidth / 2}%`, width: `${blackWidth}%` }}
                onClick={() => {
                  store.togglePitch(key.pitch);
                  store.previewSingle(key.pitch);
                }}
              >
                {isChordTone && <span className="key-dot" data-testid={`key-dot-${key.pitch}`} />}
              </button>
            );
          })}
      </div>
      {pickedCandidate && (
        <div className="key-legend" data-testid="chord-tone-legend">
          <span className="key-dot-sample" />
          键盘高亮点 = <b>{formatChordSymbol(pickedCandidate.chord)}</b> 的和弦音（点击其他候选可切换）
        </div>
      )}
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
          {result.candidates.map((candidate, index) => {
            const isPicked = pickedIndex === index;
            return (
              <div
                key={`${candidate.chord.rootPc}-${candidate.chord.quality}-${index}`}
                className={`candidate pickable${isPicked ? ' picked selected' : ''}`}
                data-testid={`recognition-candidate-${index}`}
                data-tip="点击选中该候选：键盘高亮点标出和弦音，并在右侧检视器分析、与当前小节和弦对比"
                onClick={() => {
                  setPickedIndex(index);
                  inspectChordOption(candidate.chord, `识别候选 ${index + 1}`, 'recognition');
                }}
              >
                <div className="candidate-head">
                  <div>
                    <span className="chord-name">{formatChordSymbol(candidate.chord)}</span>
                    <span className="chip" style={{ marginLeft: 6 }}>{candidate.roman}</span>
                    {candidate.preview && <span className="chip warn" style={{ marginLeft: 4 }}>预览</span>}
                    {isPicked && <span className="chip accent" style={{ marginLeft: 4 }}>已选 · 键盘标记</span>}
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
                    onClick={(event) => {
                      event.stopPropagation();
                      setPickedIndex(index);
                      store.adoptCandidate(candidate);
                    }}
                    data-tip="将和弦与转位写入当前槽位并自动排列"
                  >
                    采用到当前槽位
                  </button>
                  <button
                    className="small ghost"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPickedIndex(index);
                      store.previewChord(candidatePreviewPitches(candidate.chord));
                    }}
                    data-tip="选中并在键盘上标出和弦音，同时试听该和弦的实际构成音"
                  >
                    试听
                  </button>
                </div>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
