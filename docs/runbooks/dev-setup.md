# 开发环境 runbook（dev-setup）

## 1. 环境要求

- Node.js ≥ 20（当前开发验证：v26.13.0）
- pnpm 10（`npm i -g pnpm@10`）
- Git（当前验证：2.52）
- 操作系统：Windows / macOS / Linux；桌面端构建（M3）另需 Rust 与 Tauri 2 前置

## 2. 安装与常用命令

```bash
pnpm install                 # 依赖安装（.npmrc：store-dir=.pnpm-store、node-linker=hoisted）
pnpm typecheck               # 全仓 TypeScript 严格模式检查
pnpm lint                    # ESLint 质量门禁
pnpm test                    # 全部单元测试
pnpm --filter @chordspec/core test:coverage   # core 覆盖率（行 ≥85% / 分支 ≥80%）
pnpm check                   # typecheck + lint + test
```

## 3. Windows 中文路径下 pnpm 故障处理

症状：`EBUSY: resource busy or locked, symlink '...\Desktop\和弦' -> '...\pnpm\store\v10\projects\...'`，或 `node_modules/@types/node` 等 junction 目标失效（`node_modules\.ignored_*` 残留）。

原因：pnpm 默认隔离链接在非 ASCII 路径下创建 junction 失败/失效。

处理：
1. 确认 `.npmrc` 包含：
   ```ini
   store-dir=.pnpm-store
   node-linker=hoisted
   ```
2. 如已有损坏的 `node_modules`，用 Windows 命令删除（避免跟随 junction）：
   ```bat
   rmdir /s /q node_modules
   ```
3. 重新执行 `pnpm install`；确认 `node_modules/@types/node/package.json` 可读。
4. 确认 `pnpm-workspace.yaml` 已包含 `apps/*` 与 `packages/*`，根 `package.json` 的 `pnpm.onlyBuiltDependencies` 含 `esbuild`。

## 4. 质量门禁说明

- ESLint 规则位于根 `eslint.config.js`，阈值对应 `docs/CONTRIBUTING.md` 与设计稿 7.11.3。
- 测试文件以 `*.test.ts` 置于各模块 `__tests__/`；共享夹具放 `fixtures.ts`。
- 覆盖率阈值配置在 `packages/core/vitest.config.ts`。

## 5. 当前阶段验证记录（v1.0.0）

- `pnpm typecheck`：通过（core / export / audio / web）
- `pnpm lint`：通过（0 error / 0 warning）
- `pnpm test`：188 项测试通过（core 171、export 9、audio 4、web 4）
- `pnpm --filter @chordspec/core test:coverage`：通过阈值（行 ≥ 85%、分支 ≥ 80%）
- `pnpm build`：Web 生产构建通过（`apps/web/dist`，首屏 JS gzip ≈ 126 KB）
- `pnpm dev`：http://localhost:5173；`pnpm preview`：http://localhost:4173
- 浏览器 E2E：加载、选音识别、采用、下一和弦推荐、按曲线重配、生成/换一个旋律、为旋律配和弦并应用、WAV Demo、PNG 分享卡片均通过且无控制台错误
