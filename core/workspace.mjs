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

const configs = ['mjs', 'js', 'ts', 'mts', 'cjs', 'cts'].map(ext => 'astro.config.' + ext);

function stat(file) {
  try { return fs.statSync(file); } catch { return null; }
}

function markers(dir) {
  if (!dir || !stat(dir)?.isDirectory()) return [];
  const found = [];
  if (stat(getWorkspacePaths(dir).postsDir)?.isDirectory()) found.push('src/content/posts');
  const config = configs.find(name => stat(path.join(dir, name))?.isFile());
  if (config) found.push(config);
  return found;
}

export function isValidBlogWorkspace(dir) {
  return markers(dir).length > 0;
}

// Keep unavailable entries for the launcher. Never silently open a different site.
export function startupState(raw) {
  const workspaces = raw.workspaces.filter(w => w && typeof w.id === 'string' && w.id &&
    typeof w.dir === 'string' && path.isAbsolute(w.dir));
  const active = workspaces.find(w => w.id === raw.activeWorkspaceId);
  const legacy = raw.onboardingCompleted == null && workspaces.some(w => isValidBlogWorkspace(w.dir));
  const onboardingCompleted = legacy || raw.onboardingCompleted === true;
  const activeWorkspaceId = onboardingCompleted && raw.preferences?.reopen !== false &&
    active && isValidBlogWorkspace(active.dir) ? active.id : '';
  return { workspaces, activeWorkspaceId, onboardingCompleted,
    coachmarksCompleted: raw.coachmarksCompleted ?? legacy };
}

export async function inspectBlog(dir, excluded = [], children = true) {
  const invalid = { kind: 'invalid', dir };
  if (!dir) return invalid;
  const real = await fs.promises.realpath(dir).catch(() => null);
  if (!real) return invalid;
  if (excluded.some(root => !path.relative(root, real)) ||
      stat(path.join(real, 'HoshinoStudio.exe'))?.isFile() ||
      (stat(path.join(real, 'electron', 'main.mjs')) && stat(path.join(real, 'renderer', 'studio.css')))) {
    return { kind: 'self', dir };
  }
  const found = markers(real);
  if (found.length) return { kind: 'ok', dir, markers: found, name: path.basename(dir),
    astro: !!stat(getWorkspacePaths(real).astroBin)?.isFile() };
  if (!children) return invalid;
  const entries = await fs.promises.readdir(real, { withFileTypes: true }).catch(() => []);
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || ['.git', 'node_modules'].includes(entry.name)) continue;
    const child = await inspectBlog(path.join(real, entry.name), excluded, false);
    if (child.kind === 'ok') candidates.push(child);
  }
  return candidates.length ? { kind: 'parent', dir, candidates } : invalid;
}

// AI 配置只允许读取管理器指定的 .env.local。
export function loadManagerEnv(dir) {
  const env = {};
  const filePath = path.join(dir, '.env.local');
  if (!fs.existsSync(filePath)) return env;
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
