# @chordspec/core/recognition 模块说明

## 1. 职责与边界

**负责**：把一组选中的 MIDI 音高按当前调性、档位与根音省略开关识别为可解释的和弦候选：音级/低音预处理、冲突三音与信息不足判定、候选模板枚举与评分、平局排序、置信度、缺失/额外音与中文理由、2 音级低置信度预览、高阶方向性提示。

**不负责**：排列/声部进行、推荐排序、情绪评分、UI 展示（只输出结构化数据与文案）。

## 2. 目录与文件

| 文件 | 说明 |
|---|---|
| `types.ts` | 公开类型：`RecognitionCandidate`、`RecognitionResult`、`RecognizeOptions`、状态与置信度等级 |
| `tables.ts` | 识别表版本与常量：评分权重、低音契合、根音省略权重/先验折减、置信度、音级权重、阈值 |
| `score.ts` | 单个模板评分：coverage / extras / bassFit / keyFit / complexity / score、平局比较器 |
| `candidates.ts` | 12 根音 × 品质枚举（含转位/斜线/根音省略）、排序与置信度回填 |
| `reasons.ts` | 缺失音/额外音（ASCII 拼写）与中文理由；内部候选转公开候选 |
| `preview.ts` | 0–2 音级信息不足处理、2 音级大/小三七和弦预览、冲突三音检测与冲突结果 |
| `hints.ts` | 更高档位方向性提示（不泄露完整候选排序） |
| `recognize.ts` | 入口 `recognizeChord` 与展示名 `candidateName` |
| `index.ts` | 唯一公开入口 |
| `__tests__/` | 设计稿黄金样例、70 品质原位回归、性质测试与共享 fixtures |

## 3. 公开 API 摘要

- `recognizeChord(pitches, options)` → `RecognitionResult`（核心入口）。
- `candidateName(candidate)` → 界面展示名（根音省略追加 `(no root)`）。
- 调试/算法复用：`buildRawCandidates`、`evaluateTemplate`、`templateComplexity`、`computeConfidence`、`attachConfidence`。
- 常量：`RECOGNITION_TABLE_VERSION = 'v1.1'`、`SCORE_WEIGHTS`、`BASS_FIT`、`ROOTLESS_ROOT_WEIGHT = 0.35`、`ROOTLESS_PRIOR = 0.94`、`CONFIDENCE_WEIGHTS`、`TONE_WEIGHTS`、`PREVIEW_CONFIDENCE_CAP = 0.3`、`NON_TERTIAN_COVERAGE_MIN = 0.6`。
- 类型：`RecognitionCandidate`（含设计稿字段 + `score/bassFit/keyFit/complexity/rootless/preview/relation`）、`RecognitionResult`、`RecognizeOptions`。

## 4. 依赖与被依赖

- 依赖：`@chordspec/core/theory`（品质表、拼写、`analyzeChord`、和弦符号）。
- 不依赖：DOM、React、Tauri、音频/导出。
- 被依赖：后续 `core/voicing`、`recommend`、`emotion`、`core/project`（`recognizedFrom`）与 Web/桌面界面。

## 5. 数据流与不变量

```
pitches → 去重音级 + 最低音 bassPc
  → 0 音级：信息不足（请选择至少 3 个音）
  → 1 音级：信息不足（显示音名与八度，不运行识别）
  → 2 音级：信息不足 + 以低音为根音方向的大/小三七和弦低置信度预览（≤ 0.3）
  → 冲突三音（低音位置同时有大/小三度，且非属七变化 ♯9 语境）：conflict，不命名
  → 枚举 12 根音 × 当前档位品质（累计）
       · 低音为和弦音：原位或转位（写出 bassPc/bassName）
       · 低音非和弦音：仅扩展/高阶生成斜线候选 X/Y
       · 高阶且 allowRootOmission：根音不在输入中时生成 rootless 候选（根音权重 0.35、×0.94）
  → 评分排序 → 置信度回填 → 截取 maxCandidates（默认 3）
  → >6 个音级且首选 coverage < 0.6：nonTertian，不命名
  → 更高档位存在更优新品质：hint（仅方向性文案）
```

- 不变量：相同输入与选项输出完全相等（无随机、无时间依赖）。
- 评分公式（设计稿 4.2.2）：

```
Score = 1.00·coverage + 0.12·bassFit + 0.06·keyFit − 0.28·extras − 0.04·complexity
coverage = Σ(命中模板音权重) / Σ(模板音权重)
bassFit = 1.00 原位 / 0.85 和弦音转位 / 0.50 斜线低音
complexity = clamp(0.2 × (扩展音数 + 变化音数) + 0.1 × 档位序号, 0, 1)
confidence = 0.7 × clamp(coverage − 0.28·extras, 0, 1) + 0.3 × clamp((Score₁ − Score₂)/0.04, 0, 1)
```

- 音级权重：根音 1.0；三音/挂留音 1.5；七音 1.0；变化五音/变化延伸音 0.8；九/十一/十三/六音 0.7；纯五音 0.35。
- 平局顺序：Score↓ → coverage↓ → complexity↑ → 品质档位低 → 原位 → 调内 → 和弦标记字典序（再按品质 id 与是否根音省略保证确定性）。

## 6. 确定性 / 缓存

无缓存、无副作用；单次最坏 `12 × 70 × |P|` 计算，实测 12 根音 × 70 品质全量性质测试（840 次识别 + 移调变体）在测试环境中数秒完成，单次远低于 5ms 预算。

## 7. 测试与黄金样例

- `golden-doc.test.ts`：设计稿 4.2.3 的 12 组典型首选、同音组两解、冲突三音、2 音级预览、0/1 音级、扩展/基础档提示、根音省略、确定性。
- `golden-qualities.test.ts`：70 种品质在 C 根音原位的首选同名同品质回归 + 每个候选 ≥2 条理由与合法置信度。
- `property.test.ts`：12 根音 × 70 品质原位排列 840 组、移调不变性（含调性移调）、顺序无关、重复音高、斜线低音、基础档无斜线候选、冲突音簇不命名。

## 8. 设计依据与待校准项

- 设计稿 4.2（含 4.2.1–4.2.5）、2.3.2、7.9、1.4。
- 常量表版本 v1.1；`keyFit` 分类规则见 `roman.ts`（借用判定目前覆盖平行自然小调/大调、那不勒斯 ♭II、导音减七；后续可扩展教会调式借用）。
- 待听感/教学评审项（`docs/calibration/recognition-v1.1.md`）：权重与阈值初值、同音组多解排序、斜线/转位偏好。
- ADR-0002 记录了对「冲突三音只按低音位置判定」「挂留类不判定为变化属」「缺失延伸音仍按权重覆盖率排序」等实现取舍。

## 9. 扩展指南

- **新增品质**：只改 `theory/chord-dsl.ts` 表并补黄金样例；识别枚举自动覆盖。
- **调整权重/阈值**：改 `tables.ts` 常量并更新 `docs/calibration/`、README 与测试期望；禁止在函数体内新增裸数字。
- **新增调性关系或提示策略**：在 `theory/roman.ts` / `hints.ts` 扩展，并为提示补充「不泄露完整排序」的断言。
- **接入界面**：直接消费 `RecognitionResult`；`top` 为 null 时（信息不足/冲突/复合音组）显示 `message` 与 `conflictNotes`，2 音级预览用 `preview: true` 区分样式。
