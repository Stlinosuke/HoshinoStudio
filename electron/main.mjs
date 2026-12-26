import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBridgeServer } from '../server/bridge.mjs';
import { isValidBlogWorkspace } from '../core/workspace.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');

let mainWindow = null;
let bridge = null;
let currentWorkspace = '';

function getConfigPath() {
  return path.join(app.getPath('userData'), 'hoshino-studio-config.json');
}

function loadSavedWorkspace() {
  try {
    const data = JSON.parse(fs.readFileSync(getConfigPath(), 'utf8'));
    if (data.workspaceDir && fs.existsSync(data.workspaceDir)) return data.workspaceDir;
  } catch {}
  // 首次启动时自动探测同级目录中是否存在 Astro 博客目录
  const siblingDefault = path.resolve(__dirname, '..', '..', 'HoshinoHotel');
  if (isValidBlogWorkspace(siblingDefault)) return siblingDefault;
  return '';
}

function saveWorkspace(dir) {
  currentWorkspace = dir;
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify({ workspaceDir: dir }, null, 2), 'utf8');
  } catch {}
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    title: 'HoshinoStudio Desktop',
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

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

// 1. 原生文件夹选择对话框（多工作区切换）
ipcMain.handle('workspace:pick', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择博客工作区文件夹',
    properties: ['openDirectory'],
    defaultPath: currentWorkspace || path.resolve(__dirname, '..', '..'),
  });
  if (res.canceled || !res.filePaths[0]) return null;
  saveWorkspace(res.filePaths[0]);
  return currentWorkspace;
});

ipcMain.handle('shell:openExternal', async (_, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) {
    await shell.openExternal(url);
  }
});

// 2. 系统原生右键菜单（编辑区 & 预览区通用）
ipcMain.on('context-menu:show', (event, payload = {}) => {
  const { hasSelection = false, source = 'editor' } = payload;
  const send = (action, arg) => event.sender.send('context-menu:action', { action, arg, source });

  const template = [
    ...(hasSelection
      ? [
          {
            label: '✨ AI 写作助手',
            submenu: [
              { label: '✨ 润色选中文本', click: () => send('ai', 'polish') },
              { label: '✨ 扩写选中文本', click: () => send('ai', 'expand') },
              { label: '✨ 精简选中文本', click: () => send('ai', 'shorten') },
              { type: 'separator' },
              { label: '💬 针对选中片段提问', click: () => send('ai', 'ask') },
            ],
          },
          {
            label: '🎨 行内排版样式',
            submenu: [
              { label: '加粗 (**...**)', click: () => send('format', 'bold') },
              { label: '斜体 (*...*)', click: () => send('format', 'italic') },
              { label: '下划线 (<u>...</u>)', click: () => send('format', 'underline') },
              { label: '删除线 (~~...~~)', click: () => send('format', 'strike') },
              { label: '行内代码 (`...`)', click: () => send('format', 'code') },
              { type: 'separator' },
              { label: '🖍 荧光黄高亮', click: () => send('format', 'mark') },
              { label: '🕶 黑幕刮刮乐', click: () => send('format', 'heimu') },
            ],
          },
          { type: 'separator' },
        ]
      : []),
    {
      label: '＋ 插入博客组件',
      submenu: [
        { label: '💡 彩色提示框', click: () => send('builder', 'note') },
        { label: '🎮 游戏记录卡片', click: () => send('builder', 'game-card') },
        { label: '🔗 精美外链卡片', click: () => send('builder', 'link-card') },
        { label: '🎯 OKR 进度卡片', click: () => send('builder', 'okr') },
        { label: '💬 名言大引号', click: () => send('builder', 'quot') },
        { label: '📂 折叠面板', click: () => send('builder', 'fold') },
        { label: '⚖ 双栏对比卡片', click: () => send('builder', 'compare') },
        { type: 'separator' },
        { label: '🕒 时间轴', click: () => send('snippet', 'timeline') },
        { label: '🗂 标签页切换', click: () => send('snippet', 'tabs') },
        { label: '🖼️ 多图画廊', click: () => send('snippet', 'gallery') },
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
  currentWorkspace = loadSavedWorkspace();
  bridge = await startBridgeServer({
    getWorkspace: () => currentWorkspace,
    setWorkspace: (dir) => saveWorkspace(dir),
  });
  createWindow(bridge.port);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(bridge.port);
  });
});

app.on('window-all-closed', () => {
  bridge?.close();
  if (process.platform !== 'darwin') app.quit();
});
