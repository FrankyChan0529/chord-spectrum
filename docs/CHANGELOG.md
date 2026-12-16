# 变更日志（CHANGELOG）

格式参考 Keep a Changelog。

## [Unreleased]

### Added

- 工程基线：pnpm workspace（`packages/*`、`apps/*`）、TypeScript 严格模式、ESLint 质量门禁（文件/函数规模、复杂度、深度、参数、循环依赖、`core` 依赖边界）、Vitest 与覆盖率阈值。
- `@chordspec/core/theory`：音高与音名解析、音程名称、调式与调号、70 种品质的三档和弦 DSL 表（基础 8 / 扩展 14 / 高阶 48）、拼写引擎、和弦符号构造/命名/移调/比较、调性关系与罗马数字、功能角色标签。
- `@chordspec/core/recognition`：和弦识别（模板评分、原位/转位/斜线低音、高阶根音省略、确定性排序、置信度、缺失/额外音与中文理由、冲突三音与信息不足、2 音级低音预览、高阶方向性提示）。
- 测试：123 项单元测试（设计稿典型样例、70 品质原位回归、840 组原位性质测试、移调不变性、斜线与边界用例）。
- 文档体系：`CONTRIBUTING.md`、`roadmap.md`、模块 README（theory / recognition）、`algorithms/recognition.md`、`calibration/recognition-v1.1.md`、ADR-0001/0002、`runbooks/dev-setup.md`、`lessons-learned.md`、`platform-matrix.md`。
