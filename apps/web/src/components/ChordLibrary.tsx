import { useMemo, useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import { createChord, formatChordSymbol, qualitiesForTier, type Tier } from '@chordspec/core/theory';
import { voicingCandidates } from '@chordspec/core/voicing';
import { barTicks } from '@chordspec/core/project';

const ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const FAMILY_LABELS: Record<string, string> = {
  triad: '三和弦',
  suspended: '挂留',
  added: '加音',
  sixth: '六和弦',
  seventh: '七和弦',
  extended: '扩展',
  altered: '变化/属',
  omit: '省略',
};

export function ChordLibrary() {
  const store = useProjectStore();
  const project = store.project;
  const [root, setRoot] = useState('C');
  const [quality, setQuality] = useState('maj7');
  const qualities = useMemo(() => qualitiesForTier(project.tier as Tier), [project.tier]);
  const activeQuality = qualities.some((item) => item.id === quality) ? quality : qualities[0]?.id ?? 'maj';
  const chord = useMemo(() => createChord(root, activeQuality), [root, activeQuality]);
  const bar = barTicks(project.timeSignature);
  const slotBar = Math.floor(store.activeSlotStart / bar) + 1;

  return (
    <section className="panel">
      <h2>
        <span>和弦库</span>
        <span className="hint">当前槽位：第 {slotBar} 小节</span>
      </h2>
      <div className="grid-2">
        <label className="field">
          根音
          <select aria-label="和弦根音" value={root} onChange={(event) => setRoot(event.target.value)}>
            {ROOTS.map((item) => (
              <option key={item} value={item}>{item.replace('b', '♭').replace('#', '♯')}</option>
            ))}
          </select>
        </label>
        <label className="field">
          品质（{project.tier === 'basic' ? '基础' : project.tier === 'extended' ? '扩展' : '高阶'}）
          <select aria-label="和弦品质" value={activeQuality} onChange={(event) => setQuality(event.target.value)}>
            {qualities.map((item) => (
              <option key={item.id} value={item.id}>
                {item.suffix || '大三和弦'} · {FAMILY_LABELS[item.family] ?? item.family}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="candidate selected">
        <div className="candidate-head">
          <span className="chord-name">{formatChordSymbol(chord)}</span>
          <span className="chip">{chord.quality}</span>
        </div>
        <span className="dim">点击「试听候选排列」，或直接写入当前槽位（自动排列声部）</span>
        <div className="row">
          <button
            className="primary"
            onClick={() => store.addChordToActiveSlot(createChord(root, activeQuality))}
          >
            写入第 {slotBar} 小节
          </button>
          <button onClick={() => store.previewChord(voicingCandidates(chord)[0] ?? [60, 64, 67])}>试听候选排列</button>
        </div>
      </div>
      <div className="dim">
        三档范围：基础 8 种、扩展 22 种、高阶 70 种品质；切换档位只改变候选池。
      </div>
    </section>
  );
}
