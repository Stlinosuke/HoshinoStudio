# AGENTS.md — HoshinoStudio Desktop 工程宪章与架构指南

> 本文件面向所有参与维护 `HoshinoStudio-Desktop` 的 AI 助手（Gemini / Antigravity、GPT / Codex 等）。
> **维护约定**：架构升级或目录结构变化时，必须同步更新本文件、`COLLAB_LOG.md` 与 `CHANGELOG.md`。

---

## 0. 协作工作流（先定方案，再动代码）

- **角色定位**：用户（Stlinosuke）担任策划与验收者；AI 负责全栈实现、验证与文档同步；支持 Gemini × GPT 交叉维护。
- **方案先行**：新增功能、重构或涉及 2 个以上文件改动前，先输出简短修改方案并获用户确认后再写代码。
- **Git 提交格式**：统一采用 Conventional Commits「**英文前缀: 简洁中文说明**」（如 `feat: 新增 xxx`、`fix: 修复 xxx`、`docs: 更新 xxx`）。
- **CHATLOG 持续同步**：每轮对话结束顺手更新 `CHATLOG.md`，连续同主题合并精炼。

---

## 1. Electron 安全与多工作区铁律

- **进程安全隔离**：BrowserWindow 必须启用 `contextIsolation: true`、`nodeIntegration: false`，渲染进程仅通过 `electron/preload.cjs` 暴露的受控 `window.hoshinoDesktop` API 与主进程通信。
- **动态多工作区原则**：严禁在代码中硬编码单一博客路径（如 `HoshinoHotel`）或个人用户名！所有核心引擎函数必须从当前激活的 `workspaceDir` 动态解析目录，且执行任何文件读写/删除前必须校验目标路径位于 `workspaceDir` 内部（防路径穿越）。
- **密钥与文章资产保护**：
  - AI API Key 统一存于**管理器目录的 `.env.local`**（开发期为 `HoshinoStudio-Desktop/.env.local`，已加入 `.gitignore`；打包后为 Electron `userData/.env.local`，并向下兼容读取工作区 `.env.local`），仅存于主进程内存，绝不写入浏览器 `localStorage`，绝不下发给渲染进程。
  - 修改桌面端代码时，未经明确允许，禁止修改用户工作区 `src/content/posts/` 下的文章资产。

---

## 2. 环境与避坑提醒

- **Windows Node 24 子进程规范**：严禁不带 shell 直接 `spawn('npm.cmd')`；调用工作区 Astro 请通过 `node` 直接运行 `<workspace>/node_modules/astro/astro.js`。
- **与博客仓库物理分离**：本工程为独立桌面客户端，可独立开源分享给同学；用户个人博客 `../HoshinoHotel` 保持私有与轻量，不安装 Electron 依赖。

---

## 3. 工程结构图

```text
HoshinoStudio-Desktop/
├── AGENTS.md               # 本文件：桌面端规则、安全边界与架构地图
├── COLLAB_LOG.md           # Gemini × GPT 多 AI 协作交接日志
├── CHANGELOG.md            # 独立 SemVer 版本日志（从 v1.0.0 起）
├── CHATLOG.md              # 人类 & AI 双用记忆恢复面板
├── README.md               # 启动与功能说明
├── package.json            # 依赖与启动脚本
├── electron/
│   ├── main.mjs            # Electron 主进程（无边框磨砂窗口 / 置顶固定 / 多工作区配置 / 原生右键菜单 / IPC）
│   ├── preload.cjs         # 安全预加载桥（contextBridge 暴露窗口控制与桌面原生能力）
│   ├── icon.svg            # 高对比度任务栏图标源图
│   └── icon.png            # 窗口与任务栏应用图标
├── core/                   # 动态多工作区核心引擎（所有函数接收 workspaceDir）
│   ├── workspace.mjs       # 工作区路径校验、.env.local 读取、Typora 启动
│   ├── posts.mjs           # 文章读写 / Front-matter / 字数统计
│   ├── images.mjs          # sharp 自动压 WebP / 图片引用扫描
│   ├── friends.mjs         # friends.json 读写
│   └── git.mjs             # 可视化 Git 分支管理 / 垂直时间线 / Diff / Stage / Commit / Push / Revert / Reset
├── server/
│   └── bridge.mjs          # 内嵌于主进程的 127.0.0.1 本地 HTTP 桥（零外部端口暴露，随机空闲端口）
└── renderer/               # FlClash 简约磨砂 / 液态玻璃多视图桌面前端
    ├── assets/logo.svg     # 原创单色镂空应用内品牌图标
    ├── i18n.js             # 简中 / 繁中 / English 多语言字典
    ├── index.html
    ├── studio.css
    └── app.js
```
