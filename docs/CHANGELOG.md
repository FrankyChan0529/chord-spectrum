# 变更日志（CHANGELOG）

格式参考 Keep a Changelog。

## [1.1.7] - 2026-12-17

### Added

- 新增中文 PDF 使用说明书（9 页，含封面、产品简介、界面结构、快速上手、功能详解、导出分享、快捷键、数据隐私、FAQ 与版本边界）：`docs/和弦色谱ChordSpectrum_使用说明书.pdf`；同时发布到 Web 站点 `/ChordSpectrum-User-Manual.pdf` 供在线下载。

## [1.1.6] - 2026-12-17

### Fixed

- 修复 GitHub Pages 工作流 `pnpm/action-setup` 同时指定 `version: 10` 与 `packageManager: pnpm@10.34.10` 导致的 “Multiple versions of pnpm specified” 失败：移除 `version` 输入，由 `packageManager` 统一决定版本。

## [1.1.5] - 2026-12-17

### Changed

- GitHub Pages 工作流为 `actions/configure-pages@v5` 开启 `enablement: true`，首次运行可自动启用 Pages 站点，减少手动配置步骤。

## [1.1.4] - 2026-12-17

### Added

- **GitHub Pages 自动部署**：新增 `.github/workflows/deploy-pages.yml`，推送 `main` 或手动触发时自动执行类型检查、Web 单元测试、以 `/<仓库名>/` 为 base 构建并发布到 GitHub Pages；本地构建默认仍为根路径。
- Vite 配置支持 `VITE_BASE_PATH` 环境变量；`manifest`/图标改为相对路径以兼容子路径部署；新增 `.nojekyll`。

## [1.1.3] - 2026-12-17

### Added

- **更长旋律适配**：时间轴、旋律卷帘、情绪曲线按实际内容长度（含超出乐句/和弦范围的旋律）扩展，并支持横向滚动；旋律卷帘新增音域选择（C3–C5 / C4–C6 / C5–C7 / C3–C7）与未配和弦角色计数；总评在覆盖不完整时显示「部分未配和弦」。
- **和弦低声部适配**：`arrangeBlocks` 中低声部（最低音）移动加权平滑；开启「避让旋律」时有旋律的和弦块排列中心下移 4 个半音并保留半音碰撞/高于旋律惩罚；时间轴工具条新增「避让旋律」开关与低音预设选择（长根音 / 根-五交替 / 四分推进）。
- **低音轨跟随转位/斜线低音**：低音生成优先使用 `chord.bassPc`，其次按块 `voicing.inversion` 取对应和弦音（如 C/E 低音为 E），并保持相邻低音最近八度平滑。

### Fixed

- 旋律生成节奏随机源加入网格步索引，修复休止步复用同一随机值导致长旋律过于稀疏的问题；低张力时单音最大时值收敛为 2 拍。

### Tests

- 新增低声部重心下移、低音跟随转位、长旋律生成与范围延伸测试；合计 **195 项**测试通过（core 175、export 9、audio 4、web 7），浏览器 E2E 验证新增控件与生成音域切换。

## [1.1.2] - 2026-12-17

### Added

- **和弦库转位选项**：新增「自动（由声部进行决定）/ 原位 / 第一转位 / 第二转位 / 第三转位」选择，选项随品质音数动态生成并标注低音音名；预览显示对应斜线记号（如 C/E、G7/B）与实际排列音高；写入槽位时按所选转位自动排列并即时试听。
- 识别候选采用时自动保留转位/和弦内低音（如 C/E → voicing 第一转位）；时间轴和弦块新增转位标签（第一/第二/第三转位）。右侧检视器原有转位选择保留并与写入结果同步。

### Tests

- 新增转位模型测试：第一/第二转位低音音级、七和弦第三转位、斜线低音推导转位与非和弦低音回退；web 测试 6 项。

## [1.1.1] - 2026-12-17

### Fixed

- 修复选音识别钢琴键盘黑键被全局按钮内边距撑大、相互重叠的问题；键盘收敛为两八度 C3–B4（14 白键 + 10 黑键），黑键宽度小于白键且不再重叠，并优化明暗主题下的琴键渐变、按下态与悬停态。
- 识别候选置信度改为随排序单调不增，避免第 3 名因 margin 计算差异显示得比第 2 名更可信；新增回归测试（core 测试 172 项）。

## [1.1.0] - 2026-12-17

### Added

- **旋律独立试听**：新增 `playMelodyOnly(withChords?)`、旋律试听视图 `melodySoloPreviewProject`（不修改原项目），支持「仅旋律」与「旋律+和弦」两种试听范围；顶栏/状态栏/旋律面板同步显示试听状态横幅，可一键停止。
- **宿主 + 插件式工作台布局**：顶栏宿主控制区（分组化的项目/传输/文件操作、导出菜单）、左侧插件栏（识别 / 和弦库，可折叠）、中央编排区（固定时间轴 + 底部停靠页签：情绪曲线 / 旋律与贴合 / 推荐与重配，带贴合度与候选徽标）、右侧可折叠抽屉（检视器 / 导出与分享）、底部状态栏（保存状态、调式速度、块统计、旋律贴合、快捷键提示）。
- 新增界面状态层 `uiStore`（左插件、停靠页签、抽屉与折叠状态）与轻量内联 SVG 图标集；顶栏播放状态改为即时反馈（乐观更新，失败回滚）。

### Changed

- 旋律卷帘工具条新增「试听旋律 / 旋律+和弦 / 停止」独立试听按钮组；时间轴改为固定舞台头部与工具条。
- 优化紧凑布局与滚动：三栏区域独立滚动、最小支持 1180px 宽度、窄屏媒体查询压缩项目栏与按钮内边距。

### Tests

- Web 单元测试增至 5 项（新增旋律独立试听视图的轨道静音与不可变性断言）；浏览器 E2E 验证新布局、插件切换、停靠页签、抽屉、旋律独立试听横幅出现与停止清除。

## [1.0.0] - 2026-12-17

Web V1 交付：核心算法、导出、音频合成与工作台闭环。

### Added

- `@chordspec/core/project`：Project/ChordBlock/MelodyTrack/BassTrack 数据模型、默认项目、单声部不变量、结构校验与 `.csp.json` 往返。
- `@chordspec/core/emotion`：明暗 V × 张力 T 评分、语境修正、单调三次插值、实际/目标曲线采样与贴合度、12 个色彩走向预设。
- `@chordspec/core/voicing`：三/七/扩展和弦排列候选、转位、根音省略、声部进行动态规划与旋律避让。
- `@chordspec/core/melody`：逐音角色分类、跨和弦分段与延留碰撞、五档贴合度、曲线驱动旋律生成（5 预设、手动锚点保护、确定性）、动机检测。
- `@chordspec/core/recommend`：首和弦推荐、下一步推荐、束搜索「按曲线重配」与「为旋律配和弦」、Top 5 多样性去重、可解释理由与方案应用。
- `@chordspec/core/patterns`：4 种柱式 + 4 种分解伴奏、3 种低音预设、确定性随机与变体、一键填充（不改旋律）。
- `@chordspec/export`：MIDI（SMF Format 1，Conductor/Chords/Bass/Melody）、WAV（16/24-bit PCM 与 TPDF 抖动）、MusicXML 4.0、项目 JSON、分享文案、STORE ZIP 分享包、Demo 文件名。
- `@chordspec/audio`：13 种音色注册与采样回退、纯 TypeScript 离线立体声 PCM 合成（峰值限幅 −1 dBFS）、Web Audio 实时播放引擎（前瞻调度、80 声部上限、位置推导）。
- `apps/web`：React 19 + Vite + Zustand 工作台，包含选音识别钢琴键盘、和弦库、和弦时间轴、可拖拽情绪曲线编辑器、旋律卷帘、和弦检视器、推荐/重配面板、导出与快速分享面板、本地自动保存、撤销/重做、空格播放、快捷键；PWA manifest。
- 文档：`USAGE.md`、`API.md`、`DEPLOYMENT.md`、`runbooks/build-release.md`、`modules/core/README.md`。
- 测试：新增 65 项单元测试（合计 188 项），并通过浏览器端到端验收。

### Changed

- 根 `tsconfig.base.json` 增加 `paths`，Vite/Vitest 增加包别名，规避 Windows 非 ASCII 路径下 pnpm workspace junction 失效问题。
- 根脚本新增 `build` / `preview`；Web 应用纳入 `pnpm -r test`。

### Known Limitations

- 桌面 Tauri 2 客户端与三平台安装包、SF2/SFZ 导入、采样包下载、MusicXML 打谱软件人工导入验证属于 M3，尚未交付。

## [Unreleased]

### Added

- 工程基线：pnpm workspace（`packages/*`、`apps/*`）、TypeScript 严格模式、ESLint 质量门禁、Vitest 与覆盖率阈值。
- `@chordspec/core/theory`：音高与音名、音程、调式与调号、70 种品质三档表、拼写、和弦符号、调性关系与罗马数字。
- `@chordspec/core/recognition`：模板评分、转位/斜线、根音省略、排序、置信度、理由、冲突与信息不足、高阶提示。
- 测试：123 项单元测试（设计稿样例、70 品质原位回归、840 组原位性质测试）。
- 文档体系：CONTRIBUTING、roadmap、模块 README、算法说明、校准记录、ADR、runbook、lessons-learned、platform-matrix。
