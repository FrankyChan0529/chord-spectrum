# 平台支持矩阵与验收记录

依据设计稿 7.10。当前版本交付 Web 应用；桌面端（M3）逐项验证后归档。

| 平台 | 最低支持 | 运行时 | 当前状态 |
|---|---|---|---|
| Windows | Windows 10 1909+ / 11（x64） | WebView2（Evergreen） | 开发环境 Windows；Web 构建与浏览器 E2E 通过；Tauri 壳待 M3 |
| macOS | macOS 12+（Intel + Apple silicon） | WKWebView | 待 M3 构建与验证 |
| Linux | Ubuntu 22.04/24.04 LTS、Fedora 40+、Debian 13+（x86_64） | WebKitGTK（webkit2gtk-4.1） | 待 M3 构建与验证 |
| Web | 近两年桌面版 Chrome / Edge / Firefox / Safari | 浏览器引擎 | 静态构建通过；在 Chromium 浏览器完成端到端验收 |

## 核心一致性验证（当前）

- `packages/core` 为纯 TypeScript、无平台分支；识别/情绪/排列/旋律/推荐/伴奏在同一输入下结果确定一致。
- `packages/audio` 离线 PCM 合成与 `packages/export` 编码为纯 TS，跨平台一致；实时播放基于 Web Audio（`WebAudioEngine`）。
- 浏览器 E2E 已验证工作台主流程与导出分享路径（Chromium）。

## M3 待办（桌面三平台）

- Tauri 2 壳接入 `apps/web/dist`，加载同一前端产物与核心包；
- WebView2 / WKWebView / WebKitGTK 的 AudioContext 延迟、离线渲染采样率、Canvas 60fps、DPR/缩放、IME、系统深浅色；
- 原生菜单/对话框/系统分享/打开文件夹/通知/单实例/文件关联（`packages/platform` 适配层）；
- 三平台安装包（MSI/NSIS、DMG 公证、AppImage/.deb）、签名与自动更新评估；
- SF2/SFZ 导入（Rust 侧）与采样包下载缓存；
- 同一黄金项目在 Web 与三平台的识别/推荐/旋律/贴合度/导出结果对比与归档。
