# @chordspec/core 其余子模块说明（project / emotion / voicing / melody / recommend / patterns）

> `theory` 与 `recognition` 已有独立 README；本文件覆盖 V1 新增的 6 个核心子模块。所有模块均为纯 TypeScript、确定性、无 DOM/React/Tauri 依赖，通过各子目录 `index.ts` 暴露。

## project

- **职责**：`Project` / `ChordBlock` / `NoteEvent` / `MelodyTrack` 数据模型、默认项目与块、时间换算（PPQ=960、任意拍号小节 tick）、单声部不变量与规范化、结构校验与 JSON 往返。
- **公开 API**：`defaultProject`、`createBlock`、`barTicks`、`projectTotalTicks`、`chordBlockAt`、`isValidSingleVoice`、`normalizeSingleVoice`、`insertMelodyNote`、`serializeProject`、`parseProjectJson`、`sanitizeFileName`。
- **不变量**：旋律任意相邻两音 `start + duration ≤ next.start`；块按开始时间排序；JSON 解析失败抛可读错误。

## emotion

- **职责**：明暗 V / 张力 T 固有评分（Q_V、C_V、D、U、X）、语境修正（音区、开放/密集、重复音、转位/斜线低音、根音进行、解决、持续、音色）、单调三次插值、实际/目标曲线采样、贴合度（RMSE 指数公式）与 12 个色彩走向预设。
- **公开 API**：`inherentEmotion`、`scoreChord`、`sampleProjectCurves`、`emotionAt`、`presetToTarget`、`monotoneInterpolate`、`COLOR_TRAJECTORY_PRESETS`、`getColorPreset`。
- **表版本**：`EMOTION_TABLE_VERSION = 'v1.1'`；常量集中在 `tables.ts`。

## voicing

- **职责**：排列候选生成（三/七/扩展和弦、转位、smooth/close/open/rootless、音域折叠）与整句声部进行 DP（移动、中心、重复、间距、倾向、严格平行五八度、旋律避让）。
- **公开 API**：`voicingCandidates`、`bestVoicing`、`arrangeBlocks`、`transitionCost`。
- **不变量**：候选音符均在指定音域内且来自和弦音；锁定块固定；避让仅在存在旋律音且开启时生效。

## melody

- **职责**：旋律—和弦贴合（和弦音/可用色彩音/级进外音/张力经过音/需注意/冲突音、跨和弦分段与延留碰撞、拍位×时值×力度权重、五档总评与句末调整）、曲线驱动旋律生成（5 预设、12 走向模板、手动锚点保护、确定性随机、单声部与结尾约束）、动机检测。
- **公开 API**：`evaluateMelodyFit`、`melodyFitForCandidate`、`generateMelody`、`detectMotifs`、`classifyFragment`、`staticRoleOf`、`colorSetsOf`、`MELODY_PRESETS`。
- **不变量**：生成不跨越乐句边界/不重叠/在音域内；`keepManual` 时手动锚点音高与起点不变；相同输入与种子结果完全一致；无和弦时返回「未配和弦」。

## recommend

- **职责**：首和弦推荐、下一步推荐（色彩贴合、根音进行、功能转移、声部进行、新颖度、简洁度、终止偏好、探索度权重、旋律权重混合、可解释理由与 breakdown）、按曲线重配 / 为旋律配和弦（束宽 16 束搜索、槽位候选剪枝、锁定块固定、多样性去重、Top 5 与 A/B 应用辅助）。
- **公开 API**：`recommendOpeningChords`、`recommendNextChords`、`reharmonizeByCurve`、`harmonizeMelody`、`searchPlans`、`applyPlanChords`、`slotsFromBlocks`、`uniformSlots`。
- **不变量**：所有方案确定性排序；`applyPlanChords` 不改旋律轨、保留锁定块。

## patterns

- **职责**：4 种柱式与 4 种分解伴奏生成、确定性随机、variant「换一个」、Swing 与人性化折算 tick、三种低音预设、项目级一键填充与自动排列。
- **公开 API**：`generatePatternNotes`、`generateBassNotes`、`voicingNotes`、`arrangeProject`、`fillAccompaniment`、`PATTERN_PRESETS`、`BASS_PRESETS`。
- **不变量**：不改写旋律轨；锁定/手动块跳过；低音音域 28–60；同种子同结果。

## 测试与性能

- `packages/core/src/**/__tests__`：共 171 项测试（项目 6、情绪 7、排列 6、旋律 14、伴奏 6、推荐 11 + 既有 theory/recognition 121）。
- 性能实测（测试环境）：12 根音 × 70 品质识别回原名约 2.2s（840 次，单次 < 5ms）；8 小节为旋律配和弦束搜索 < 5s 断言（实际约数百毫秒级，满足桌面交互预算）；8 小节旋律生成与整句贴合毫秒级。
- 设计章节：4.3–4.7、2.5–2.6、4.8；校准待办见 `docs/calibration/`。
