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
  type ChordSymbol,
  type QualityDef,
  type QualityFamily,
  type Tier,
} from '@chordspec/core/theory';
import { voicingCandidates } from '@chordspec/core/voicing';
import { rankRootQualities, type RootQualityOption } from '@chordspec/core/recommend';
import { barTicks } from '@chordspec/core/project';
import { ROOT_NAMES, resolveQuickAddTick } from '../store/model';
import { inspectChordOption } from '../store/inspect';
import { Icon } from './Icon';

const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);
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
const FAMILY_ORDER: QualityFamily[] = ['triad', 'suspended', 'added', 'sixth', 'seventh', 'extended', 'altered', 'omit'];
const INVERSION_NAMES = ['原位', '第一转位', '第二转位', '第三转位'];
const INVERSION_HINTS = ['根音低音', '三音低音', '五音低音', '七音低音'];

function prettyNote(name: string): string {
  return name.replace('b', '♭').replace('#', '♯');
}

function buildOctaveKeys(): { pitch: number; pc: number; whiteIndex: number; isWhite: boolean }[] {
  const keys: { pitch: number; pc: number; whiteIndex: number; isWhite: boolean }[] = [];
  let whiteIndex = 0;
  for (let pitch = 60; pitch <= 71; pitch += 1) {
    const pc = pitch % 12;
    const isWhite = WHITE_PCS.has(pc);
    keys.push({ pitch, pc, whiteIndex: isWhite ? whiteIndex++ : whiteIndex, isWhite });
  }
  return keys;
}

const OCTAVE_KEYS = buildOctaveKeys();
const ROOT_WHITE_COUNT = 7;

interface RootPianoProps {
  rootPc: number;
  chordTonePcs: Set<number>;
  onPick: (pc: number) => void;
}

/** 可视化根音筛选：点击琴键选择根音；高亮点标出当前所选和弦的和弦音。 */
function RootPiano({ rootPc, chordTonePcs, onPick }: RootPianoProps) {
  const whiteWidth = 100 / ROOT_WHITE_COUNT;
  const blackWidth = whiteWidth * 0.62;
  const renderKey = (key: (typeof OCTAVE_KEYS)[number]) => {
    const active = key.pc === rootPc;
    const dot = chordTonePcs.has(key.pc);
    const className = `${key.isWhite ? 'key-white' : 'key-black'}${active ? ' active' : ''}${dot ? ' chord-tone' : ''}`;
    const style = key.isWhite
      ? { left: `${key.whiteIndex * whiteWidth}%`, width: `${whiteWidth}%` }
      : { left: `${key.whiteIndex * whiteWidth - blackWidth / 2}%`, width: `${blackWidth}%` };
    return (
      <button
        key={key.pitch}
        type="button"
        aria-label={`根音 ${prettyNote(ROOT_NAMES[key.pc] ?? 'C')}`}
        data-tip={`点击选择根音 ${prettyNote(ROOT_NAMES[key.pc] ?? 'C')}；高亮点为当前和弦音`}
        className={className}
        style={style}
        onClick={() => onPick(key.pc)}
      >
        {dot && <span className="key-dot" />}
        {key.isWhite ? prettyNote(ROOT_NAMES[key.pc] ?? 'C') : ''}
      </button>
    );
  };
  return (
    <div className="keyboard root-keyboard" role="group" aria-label="根音筛选钢琴键盘">
      {OCTAVE_KEYS.filter((key) => key.isWhite).map(renderKey)}
      {OCTAVE_KEYS.filter((key) => !key.isWhite).map(renderKey)}
    </div>
  );
}

interface ReferenceProps {
  options: RootQualityOption[];
  activeQuality: string;
  onPick: (qualityId: string) => void;
  onPreview: (chord: ChordSymbol) => void;
  onQuickAdd: (qualityId: string) => void;
  onInspect: (chord: ChordSymbol, label: string) => void;
}

function ReferenceList({ options, activeQuality, onPick, onPreview, onQuickAdd, onInspect }: ReferenceProps) {
  return (
    <div className="ref-list" data-testid="root-quality-reference">
      {options.map((option, index) => (
        <div key={option.qualityId} className={`ref-card${activeQuality === option.qualityId ? ' active' : ''}`}>
          <button
            type="button"
            className="ref-main"
            data-tip={`参考 ${index + 1}：单击选择并在检视器分析 ${formatChordSymbol(option.chord)}；双击添加到首个空小节或选中小节；参考分 ${option.score}`}
            onClick={() => {
              onPick(option.qualityId);
              onInspect(option.chord, `参考 ${index + 1}`);
            }}
            onDoubleClick={() => onQuickAdd(option.qualityId)}
          >
            <span className="ref-head">
              <span className="chord-name" style={{ fontSize: 14 }}>{formatChordSymbol(option.chord)}</span>
              <span className="chip accent">{index === 0 ? '首选' : `参考 ${index + 1}`}</span>
              <span className="dim mono">{option.score} 分</span>
            </span>
            <span className="ref-reasons">{option.reasons.slice(0, 2).join(' · ')}</span>
          </button>
          <button
            type="button"
            className="icon-btn tiny"
            data-tip="试听该参考和弦的候选排列"
            onClick={() => onPreview(option.chord)}
          >
            <Icon name="play" size={11} />
          </button>
        </div>
      ))}
    </div>
  );
}

interface QualityGridProps {
  options: { quality: QualityDef; chord: ChordSymbol }[];
  activeQuality: string;
  onPick: (qualityId: string) => void;
  onQuickAdd: (qualityId: string) => void;
  onPreview: (chord: ChordSymbol) => void;
  onInspect: (chord: ChordSymbol, label: string) => void;
}

function QualityGrid({ options, activeQuality, onPick, onQuickAdd, onPreview, onInspect }: QualityGridProps) {
  return (
    <div className="quality-grid" data-testid="root-quality-list">
      {options.map(({ quality, chord }) => (
        <div key={quality.id} className={`quality-cell${activeQuality === quality.id ? ' active' : ''}`}>
          <button
            type="button"
            className={`quality-item${activeQuality === quality.id ? ' active' : ''}`}
            data-tip={`${formatChordSymbol(chord)} · ${FAMILY_LABELS[quality.family] ?? quality.family}${quality.tier === 'advanced' ? ' · 高阶色彩' : ''}；单击在检视器分析，双击快速添加`}
            onClick={() => {
              onPick(quality.id);
              onInspect(chord, `${FAMILY_LABELS[quality.family] ?? quality.family} · ${formatChordSymbol(chord)}`);
            }}
            onDoubleClick={() => onQuickAdd(quality.id)}
          >
            <span className="chord-name" style={{ fontSize: 14 }}>{formatChordSymbol(chord)}</span>
            <span className="dim">{FAMILY_LABELS[quality.family] ?? quality.family}</span>
          </button>
          <button
            type="button"
            className="quality-audition"
            aria-label={`试听 ${formatChordSymbol(chord)}`}
            data-testid={`quality-preview-${quality.id}`}
            data-tip="试听该和弦的候选排列；双击左侧卡片可快速添加到空小节"
            onClick={(event) => {
              event.stopPropagation();
              onPreview(chord);
            }}
          >
            <Icon name="play" size={10} />
          </button>
        </div>
      ))}
    </div>
  );
}

function slotContext(blocks: { startTick: number; durationTicks: number; chord: ChordSymbol }[], activeStart: number) {
  const sorted = [...blocks].sort((a, b) => a.startTick - b.startTick);
  const current = sorted.find((block) => activeStart >= block.startTick && activeStart < block.startTick + block.durationTicks)
    ?? sorted.find((block) => block.startTick === activeStart)
    ?? null;
  const prev = [...sorted].reverse().find((block) => block.startTick < (current?.startTick ?? activeStart)) ?? null;
  const next = sorted.find((block) => block.startTick > (current?.startTick ?? activeStart - 1)) ?? null;
  return { prevChord: prev?.chord ?? null, nextChord: next?.chord ?? null };
}

export function ChordLibrary() {
  const store = useProjectStore();
  const project = store.project;
  const root = store.libraryRoot;
  const quality = store.libraryQuality;
  const setQuality = store.setLibraryQuality;
  const [inversion, setInversion] = useState<number | 'auto'>('auto');
  const [family, setFamily] = useState<QualityFamily | 'all'>('all');
  const qualities = useMemo(() => qualitiesForTier(project.tier as Tier), [project.tier]);
  const qualityIds = useMemo(() => new Set(qualities.map((item) => item.id)), [qualities]);
  const bar = barTicks(project.timeSignature);
  const activeStart = store.activeSlotStart;
  const { prevChord, nextChord } = useMemo(() => slotContext(project.blocks, activeStart), [project.blocks, activeStart]);
  const ranked = useMemo(
    () => rankRootQualities({ rootName: root, key: project.key, tier: project.tier, prevChord, nextChord, limit: 3 }),
    [root, project.key, project.tier, prevChord, nextChord],
  );
  const activeQuality = qualityIds.has(quality) ? quality : ranked[0]?.qualityId ?? qualities[0]?.id ?? 'maj';
  const chord = useMemo(() => createChord(root, activeQuality), [root, activeQuality]);
  const qualityDef = qualityById(activeQuality);
  const orderedTones = useMemo(() => [...qualityDef.tones].sort((a, b) => a.semitones - b.semitones), [qualityDef]);
  const maxInversion = Math.min(3, Math.max(0, orderedTones.length - 1));
  const effectiveInversion = inversion === 'auto' ? 'auto' : Math.min(inversion, maxInversion);
  const spelled = useMemo(() => spellChordTones(chord.rootPc, chord.rootName, qualityDef), [chord, qualityDef]);
  const chordTonePcs = useMemo(() => new Set([chord.rootPc, ...spelled.map((item) => item.pc)]), [chord.rootPc, spelled]);
  const visibleFamilies = useMemo(() => FAMILY_ORDER.filter((item) => qualities.some((q) => q.family === item)), [qualities]);
  const effectiveFamily = family === 'all' || visibleFamilies.includes(family) ? family : 'all';
  const visibleQualities = useMemo(
    () => (effectiveFamily === 'all' ? qualities : qualities.filter((item) => item.family === effectiveFamily)),
    [qualities, effectiveFamily],
  );
  const options = useMemo(
    () => visibleQualities.map((item) => ({ quality: item, chord: createChord(root, item.id) })),
    [visibleQualities, root],
  );

  const inversionOptions = useMemo(
    () =>
      Array.from({ length: maxInversion + 1 }, (_, index) => {
        const tone = orderedTones[index];
        if (!tone) return { value: index, label: INVERSION_NAMES[index] ?? `转位 ${index}` };
        const pc = pcOf(chord.rootPc + tone.semitones);
        const name = spelled.find((item) => item.pc === pc)?.name ?? '';
        return { value: index, label: `${INVERSION_NAMES[index] ?? `转位 ${index}`} · ${INVERSION_HINTS[index] ?? ''}${name ? ` ${name}` : ''}` };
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

  const slotBar = Math.floor(store.activeSlotStart / bar) + 1;
  const quickTargetBar = Math.floor((store.slotPinned ? store.activeSlotStart : resolveQuickAddTick(project, false, store.activeSlotStart)) / bar) + 1;
  const inversionLabel = effectiveInversion === 'auto' ? '自动排列' : INVERSION_NAMES[effectiveInversion] ?? `转位 ${effectiveInversion}`;
  const pickRootPc = (pc: number) => store.setLibraryRoot(ROOT_NAMES[pc] ?? 'C');
  const previewChordVoicing = (target: ChordSymbol) => {
    const pitches = voicingCandidates(target)[0] ?? [60, 64, 67];
    store.previewChord(pitches);
  };
  const quickAdd = (qualityId: string) => {
    const tones = qualityById(qualityId).tones.length;
    const inv = effectiveInversion === 'auto' ? 'auto' : Math.min(effectiveInversion, Math.max(0, tones - 1));
    store.addChordToQuickSlot(createChord(root, qualityId), inv);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>
          <span>和弦库</span>
          <span className="hint" data-tip="蓝色高亮为当前写入槽位；未选中小节时双击目标为首个空小节">
            {store.slotPinned ? `已选小节：第 ${slotBar} 小节` : `双击目标：第 ${quickTargetBar} 小节（首个空小节）`}
          </span>
        </h2>
        <div className="grid-2">
          <label className="field">
            根音
            <select aria-label="和弦根音" data-tip="选择根音，下方会列出该根音的全部可用和弦品质并给出 Top 3 参考" value={root} onChange={(event) => store.setLibraryRoot(event.target.value)}>
              {ROOT_NAMES.map((item) => (
                <option key={item} value={item}>{prettyNote(item)}</option>
              ))}
            </select>
          </label>
          <label className="field">
            档位品质（{project.tier === 'basic' ? '基础' : project.tier === 'extended' ? '扩展' : '高阶'}）
            <select aria-label="和弦品质" data-tip="按当前档位筛选品质；下方列表与 Top 3 参考同步更新" value={activeQuality} onChange={(event) => setQuality(event.target.value)}>
              {qualities.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.suffix || '大三和弦'} · {FAMILY_LABELS[item.family] ?? item.family}
                </option>
              ))}
            </select>
          </label>
        </div>
        <RootPiano rootPc={chord.rootPc} chordTonePcs={chordTonePcs} onPick={pickRootPc} />
      </div>
      <div className="section-title">Top 3 参考（{prettyNote(root)} 根音 · 调性/上下文排序）</div>
      <ReferenceList
        options={ranked}
        activeQuality={activeQuality}
        onPick={setQuality}
        onPreview={previewChordVoicing}
        onQuickAdd={quickAdd}
        onInspect={(target, label) => inspectChordOption(target, label, 'reference')}
      />
      <div className="section-title">该根音和弦列表（{visibleQualities.length} / {qualities.length}）</div>
      <div className="family-filter" role="group" aria-label="和弦类别筛选">
        <button
          type="button"
          className={`filter-chip${effectiveFamily === 'all' ? ' active' : ''}`}
          data-tip="显示当前档位下该根音的全部和弦"
          onClick={() => setFamily('all')}
        >
          全部 {qualities.length}
        </button>
        {visibleFamilies.map((item) => (
          <button
            key={item}
            type="button"
            className={`filter-chip${effectiveFamily === item ? ' active' : ''}`}
            data-tip={`只看${FAMILY_LABELS[item] ?? item}类别的和弦`}
            onClick={() => setFamily(item)}
          >
            {FAMILY_LABELS[item] ?? item} {qualities.filter((q) => q.family === item).length}
          </button>
        ))}
      </div>
      <QualityGrid
        options={options}
        activeQuality={activeQuality}
        onPick={setQuality}
        onQuickAdd={quickAdd}
        onPreview={previewChordVoicing}
        onInspect={(target, label) => inspectChordOption(target, label, 'library')}
      />
      <label className="field">
        转位
        <select
          aria-label="和弦转位"
          data-testid="chord-inversion-select"
          data-tip="选择转位会把对应和弦音放在低音；自动由声部进行决定"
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
            data-tip={`将 ${formatChordSymbol(displayChord)} 写入第 ${slotBar} 小节槽位并自动排列`}
            onClick={() => store.addChordToActiveSlot(createChord(root, activeQuality), effectiveInversion)}
          >
            写入第 {slotBar} 小节
          </button>
          <button data-tip="按所选转位与声部排列试听该和弦" onClick={() => store.previewChord(previewVoicing)}>
            试听候选排列
          </button>
        </div>
      </div>
      <div className="dim" data-tip="单击和弦选项可预览并修改转位；双击参考卡或列表项可直接添加到首个空小节（或时间轴上选中的小节）">
        钢琴键盘可点选根音；高亮点为当前所选和弦音。Top 3 为参考排序，可自由选择列表中的任意和弦；双击参考卡或品质项可快速添加到首个空小节或选中小节。
      </div>
    </section>
  );
}
