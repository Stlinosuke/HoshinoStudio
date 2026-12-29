import { resolveAppPaths } from '../core/app-paths.mjs';
import { checkRuntime } from '../core/runtime.mjs';
import { getTitleBarOverlay, windowChrome } from './desktop.mjs';
import { preferences } from '../renderer/preferences.js';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startBridgeServer } from '../server/bridge.mjs';
import { isValidBlogWorkspace, startupState, inspectBlog } from '../core/workspace.mjs';
import { createDebugLogger } from '../core/logger.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');

const MATERIALS = new Set(['soft', 'crystal', 'frosted']);

function parseGlassOptions(value) {
  if (!value || !Number.isInteger(value.transparency) || value.transparency < 0 || value.transparency > 80 ||
      !Number.isInteger(value.blur) || value.blur < 0 || value.blur > 32 ||
      typeof value.highlights !== 'boolean' || typeof value.performance !== 'boolean') return null;
  const { transparency, blur, highlights, performance } = value;
  return { transparency, blur, highlights, performance };
}

let mainWindow = null;
let bridge = null;
let logger = null;
let forceClosing = false;
let configState = { workspaces: [], activeWorkspaceId: '' };

const paths = resolveAppPaths({
  isPackaged: app.isPackaged,
  appRoot: app.getAppPath(),
  userDataDir: app.getPath('userData'),
});
app.setAppUserModelId('com.stlinosuke.hoshinostudio');

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(paths.configPath, 'utf8'));
    if (Array.isArray(raw.workspaces)) {
      configState = startupState(raw);
      if (MATERIALS.has(raw.material)) configState.material = raw.material;
      if (validListWidth(raw.listWidth)) configState.listWidth = raw.listWidth;
      if (raw.preferences) configState.preferences = preferences(raw.preferences);

      configState.glass = parseGlassOptions(raw.glass);
      configState.debugLogging = Boolean(raw.debugLogging);
      if (raw.onboardingCompleted == null && configState.onboardingCompleted) persistConfig();
      return;
    }
    // 兼容旧版单工作区配置
    if (typeof raw.workspaceDir === 'string' && path.isAbsolute(raw.workspaceDir)) {
      const id = crypto.randomBytes(4).toString('hex');
      configState = startupState({
        workspaces: [{ id, name: path.basename(raw.workspaceDir), dir: raw.workspaceDir }],
        activeWorkspaceId: id,
      });
      persistConfig();
      return;
    }
  } catch {}
  configState = { workspaces: [], activeWorkspaceId: '' };
}

function persistConfig() {
  try {
    fs.writeFileSync(paths.configPath, JSON.stringify(configState, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function getActiveWorkspaceObj() {
  return configState.workspaces.find((w) => w.id === configState.activeWorkspaceId) || null;
}

function promoteActiveWorkspace() {
  const index = configState.workspaces.findIndex(w => w.id === configState.activeWorkspaceId);
  if (index > 0) configState.workspaces.unshift(...configState.workspaces.splice(index, 1));
}

const workspaceManager = {
  list() {
    return {
      workspaces: configState.workspaces.map((w) => ({
        ...w,
        exists: fs.existsSync(w.dir),
        valid: isValidBlogWorkspace(w.dir),
      })),
      activeWorkspaceId: configState.activeWorkspaceId,
    };
  },
  getActiveDir() {
    const active = getActiveWorkspaceObj();
    return active && fs.existsSync(active.dir) ? active.dir : '';
  },
  getActiveName() {
    const active = getActiveWorkspaceObj();
    return active ? active.name : '';
  },
  addOrActivate(dir, customName = '') {
    const resolved = path.resolve(dir);
    if (!isValidBlogWorkspace(resolved)) throw new Error('Invalid blog folder');
    const existing = configState.workspaces.find((w) => path.resolve(w.dir).toLowerCase() === resolved.toLowerCase());
    if (existing) {
      if (customName && customName.trim()) existing.name = customName.trim();
      configState.activeWorkspaceId = existing.id;
    } else {
      const id = crypto.randomBytes(4).toString('hex');
      configState.workspaces.push({ id, name: (customName || '').trim() || path.basename(resolved), dir: resolved });
      configState.activeWorkspaceId = id;
    }
    promoteActiveWorkspace();
    persistConfig();
    return this.list();
  },
  activate(id) {
    const target = configState.workspaces.find((w) => w.id === id);
    if (!target) throw new Error('工作区不存在');
    if (!isValidBlogWorkspace(target.dir)) throw new Error('Invalid blog folder');
    configState.activeWorkspaceId = target.id;
    promoteActiveWorkspace();
    persistConfig();
    return this.list();
  },
  rename(id, name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('工作区名称不能为空');
    const target = configState.workspaces.find((w) => w.id === id);
    if (!target) throw new Error('工作区不存在');
    target.name = clean;
    persistConfig();
    return this.list();
  },
  remove(id) {
    configState.workspaces = configState.workspaces.filter((w) => w.id !== id);
    if (configState.activeWorkspaceId === id) {
      configState.activeWorkspaceId = configState.workspaces.find(w => isValidBlogWorkspace(w.dir))?.id || '';
    }
    persistConfig();
    return this.list();
  },
};

const nativeTitleBar = process.platform === 'win32';

function emitWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('window:stateChanged', {
    maximized: mainWindow.isMaximized(),
    fullScreen: mainWindow.isFullScreen(),
    alwaysOnTop: mainWindow.isAlwaysOnTop(),
    nativeTitleBar,
  });
}

function createWindow(port) {
  const iconPath = path.join(__dirname, 'icon.png');
  const initialDark = configState.preferences?.theme === 'dark';
  if (nativeTitleBar) nativeTheme.themeSource = initialDark ? 'dark' : 'light';
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    // On Windows the first paint may be deferred indefinitely for a hidden window.
    show: nativeTitleBar,
    ...windowChrome(initialDark),
    title: 'HoshinoStudio Desktop',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      // On Windows an occluded window can be visible to Electron yet never submit
      // its first frame. Only opt out of background throttling during startup.
      backgroundThrottling: process.platform !== 'win32',
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const win = mainWindow;
  const createdAt = performance.now();
  function ensureStartupVisibility() {
    if (win.isDestroyed() || win.isMinimized() || win.isVisible()) return;
    win.show();
  }
  // A launcher may start the process hidden. Check once even if first paint never arrives.
  const revealTimer = setTimeout(ensureStartupVisibility, 1800);
  // Bound the exception even if navigation fails or ready-to-show never fires.
  let throttleTimer;
  function restoreThrottling() {
    if (!throttleTimer) return;
    clearTimeout(throttleTimer);
    throttleTimer = undefined;
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.setBackgroundThrottling(true);
    }
  }
  if (process.platform === 'win32') {
    throttleTimer = setTimeout(() => {
      restoreThrottling();
      logger?.warn('window', '等待首帧超时，已恢复后台节流');
    }, 8000);
  }
  win.once('closed', () => {
    clearTimeout(revealTimer);
    clearTimeout(throttleTimer);
  });
  win.once('ready-to-show', () => {
    restoreThrottling();
    ensureStartupVisibility();
    emitWindowState();
    logger?.info('window', '主窗口首帧就绪', {
      elapsedMs: Math.round(performance.now() - createdAt),
      visible: win.isVisible(),
      focused: win.isFocused(),
      backgroundThrottling: win.webContents.getBackgroundThrottling(),
    });
  });

  mainWindow.on('close', (event) => {
    if (forceClosing || !mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
    event.preventDefault();
    mainWindow.webContents.send('window:request-close');
  });

  mainWindow.webContents.on('will-prevent-unload', (event) => {
    // 统一由渲染进程页内玻璃弹窗确认，不再弹出 Windows 原生白框
    if (forceClosing) event.preventDefault();
  });
  mainWindow.webContents.on('render-process-gone', (_, details) => {
    logger?.error('window', '渲染进程异常退出', details);
  });
  mainWindow.webContents.on('did-fail-load', (_, code, desc, url) => {
    logger?.error('window', '页面加载失败', { code, desc, url });
  });
  mainWindow.on('closed', () => {
    forceClosing = false;
    mainWindow = null;
  });
  for (const event of ['maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) {
    mainWindow.on(event, emitWindowState);
  }
  mainWindow.on('always-on-top-changed', emitWindowState);

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

// 1. 窗口控制 IPC（自绘 FlClash 风格悬浮控制按钮 + 置顶固定）
// 本地桥使用随机端口，跨次启动的材质首选项保存在应用配置中。
ipcMain.handle('window:setMaterial', (event, material, options) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame || !MATERIALS.has(material)) return false;
  const glass = options === undefined ? configState.glass : parseGlassOptions(options);
  if (options !== undefined && !glass) return false;
  const previous = configState;
  configState = { ...configState, material, glass };
  if (persistConfig()) return true;
  configState = previous;
  return false;
});
function validListWidth(width) {
  return Number.isInteger(width) && width >= 200 && width <= 420;
}
ipcMain.handle('window:setListWidth', (event, width) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame || !validListWidth(width)) return false;
  configState.listWidth = width;
  return persistConfig();
});
ipcMain.handle('window:preferences', (event, input) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame) return false;
  const previous = configState.preferences;
  configState.preferences = preferences(input);
  if (persistConfig()) return true;
  configState.preferences = previous;
  return false;
});
ipcMain.handle('window:getState', () => ({
  onboardingCompleted: !!configState.onboardingCompleted,
  coachmarksCompleted: !!configState.coachmarksCompleted,
  activeWorkspaceId: configState.activeWorkspaceId,
  preferences: configState.preferences,
  listWidth: configState.listWidth,
  material: configState.material,
  glass: configState.glass,
  maximized: mainWindow ? mainWindow.isMaximized() : false,
  fullScreen: mainWindow ? mainWindow.isFullScreen() : false,
  alwaysOnTop: mainWindow ? mainWindow.isAlwaysOnTop() : false,
  nativeTitleBar,
}));
ipcMain.on('window:setTitleBarTheme', (event, isDark) => {
  if (!nativeTitleBar || event.senderFrame !== mainWindow?.webContents.mainFrame) return;
  const dark = Boolean(isDark);
  // 仅更新 titleBarOverlay 符号色，避免运行时改写 nativeTheme.themeSource 触发 Win11 DWM 阴影突变
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitleBarOverlay(getTitleBarOverlay(dark));
  }
});
// Windows 的标题栏、双击与三键完全交由系统处理。
ipcMain.on('window:minimize', () => {
  if (!nativeTitleBar) mainWindow?.minimize();
});
ipcMain.on('window:maximizeToggle', () => {
  if (nativeTitleBar || !mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow?.close());
ipcMain.on('window:confirm-close', (event) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame) return;
  forceClosing = true;
  logger?.info('window', '用户确认关闭主窗口');
  mainWindow?.close();
});
ipcMain.handle('window:setAlwaysOnTop', (_, flag) => {
  if (!mainWindow) return false;
  mainWindow.setAlwaysOnTop(Boolean(flag));
  emitWindowState();
  return mainWindow.isAlwaysOnTop();
});

const MAIN_I18N = {
  'zh-CN': {
    pickWs: '选择博客工作区文件夹',
    pickImg: '选择自定义背景图片',
    imgTooLarge: '图片不能超过 20MB',
    ai: 'AI 写作助手', polish: '润色选中文本', expand: '扩写选中文本', shorten: '精简选中文本', ask: '在 AI 对话中提问',
    jumpSource: '定位到源码',
    inline: '行内排版', bold: '加粗', italic: '斜体', underline: '下划线', strike: '删除线', code: '行内代码', mark: '高亮标记', heimu: '剧透遮罩',
    insert: '插入组件', note: '提示框', quot: '引用块', linkCard: '外链卡片', fold: '折叠块', compare: '双栏对比', okr: '进度卡片', gameCard: '评分卡片',
    timeline: '时间轴', tabs: '标签页', gallery: '画廊',
    cut: '剪切', copy: '复制', paste: '粘贴',
  },
  'zh-TW': {
    pickWs: '選擇部落格工作區資料夾',
    pickImg: '選擇自訂背景圖片',
    imgTooLarge: '圖片不能超過 20MB',
    ai: 'AI 寫作助手', polish: '潤飾選取文字', expand: '擴寫選取文字', shorten: '精簡選取文字', ask: '在 AI 對話中提問',
    jumpSource: '定位到原始碼',
    inline: '行內排版', bold: '粗體', italic: '斜體', underline: '底線', strike: '刪除線', code: '行內程式碼', mark: '螢光標記', heimu: '劇透遮罩',
    insert: '插入元件', note: '提示框', quot: '引用區塊', linkCard: '外連卡片', fold: '摺疊區塊', compare: '雙欄對比', okr: '進度卡片', gameCard: '評分卡片',
    timeline: '時間軸', tabs: '分頁籤', gallery: '畫廊',
    cut: '剪下', copy: '複製', paste: '貼上',
  },
  en: {
    pickWs: 'Select Blog Workspace Folder',
    pickImg: 'Select Custom Background Image',
    imgTooLarge: 'Image must be 20MB or smaller',
    ai: 'AI Writing Assistant', polish: 'Polish selection', expand: 'Expand selection', shorten: 'Shorten selection', ask: 'Ask in AI Chat',
    jumpSource: 'Jump to Source',
    inline: 'Inline Formatting', bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough', code: 'Inline Code', mark: 'Highlight', heimu: 'Spoiler Mask',
    insert: 'Insert Component', note: 'Callout', quot: 'Pull Quote', linkCard: 'Link Card', fold: 'Collapsible', compare: 'Compare Cards', okr: 'Progress Card', gameCard: 'Rating Card',
    timeline: 'Timeline', tabs: 'Tabs', gallery: 'Gallery',
    cut: 'Cut', copy: 'Copy', paste: 'Paste',
  },
};

function mainText(lang) {
  const key = lang || configState.preferences?.lang || 'zh-CN';
  return MAIN_I18N[key] || MAIN_I18N['zh-CN'];
}

// 2. 工作区与文件对话框 IPC
let pickedRoot = '';
let pickedDirs = new Set();
ipcMain.handle('onboarding:complete', (event, key) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame ||
      !['onboardingCompleted', 'coachmarksCompleted'].includes(key)) return false;
  configState[key] = true;
  return persistConfig();
});

ipcMain.handle('workspace:inspect', async (event, selected) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame) return null;
  // Only inspect native picker results, their direct candidates, or registered sites.
  const dir = selected || workspaceManager.getActiveDir();
  const picked = pickedDirs.has(dir);
  if (!picked && !configState.workspaces.some(w => w.dir === dir)) return null;
  const result = await inspectBlog(dir, [app.getAppPath(), path.dirname(process.execPath)], dir === pickedRoot);
  if (pickedDirs.has(dir)) for (const candidate of result.candidates || []) pickedDirs.add(candidate.dir);
  return result;
});

ipcMain.handle('workspace:pick', async (event) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame) return null;
  const tr = mainText();
  const res = await dialog.showOpenDialog(mainWindow, {
    title: tr.pickWs,
    properties: ['openDirectory'],
    defaultPath: workspaceManager.getActiveDir() || app.getPath('documents'),
  });
  if (res.canceled || !res.filePaths[0]) return null;
  pickedRoot = res.filePaths[0];
  pickedDirs = new Set([pickedRoot]);
  return res.filePaths[0];
});

ipcMain.handle('dialog:pickImage', async () => {
  const tr = mainText();
  const res = await dialog.showOpenDialog(mainWindow, {
    title: tr.pickImg,
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const fp = res.filePaths[0];
  const stat = fs.statSync(fp);
  if (stat.size > 20 * 1024 * 1024) throw new Error(tr.imgTooLarge);
  const outPath = paths.customBackgroundPath;
  try {
    const sharp = (await import('sharp')).default;
    // 一次性预处理为轻量 1920px WebP + 极轻度柔化，运行时零全屏模糊开销
    await sharp(fp)
      .resize({ width: 1920, withoutEnlargement: true })
      .blur(1.2)
      .webp({ quality: 84 })
      .toFile(outPath);
  } catch {
    fs.copyFileSync(fp, outPath);
  }
  return `/api/custom-bg?t=${Date.now()}`;
});

ipcMain.handle('shell:openExternal', async (_, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) {
    await shell.openExternal(url);
  }
});

function validArticle(event, target) {
  const dir = workspaceManager.getActiveDir();
  if (!dir || event.senderFrame !== mainWindow?.webContents.mainFrame ||
      typeof target !== 'string' || !/\.mdx?$/i.test(target)) return false;
  try {
    const root = fs.realpathSync(path.join(dir, 'src', 'content', 'posts'));
    const file = fs.realpathSync(target);
    const relative = path.relative(root, file);
    return !relative.startsWith('..') && !path.isAbsolute(relative) &&
      /\.mdx?$/i.test(file) && fs.statSync(file).isFile();
  } catch { return false; }
}

ipcMain.handle('runtime:check', (event, refresh) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame) return null;
  return checkRuntime(refresh === true);
});

ipcMain.handle('shell:openDataDirectory', async (event) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame) return false;
  return !(await shell.openPath(paths.dataDir));
});

ipcMain.handle('shell:openPath', async (event, target) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame || typeof target !== 'string') return false;
  const logDir = logger?.getLogDir();
  if (logDir && target === logDir) {
    const ensured = logger.ensureLogDir();
    return Boolean(ensured) && !(await shell.openPath(ensured));
  }
  const known = [paths.dataDir, paths.envPath, ...configState.workspaces.map(w => w.dir)];
  if (!known.includes(target) && !validArticle(event, target)) return false;
  return !(await shell.openPath(target));
});

function validWorkspaceRevealTarget(event, target) {
  const dir = workspaceManager.getActiveDir();
  if (!dir || event.senderFrame !== mainWindow?.webContents.mainFrame || typeof target !== 'string') return false;
  if (validArticle(event, target)) return true;
  try {
    const root = fs.realpathSync(dir);
    const candidate = path.isAbsolute(target) ? target : path.join(dir, target);
    const file = fs.realpathSync(candidate);
    const relative = path.relative(root, file).replace(/\\/g, '/');
    if (relative.startsWith('..') || path.isAbsolute(relative)) return false;
    return /^(?:astro\.config\.(?:mjs|js|ts|mts|cjs|cts)|package\.json)$/i.test(relative) && fs.statSync(file).isFile();
  } catch { return false; }
}

ipcMain.handle('shell:showInFolder', (event, target) => {
  if (!validWorkspaceRevealTarget(event, target)) return false;
  const dir = workspaceManager.getActiveDir();
  const resolved = path.isAbsolute(target) ? target : path.join(dir, target);
  shell.showItemInFolder(resolved);
  return true;
});

ipcMain.handle('shell:openWithSystem', async (event, targetPath) => {
  if (!validArticle(event, targetPath)) return false;
  if (process.platform === 'win32') {
    const child = spawn('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', targetPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    return new Promise(resolve => {
      child.once('error', () => resolve(false));
      child.once('spawn', () => { child.unref(); resolve(true); });
    });
  }
  return !(await shell.openPath(targetPath));
});

// 3. 系统原生右键菜单（按当前语言动态本地化）
ipcMain.on('context-menu:show', (event, payload = {}) => {
  const { hasSelection = false, source = 'editor', lang = '', canJumpToSource = false } = payload;
  const tr = mainText(lang);
  const send = (action, arg) => event.sender.send('context-menu:action', { action, arg, source });

  const template = [
    ...(source === 'preview' && canJumpToSource
      ? [
          { label: tr.jumpSource, click: () => send('jump-source') },
          { type: 'separator' },
        ]
      : []),
    ...(hasSelection
      ? [
          {
            label: tr.ai,
            submenu: [
              { label: tr.polish, click: () => send('ai', 'polish') },
              { label: tr.expand, click: () => send('ai', 'expand') },
              { label: tr.shorten, click: () => send('ai', 'shorten') },
              { type: 'separator' },
              { label: tr.ask, click: () => send('ai', 'ask') },
            ],
          },
          {
            label: tr.inline,
            submenu: [
              { label: tr.bold, click: () => send('format', 'bold') },
              { label: tr.italic, click: () => send('format', 'italic') },
              { label: tr.underline, click: () => send('format', 'underline') },
              { label: tr.strike, click: () => send('format', 'strike') },
              { label: tr.code, click: () => send('format', 'code') },
              { type: 'separator' },
              { label: tr.mark, click: () => send('format', 'mark') },
              { label: tr.heimu, click: () => send('format', 'heimu') },
            ],
          },
          { type: 'separator' },
        ]
      : []),
    {
      label: tr.insert,
      submenu: [
        { label: tr.note, click: () => send('builder', 'note') },
        { label: tr.quot, click: () => send('builder', 'quot') },
        { label: tr.linkCard, click: () => send('builder', 'link-card') },
        { label: tr.fold, click: () => send('builder', 'fold') },
        { label: tr.compare, click: () => send('builder', 'compare') },
        { label: tr.okr, click: () => send('builder', 'okr') },
        { label: tr.gameCard, click: () => send('builder', 'game-card') },
        { type: 'separator' },
        { label: tr.timeline, click: () => send('snippet', 'timeline') },
        { label: tr.tabs, click: () => send('snippet', 'tabs') },
        { label: tr.gallery, click: () => send('snippet', 'gallery') },
      ],
    },
    { type: 'separator' },
    { role: 'cut', label: tr.cut },
    { role: 'copy', label: tr.copy },
    { role: 'paste', label: tr.paste },
  ];

  const menu = Menu.buildFromTemplate(template);
  menu.popup({ window: BrowserWindow.fromWebContents(event.sender) });
});

app.whenReady().then(async () => {
  loadConfig();
  logger = createDebugLogger({
    logDir: paths.logDir,
    enabled: Boolean(configState.debugLogging),
  });
  process.on('uncaughtException', (err) => {
    logger?.error('main', '未捕获异常', { message: err?.message, stack: err?.stack });
  });
  process.on('unhandledRejection', (reason) => {
    logger?.error('main', '未处理的 Promise 拒绝', { reason: String(reason) });
  });
  logger.info('main', '应用启动', {
    version: app.getVersion(),
    platform: process.platform,
    node: process.version,
    electron: process.versions.electron,
    logDir: logger.getLogDir(),
  });
  bridge = await startBridgeServer({
    getWorkspace: () => workspaceManager.getActiveDir(),
    setWorkspace: (dir) => workspaceManager.addOrActivate(dir),
    workspaceManager,
    paths,
    logger,
    onDebugToggle: (enabled) => {
      configState.debugLogging = Boolean(enabled);
      persistConfig();
    },
  });
  const isLocalOrigin = (origin) => typeof origin === 'string' && origin.startsWith('http://127.0.0.1:');
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (permission === 'local-fonts' && isLocalOrigin(requestingOrigin)) return true;
    return false;
  });
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (permission === 'local-fonts' && isLocalOrigin(webContents?.getURL?.())) {
      callback(true);
      return;
    }
    callback(false);
  });
  logger.info('bridge', '本地桥接服务已启动', { port: bridge.port });
  createWindow(bridge.port);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(bridge.port);
  });
});

app.on('window-all-closed', () => {
  logger?.info('main', '所有窗口已关闭，退出应用');
  bridge?.close();
  if (process.platform !== 'darwin') app.quit();
});
