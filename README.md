# 和弦色谱 ChordSpectrum

可视化、可试听、可解释的和弦与旋律编曲工作台。设计基线见 [和弦编曲工具设计稿.md](./和弦编曲工具设计稿.md)（v1.1）。

## 当前进度

- 已落地工程基线：pnpm workspace、TypeScript 严格模式、Vitest、ESLint 质量门禁（文件/函数规模、复杂度、深度、参数、循环依赖）。
- 已实现 `@chordspec/core` 的 `theory`（音高/音程/调式/70 种和弦品质/拼写/级数分析）与 `recognition`（模板评分、斜线/转位、根音省略、冲突与信息不足处理、理由与高阶提示）。

## 常用命令

```bash
pnpm install        # 安装依赖（.npmrc 指定本地 store 与 hoisted 链接）
pnpm typecheck      # 全仓类型检查
pnpm lint           # ESLint 质量门禁
pnpm test           # 单元测试
pnpm test:coverage  # 覆盖率（core 阈值 行 85 / 分支 80）
pnpm check          # typecheck + lint + test
```

文档入口：[CONTRIBUTING.md](./docs/CONTRIBUTING.md)、[模块文档](./docs/modules/)、[里程碑](./docs/roadmap.md)、[开发环境 runbook](./docs/runbooks/dev-setup.md)。
