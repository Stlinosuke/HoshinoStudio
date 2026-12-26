import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export function getWorkspacePaths(workspaceDir) {
  const root = path.resolve(workspaceDir);
  return {
    root,
    postsDir: path.join(root, 'src', 'content', 'posts'),
    imgDir: path.join(root, 'public', 'img'),
    publicDir: path.join(root, 'public'),
    friendsFile: path.join(root, 'src', 'data', 'friends.json'),
    globalCss: path.join(root, 'src', 'styles', 'global.css'),
    siteConfig: path.join(root, 'src', 'site.config.ts'),
    pagesDir: path.join(root, 'src', 'pages'),
    astroBin: path.join(root, 'node_modules', 'astro', 'astro.js'),
    ghWorkflow: path.join(root, '.github', 'workflows', 'deploy.yml'),
    vercelJson: path.join(root, 'vercel.json'),
  };
}

export function isValidBlogWorkspace(workspaceDir) {
  if (!workspaceDir || !fs.existsSync(workspaceDir)) return false;
  const p = getWorkspacePaths(workspaceDir);
  return fs.existsSync(p.postsDir) || fs.existsSync(path.join(p.root, 'astro.config.mjs'));
}

// 隔离读取当前工作区的 .env / .env.local，绝不污染全局 process.env，切换工作区零串味
export function loadWorkspaceEnv(workspaceDir) {
  const env = {};
  const files = [
    path.join(workspaceDir, '.env'),
    path.join(workspaceDir, '.env.local'),
  ];
  for (const filePath of files) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key) env[key] = val;
    }
  }
  return env;
}

export function formatLocalDateTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function generateAbbrlink(seed) {
  return crypto.createHash('md5').update(`${seed}-${Date.now()}`).digest('hex').slice(0, 8);
}

export function slugifyFilename(title, abbrlink) {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40);
  if (ascii.length >= 3) return `${ascii}.md`;
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `post-${ymd}-${abbrlink}.md`;
}

export function findTyporaExecutable() {
  if (process.env.TYPORA_PATH && fs.existsSync(process.env.TYPORA_PATH)) return process.env.TYPORA_PATH;
  const candidates = [
    path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Typora', 'Typora.exe'),
    path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Typora', 'Typora.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Typora', 'Typora.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

export function openInTypora(filePath) {
  const typoraExe = findTyporaExecutable();
  if (typoraExe) {
    const child = spawn(typoraExe, [filePath], { detached: true, stdio: 'ignore' });
    child.unref();
    return { openedWith: 'Typora' };
  }
  if (process.platform === 'win32') {
    const child = spawn('cmd', ['/c', 'start', '""', filePath], { detached: true, stdio: 'ignore' });
    child.unref();
    return { openedWith: '系统默认程序' };
  }
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [filePath], { detached: true, stdio: 'ignore' });
  child.unref();
  return { openedWith: opener };
}
