/**
 * 工作台状态（设计稿 7.4）：项目快照历史（撤销/重做）、识别、推荐、旋律、播放与自动保存。
 */
import { create } from 'zustand';
import {
  barTicks,
  chordBlockAt,
  defaultGeneratorConfig,
  normalizeKeyBars,
  parseProjectJson,
  phraseRangeAt,
  type MelodyGeneratorConfig,
  type Project,
} from '@chordspec/core/project';
import { formatChordSymbol, type ChordSymbol } from '@chordspec/core/theory';
import { recognizeChord, type RecognitionCandidate } from '@chordspec/core/recognition';
import {
  applyPlanChords,
  harmonizeMelody,
  recommendNextChords,
  recommendOpeningChords,
  reharmonizeByCurve,
  type Recommendation,
} from '@chordspec/core/recommend';
import { generateMelody, evaluateMelodyFit } from '@chordspec/core/melody';
import { arrangeProject, fillAccompaniment } from '@chordspec/core/patterns';
import { WebAudioEngine } from '@chordspec/audio';
import type { AppState, ToastMessage } from './types';
import { useUiStore } from './uiStore';
import {
  applyChordAtTick,
  applyChordTemplate as applyChordTemplateModel,
  applyTargetPreset,
  clearGeneratedNotes,
  createBlankProject,
  createStarterProject,
  firstEmptyBar,
  hasAuditionSelection,
  keyFromSelection,
  libraryRootForChord,
  octaveShiftedRange,
  resolveQuickAddTick,
  loadStoredProject,
  inversionFromChord,
  melodySoloPreviewProject,
  patchBlock,
  patchTrackMix,
  persistProject,
  projectScopeTicks,
  recommendSlotFor,
  removeBlock,
  toggleMelodyCell as toggleCellModel,
  paintMelodyCells as paintMelodyCellsModel,
  resizeMelodyNote as resizeMelodyNoteModel,
  trackEndTick,
} from './model';

const engine = new WebAudioEngine();
let toastCounter = 0;

/**
 * 单步推荐页选中小节即自动推荐：只在推荐插件处于「单步推荐」页签时执行，
 * 避免覆盖整句方案或打扰其它插件的操作；结果与手动点击时完全一致（静默，不弹警告）。
 */
function autoRecommendIfSingleTab(slotStart: number) {
  const ui = useUiStore.getState();
  if (ui.leftCollapsed || ui.leftPlugin !== 'recommend' || ui.recommendTab !== 'single') return;
  const state = useProjectStore.getState();
  const upToDate = state.recommendSlotStart === slotStart && state.recommendations.length > 0 && !state.recommendStale;
  if (upToDate) return;
  state.runSlotRecommendations({ silent: true });
}

function computeRecognition(project: Project, pitches: number[]) {
  if (pitches.length === 0) return null;
  return recognizeChord(pitches, {
    key: project.key,
    tier: project.tier,
    allowRootOmission: project.tier === 'advanced',
  });
}

/**
 * 自动填充伴奏：伴奏型、变体、低音轨相关设置变化或自动排列后调用。
 * 取代原来的「一键填充伴奏」按钮；已锁定和弦块由 fillAccompaniment 内部跳过。
 */
function autoFill(project: Project, options: { patternPresetId: string; variant: number }): Project {
  return fillAccompaniment(project, {
    patternPresetId: options.patternPresetId,
    variant: options.variant,
    includeBass: project.bass.enabled,
  });
}

function resetTransient() {
  return {
    past: [] as Project[],
    future: [] as Project[],
    selectedBlockId: null,
    activeSlotStart: 0,
    slotPinned: false,
    inspectedChord: null,
    libraryRoot: 'C',
    libraryQuality: 'maj7',
    auditionStartTick: 0,
    auditionEndTick: null,
    selectedPitches: [] as number[],
    recognition: null,
    recMode: 'none' as const,
    recommendations: [] as Recommendation[],
    plans: [],
    recommendStale: false,
    recommendFocus: 'balanced' as const,
    recommendContext: 'prevOnly' as const,
    recommendAutoMode: 'next' as const,
    playheadTick: 0,
    playing: false,
    playScope: null,
    lastAppliedPlanSnapshot: null,
    curveEditMode: false,
  };
}

export const useProjectStore = create<AppState>((set, get) => ({
  project: loadStoredProject() ?? createStarterProject(),
  past: [],
  future: [],
  selectedBlockId: null,
  activeSlotStart: 0,
  slotPinned: false,
  inspectedChord: null,
  libraryRoot: 'C',
  libraryQuality: 'maj7',
  auditionStartTick: 0,
  auditionEndTick: null,
  selectedPitches: [],
  recognition: null,
  recMode: 'none',
  recommendations: [],
  plans: [],
  recommendStale: false,
  recommendFocus: 'balanced',
  recommendContext: 'prevOnly',
  recommendAutoMode: 'next',
  recommendSlotStart: 0,
  recommendSlotDuration: 3840,
  toast: null,
  playing: false,
  playScope: null,
  playheadTick: 0,
  curveEditMode: false,
  fillPatternId: 'block_half',
  fillVariant: 0,
  lastAppliedPlanSnapshot: null,

  commit: (updater) =>
    set((state) => {
      const project = updater(state.project);
      persistProject(project);
      return {
        project,
        past: [...state.past, state.project].slice(-60),
        future: [],
        lastAppliedPlanSnapshot: null,
        recommendStale: state.recommendations.length > 0 || state.plans.length > 0 ? true : state.recommendStale,
      };
    }),

  undo: () =>
    set((state) => {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      persistProject(previous);
      return {
        project: previous,
        past: state.past.slice(0, -1),
        future: [state.project, ...state.future].slice(0, 60),
        selectedBlockId: null,
        recommendStale: state.recommendations.length > 0 || state.plans.length > 0 ? true : state.recommendStale,
        recognition: computeRecognition(previous, state.selectedPitches),
      };
    }),

  redo: () =>
    set((state) => {
      const next = state.future[0];
      if (!next) return state;
      persistProject(next);
      return {
        project: next,
        past: [...state.past, state.project],
        future: state.future.slice(1),
        selectedBlockId: null,
        recommendStale: state.recommendations.length > 0 || state.plans.length > 0 ? true : state.recommendStale,
        recognition: computeRecognition(next, state.selectedPitches),
      };
    }),

  newBlankProject: () => {
    const project = createBlankProject();
    engine.stop();
    persistProject(project);
    set({ project, ...resetTransient() });
  },

  loadStarterProject: () => {
    const project = createStarterProject();
    engine.stop();
    persistProject(project);
    set({ project, ...resetTransient() });
  },

  importProjectText: (text) => {
    try {
      const parsed = parseProjectJson(text);
      engine.stop();
      persistProject(parsed);
      set({ project: parsed, ...resetTransient() });
      get().showToast('项目已导入', 'success');
      return null;
    } catch (error) {
      return (error as Error).message;
    }
  },

  importProjectObject: (project, message) => {
    engine.stop();
    persistProject(project);
    set({ project, ...resetTransient() });
    get().showToast(message ?? '项目已导入', 'success');
  },

  setName: (name) => get().commit((project) => ({ ...project, meta: { ...project.meta, name } })),

  setKey: (tonicName, mode) => {
    const key = keyFromSelection(tonicName, mode);
    get().commit((project) => ({ ...project, key }));
    const state = get();
    set({ recognition: computeRecognition({ ...state.project, key }, state.selectedPitches) });
  },

  setTempo: (tempo) => get().commit((project) => ({ ...project, tempo: Math.min(280, Math.max(30, Math.round(tempo || 96))) })),
  setTimeSignature: (timeSignature) => get().commit((project) => ({ ...project, timeSignature })),
  setTier: (tier) => {
    get().commit((project) => ({ ...project, tier }));
    const state = get();
    set({ recognition: computeRecognition({ ...state.project, tier }, state.selectedPitches) });
  },
  setPhraseBars: (bars) =>
    get().commit((project) => {
      const phraseBars = Math.min(32, Math.max(1, Math.round(bars || 4)));
      // 缩短乐句时丢弃越界的关键小节
      return { ...project, phraseBars, phraseKeyBars: normalizeKeyBars(project.phraseKeyBars, phraseBars) };
    }),

  addPhraseBars: (count = 1) => {
    const project = get().project;
    const nextBars = Math.min(32, project.phraseBars + Math.max(1, Math.round(count)));
    if (nextBars === project.phraseBars) {
      get().showToast('已达到最大 32 小节', 'error');
      return;
    }
    get().commit((current) => ({ ...current, phraseBars: nextBars }));
    get().showToast(`已增加 ${nextBars - project.phraseBars} 小节，当前共 ${nextBars} 小节`, 'success');
  },

  setActiveSlot: (tick) => {
    const project = get().project;
    const block = chordBlockAt(project.blocks, tick) ?? project.blocks.find((item) => item.startTick === tick) ?? null;
    const slot = recommendSlotFor(project, tick);
    const hasResults = get().recommendations.length > 0 || get().plans.length > 0;
    set({
      activeSlotStart: tick,
      selectedBlockId: block?.id ?? null,
      slotPinned: true,
      // 单步推荐槽位跟随选中小节，并按「前面是否已有和弦」自动切换首和弦/续接
      recommendSlotStart: slot.start,
      recommendSlotDuration: slot.duration,
      recommendAutoMode: slot.hasPrev ? 'next' : 'opening',
      recommendStale: hasResults ? true : get().recommendStale,
      // 单击已有和弦的小节：和弦库根音/品质同步为该和弦
      ...(block ? { libraryRoot: libraryRootForChord(block.chord), libraryQuality: block.chord.quality } : {}),
    });
    autoRecommendIfSingleTab(slot.start);
  },
  selectBlock: (id) => {
    const block = id ? get().project.blocks.find((item) => item.id === id) ?? null : null;
    const slot = recommendSlotFor(get().project, block?.startTick ?? get().activeSlotStart);
    const hasResults = get().recommendations.length > 0 || get().plans.length > 0;
    set({
      selectedBlockId: id,
      activeSlotStart: block?.startTick ?? get().activeSlotStart,
      slotPinned: true,
      recommendSlotStart: slot.start,
      recommendSlotDuration: slot.duration,
      recommendAutoMode: slot.hasPrev ? 'next' : 'opening',
      recommendStale: hasResults ? true : get().recommendStale,
      ...(block ? { libraryRoot: libraryRootForChord(block.chord), libraryQuality: block.chord.quality } : {}),
    });
    autoRecommendIfSingleTab(slot.start);
  },
  inspectChord: (chord, label, source) => set({ inspectedChord: { chord, label, source } }),
  clearInspectedChord: () => set({ inspectedChord: null }),
  setLibraryRoot: (root) => set({ libraryRoot: root }),
  setLibraryQuality: (quality) => set({ libraryQuality: quality }),
  setAuditionRange: (startTick, endTick) => {
    const project = get().project;
    // 选区范围覆盖整条可见时间轴（含空白小节），避免在空白处点击时定位块被弹回内容末尾
    const total = Math.max(1, projectScopeTicks(project));
    const start = Math.max(0, Math.min(total - 1, Math.round(startTick)));
    const end = endTick === null ? null : Math.max(start + 1, Math.min(total, Math.round(endTick)));
    if (get().playing) engine.stop();
    set({ auditionStartTick: start, auditionEndTick: end, playing: false, playScope: null, playheadTick: start });
  },
  clearAuditionSelection: () => {
    if (get().playing) engine.stop();
    set({ auditionStartTick: 0, auditionEndTick: null, playing: false, playScope: null, playheadTick: 0 });
  },

  togglePitch: (pitch) => {
    const state = get();
    const exists = state.selectedPitches.includes(pitch);
    const pitches = exists ? state.selectedPitches.filter((item) => item !== pitch) : [...state.selectedPitches, pitch].sort((a, b) => a - b);
    set({ selectedPitches: pitches, recognition: computeRecognition(state.project, pitches) });
  },
  clearPitches: () => set({ selectedPitches: [], recognition: null }),

  adoptCandidate: (candidate: RecognitionCandidate) => {
    const state = get();
    const project = state.project;
    const start = state.activeSlotStart;
    const duration = barTicks(project.timeSignature);
    const inversion = inversionFromChord(candidate.chord);
    const result = applyChordAtTick(project, start, duration, candidate.chord, undefined, inversion);
    const next: Project = {
      ...result.project,
      blocks: result.project.blocks.map((block) =>
        block.id === result.blockId
          ? { ...block, recognizedFrom: { midiNotes: [...state.selectedPitches], confidence: candidate.confidence } }
          : block,
      ),
    };
    get().commit(() => next);
    set({ selectedBlockId: result.blockId, activeSlotStart: firstEmptyBar(next), slotPinned: false });
    get().showToast(`已写入 ${formatChordSymbol(candidate.chord)}`, 'success');
  },

  addChordToActiveSlot: (chord: ChordSymbol, inversion: number | 'auto' = 'auto') => {
    const state = get();
    const project = state.project;
    const start = state.activeSlotStart;
    const duration = barTicks(project.timeSignature);
    const result = applyChordAtTick(project, start, duration, chord, undefined, inversion);
    get().commit(() => result.project);
    set({ selectedBlockId: result.blockId, activeSlotStart: firstEmptyBar(result.project), slotPinned: false });
    get().showToast(`已写入 ${formatChordSymbol(chord)} 到第 ${Math.floor(start / duration) + 1} 小节`, 'success');
  },

  applyChordTemplate: (template) => {
    const before = get().project;
    const replaced = before.blocks.length;
    const next = applyChordTemplateModel(before, template);
    get().commit(() => next);
    set({ selectedBlockId: null, activeSlotStart: 0, slotPinned: false, lastAppliedPlanSnapshot: null });
    get().showToast(
      replaced > 0
        ? `已用模板「${template.name}」替换 ${replaced} 个和弦（共 ${template.bars} 小节）`
        : `已套用模板「${template.name}」（共 ${template.bars} 小节）`,
      'success',
    );
  },

  addChordToQuickSlot: (chord: ChordSymbol, inversion: number | 'auto' = 'auto') => {
    const state = get();
    const project = state.project;
    const bar = barTicks(project.timeSignature);
    const target = resolveQuickAddTick(project, state.slotPinned, state.activeSlotStart);
    const targetBar = Math.floor(target / bar);
    if (targetBar >= 32) {
      get().showToast('已达到最大 32 小节，请选中小节替换已有和弦', 'error');
      return;
    }
    const nextPhraseBars = Math.max(project.phraseBars, targetBar + 1);
    const base = nextPhraseBars === project.phraseBars ? project : { ...project, phraseBars: nextPhraseBars };
    const result = applyChordAtTick(base, target, bar, chord, undefined, inversion);
    get().commit(() => result.project);
    set({
      selectedBlockId: result.blockId,
      activeSlotStart: state.slotPinned ? target : firstEmptyBar(result.project),
      slotPinned: state.slotPinned,
    });
    get().showToast(`已添加 ${formatChordSymbol(chord)} 到第 ${targetBar + 1} 小节`, 'success');
  },

  applyChordAtSlot: (startTick, durationTicks, chord, blockId) => {
    const result = applyChordAtTick(get().project, startTick, durationTicks, chord, blockId);
    get().commit(() => result.project);
    set({ selectedBlockId: result.blockId });
    return result.blockId;
  },

  deleteBlock: (id) => {
    const state = get();
    let next = removeBlock(state.project, id);
    if (next.bass.enabled) next = fillAccompaniment(next, { includeBass: true, arrangementOnly: false });
    get().commit(() => next);
    if (state.selectedBlockId === id) set({ selectedBlockId: null });
    get().showToast('已删除和弦块');
  },

  toggleLock: (id) => {
    const project = get().project;
    const block = project.blocks.find((item) => item.id === id);
    if (!block) return;
    get().commit(() => patchBlock(project, id, { locked: !block.locked }));
  },

  updateVoicing: (id, patch) => {
    get().commit((project) => {
      const block = project.blocks.find((item) => item.id === id);
      if (!block) return project;
      const updated = patchBlock(project, id, { voicing: { ...block.voicing, ...patch } });
      return fillAccompaniment(updated, { includeBass: updated.bass.enabled });
    });
  },

  shiftBlockOctave: (id, direction) => {
    const project = get().project;
    const block = project.blocks.find((item) => item.id === id);
    if (!block) return;
    const nextRange = octaveShiftedRange(block.voicing.range, direction);
    if (!nextRange) {
      get().showToast(`已超出常见钢琴音域（${direction > 0 ? '无法再升高' : '无法再降低'}）`, 'error');
      return;
    }
    const shift = direction * 12;
    const blocks = project.blocks.map((item) =>
      item.id === id
        ? {
            ...item,
            voicing: { ...item.voicing, range: nextRange },
            notes: item.notes.map((note) => ({ ...note, pitch: Math.max(0, Math.min(127, note.pitch + shift)) })),
          }
        : item,
    );
    const next = fillAccompaniment({ ...project, blocks }, { includeBass: project.bass.enabled });
    get().commit(() => next);
    get().showToast(`和弦已${direction > 0 ? '升高' : '降低'} 1 个八度`, 'success');
  },

  arrangeAll: () => {
    // 自动排列后立即用当前伴奏型填充，无需再点「一键填充伴奏」
    get().commit((project) =>
      autoFill(project, { patternPresetId: get().fillPatternId, variant: get().fillVariant }),
    );
    get().showToast('已自动排列声部并填充伴奏');
  },

  runFill: (options = {}) => {
    const state = get();
    const presetId = options.presetId ?? state.fillPatternId;
    const variant = options.variant ?? state.fillVariant;
    const next = fillAccompaniment(state.project, {
      patternPresetId: presetId,
      variant,
      includeBass: options.withBass ?? true,
    });
    get().commit(() => next);
    get().showToast('已填充伴奏与低音', 'success');
  },

  toggleBass: () => {
    const project = get().project;
    const enabled = !project.bass.enabled;
    const next: Project = { ...project, bass: { ...project.bass, enabled } };
    // 开关低音轨后立即重算伴奏与低音（关闭时保留已有低音音符，重新打开即可恢复）
    get().commit(() => autoFill(next, { patternPresetId: get().fillPatternId, variant: get().fillVariant }));
  },

  setBassPreset: (presetId) => {
    const project = get().project;
    const next: Project = { ...project, bass: { ...project.bass, presetId } };
    // 切换低音型立即重排低音（无需手动填充）
    get().commit(() => autoFill(next, { patternPresetId: get().fillPatternId, variant: get().fillVariant }));
  },

  toggleAvoidMelody: () => {
    const project = get().project;
    const chords = { ...project.chords, avoidMelody: !project.chords.avoidMelody };
    const arranged = arrangeProject({ ...project, chords });
    get().commit(() => autoFill(arranged, { patternPresetId: get().fillPatternId, variant: get().fillVariant }));
    get().showToast(project.chords.avoidMelody ? '已关闭伴奏避让旋律' : '已开启伴奏避让旋律（和弦低声部下移）');
  },

  setFillPattern: (presetId) => {
    set({ fillPatternId: presetId });
    // 切换伴奏型立即按新音型重新填充
    get().commit((project) => autoFill(project, { patternPresetId: presetId, variant: get().fillVariant }));
  },

  setTrackInstrument: (role, instrumentId) => get().commit((project) => patchTrackMix(project, role, { instrumentId })),

  setTrackGain: (role, gainDb) => get().commit((project) => patchTrackMix(project, role, { gainDb })),

  toggleTrackMuted: (role) => {
    const project = get().project;
    const current = role === 'chords' ? project.chords.muted : role === 'melody' ? project.melody.muted : project.bass.muted;
    get().commit(() => patchTrackMix(project, role, { muted: !current }));
  },

  applyCurvePreset: (presetId) => {
    const next = applyTargetPreset(get().project, presetId);
    get().commit(() => next);
    get().showToast('已应用色彩走向预设', 'success');
  },

  setTargetCurves: (valence, tension) =>
    get().commit((project) => ({
      ...project,
      emotion: {
        target: {
          valence: { points: valence },
          tension: { points: tension },
          presetId: project.emotion.target.presetId,
        },
        userEdited: true,
      },
    })),

  syncTargetToRealized: () => {
    get().commit((project) => ({
      ...project,
      emotion: { target: { valence: { points: [] }, tension: { points: [] }, presetId: null }, userEdited: false },
    }));
    get().showToast('目标曲线已同步为实际曲线');
  },

  toggleCurveEditMode: () => set((state) => ({ curveEditMode: !state.curveEditMode })),

  setRecommendFocus: (focus) => {
    const state = get();
    const hasResults = state.recommendations.length > 0 || state.plans.length > 0;
    set({ recommendFocus: focus, recommendStale: hasResults ? true : state.recommendStale });
  },

  setRecommendContext: (mode) => {
    const state = get();
    const hasResults = state.recommendations.length > 0 || state.plans.length > 0;
    set({ recommendContext: mode, recommendStale: hasResults ? true : state.recommendStale });
  },

  runOpeningRecommendations: () => {
    const state = get();
    const project = state.project;
    // 首和弦推荐同样跟随选中小节（把该小节当作乐句起点处理）
    const slot = recommendSlotFor(project, state.activeSlotStart);
    const result = recommendOpeningChords(project, {
      limit: 5,
      slotStartTick: slot.start,
      slotDurationTicks: slot.duration,
      focus: state.recommendFocus,
    });
    set({
      recommendations: result.recommendations,
      recMode: 'opening',
      recommendSlotStart: slot.start,
      recommendSlotDuration: slot.duration,
      recommendAutoMode: 'opening',
      activeSlotStart: slot.start,
      plans: [],
      recommendStale: false,
    });
  },

  runNextRecommendations: (silent = false) => {
    const state = get();
    const project = state.project;
    // 推荐槽位 = 当前选中的小节/和弦块（上下文取自同一乐句内、它前面的和弦）
    const slot = recommendSlotFor(project, state.activeSlotStart);
    // 乐句末尾 = 下一个关键小节或乐句结束：末槽要走终止式
    const isLast = slot.start + slot.duration >= phraseRangeAt(project, slot.start).endTick;
    const result = recommendNextChords(project, {
      slotStartTick: slot.start,
      slotDurationTicks: slot.duration,
      isLastSlot: isLast,
      ending: project.recommend.ending,
      focus: state.recommendFocus,
      context: state.recommendContext,
    });
    set({
      recommendations: result.recommendations,
      recMode: 'next',
      recommendSlotStart: slot.start,
      recommendSlotDuration: slot.duration,
      recommendAutoMode: 'next',
      activeSlotStart: slot.start,
      plans: [],
      recommendStale: false,
    });
    if (result.warning && !silent) get().showToast(result.warning);
  },

  runSlotRecommendations: (options = {}) => {
    const project = get().project;
    const slot = recommendSlotFor(project, get().activeSlotStart);
    if (slot.hasPrev) get().runNextRecommendations(options.silent ?? false);
    else get().runOpeningRecommendations();
  },

  toggleKeyBar: () => {
    const state = get();
    const project = state.project;
    const bar = barTicks(project.timeSignature);
    const slot = recommendSlotFor(project, state.activeSlotStart);
    const barIndex = Math.round(slot.start / bar);
    const current = normalizeKeyBars(project.phraseKeyBars, project.phraseBars);
    const exists = current.includes(barIndex);
    const next = exists
      ? current.filter((item) => item !== barIndex)
      : [...current, barIndex].sort((a, b) => a - b);
    get().commit((latest) => ({ ...latest, phraseKeyBars: next }));
    // 关键小节改变乐句切分：立即刷新推荐槽位判定（首和弦 / 续接）
    const updated = get().project;
    const nextSlot = recommendSlotFor(updated, get().activeSlotStart);
    set({
      recommendSlotStart: nextSlot.start,
      recommendSlotDuration: nextSlot.duration,
      recommendAutoMode: nextSlot.hasPrev ? 'next' : 'opening',
      recommendStale: get().recommendations.length > 0 || get().plans.length > 0,
    });
    get().showToast(
      exists
        ? `已取消第 ${barIndex + 1} 小节的关键小节`
        : `第 ${barIndex + 1} 小节已设为关键小节：与首和弦等价，前面的和弦不再并入该乐句`,
      'success',
    );
  },

  applyRecommendation: (rec) => {
    const state = get();
    // 单步推荐不因上下文变化拦截：直接按当前槽位写入采用的和弦
    const project = state.project;
    const start = state.recommendSlotStart;
    const duration = state.recommendSlotDuration;
    // applyChordAtTick 已自动生成伴奏；保留推荐的和弦与声部进行配置
    const result = applyChordAtTick(project, start, duration, rec.chord);
    get().commit(() => result.project);
    set({
      selectedBlockId: result.blockId,
      activeSlotStart: start,
      slotPinned: true,
      recommendations: [],
      plans: [],
      recMode: 'none',
      recommendStale: false,
    });
    get().showToast(`已采用 ${formatChordSymbol(rec.chord)}`, 'success');
  },

  runReharmonize: () => {
    const project = get().project;
    if (!project.emotion.userEdited) {
      get().showToast('请先编辑目标曲线或应用色彩走向预设', 'error');
      return;
    }
    const plans = reharmonizeByCurve(project, { endTick: projectScopeTicks(project), limit: 5 });
    set({ plans, recommendations: [], recMode: 'reharmonize', recommendStale: false });
    if (plans.length === 0) get().showToast('未找到可用重配方案', 'error');
  },

  runMelodyChords: () => {
    const project = get().project;
    if (project.melody.notes.length === 0) {
      get().showToast('请先绘制或生成旋律', 'error');
      return;
    }
    const plans = harmonizeMelody(project, {
      startTick: 0,
      endTick: projectScopeTicks(project),
      rebuildSlots: project.blocks.length < 2,
      limit: 5,
    });
    set({ plans, recommendations: [], recMode: 'melodyChords', recommendStale: false });
    if (plans.length === 0) get().showToast('未找到可用配和弦方案', 'error');
  },

  applyPlan: (plan) => {
    if (get().recommendStale) {
      get().showToast('方案已随项目修改过期，请重新生成', 'error');
      return;
    }
    const before = get().project;
    let next = applyPlanChords(before, plan);
    next = fillAccompaniment(next, { includeBass: next.bass.enabled });
    get().commit(() => next);
    set({ lastAppliedPlanSnapshot: before, plans: [], recommendations: [], recMode: 'none', recommendStale: false, selectedBlockId: null });
    get().showToast('已应用方案（旋律保持不变）', 'success');
  },

  revertLastPlan: () => {
    const snapshot = get().lastAppliedPlanSnapshot;
    if (!snapshot) return;
    get().commit(() => snapshot);
    set({ lastAppliedPlanSnapshot: null, recommendStale: false });
    get().showToast('已还原到应用前的和弦');
  },

  toggleMelodyEnabled: () =>
    get().commit((project) => ({ ...project, melody: { ...project.melody, enabled: !project.melody.enabled } })),

  toggleMelodyCell: (pitch, tick) => get().commit((project) => toggleCellModel(project, pitch, tick)),
  paintMelodyCells: (cells) => get().commit((project) => paintMelodyCellsModel(project, cells)),
  resizeMelodyNote: (id, durationTicks) => get().commit((project) => resizeMelodyNoteModel(project, id, durationTicks)),

  deleteMelodyNote: (id) =>
    get().commit((project) => ({
      ...project,
      melody: { ...project.melody, notes: project.melody.notes.filter((note) => note.id !== id) },
    })),

  clearGeneratedMelody: () => {
    get().commit((project) => clearGeneratedNotes(project));
    get().showToast('已清空生成的旋律音（保留手动锚点）');
  },

  generateMelodyAction: (patch = {}) => {
    const state = get();
    const project = state.project;
    if (project.blocks.length === 0) {
      get().showToast('请先添加至少一个和弦', 'error');
      return;
    }
    const config: MelodyGeneratorConfig = { ...(project.melody.generator ?? defaultGeneratorConfig()), ...patch };
    const range = { startTick: 0, endTick: trackEndTick(project) };
    const track = generateMelody(project, range, config);
    const next: Project = { ...project, melody: { ...track, enabled: true } };
    get().commit(() => next);
    get().showToast(`已生成 ${track.notes.length} 个旋律音`, 'success');
  },

  generateAnotherMelody: () => {
    const project = get().project;
    const current = project.melody.generator ?? defaultGeneratorConfig();
    get().generateMelodyAction({ variantSeed: current.variantSeed + 1 });
  },

  setGeneratorConfig: (patch) =>
    get().commit((project) => ({
      ...project,
      melody: {
        ...project.melody,
        generator: { ...(project.melody.generator ?? defaultGeneratorConfig()), ...patch },
      },
    })),

  play: () => {
    const state = get();
    // 主播放按钮 / Space 跟随试听选择：有选区时从选区播放，否则整句从头播放
    if (hasAuditionSelection(state.auditionStartTick, state.auditionEndTick)) {
      get().playSelection();
      return;
    }
    get().playRange(0, trackEndTick(state.project));
  },

  playRange: (startTick, endTick) => {
    const project = get().project;
    const total = Math.max(1, trackEndTick(project));
    const start = Math.max(0, Math.min(total - 1, Math.round(startTick)));
    const end = Math.max(start + 1, Math.min(total, Math.round(endTick)));
    // 先更新界面状态，确保点击即反馈；音频初始化/恢复在后台完成，失败时回滚
    set({ playing: true, playScope: 'full', playheadTick: start });
    void (async () => {
      try {
        await engine.play(project, { startTick: start, endTick: end });
      } catch (error) {
        set({ playing: false, playScope: null });
        get().showToast(`播放失败：${(error as Error).message}`, 'error');
      }
    })();
  },

  playSelection: () => {
    const project = get().project;
    const total = Math.max(1, trackEndTick(project));
    const start = Math.max(0, Math.min(get().auditionStartTick, total - 1));
    const end = Math.max(start + 1, Math.min(get().auditionEndTick ?? total, total));
    get().playRange(start, end);
  },

  playFromStartTo: (endTick) => {
    const total = Math.max(1, trackEndTick(get().project));
    const end = Math.max(1, Math.min(total, Math.round(endTick)));
    set({ auditionStartTick: 0, auditionEndTick: end });
    get().playRange(0, end);
  },

  playMelodyOnly: (withChords = false) => {
    const project = get().project;
    if (!project.melody.enabled || project.melody.notes.length === 0) {
      get().showToast('暂无可试听的旋律，请先绘制或生成旋律', 'error');
      return;
    }
    const preview = melodySoloPreviewProject(project, withChords);
    set({ playing: true, playScope: withChords ? 'melody_chords' : 'melody', playheadTick: 0 });
    void (async () => {
      try {
        await engine.play(preview, { startTick: 0, endTick: trackEndTick(project) });
      } catch (error) {
        set({ playing: false, playScope: null });
        get().showToast(`试听失败：${(error as Error).message}`, 'error');
      }
    })();
  },

  stop: () => {
    const state = get();
    const start = hasAuditionSelection(state.auditionStartTick, state.auditionEndTick) ? state.auditionStartTick : 0;
    engine.stop();
    set({ playing: false, playScope: null, playheadTick: start });
  },

  previewChord: (pitches) => {
    if (pitches.length === 0) return;
    void engine.previewChord(pitches).catch((error: Error) => get().showToast(`试听失败：${error.message}`, 'error'));
  },

  previewSingle: (pitch) => {
    void engine.previewNote(pitch, 0.45).catch((error: Error) => get().showToast(`试听失败：${error.message}`, 'error'));
  },

  syncPlayhead: () => {
    if (!get().playing) return;
    set({ playheadTick: engine.getPositionTick() });
  },

  showToast: (text, kind = 'info') => {
    toastCounter += 1;
    const toast: ToastMessage = { id: toastCounter, text, kind };
    set({ toast });
    setTimeout(() => {
      if (get().toast?.id === toast.id) set({ toast: null });
    }, 3200);
  },

  clearToast: () => set({ toast: null }),
}));

if (typeof window !== 'undefined') {
  engine.on('ended', () => {
    const state = useProjectStore.getState();
    const start = hasAuditionSelection(state.auditionStartTick, state.auditionEndTick) ? state.auditionStartTick : 0;
    useProjectStore.setState({ playing: false, playScope: null, playheadTick: start });
  });
}

export function currentMelodyFit() {
  const project = useProjectStore.getState().project;
  if (!project.melody.enabled || project.melody.notes.length === 0) return null;
  return evaluateMelodyFit(project, { startTick: 0, endTick: trackEndTick(project) });
}

export { engine };
