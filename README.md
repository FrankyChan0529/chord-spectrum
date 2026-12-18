# 和弦色谱 ChordSpectrum

可视化、可试听、可解释的和弦与旋律编曲工作台。设计基线见 [和弦编曲工具设计稿.md](./和弦编曲工具设计稿.md)（v1.1）。

## 功能概览

- **选音识别**：屏幕钢琴键盘选音，Top 3 候选、置信度、覆盖/缺失/多余音、中文理由、冲突提示、2 音级预览、高阶方向性提示；选中候选时键盘以高亮点标出和弦音。
- **和弦库与检视对比**：根音钢琴选根音 + 家族筛选 + 两列品质列表，按当前档位与上下文排序 Top 3 参考（含理由），支持试听（品质卡右侧内置试听按钮）、转位与写入槽位；点击时间轴已有和弦的小节会自动同步根音与品质，双击和弦块直接切到和弦库并编辑该和弦；单击参考卡/品质项或识别候选，会在右侧检视器下方分区分析，并显示与当前小节和弦的 ΔV、ΔT、共同音对比；双击可快速添加到首个空小节或选中小节。和弦块右上角为锁/删除与「试听当前块」按钮，检视器支持八度 ±1 调整。
- **和弦时间轴与排列**：常用和弦模板（卡农、流行 4536251、经典 1645、爵士 ii–V–I 等，4/8/16 小节，按调性移调；空和弦区直接套用、非空弹窗确认替换）、0.5–3.2 排列风格（smooth/close/open/rootless）、转位、声部进行 DP 与旋律避让；锁定/删除/试听。
- **情绪模型与曲线**：明暗 V × 张力 T 评分、语境修正、实际/目标双曲线、可拖拽目标曲线、12 个色彩走向预设、贴合度评分。
- **推荐与重配**：左侧「推荐」插件内分单步推荐/整句重配；可选择推荐依据（均衡/曲线/旋律/衔接/新颖），统一 0–100 推荐分与分项（含「后接」），按曲线重配、为旋律配和弦（束搜索 Top 5、多样性去重、锁定保留、A/B 还原）。**选中小节即自动给出 Top 5 单步候选**（打开单步页签亦自动补一次），自动识别首和弦/续接，非首和弦可切换「只看前面」（单边）与「前后都看」（兼顾后续和弦）；**关键小节与首和弦等价，作为乐句切分基点**（时间轴标尺显示「关键」角标），前置和弦不并入该乐句。单步推荐按最新上下文静默重算、不提示过期；整句方案过期会提示重新生成。推荐卡片可进入检视器对比，单击检视、双击直接采用/应用（与和弦库一致）。
- **伴奏与低音**：4 柱式 + 4 分解、换一个变体、确定性随机、三种低音预设；切换伴奏型/低音型/低音轨/避让旋律或执行自动排列后自动填充，不改旋律。
- **旋律**：手动卷帘编辑（1/8 网格、单声部；按住拖动连续写旋律、拖动音符右边缘调整时值、悬停显示音高）、5 个生成预设（节奏动机 + 乐句轮廓 + 模进/倒影变体）、密度/结尾/曲线来源、手动锚点保护、动机检测；时间轴支持「增加小节」（上限 32 小节）。
- **音色与音量**：伴奏 / 旋律 / 低音轨独立启用、静音、音色选择（仅列实际发声音色）与音量调整（-24 ～ +6 dB）。
- **全局悬浮提示**：悬停或聚焦控件即时显示功能与快捷键说明。
- **旋律—和弦贴合度**：逐音角色、五档总评、未配和弦/部分覆盖、冲突清单与延音碰撞。
- **播放与导出**：Web Audio 实时播放（前瞻调度），时间轴试听选择标尺（任意小节或 1/8 拍位置设为起点/范围；主播放与 Space 跟随选择；暖色「取消区间选择」位于工具栏「定位」信息旁，定位尺独占整行），时间轴与旋律卷帘**横向滚动联动**并共享选区/播放头（各自显示选区带、播放时自动跟随，参考 Adobe Audition），播放定位条常显（含首尾任意进度），旋律独立试听（仅旋律 / 旋律+和弦），MIDI（SMF Format 1，每轨独立通道与有效音色映射）、WAV 混音/分轨（离线合成与实时试听音色一致）、MusicXML 4.0、项目 JSON、快速 Demo WAV、分享文案、PNG 分享卡片、ZIP 分享包；支持导入项目 JSON 与 MIDI 工程（提取和弦槽位与旋律轨）；项目自动保存与撤销/重做。
- **说明书**：顶栏「说明书」按钮直达 PDF 使用说明书（v1.2.28）。
- **宿主式工作台布局**：顶栏宿主控制区、左侧插件栏（识别/和弦库/推荐/音色，可折叠；面板吸顶头固定标题与顶部选项：根音/品质/键盘、页签/依据/生成按钮）、中央编排区（时间轴 + 底部停靠页签：旋律与贴合/情绪曲线，默认显示旋律）、右侧抽屉（检视器/导出与分享）与底部状态栏；按钮统一渐变高光、悬停提亮与按压缩放/内阴影反馈。

## 快速开始

```bash
pnpm install
pnpm --filter @chordspec/web dev        # http://localhost:5173
# 或构建并预览静态产物
pnpm --filter @chordspec/web build
pnpm --filter @chordspec/web preview    # http://localhost:4173
```

质量门禁：

```bash
pnpm check                              # typecheck + lint + 228 项单元测试
pnpm --filter @chordspec/core test:coverage
```

## 仓库结构

```
apps/web                  React 19 + Vite + Zustand 工作台（可静态部署的 PWA）
packages/core             theory / recognition / project / emotion / voicing / melody / recommend / patterns
packages/export           MIDI / WAV / MusicXML / JSON / 分享文案 / ZIP
packages/audio            音色注册 / 纯 TS 离线 PCM 渲染 / Web Audio 实时引擎
docs                      使用说明 / API / 部署 / 架构 ADR / 模块 README / 算法与校准 / 里程碑
```

## 文档入口

- [PDF 使用说明书](./docs/和弦色谱ChordSpectrum_使用说明书.pdf)（在线下载：https://frankychan0529.github.io/chord-spectrum/ChordSpectrum-User-Manual.pdf）
- [使用说明 USAGE](./docs/USAGE.md)
- [API 接口文档](./docs/API.md)
- [部署指南 DEPLOYMENT](./docs/DEPLOYMENT.md)
- [贡献规范 CONTRIBUTING](./docs/CONTRIBUTING.md)
- [开发路线图 roadmap](./docs/roadmap.md)
- [核心模块说明](./docs/modules/core/README.md)、[theory](./docs/modules/core/theory/README.md)、[recognition](./docs/modules/core/recognition/README.md)
- [开发环境 runbook](./docs/runbooks/dev-setup.md)、[构建发布 runbook](./docs/runbooks/build-release.md)
- [变更日志](./docs/CHANGELOG.md)、[经验沉淀](./docs/lessons-learned.md)、[平台矩阵](./docs/platform-matrix.md)

## 部署到 GitHub Pages

仓库内置 [.github/workflows/deploy-pages.yml](./.github/workflows/deploy-pages.yml)：推送到 `main` 后自动运行测试并以 `/<仓库名>/` 为 base 构建、发布到 GitHub Pages。首次使用请在仓库 **Settings → Pages → Source** 选择 **GitHub Actions**；详细步骤见 [DEPLOYMENT.md](./docs/DEPLOYMENT.md#5-github-pages-自动部署推荐)。

## 已知边界（M3 待办）

桌面客户端（Tauri 2 三平台安装包、原生菜单/对话框/系统分享、SF2/SFZ 导入）、采样包下载管理、MusicXML 打谱软件导入验证与三平台音频/Canvas 验收尚未包含在本版本；当前交付为可直接静态部署运行的 Web 应用。
