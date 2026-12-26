# Changelog

All notable changes to **HoshinoStudio Desktop** will be documented in this file.
本项目由用户策划，并由 **Gemini & GPT 交叉维护**（交接上下文见 [COLLAB_LOG.md](./COLLAB_LOG.md)）。

## [1.0.0] - 2026-12-26 [by Gemini]

### Changed
- 开源发布前全面清理源码中残留的个人工作区路径、默认作者名与个人域名硬编码，并将 `CHATLOG.md` 移出 Git 跟踪仅保留本地。

### Added
- 正式从个人博客仓库独立拆分，成立 **HoshinoStudio Desktop** 独立 Electron 桌面端工程。
- **Windows 11 亚克力磨砂 + 液态玻璃 UI**：主窗口启用系统级 `backgroundMaterial: 'acrylic'`，搭配半透明液态玻璃卡片与明暗主题切换。
- **动态多工作区支持**：顶部一键通过系统原生文件夹选择框切换任意本地 Astro 博客目录（自动记忆上次工作区，绝不写死单一路径）。
- **原生右键菜单**：在 CodeMirror 编辑区与右侧实时预览区选中文字后直接右键，弹出系统级原生菜单执行加粗/斜体/下划线/删除线/代码/高亮/黑幕、AI 润色/扩写/精简/追问及插入专属组件。
- 完整继承五合一中控台能力：降噪高亮与折叠编辑器、极简一行工具栏 + 组件分类浮层、`/` 斜杠菜单、7 大卡片点预览可视化编辑、图库引用扫描、友链管理、可视化 Git Diff 审阅与 AI 总结 Commit Message。
- 严格遵循安全隔离：`contextIsolation: true`、`nodeIntegration: false`，内嵌本地桥绑定 `127.0.0.1` 随机空闲端口，API Key 仅读取当前工作区 `.env.local`。
