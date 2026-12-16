# 平台支持矩阵与验收记录

依据设计稿 7.10。当前处于 M1 开发阶段，以下为基线目标；桌面端与 Web 端兼容性验证在 M3 逐项执行并归档结果。

| 平台 | 最低支持 | 运行时 | 当前状态 |
|---|---|---|---|
| Windows | Windows 10 1909+ / 11（x64） | WebView2（Evergreen） | 开发环境 Windows；桌面壳待 M3 接入 |
| macOS | macOS 12+（Intel + Apple silicon） | WKWebView | 待 M3 验证 |
| Linux | Ubuntu 22.04/24.04 LTS、Fedora 40+、Debian 13+（x86_64） | WebKitGTK（webkit2gtk-4.1） | 待 M3 验证 |
| Web | 近两年桌面版 Chrome / Edge / Firefox / Safari | 浏览器引擎 | 待 M1 Web 应用落地后验证 |

## 核心一致性验证（M1 阶段）

- `packages/core` 为纯 TypeScript、无平台分支；识别与乐理在任意 JS 运行时结果一致。
- 后续将通过黄金样例在 Windows / macOS / Linux / Web 上比对识别、推荐、旋律、贴合度与导出结果。

## 已知差异与待办

- 无（M3 前持续更新）。
