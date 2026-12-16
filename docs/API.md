# API 接口文档

本文档列出各 workspace 包的公开入口、主要函数/类型与数据结构。所有核心算法为纯函数、确定性，无 DOM/网络依赖。

## 1. 包与依赖

| 包 | 入口 | 职责 |
|---|---|---|
| `@chordspec/core` | `theory` / `recognition` / `project` / `emotion` / `voicing` / `melody` / `recommend` / `patterns` | 乐理、识别、项目模型、情绪、排列、旋律、推荐、伴奏 |
| `@chordspec/export` | `@chordspec/export` | MIDI / WAV / MusicXML / 项目 JSON / 分享文案 / ZIP |
| `@chordspec/audio` | `@chordspec/audio` | 音色注册、离线 PCM 合成、Web Audio 实时引擎 |
| `@chordspec/web` | `apps/web` | React + Zustand 工作台界面 |

> 由于 Windows 非 ASCII 路径下 workspace junction 失效，跨包解析同时配置了 `tsconfig.base.json` 的 `paths` 与 Vite/Vitest 的 alias；新增包时需同步配置。

## 2. `@chordspec/core/theory`

- 类型：`Tier = 'basic' | 'extended' | 'advanced'`，`Mode`，`KeySig`，`ChordSymbol`，`QualityDef`。
- 音高：`pcOf(pitch)`、`midiToFrequency(midi)`、`parseNoteName(name)`、`pitchFromNoteName('C4')`、`pitchToNoteName(pitch, preferFlats?)`、`withPrettyAccidentals`。
- 调性：`createKey(tonicName, mode)`、`keyFifths(key)`、`scalePcs(key)`、`harmonicMinorPcs(key)`、`majorDegreeOfPc(tonicPc, pc)`。
- 品质表（70 种，版本 `v1.1`）：`qualitiesForTier(tier)`（8 / 22 / 70）、`qualityById(id)`、`qualitySemitonePcs`、`qualityColorCounts`。
- 和弦：`createChord(rootName, qualityId, { bassPc?, bassName?, tier? })`、`chordPcs`、`formatChordSymbol`（美化）、`formatChordAscii`、`transposeChord`、`chordsEqual`。
- 拼写：`spellPcInKey(pc, key)`、`spellChordTones(rootPc, rootName, quality)`、`spellScale(key)`。
- 分析：`analyzeChord(rootPc, qualityId, key)` → `{ keyFit, relation, roman }`；`functionLabel(rootPc, qualityId, key)`。

```ts
const key = createKey('C', 'major');
const chord = createChord('G', '7b9');
analyzeChord(chord.rootPc, chord.quality, key);
// { keyFit: 0.6, relation: 'alteredDominant', roman: 'V7♭9' }
```

## 3. `@chordspec/core/recognition`

```ts
import { recognizeChord } from '@chordspec/core/recognition';

const result = recognizeChord([60, 64, 67, 71], {
  key: createKey('C', 'major'),
  tier: 'extended',
  allowRootOmission: false,
  maxCandidates: 3,
});
```

返回 `RecognitionResult`：

| 字段 | 说明 |
|---|---|
| `status` | `'named' \| 'insufficient' \| 'conflict' \| 'nonTertian'` |
| `candidates` | `RecognitionCandidate[]`：`chord`、`roman`、`confidence`、`coverage`、`extras`、`reasons`、`missingNotes`、`extraNotes`、`score`、`bassFit`、`keyFit`、`complexity`、`rootless`、`preview`、`relation` |
| `top` | 首选候选或 `null` |
| `pitchClasses` / `bassPc` / `conflictNotes` | 预处理与冲突信息 |
| `hint` | 更高档位方向性提示，如「切到高阶档可识别为 Cmaj9♯11」 |
| `message` / `confidenceLevel` | 界面文案与高/多解/低置信度 |

常量表：`SCORE_WEIGHTS`、`BASS_FIT`、`ROOTLESS_ROOT_WEIGHT = 0.35`、`ROOTLESS_PRIOR = 0.94`、`CONFIDENCE_WEIGHTS`、`TONE_WEIGHTS`、`RECOGNITION_TABLE_VERSION`。

## 4. `@chordspec/core/project`

- 常量：`PPQ = 960`、`SCHEMA_VERSION = 1`。
- 类型：`Project`、`ChordBlock`、`ChordSymbol`、`NoteEvent`、`VoicingConfig`、`PatternConfig`、`EmotionCurve`、`ColorTrajectoryPreset`、`MelodyGeneratorConfig`、`MelodyTrack`、`BassTrack`。
- 构造与时间：`defaultProject(opts?)`、`createBlock({ startTick, durationTicks, chord })`、`barTicks(sig)`、`projectTotalTicks(project)`、`chordBlockAt(blocks, tick)`、`tickToSeconds`、`secondsToTick`。
- 旋律不变量：`isValidSingleVoice(notes)`、`normalizeSingleVoice(notes)`、`insertMelodyNote`、`removeMelodyNotes`、`markManual`。
- 校验与序列化：`validateProject`、`sanitizeProject`、`serializeProject`、`parseProjectJson`、`sanitizeFileName`。

## 5. `@chordspec/core/emotion`

- 常量：`EMOTION_TABLE_VERSION`、`Q_V`、`DISSONANCE_D`、`EMOTION_FORMULA`、`FIT_PARAMS`、`COLOR_TRAJECTORY_PRESETS`（12 个）。
- 评分：`inherentEmotion(chord, key)`、`scoreChord(chord, { key, instrumentId?, voicing?, prevChord?, durationBeats? })` → `{ valence, tension, baseV, baseT, deltaV, deltaT, quadrant, label, why, breakdown }`。
- 曲线：`sampleProjectCurves(project, fromTick?, toTick?)` → `{ ticks, realizedV, realizedT, targetV, targetT, totalTicks, fit }`；`emotionAt(project, tick)`；`monotoneInterpolate(points)`；`presetToTarget(preset, startTick, endTick)`；`decayForU(u)`。

## 6. `@chordspec/core/voicing`

- `voicingCandidates(chord, { style?, inversion?, range?, maxCandidates? })` → `number[][]`（smooth / close / open / rootless）。
- `bestVoicing(chord, options?)`。
- `arrangeBlocks(blocks, { strict?, key?, center? })` → `Record<blockId, number[]>`，支持 `fixedNotes` 锁定与 `melodyNotes + avoidMelody` 旋律避让。

## 7. `@chordspec/core/melody`

- 角色/权重：`classifyFragment`、`colorSetsOf(chord)`、`staticRoleOf(pitch, chord, key)`、`metricalWeight`、`melodyNoteWeight`。
- 贴合度：`evaluateMelodyFit(project, range?)` → `{ fit, level, coverage, cadenceAdj, roleCounts, noteResults, conflictList, weightedFit }`；
  `melodyFitForCandidate(project, slot, chord, { isLastSlot? })` → `{ value, level, noteResults, worstNotes, weightSum } | null`。
  五档：`非常适配(85–100) / 比较适配(70–84) / 基本适配(55–69) / 略不适配(35–54) / 似乎不适配(0–34)`；无和弦返回 `未配和弦`。
- 生成：`generateMelody(project, { startTick, endTick }, config: MelodyGeneratorConfig)` → `MelodyTrack`（确定性：`project.meta.seed + range.startTick + presetId + variantSeed + eventIndex`，保留手动锚点、单声部、不越界）。
- 动机：`detectMotifs(project, range, gridTicks)` → `MotifGroup[]`。

## 8. `@chordspec/core/recommend`

- 基础评分：`colorFit(v, t, targetV, targetT)`、`rootMotion`、`functionTransition`、`openingPrior`、`cadenceBias`、`candidatePool(key, tier)`。
- `recommendOpeningChords(project, { targetV?, targetT?, melodyWeight?, slotStartTick?, slotDurationTicks?, limit? })` → `{ targetV, targetT, recommendations }`。
- `recommendNextChords(project, { slotStartTick, slotDurationTicks, isLastSlot?, exploration?, melodyWeight?, ending?, limit? })` → `{ targetV, targetT, recommendations, warning? }`。
- 路径搜索：`reharmonizeByCurve(project, opts?)`、`harmonizeMelody(project, opts?)` → `PlanResult[]`（`chords`, `voicings`, `slots`, `score`, `emotionFit`, `melodyFit`, `melodyLevel`, `peakTension`, `changedSlotCount`, `reasons`, `breakdown`）。
- `applyPlanChords(project, plan)`：仅替换槽位和弦（保留锁定块、不改旋律）；`slotsFromBlocks`、`uniformSlots`、`searchPlans`。

`Recommendation` 字段：`chord`、`voicing`、`roman`、`relation`、`functionLabel`、`predicted {valence,tension}`、`colorFit`、`delta`、`directionLabel`、`score`、`breakdown`、`melodyFit {value,level,worstNotes} | null`、`reasons`。

## 9. `@chordspec/core/patterns`

- 预设：`PATTERN_PRESETS`（4 柱式 + 4 分解）、`BASS_PRESETS`（长根音 / 根-五交替 / 四分推进）。
- 生成：`generatePatternNotes(voicing, block, seed, sig)`、`voicingNotes(voicing, block, velocity?)`、`generateBassNotes(blocks, presetId, opts)`。
- 项目级：`arrangeProject(project)`、`fillAccompaniment(project, { patternPresetId?, variant?, includeBass?, arrangementOnly?, seed? })`（不改写旋律轨，锁定/手动块跳过）。

## 10. `@chordspec/export`

- MIDI：`writeMidi(project, { ppq?, startTick?, endTick? })` → `Uint8Array`；`gmProgram`、`collectChordMarkers`。
- WAV：`encodeWav(channels, { sampleRate, bitDepth: 16 | 24 })`、`parseWavHeader`、`limitPeak`、`normalizePeak`。
- MusicXML：`buildMusicXml(project)` → string（有旋律时 P1 旋律挂 harmony、钢琴大谱表、可选低音；量化 1/16）。
- 分享：`resolveContentRange(project)`、`buildShareSummary(project, range, opts)`、`demoFileName(project, content, range)`、`buildShareZip(files, zipName?)`。
- 项目：`serializeProject`、`parseProjectJson`、`sanitizeFileName`。

## 11. `@chordspec/audio`

- 音色：`INSTRUMENT_PROFILES`、`instrumentProfile(id)`、`effectiveInstrument(id)`（采样式回退到合成音色）。
- 离线渲染：`renderOffline(project, { sampleRate?, tracks?: ('chords'|'bass'|'melody')[], startTick?, endTick?, tailBars?, normalize?, maxSeconds? })` → `{ channels: [Float32Array, Float32Array], sampleRate, durationSeconds, peak, trackPeaks }`（峰值 ≤ 0.891，即 −1 dBFS）。
- 实时引擎：`new WebAudioEngine()`：`init()`、`play(project, range)`、`stop()`、`pause()`、`resume()`、`seek(tick)`、`getPositionTick()`、`previewNote`、`previewChord`、`on(event, cb)`、`dispose()`。

## 12. 数据结构（Project 摘要）

```ts
interface Project {
  schemaVersion: 1;
  meta: { id: string; name: string; createdAt: string; updatedAt: string; seed: number };
  ppq: 960;
  key: { tonicPc: number; tonicName: string; mode: Mode };
  tempo: number;
  timeSignature: { numerator: number; denominator: 4 | 8 };
  phraseBars: number;
  tier: Tier;
  chords: { instrumentId: string; gainDb: number; pan: number; muted: boolean; avoidMelody: boolean };
  melody: { enabled; instrumentId; gainDb; pan; muted; notes: NoteEvent[]; generator: MelodyGeneratorConfig | null };
  bass: { enabled; instrumentId; presetId; gainDb; pan; muted; gate; swing; humanizeMs; humanizeVel; notes: NoteEvent[] };
  blocks: ChordBlock[];
  emotion: { target: { valence: EmotionCurve; tension: EmotionCurve; presetId: string | null }; userEdited: boolean };
  recommend: { exploration: number; ending: 'closed' | 'open' | 'any'; melodyWeight: number };
  exportDefaults: { midiPpq: 480 | 960; sampleRate: 44100 | 48000; bitDepth: 16 | 24; tailBars: 0 | 1 | 2; normalizeLufs: boolean };
}
```

## 13. 错误与边界约定

- `createKey` 调号超出 −7..+7 抛错；`qualityById` 未知 id 抛错；`parseProjectJson` 解析/校验失败抛可读错误。
- 识别：0/1/2 个音级返回信息不足（2 个音级附低置信度预览）；冲突三音不命名；`>6` 音级且首选覆盖 < 0.6 返回 `nonTertian`。
- 旋律：`generateMelody` 无和弦时保持原音符；`evaluateMelodyFit` 无和弦返回 `未配和弦`、`fit = 0`；旋律编辑自动维护单声部不变量。
- 导出：MIDI/WAV 不修改项目；空轨导出会返回静音数据并由界面提示。
