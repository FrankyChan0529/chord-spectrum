# @chordspec/core/theory 模块说明

## 1. 职责与边界

**负责**：音高/音名解析、音程名称、调式与调号、和弦品质 DSL 与三档 70 种品质表、和弦符号构造/命名/移调、调性关系（调内/副属/副导/借用/三全音替代/变化属/调外）与罗马数字、功能角色标签。

**不负责**：识别评分（见 `recognition`）、情绪评分（后续 `emotion`）、排列与声部进行（`voicing`）、推荐（`recommend`）、音频与导出。

## 2. 目录与文件

| 文件 | 说明 |
|---|---|
| `pitch.ts` | MIDI/pc 工具、频率、ASCII/Unicode 音名解析、带八度音名互转、升/降号偏好拼写 |
| `interval.ts` | 半音数到中文音程名（含复音程） |
| `key.ts` | 调式定义、调号五度圈、音阶音级、和声小调、大调参考级数与字母推导 |
| `chord-dsl.ts` | 品质 DSL 类型、70 种品质表（基础 8 / 扩展 14 / 高阶 48）、派生音程式角色、复杂度计数 |
| `spelling.ts` | 调内/调外音级拼写、三度叠置和弦音拼写、调号升降号列表、音阶拼写 |
| `chord.ts` | `ChordSymbol` 构造、组成音、美化/ASCII 命名、移调、相等比较 |
| `roman.ts` | `analyzeChord`（keyFit / relation / roman）与 `functionLabel` |
| `index.ts` | 唯一公开入口 |
| `__tests__/*.test.ts` | 单元测试（pitch / key / chord 三组） |

## 3. 公开 API 摘要

- 音高：`pcOf`、`midiToFrequency`、`parseNoteName`、`noteNameToPc`、`pitchFromNoteName`、`pitchToNoteName`、`spellPcOnLetter`、`withPrettyAccidentals`、`defaultSpellPc`。
- 音程：`intervalName`。
- 调性：`createKey`、`keyFifths`、`prefersFlats`、`scalePcs`、`harmonicMinorPcs`、`keyDisplayName`、`majorDegreeOfPc`。
- 和弦：`ALL_QUALITIES`、`qualitiesForTier`、`qualityById`、`qualitySemitonePcs`、`qualityColorCounts`、`createChord`、`chordPcs`、`chordPcSet`、`formatChordSymbol`、`formatChordAscii`、`transposeChord`、`chordsEqual`。
- 拼写：`spellPcInKey`、`spellChordTones`、`spellScale`、`keySignatureAccidentals`。
- 分析：`analyzeChord`、`functionLabel`；类型 `KeySig`、`Mode`、`Tier`、`ChordSymbol`、`QualityDef`、`ChordRelation`。

## 4. 依赖与被依赖

- 依赖：无（仅 TypeScript 标准能力）；严格纯函数、无 DOM/React/Tauri。
- 被依赖：`recognition`（品质表、拼写、调性关系、和弦符号）；后续 `emotion`、`voicing`、`recommend`、`melody`、`export` 均可依赖本模块公开入口。

## 5. 数据流与关键不变量

- `pc = pitch % 12`（对负数取模安全）；`C4 = 60`。
- 三档为累计可见：基础 8 种 ⊂ 扩展 22 种 ⊂ 高阶 70 种；`qualityById` 对未知 id 抛出可读错误。
- 品质表版本：`QUALITY_TABLE_VERSION = 'v1.1'`（设计稿 2.3.2 / 2.1）。
- 拼写规则：调内音按调号字母；调外音降号调优先降号、升号调优先升号；♭II（三全音替代）一律降号；和弦音按三度叠置字母步数推导（如 B°7 → B D F A♭）。
- `analyzeChord`：调内（含大小调自然音阶、小调和声小调 V 与 vii°）keyFit = 1.0；副属/副导/三全音替代/变化属/借用 = 0.6；其它调外 = 0.3。
- `chordPcs` 去重升序；`ChordSymbol.rootName/bassName` 以 ASCII 存储，展示函数转为 ♭/♯。

## 6. 确定性

全部为纯函数，无缓存、无随机、无全局可变状态。

## 7. 测试与性能

- 测试位置：`src/theory/__tests__/`；覆盖音名解析、调号、音阶、70 品质表、拼写、罗马数字与功能标签。
- 性能：单次调性分析/拼写为微秒级；70 品质全枚举由 `recognition` 测试覆盖，整体远低于 5ms 识别预算。

## 8. 设计依据

- 设计稿 2.1–2.3、4.1、4.2.2、4.2.3、4.8.1、附录 A/B。
- ADR：`docs/adr/ADR-0001-engineering-baseline.md`、`ADR-0002-recognition-interpretations.md`。

## 9. 扩展指南

- **新增和弦品质**：在 `chord-dsl.ts` 的 `QUALITY_ROWS` 对应档位新增一行 `[id, suffix, tier, family, 'degree:semitones,...']`；若属变化属/属功能带第 6 列 `true`；同步更新 `docs/algorithms/recognition.md` 与校准记录，并补充识别黄金样例。挂留类和弦不要标为变化属（见 ADR-0002）。
- **新增调式**：在 `Mode`、`MODE_INTERVALS`、`MODE_FIFTHS_ADJ`、`MODE_NAMES` 添加，并在 `key.test.ts` 验证调号与相对主音。
- **新增调性关系**：在 `roman.ts` 的 `KeyRelation` / `KEY_FIT` / `classifyRelation` 扩展，并补充罗马数字规则与测试。
