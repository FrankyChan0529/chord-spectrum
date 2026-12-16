# 构建与发布 runbook

## 1. 版本构建步骤

```bash
git clean -fd apps/web/dist packages/*/dist 2>/dev/null || true
pnpm install --no-frozen-lockfile
pnpm check
pnpm --filter @chordspec/core test:coverage
pnpm --filter @chordspec/web build
```

产物：`apps/web/dist/`（静态站点，可整体部署）。

## 2. 版本号与标签

- 版本遵循语义化：`v0.1.0` 工程基线；`v0.2.0` 识别可用；`v1.0.0` Web V1 交付（核心算法 + 导出 + 音频合成 + 工作台）。
- 发布时打附注标签：`git tag -a v1.0.0 -m "..."`。
- `docs/CHANGELOG.md` 保持 Keep a Changelog 风格，随发布更新。

## 3. 常见问题

- **pnpm 在中文路径下安装失败**：确认 `.npmrc` 中 `store-dir=.pnpm-store`、`node-linker=hoisted`；损坏的 `node_modules` 用 `cmd /c "rmdir /s /q node_modules"` 删除后重装。
- **workspace 依赖无法解析**：包间导入使用 `tsconfig.base.json` 的 `paths` 与 Vite/Vitest alias，不依赖 node_modules junction；新增包/子路径时同步更新三处配置。
- **浏览器无声音**：需用户手势解锁 AudioContext（点击播放）；无音频设备的无头环境只验证不报错。
- **导出体积**：首屏 JS 约 389 KB（gzip 126 KB），预算 ≤ 350 KB gzip 满足。

## 4. 后续 M3（桌面客户端）待办

- 接入 `apps/desktop`（Tauri 2）加载同一 Web 产物；
- Windows WebView2 / macOS WKWebView / Linux WebKitGTK 的音频与 Canvas 冒烟；
- 三平台安装包、签名/公证、`packages/platform` 原生能力适配（原生对话框、菜单、系统分享、打开文件夹）；
- SF2/SFZ 导入（Rust 侧解析）与采样包下载缓存；
- MusicXML 打谱软件导入验证（MuseScore / Dorico）与 XSD 校验。
