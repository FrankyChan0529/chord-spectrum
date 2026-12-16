# 部署指南

## 1. 交付形态

- 当前交付为**可静态部署的 Web 应用（PWA manifest）**：Vite 构建产物位于 `apps/web/dist/`，任何静态文件服务器或 CDN 均可托管。
- 纯前端应用：无后端、无数据库、无账号；项目数据默认保存在浏览器 `localStorage`，可通过 JSON 导入/导出跨设备迁移。
- 桌面客户端（Tauri 2，Windows/macOS/Linux 安装包、SF2/SFZ 导入）属于设计稿 M3 范围，尚未包含在本版本构建产物中。

## 2. 环境要求

- 构建环境：Node.js ≥ 20（验证 v26.13.0）、pnpm 10（`npm i -g pnpm@10`）。
- 浏览器：近两年桌面版 Chrome / Edge / Firefox / Safari；最小工作区宽度 1180px。
- 操作系统：Windows / macOS / Linux（构建与使用均验证于 Windows；纯静态产物跨平台一致）。

## 3. 本地构建

```bash
pnpm install
pnpm --filter @chordspec/web typecheck
pnpm --filter @chordspec/web build
```

构建输出：

```
apps/web/dist/
├── index.html
├── manifest.webmanifest
├── icon.svg
└── assets/index-*.css / index-*.js
```

如需在子路径（如 `/chord-spectrum/`）部署，在 `apps/web/vite.config.ts` 设置 `base: '/chord-spectrum/'` 后重新构建。

## 4. 本地预览

```bash
pnpm --filter @chordspec/web preview    # http://localhost:4173
# 或开发模式
pnpm --filter @chordspec/web dev        # http://localhost:5173
```

## 5. GitHub Pages 自动部署（推荐）

仓库已内置工作流 `.github/workflows/deploy-pages.yml`：每次推送 `main` 分支或手动触发时，自动安装依赖、类型检查、运行测试，并以 `/<仓库名>/` 作为 base path 构建，发布到 GitHub Pages。

首次启用步骤：

1. 在 GitHub 新建空仓库（如 `chord-spectrum`，不要勾选 README/.gitignore/License），推送本仓库 `main` 与标签：
   ```bash
   git remote add origin https://github.com/<用户名>/chord-spectrum.git   # 已配置可跳过
   git push -u origin main --tags
   ```
2. 打开仓库 **Settings → Pages → Build and deployment**，将 **Source** 设为 **GitHub Actions**（Environments 中会自动出现 `github-pages`）。
3. 等待 **Actions → Deploy to GitHub Pages** 运行完成，访问：
   ```
   https://<用户名>.github.io/chord-spectrum/
   ```
   工作流通过 `${{ github.event.repository.name }}` 自动计算子路径（注入 `VITE_BASE_PATH` 环境变量给 Vite `base`），因此仓库改名后重新运行即可，无需修改代码。若后续绑定自定义域名，在 Pages 设置 Custom domain，并移除工作流中的 `VITE_BASE_PATH` 即可。

说明：
- 工作流只在 CI 构建时使用子路径 base；本地 `pnpm build` / `pnpm dev` 仍使用根路径 `/`，`http://localhost:4173` 预览不受影响。如需本地模拟 Pages 子路径，可执行 `MSYS_NO_PATHCONV=1 VITE_BASE_PATH=/chord-spectrum/ pnpm --filter @chordspec/web build`（Windows Git Bash 需加 `MSYS_NO_PATHCONV=1`，macOS/Linux 可省略），再用 `pnpm --filter @chordspec/web preview` 访问 `http://localhost:4173/chord-spectrum/`。
- `manifest.webmanifest`、`icon.svg` 均使用相对路径，`.nojekyll` 防止 GitHub Pages 的 Jekyll 处理静态产物；应用为单页应用且无前端路由，无需 404 回退。
- 项目数据保存在浏览器本地，Pages 仅托管静态文件，不涉及后端与数据上传。

## 6. 其他静态托管

将 `apps/web/dist/` 全部文件上传至任意静态托管（Nginx、对象存储 + CDN、Vercel、Netlify 等）。

Nginx 示例：

```nginx
server {
  listen 80;
  server_name chordspectrum.example.com;
  root /var/www/chord-spectrum;
  index index.html;
  location / {
    try_files $uri $uri/ /index.html;
  }
  # 可选：静态资源长缓存
  location /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
  }
}
```

- 建议启用 HTTPS（剪贴板 API、系统分享等能力在安全上下文可用；不可用时界面自动降级）。
- 不需要服务端重写规则（单页应用仅根路径），但配置 `try_files` 可保证任意路径回退到首页。

## 6. 安全与隐私

- 全部项目、音频、分享卡片与 ZIP 均在浏览器本地生成，不上传任何数据。
- 无第三方分析 SDK、无远程脚本；`index.html` 仅加载自身静态资源。
- 项目 JSON 导入执行结构校验与规范化；导出不会修改当前项目。
- 建议部署时设置基础安全响应头（CSP 可按需启用，注意 Vite 产物无内联脚本，除 `index.html` 中的内联 SVG 图标 data URI）。

## 7. 发布验收清单

```bash
pnpm check                                   # typecheck + lint + test（188 项）
pnpm --filter @chordspec/core test:coverage  # 核心覆盖率 ≥ 85% 行 / ≥ 80% 分支
pnpm --filter @chordspec/web build           # 生产构建
pnpm --filter @chordspec/web preview         # 浏览器冒烟验收
```

浏览器验收点（已在交付前通过）：工作台加载示例项目、选音识别并采用候选、下一和弦推荐、按曲线重配、生成/换一个旋律、为旋律配和弦并应用、导出 WAV Demo 与 PNG 分享卡片、控制台无错误。

## 8. 回滚

静态部署回滚只需将发布目录切回上一个构建产物或 Git 标签对应的 `dist`；本地历史版本通过 Git 标签 `v0.1.0` / `v0.2.0` / `v1.0.0` 追溯。
