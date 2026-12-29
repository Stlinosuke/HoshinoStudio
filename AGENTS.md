# AGENTS.md — HoshinoStudio Desktop 工程宪章与架构指南

> 本文件面向所有参与维护 `HoshinoStudio` 的 AI 助手（Gemini / Antigravity、GPT / Codex 等）。
> **维护约定**：架构升级或目录结构变化时，必须同步更新本文件、`COLLAB_LOG.md` 与 `CHANGELOG.md`。

---

## 0. 协作工作流（先定方案，再动代码）

- **角色定位**：用户（Stlinosuke）担任策划与验收者；AI 负责全栈实现、验证与文档同步；支持 Gemini × GPT 交叉维护。
- **方案先行**：新增功能、重构或涉及 2 个以上文件改动前，先输出简短修改方案并获用户确认后再写代码。
- **Git 提交格式**：统一采用 Conventional Commits「**英文前缀: 简洁中文说明**」（如 `feat: 新增 xxx`、`fix: 修复 xxx`、`docs: 更新 xxx`）。
- **CHATLOG 持续同步**：每轮对话结束顺手更新 `CHATLOG.md`，连续同主题合并精炼。

### 里程碑与历史查询

- 当前维护基线为 `v2.1.0-beta.2`。用 `git log main --first-parent --oneline` 查看精简后的里程碑。后续同一版本的实现、验证与版本说明尽量在推送前整理成一条提交。
- 2026-12-28 整理了截至 `v2.0.4` 的历史。既有标签仍指向原提交，旧提交号可从标签历史查询。核对历史版本时比较 Git 树或文件内容，不能只比较提交号。
- 旧克隆同步前先保存本地改动，检查分支分叉，避免将旧历史重新合入 main。此次整理的授权仅限本轮，后续改写已发布历史需另行确认。

---

## 1. Electron 安全与多工作区铁律

- **进程安全隔离**：BrowserWindow 必须启用 `contextIsolation: true`、`nodeIntegration: false`，渲染进程仅通过 `electron/preload.cjs` 暴露的受控 `window.hoshinoDesktop` API 与主进程通信。
- **动态多工作区原则**：严禁在代码中硬编码单一博客路径（如 `HoshinoHotel`）或个人用户名！所有核心引擎函数必须从当前激活的 `workspaceDir` 动态解析目录，且执行任何文件读写/删除前必须校验目标路径位于 `workspaceDir` 内部（防路径穿越）。
- **密钥与文章资产保护**：
  - AI API Key 统一存于**管理器目录的 `.env.local`**（开发期为 `HoshinoStudio/.env.local`，已加入 `.gitignore`；打包后为 Electron `userData/.env.local`，不读取博客配置或 `.env`），仅存于主进程内存，绝不写入浏览器 `localStorage`，绝不下发给渲染进程。
  - 修改桌面端代码时，未经明确允许，禁止修改用户工作区 `src/content/posts/` 下的文章资产。

---

## 2. 环境与避坑提醒

- **Windows Node 24 子进程规范**：严禁不带 shell 直接 `spawn('npm.cmd')`；调用工作区 Astro 请通过 `node` 直接运行 `<workspace>/node_modules/astro/astro.js`。
- **与博客仓库物理分离**：本工程为独立桌面客户端，可独立开源分享给同学；用户个人博客 `../HoshinoHotel` 保持私有与轻量，不安装 Electron 依赖。

---

## 3. 工程结构图

```text
HoshinoStudio/
├── AGENTS.md               # 本文件：桌面端规则、安全边界与架构地图
├── COLLAB_LOG.md           # Gemini × GPT 多 AI 协作交接日志
├── CHANGELOG.md            # 独立 SemVer 版本日志（从 v1.0.0 起）
├── CHATLOG.md              # 仅本地保留的记忆恢复面板，已被 Git 忽略
├── README.md               # 启动与功能说明
├── package.json            # 依赖与启动脚本
├── electron-builder.yml    # Windows x64 安装版与便携版配置
├── build/icon.ico          # 多尺寸 Windows 图标
├── scripts/audit-package.mjs # ASAR、原生依赖与发行完整性审计
├── scripts/package-portable.mjs # 7-Zip 封装及逐项哈希比对
├── scripts/release.mjs      # 按版本归档 Setup、ZIP 与校验清单
├── scripts/verify-portable.ps1 # Windows Shell 普通与遮挡启动验收
├── tests/package.test.mjs   # 路径、ZIP 完整性与校验清单回归
├── electron/
│   ├── main.mjs            # Electron 主进程（Windows 单层一体标题栏 / 路径分流 / 运行环境体检 / 置顶固定 / 多工作区配置 / 多语原生右键菜单 / IPC）
│   ├── desktop.mjs         # 原生标题栏叠加参数，字体由渲染层 queryLocalFonts() 探测
│   ├── preload.cjs         # 安全预加载桥（contextBridge 暴露窗口控制与桌面原生能力）
│   ├── icon.svg            # 高对比度任务栏图标源图
│   └── icon.png            # 窗口与任务栏应用图标
├── core/                   # 动态多工作区引擎、应用路径与系统环境
│   ├── app-paths.mjs       # 应用配置、密钥、日志与壁纸路径
│   ├── runtime.mjs         # 系统工具路径解析与版本探测
│   ├── deps.mjs            # 包管理器锁文件识别、单次镜像参数拼装、进程树终止、端口探测与预览故障分类
│   ├── workspace.mjs       # 工作区路径校验、管理器 .env.local 读取、Typora 启动
│   ├── posts.mjs           # 文章读写 / Front-matter / 字数统计
│   ├── images.mjs          # sharp 自动压 WebP / 图片引用扫描
│   ├── friends.mjs         # friends.json 读写
│   ├── logger.mjs          # 后台调试日志（自动脱敏密钥，开发态项目根目录、打包态 userData 下的 debug/logs）
│   └── git.mjs             # 可视化 Git 分支管理 / 垂直时间线 / Diff / Stage / Commit / Push / Revert / Reset
├── server/
│   └── bridge.mjs          # 内嵌于主进程的 127.0.0.1 本地 HTTP 桥（零外部端口暴露，随机空闲端口）
├── tests/app-paths.test.mjs # 路径隔离及日志故障测试
├── tests/runtime.test.mjs   # 工具解析、版本、超时与缓存
├── tests/deps.test.mjs      # 包管理器识别、镜像隔离、预览诊断规则与进程树终止测试
├── tests/i18n.test.mjs     # 三语字典对齐、HTML/JS 键名与防硬编码中文静态检查
├── tests/workbench.test.mjs # 偏好、文章与媒体、分支合并与本地仓库发布回归
├── tests/preview.test.mjs  # 预览源码区间、移动与语法保护回归
└── renderer/               # FlClash 风格桌面前端，提供柔光、冰晶和磨砂浮层
    ├── assets/logo.svg     # 原创单色镂空应用内品牌图标
    ├── i18n.js             # 简中 / 繁中 / English 多语言字典
    ├── index.html          # 窗口栏、导航、写作台与管理页面
    ├── preferences.js     # 主进程和渲染层共享的偏好白名单
    ├── publishing.js      # 提交说明、差异摘要和时间线轨道计算
    ├── workbench.css      # 设置、版本页、通知与指针光效
    ├── studio.css          # 表面层级、界面材质和 1160 / 1280 px 响应式布局
    ├── preview.js          # Marked 扩展、KaTeX 渲染与源码区间移动
    └── app.js              # 工作区切换、文章编辑、列表筛选与 Git 状态展示
```

## 4. 写作与工作区的数据流

- `app.js` 以 ES 模块加载 `preview.js`。Marked 解析时记录媒体、段落及常见块级元素（标题、列表项、引用、代码块、表格）的源码区间与行号（`data-source-line`/`start`/`end`），拖放仅更新编辑器缓冲区，保存仍走 `saveCurrent`。双击普通块（受 `prefs.previewJump` 控制）或预览区原生右键菜单「定位到源码」（常驻可用，主进程 IPC `jump-source`）可定位至左侧编辑器对应行并高亮闪动；双击公式仍优先打开 KaTeX 弹窗。公式弹窗的 KaTeX 预览独立于正文，应用时检查文章与源码是否变化。AI 页只读渲染。
- 修改预览解析时执行 `node --test tests/preview.test.mjs`，覆盖重复内容、代码示例、相邻图片、引用链接与扩展块级元素源码行号。
- 受控依赖安装与预览诊断通过 `core/deps.mjs` + `server/bridge.mjs`（`/api/deps/*` 与 `/api/preview/diagnose`、`POST /api/preview/start`）实现：严禁隐式安装、严禁修改全局 `~/.npmrc` 或项目 `.npmrc`；Windows 下中止安装或清理预览进程统一使用 `taskkill /PID /T /F` 进程树终止；安装日志与诊断日志统一经 `core/logger.mjs` `sanitizeText()` 脱敏。

- `window:setListWidth` 仅接受主帧提交的 200–420 整数，宽度由桌面配置跨启动保存。窄窗沿用抽屉。
- 文章打开、定位与选择应用由主进程检查当前工作区文章目录、真实路径和文件类型。另允许打开已登记的工作区目录、管理器密钥目录及对应配置文件、调试日志目录（`debug/logs`）。

- 主进程的 `workspace:pick` 只返回选择的路径。渲染端在选择完成后、实际激活前检查所有未保存内容，再通过 `POST /api/workspace` 或 `POST /api/workspaces/activate` 激活工作区。窗口关闭时主进程拦截 `close` 并通过 `window:request-close` 通知渲染端弹出应用内玻璃确认框，用户确认后经 `window:confirm-close` 关闭窗口。
- 写作台的保存按钮和 Ctrl+S 共用 `saveCurrent`。未切换草稿状态时使用 `keep`。写入完成后，只有编辑版本与提交请求时一致才能清除未保存标记。
- `/api/git/status` 的 `available` 区分仓库不可用和无改动。`ahead` 只在可以读取上游跟踪分支时显示。部署结果需要平台提供，不能从提交或推送推断。

- 版本页文件勾选只保存在渲染层。提交时传入当前分支与路径列表，服务端校验后以字面路径提交所选文件的磁盘内容。未选择的暂存文件保留。草稿合并仅限干净的 main 或 master 分支。
- 草稿合并由 `core/git.mjs` 的 `mergeDraft` 校验干净主分支和候选草稿。合并遇到冲突时先收集冲突文件并尝试中止合并，`server/bridge.mjs` 返回 HTTP 409 和 `MERGE_CONFLICT`。`renderer/app.js` 展示三语弹窗，可取消或按 `-X theirs`（草稿优先）、`-X ours`（主分支优先）重试。策略只处理冲突部分，仍需保留非冲突改动。
- 日常角标走 `/api/git/status?brief=1`。版本与部署页的只读 Git 路由（状态快照、历史、分支、提交详情、Diff、部署配置）使用 `core/git.mjs` 的异步并发函数（`status --porcelain=v2` + `for-each-ref` + 非阻塞 `execFile`），写操作维持原有同步串行校验。前端以工作区级快照缓存与空闲预热实现首帧秒开，HEAD 变化或执行变更操作后失效细节缓存。历史按工作区与范围刷新，最多返回 100 条。运行 `node --test` 使用临时仓库和本地裸仓库回归。

## 5. 界面材质与持久化

- `renderer/studio.css` 的常驻控件和分组卡片用渐变、底色与内阴影表现材质。正文与预览保留独立底板。实时模糊仅用于 `.glass-surface` 浮层与小样、覆盖内容的抽屉和壁纸上的顶栏、导航及侧栏。列表滚动项不单独添加模糊或光效监听。
- `initMaterials` 绑定静态控件，`showMenu` 给动态菜单绑定 `trackGlass`。滑块拖动时仅更新小样，确认后统一更新根变量并保存。性能模式暂停实时模糊与指针光效，保留用户调节值。
- 本地桥每次启动使用随机端口。材质通过 `window:getState` 和 `window:setMaterial` 跨启动读写，保存在当前数据目录的 hoshino-studio-config.json。主进程只接受应用主帧传入的 `soft`、`crystal`、`frosted`。可选的 `glass` 对象由 `parseGlassOptions` 校验，含整数 `transparency`（0–80）、`blur`（0–32）以及布尔值 `highlights`、`performance`。当前来源的 `localStorage` 用于首屏与旧偏好兼容，旧值 `liquid` 对应 `soft`。
- `window:preferences` 将偏好白名单写入现有配置。JSON 迁移包含写作、媒体、外观、字体映射（`fontMap` 与旧版 `fonts` 索引兼容）、默认模型等选项，排除工作区列表、服务地址和密钥。导入时同步校验材质和字体选项。
- Windows 下主窗口通过 `electron/desktop.mjs` 采用 `titleBarStyle: 'hidden'` + `titleBarOverlay`（透明底色、高度 44px、不透明宿主），保留 DWM 原生圆角、阴影、最大化动画与 Snap Layouts，左上角保留品牌图标与圆角胶囊工作区按钮，右侧通过 `env(titlebar-area-width)` 自适应避让系统三键；`html.native-titlebar` 隐藏自绘三键，玻璃材质保留在应用内。
- 字体系统通过动态 `@font-face` + `unicode-range` 隔离中英文（默认 `Google Sans / Segoe UI` + `MiSans`，编辑器 `JetBrains Mono` + `MiSans`）。严禁调用子进程（如 `powershell.exe`）枚举字体；首次打开字体菜单通过 Chromium `window.queryLocalFonts()` 懒加载并缓存（主进程 `defaultSession` 仅对本地 `127.0.0.1` 来源静默放行 `local-fonts` 权限），不可用时降级至纯前端 Canvas 预设探测。下拉框采用「推荐字体（未搜索时隐藏未安装项）+ 其他本机字体（中文槽位 CJK 优先排序）」，支持中英文别名检索、`fontMap` 持久化及内层 `.select-scroll` 滚动。
- `switchView` 只切换可见性，保持页面底板不动。工作区切换复用 `#ws-transition` 全窗遮罩。设置导航的末栏补白按最后一个子元素测量，调整分组时应保留末栏内容在容器末尾。
- `askConfirm` 使用独立的原生 `#confirm-dialog`。需要阻止异步重复操作时传入 `run` 或使用 `confirmTask`。`#text-dialog` 保留给输入和普通提示。更新版本时同步检查三语 `pref.notes`。
- 根目录执行 `npm run check` 检查桌面端语法。视觉与交互回归使用临时博客和隔离的 Electron 用户配置。


## 6. Windows 打包与环境体检

- 使用 app.isPackaged 选择业务数据根目录。开发态为项目根目录，发行版统一使用 Electron userData。保留原配置，不跨环境迁移，不回退到安装目录。静态资源按模块相对路径读取。
- 系统 Node.js 和 Git 共用 core/runtime.mjs 解析结果。Astro 预览和构建显式设置工作区 cwd，禁止使用 Electron 的 process.execPath 启动 Astro。Windows 体检经系统 Node.js 执行 npm-cli.js。
- 主帧通过 preload 调用 checkRuntime、refreshRuntime 和 openDataDirectory。体检按需并发，单项 3 秒超时，缓存 5 分钟。
- 运行 npm run dist:dir 试跑，npm run dist 生成 Setup EXE 与 Portable ZIP，核验自动包体审计、sharp、临时博客预览、三语设置和卸载数据保留。避免提交 dist、开发配置、壁纸和密钥。
- 正式发行目录为 dist/release/版本号/，保留单层 HoshinoStudio/ ZIP 根目录，SHA256SUMS.txt 包含两项。分发前在同一轮构建上运行 npm run audit:package。
- 本地保留 dist/win-unpacked 供审计比对，旧版产物和对应校验清单放入 dist/archive/版本号/。清理构建副本前先核对哈希。build/icon.ico 是打包输入，需纳入版本管理。
- 关闭已有实例后运行 npm run verify:portable，记录三次普通启动的窗口可见与客户区首次绘制时间。该专项验收从发行 ZIP 解压，使用 Windows Shell 和默认配置，不附加调试器或强制显示，不进行文章操作。其他功能回归继续使用临时博客与隔离配置。
- 遮挡回归时将不透明窗口最大化，运行 `powershell.exe -NoProfile -File scripts/verify-portable.ps1 -Covered -Runs 3`。每次启动使用独立临时配置，测试窗口置底。检查前台句柄与九点遮挡、客户区绘制、节流恢复和五秒响应。若窗口露出需重测，不能把激活后的绘制计入遮挡结果。

## 7. 启动路由、引导与启动台

- Windows 下 `electron/main.mjs` 在创建主窗口时暂时关闭后台节流，避免窗口被其他应用遮挡时 Chromium 推迟首帧。收到 `ready-to-show` 后立即恢复节流，若事件缺失则在 8 秒后恢复。1.8 秒的窗口可见性检查与节流恢复独立。调试日志的首帧耗时从窗口创建后开始计时，与从启动进程开始计时的 Windows 客户区采样不同。
- `core/workspace.mjs` 的 `startupState` 分离工作区记录与本次激活状态。已有有效工作区且无引导标记的旧配置跳过演示和气泡。保留失效记录，关闭自动重开或上次目录失效时不替用户选择其他博客。
- `electron/main.mjs` 通过主帧 IPC 持久化 `onboardingCompleted`、`coachmarksCompleted`。目录体检仅接收原生选择器结果、直接候选或已登记路径。只对选择器根目录探测一层，进入前复核。沿用文章目录兼容判断，支持常见 Astro 配置扩展名。Astro 依赖状态只检查本地 CLI 文件，不能代替真实预览验证。
- `renderer/index.html` 声明 Shadow DOM，`renderer/onboarding.css` 隔离演示样式，`renderer/onboarding.js` 管理七页演示、启动台、气泡和安装指引。使用 `renderer/i18n.js` 的 `intro.*` 三语词条。窗口事件在启动时绑定，CodeMirror、发布模块和文章数据由 `renderer/app.js` 的 `enterWorkbench` 延迟初始化。重看时保留原工作台，跳过即返回。
- `tests/onboarding.test.mjs` 覆盖迁移、失效记录、目录状态与依赖文件。实机回归使用隔离数据与临时博客，覆盖空博客、非 Git 仓库、失效工作区及三语。安装引导只提供复制和跳转，禁止将目录检查变成隐式执行用户项目命令。

## 8. 跨文章编辑、图片命名与引导演示

- `renderer/drafts.js` 管理当前工作区内非活动文章的会话暂存，活动文章以编辑器为准。暂存包括保存请求、原始表单、选区与滚动位置，不写入浏览器存储。切文章先确认目标可读，再交换编辑状态。删除或修改文章元数据时不得绕过待保存检查。
- `renderer/app.js` 的 `canLeave` 负责关闭窗口、切换工作区、提交、构建及可能改写工作树的 Git 操作。批量保存串行执行，失败项保留，新增改动或失败时停止后续操作。提交前如选中文件变化则要求复核。`core/posts.mjs` 读取时返回原文摘要，写入时核验编辑器的 expectedVersion，避免直接覆盖外部改动。
- `renderer/publishing.js` 提供分支格式和建议名。创建仍由 Git 执行并校验。工作区标记由 `workspaceStatus` 统一计算，路径失效优先于激活状态。
- 写作台粘贴、拖入与文件选择使用当前文章名。图库上传不带文章上下文，`core/images.mjs` 在按文章编号但缺少文章时使用日期与六位随机码。重复引用已有图片不重命名。
- 第 2 页使用 `renderer/assets/onboarding-lake.webp` 和 `onboarding.js` 的单一动画时钟，指针、图片、公式和源码同步，不提供手动控件。性能模式、减少动态效果、离开当前页或窗口不可见时停止动画。仓库外单文件沙盘使用内嵌资源，保存仅对本次页面会话有效。
