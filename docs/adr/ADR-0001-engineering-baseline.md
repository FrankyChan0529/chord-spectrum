# ADR-0001：工程基线——pnpm workspace、TypeScript 严格模式与质量门禁

- 状态：Accepted
- 日期：2026-12-17
- 关联设计稿：0.2、7.1 ADR-2/8/10、7.2、7.11

## 背景

设计稿要求：纯 TypeScript 核心包（无 DOM/React/Tauri 依赖）、pnpm workspace 单仓库、ESLint 强制文件规模/复杂度/边界规则、Vitest 单元测试与覆盖率门槛、文档与代码同 PR。当前工作目录位于 Windows 中文路径下，需要确保 pnpm 安装与 workspace 链接稳定。

## 决策

1. 采用 `pnpm` workspace（`packages/*`、`apps/*`），根 `tsconfig.base.json` 开启 `strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax` 等严格选项。
2. 根 `eslint.config.js` 以 flat config 强制：单函数 ≤ 60 行、复杂度 ≤ 15、嵌套 ≤ 4、参数 ≤ 5、`import/no-cycle`、禁止 `any`、`core` 禁止导入 React/DOM/Tauri/上层包、`core` 算法文件 ≤ 400 行、测试文件 ≤ 550 行。
3. `packages/core` 以子路径公开入口导出：`@chordspec/core/theory`、`@chordspec/core/recognition`（后续继续追加 `emotion`、`voicing` 等），禁止跨模块深链。
4. `@chordspec/core` 测试使用 Vitest + v8 覆盖率，阈值行 ≥ 85%、分支 ≥ 80%。
5. `.npmrc` 指定 `store-dir=.pnpm-store` 与 `node-linker=hoisted`，并在 `package.json` 的 `pnpm.onlyBuiltDependencies` 允许 `esbuild` 构建脚本。

## 备选

- npm workspaces：可用但偏离设计稿 ADR-8 的 pnpm 约定；不作为默认。
- 默认 pnpm 隔离链接：在 Windows 非 ASCII 工作目录下创建 junction 出现目标路径乱码/失效（见 `lessons-learned.md`），故改用 hoisted 链接。

## 后果

- 正向：安装产物为真实目录，避免中文路径 junction 失效；依赖提升后与常见 Node 工具兼容。
- 代价：`.pnpm-store` 位于仓库内（已 gitignore），占用额外磁盘；换机后首次安装需重新下载/复制。
- 门禁由 `pnpm check`（typecheck + lint + test）统一执行。
