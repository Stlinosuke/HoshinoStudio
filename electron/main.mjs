import { preferences } from '../renderer/preferences.js';
import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startBridgeServer } from '../server/bridge.mjs';
import { isValidBlogWorkspace } from '../core/workspace.mjs';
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

function getConfigPath() {
  return path.join(app.getPath('userData'), 'hoshino-studio-config.json');
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(getConfigPath(), 'utf8'));
    if (Array.isArray(raw.workspaces)) {
      const valid = raw.workspaces.filter((w) => w && w.dir && fs.existsSync(w.dir));
      const activeId = valid.some((w) => w.id === raw.activeWorkspaceId)
        ? raw.activeWorkspaceId
        : valid[0]?.id || '';
      configState = { workspaces: valid, activeWorkspaceId: activeId };
      if (MATERIALS.has(raw.material)) configState.material = raw.material;
      if (validListWidth(raw.listWidth)) configState.listWidth = raw.listWidth;
      if (raw.preferences) configState.preferences = preferences(raw.preferences);
      if (configState.preferences?.reopen === false) configState.activeWorkspaceId = '';
      configState.glass = parseGlassOptions(raw.glass);
      configState.debugLogging = Boolean(raw.debugLogging);
      return;
    }
    // 兼容旧版单工作区配置
    if (raw.workspaceDir && fs.existsSync(raw.workspaceDir)) {
      const id = crypto.randomBytes(4).toString('hex');
      configState = {
        workspaces: [{ id, name: path.basename(raw.workspaceDir), dir: raw.workspaceDir }],
        activeWorkspaceId: id,
      };
      persistConfig();
      return;
    }
  } catch {}
  configState = { workspaces: [], activeWorkspaceId: '' };
}

function persistConfig() {
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(configState, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function getActiveWorkspaceObj() {
  return configState.workspaces.find((w) => w.id === configState.activeWorkspaceId) || null;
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
    if (!fs.existsSync(resolved)) throw new Error('目录不存在');
    const existing = configState.workspaces.find((w) => path.resolve(w.dir).toLowerCase() === resolved.toLowerCase());
    if (existing) {
      if (customName && customName.trim()) existing.name = customName.trim();
      configState.activeWorkspaceId = existing.id;
    } else {
      const id = crypto.randomBytes(4).toString('hex');
      configState.workspaces.push({ id, name: (customName || '').trim() || path.basename(resolved), dir: resolved });
      configState.activeWorkspaceId = id;
    }
    persistConfig();
    return this.list();
  },
  activate(id) {
    const target = configState.workspaces.find((w) => w.id === id);
    if (!target) throw new Error('工作区不存在');
    if (!fs.existsSync(target.dir)) throw new Error('该工作区目录在磁盘上已不存在');
    configState.activeWorkspaceId = target.id;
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
      configState.activeWorkspaceId = configState.workspaces[0]?.id || '';
    }
    persistConfig();
    return this.list();
  },
};

function emitWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('window:stateChanged', {
    maximized: mainWindow.isMaximized(),
    alwaysOnTop: mainWindow.isAlwaysOnTop(),
  });
}

function createWindow(port) {
  const iconPath = path.join(__dirname, 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    frame: false,
    title: 'HoshinoStudio Desktop',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#00000000',
    backgroundMaterial: process.platform === 'win32' ? 'acrylic' : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    emitWindowState();
    logger?.info('window', '主窗口就绪并显示');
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
  mainWindow.on('maximize', emitWindowState);
  mainWindow.on('unmaximize', emitWindowState);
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
  preferences: configState.preferences,
  listWidth: configState.listWidth,
  material: configState.material,
  glass: configState.glass,
  maximized: mainWindow ? mainWindow.isMaximized() : false,
  alwaysOnTop: mainWindow ? mainWindow.isAlwaysOnTop() : false,
}));
ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximizeToggle', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
  emitWindowState();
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

// 2. 工作区与文件对话框 IPC
ipcMain.handle('workspace:pick', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择博客工作区文件夹',
    properties: ['openDirectory'],
    defaultPath: workspaceManager.getActiveDir() || path.resolve(__dirname, '..', '..'),
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

ipcMain.handle('dialog:pickImage', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择自定义背景图片',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const fp = res.filePaths[0];
  const stat = fs.statSync(fp);
  if (stat.size > 20 * 1024 * 1024) throw new Error('图片不能超过 20MB');
  const outPath = path.join(app.getPath('userData'), 'custom-bg.webp');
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

function managerEnvDir() {
  return app.isPackaged ? app.getPath('userData') : path.resolve(__dirname, '..');
}

function appInstallDir() {
  return app.isPackaged ? path.dirname(app.getPath('exe')) : path.resolve(__dirname, '..');
}

ipcMain.handle('shell:openPath', async (event, target) => {
  if (event.senderFrame !== mainWindow?.webContents.mainFrame || typeof target !== 'string') return false;
  const logDir = logger?.getLogDir();
  if (logDir && target === logDir) {
    const ensured = logger.ensureLogDir();
    return !(await shell.openPath(ensured));
  }
  const known = [managerEnvDir(), path.join(managerEnvDir(), '.env.local'), ...configState.workspaces.map(w => w.dir)];
  if (!known.includes(target) && !validArticle(event, target)) return false;
  return !(await shell.openPath(target));
});

ipcMain.handle('shell:showInFolder', (event, target) => {
  if (!validArticle(event, target)) return false;
  shell.showItemInFolder(target);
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

// 3. 系统原生右键菜单（简洁现代术语，无多余 Emoji）
ipcMain.on('context-menu:show', (event, payload = {}) => {
  const { hasSelection = false, source = 'editor' } = payload;
  const send = (action, arg) => event.sender.send('context-menu:action', { action, arg, source });

  const template = [
    ...(hasSelection
      ? [
          {
            label: 'AI 写作助手',
            submenu: [
              { label: '润色选中文本', click: () => send('ai', 'polish') },
              { label: '扩写选中文本', click: () => send('ai', 'expand') },
              { label: '精简选中文本', click: () => send('ai', 'shorten') },
              { type: 'separator' },
              { label: '在 AI 对话中提问', click: () => send('ai', 'ask') },
            ],
          },
          {
            label: '行内排版',
            submenu: [
              { label: '加粗', click: () => send('format', 'bold') },
              { label: '斜体', click: () => send('format', 'italic') },
              { label: '下划线', click: () => send('format', 'underline') },
              { label: '删除线', click: () => send('format', 'strike') },
              { label: '行内代码', click: () => send('format', 'code') },
              { type: 'separator' },
              { label: '高亮标记', click: () => send('format', 'mark') },
              { label: '剧透遮罩', click: () => send('format', 'heimu') },
            ],
          },
          { type: 'separator' },
        ]
      : []),
    {
      label: '插入组件',
      submenu: [
        { label: '提示框', click: () => send('builder', 'note') },
        { label: '引用块', click: () => send('builder', 'quot') },
        { label: '外链卡片', click: () => send('builder', 'link-card') },
        { label: '折叠块', click: () => send('builder', 'fold') },
        { label: '双栏对比', click: () => send('builder', 'compare') },
        { label: '进度卡片', click: () => send('builder', 'okr') },
        { label: '评分卡片', click: () => send('builder', 'game-card') },
        { type: 'separator' },
        { label: '时间轴', click: () => send('snippet', 'timeline') },
        { label: '标签页', click: () => send('snippet', 'tabs') },
        { label: '画廊', click: () => send('snippet', 'gallery') },
      ],
    },
    { type: 'separator' },
    { role: 'cut', label: '剪切' },
    { role: 'copy', label: '复制' },
    { role: 'paste', label: '粘贴' },
  ];

  const menu = Menu.buildFromTemplate(template);
  menu.popup({ window: BrowserWindow.fromWebContents(event.sender) });
});

app.whenReady().then(async () => {
  loadConfig();
  const userDataDir = app.getPath('userData');
  const appEnvDir = managerEnvDir();
  logger = createDebugLogger({
    baseDir: appInstallDir(),
    fallbackDir: userDataDir,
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
    userDataDir,
    appEnvDir,
    logger,
    onDebugToggle: (enabled) => {
      configState.debugLogging = Boolean(enabled);
      persistConfig();
    },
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
