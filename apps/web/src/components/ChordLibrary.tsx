import { useMemo, useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import {
  createChord,
  formatChordSymbol,
  pcOf,
  pitchToNoteName,
  prefersFlats,
  qualitiesForTier,
  qualityById,
  spellChordTones,
  type Tier,
} from '@chordspec/core/theory';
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
const INVERSION_NAMES = ['原位', '第一转位', '第二转位', '第三转位'];
const INVERSION_HINTS = ['根音低音', '三音低音', '五音低音', '七音低音'];

export function ChordLibrary() {
  const store = useProjectStore();
  const project = store.project;
  const [root, setRoot] = useState('C');
  const [quality, setQuality] = useState('maj7');
  const [inversion, setInversion] = useState<number | 'auto'>('auto');
  const qualities = useMemo(() => qualitiesForTier(project.tier as Tier), [project.tier]);
  const activeQuality = qualities.some((item) => item.id === quality) ? quality : qualities[0]?.id ?? 'maj';
  const chord = useMemo(() => createChord(root, activeQuality), [root, activeQuality]);
  const qualityDef = qualityById(activeQuality);
  const orderedTones = useMemo(() => [...qualityDef.tones].sort((a, b) => a.semitones - b.semitones), [qualityDef]);
  const maxInversion = Math.min(3, Math.max(0, orderedTones.length - 1));
  const effectiveInversion = inversion === 'auto' ? 'auto' : Math.min(inversion, maxInversion);
  const spelled = useMemo(() => spellChordTones(chord.rootPc, chord.rootName, qualityDef), [chord, qualityDef]);

  const inversionOptions = useMemo(
    () =>
      Array.from({ length: maxInversion + 1 }, (_, index) => {
        const tone = orderedTones[index];
        if (!tone) return { value: index, label: INVERSION_NAMES[index] ?? `转位 ${index}` };
        const pc = pcOf(chord.rootPc + tone.semitones);
        const name = spelled.find((item) => item.pc === pc)?.name ?? '';
        const hint = INVERSION_HINTS[index] ?? '';
        return { value: index, label: `${INVERSION_NAMES[index] ?? `转位 ${index}`} · ${hint}${name ? ` ${name}` : ''}` };
      }),
    [maxInversion, orderedTones, spelled, chord.rootPc],
  );

  const previewVoicing = useMemo(
    () => voicingCandidates(chord, { inversion: effectiveInversion })[0] ?? [60, 64, 67],
    [chord, effectiveInversion],
  );
  const displayChord = useMemo(() => {
    if (effectiveInversion === 'auto' || effectiveInversion === 0) return chord;
    const tone = orderedTones[effectiveInversion];
    if (!tone) return chord;
    const bassPc = pcOf(chord.rootPc + tone.semitones);
    const bassName = spelled.find((item) => item.pc === bassPc)?.name ?? chord.rootName;
    return { ...chord, bassPc, bassName };
  }, [chord, effectiveInversion, orderedTones, spelled]);

  const bar = barTicks(project.timeSignature);
  const slotBar = Math.floor(store.activeSlotStart / bar) + 1;
  const inversionLabel = effectiveInversion === 'auto' ? '自动排列' : INVERSION_NAMES[effectiveInversion] ?? `转位 ${effectiveInversion}`;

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
          <select
            aria-label="和弦品质"
            value={activeQuality}
            onChange={(event) => {
              setQuality(event.target.value);
            }}
          >
            {qualities.map((item) => (
              <option key={item.id} value={item.id}>
                {item.suffix || '大三和弦'} · {FAMILY_LABELS[item.family] ?? item.family}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        转位
        <select
          aria-label="和弦转位"
          data-testid="chord-inversion-select"
          value={String(effectiveInversion)}
          onChange={(event) => setInversion(event.target.value === 'auto' ? 'auto' : Number(event.target.value))}
        >
          <option value="auto">自动（由声部进行决定）</option>
          {inversionOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
      <div className="candidate selected">
        <div className="candidate-head">
          <span className="chord-name" data-testid="library-chord-preview">{formatChordSymbol(displayChord)}</span>
          <span className="row tight">
            <span className="chip">{chord.quality}</span>
            <span className="chip accent">{inversionLabel}</span>
          </span>
        </div>
        <span className="dim">
          排列预览：{previewVoicing.map((pitch) => pitchToNoteName(pitch, prefersFlats(project.key))).join(' · ')}（最低音为低音）
        </span>
        <div className="row">
          <button
            className="primary"
            onClick={() => store.addChordToActiveSlot(createChord(root, activeQuality), effectiveInversion)}
          >
            写入第 {slotBar} 小节
          </button>
          <button onClick={() => store.previewChord(previewVoicing)}>试听候选排列</button>
        </div>
      </div>
      <div className="dim">
        三档范围：基础 8 种、扩展 22 种、高阶 70 种品质；转位会将对应和弦音放在低音（如 C/E、C/G），自动模式由声部进行决定。
      </div>
    </section>
  );
}
