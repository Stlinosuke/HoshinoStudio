import { resolveExecutable, toolEnv } from '../core/runtime.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getWorkspacePaths, isValidBlogWorkspace, loadManagerEnv, openInTypora } from '../core/workspace.mjs';
import {
  SECTIONS,
  listPosts,
  createPost,
  getPostByFilename,
  savePostByFilename,
  toggleDraft,
  toggleSticky,
  refreshUpdatedDate,
  deletePost,
  getPostStats,
} from '../core/posts.mjs';
import { listImages, listImagesWithUsage, importImageBuffer, deleteImage } from '../core/images.mjs';
import { listFriends, addFriend, removeFriend } from '../core/friends.mjs';
import {
  getDetailedGitStatus, getGitStatusSnapshotAsync, gitIdentity, mergeDraft, mergeCandidates,
  getFileDiff, getFileDiffAsync,
  stageFile,
  unstageFile,
  stageAll,
  discardFile,
  getCommitHistory, getCommitHistoryAsync,
  getCommitDetails, getCommitDetailsAsync,
  getLatestCommitInfo,
  getCommitDiffContext,
  listBranches, listBranchesAsync,
  checkoutBranch,
  createBranch,
  deleteBranch,
  fetchRemote,
  pullBranch,
  revertCommit,
  resetToCommit,
  runBuildCheck,
  commitChanges,
  pushChanges,
  addOrUpdateRemote,
  removeRemote,
  getDeployConfig, getDeployConfigAsync,
  toggleGithubWorkflow,
  toggleVercelConfig,
} from '../core/git.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');
const RENDERER_DIR = path.join(APP_ROOT, 'renderer');
const KATEX_DIST = path.join(APP_ROOT, 'node_modules', 'katex', 'dist');
const CODEMIRROR_ROOT = path.join(APP_ROOT, 'node_modules', 'codemirror');
const MARKED_UMD = path.join(APP_ROOT, 'node_modules', 'marked', 'lib', 'marked.umd.js');
const MARKED_MIN = path.join(APP_ROOT, 'node_modules', 'marked', 'marked.min.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function sendFile(req, res, filePath, cacheMode = 'no-store') {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
  if (cacheMode === true || cacheMode === 'immutable') {
    headers['Cache-Control'] = 'public, max-age=86400';
  } else if (cacheMode === 'revalidate') {
    const stat = fs.statSync(filePath);
    const etag = `W/"${stat.size}-${Math.trunc(stat.mtimeMs)}"`;
    headers['ETag'] = etag;
    headers['Cache-Control'] = 'public, max-age=300';
    if (req?.headers?.['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
  } else {
    headers['Cache-Control'] = 'no-store';
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

function safeJoin(base, rel) {
  const full = path.join(base, path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, ''));
  return full.startsWith(base) ? full : null;
}

function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { const raw = Buffer.concat(chunks).toString('utf8'); resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(new Error('无效 JSON')); }
    });
    req.on('error', reject);
  });
}

async function checkOllama(baseUrl = 'http://127.0.0.1:11434') {
  const clean = baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 1500);
  try {
    const r = await fetch(`${clean}/api/tags`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return { online: false, models: [] };
    const d = await r.json();
    return { online: true, models: Array.isArray(d.models) ? d.models.map((m) => m.name) : [] };
  } catch {
    clearTimeout(t);
    return { online: false, models: [] };
  }
}

export async function fetchAiWithTimeout(url, options = {}, { timeoutMs = 45_000, res = null } = {}) {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  const onClose = () => {
    if (res && !res.writableEnded && !timedOut) ctrl.abort();
  };
  res?.once('close', onClose);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒未响应）`);
      timeoutErr.code = 'AI_TIMEOUT';
      timeoutErr.statusCode = 504;
      timeoutErr.timeoutSec = Math.round(timeoutMs / 1000);
      throw timeoutErr;
    }
    if (err?.name === 'AbortError') {
      const abortErr = new Error('已取消请求');
      abortErr.code = 'AI_ABORTED';
      abortErr.statusCode = 499;
      throw abortErr;
    }
    const reason = err?.cause?.code || err?.cause?.message || err?.message || String(err);
    const netErr = new Error(reason);
    netErr.code = 'AI_NETWORK';
    netErr.statusCode = 502;
    throw netErr;
  } finally {
    clearTimeout(timer);
    res?.off('close', onClose);
  }
}

export function startBridgeServer({
  getWorkspace,
  setWorkspace,
  workspaceManager = null,
  paths,
  logger = null,
  onDebugToggle = null,
}) {
  let previewProc = null;
  let previewWorkspace = '';
  const { dataDir: resolvedAppEnvDir, customBackgroundPath: customBgPath, envPath: envLocalPath } = paths;

  async function waitForPreviewReady(proc, url, timeoutMs = 20000) {
    let exited = false;
    let exitCode = null;
    let logs = '';
    const onData = (chunk) => { logs = (logs + chunk.toString('utf8')).slice(-2000); };
    proc.stdout?.on('data', onData);
    proc.stderr?.on('data', onData);
    proc.once('error', err => { exited = true; logs = err.message; });
    proc.once('exit', (code) => { exited = true; exitCode = code; });

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (exited) {
        throw new Error(`预览服务启动失败 (退出码 ${exitCode})：\n${logs.trim() || '无日志输出'}`);
      }
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 800);
        const r = await fetch(url, { signal: ctrl.signal });
        clearTimeout(t);
        if (r.status >= 200 && r.status < 500) return true;
      } catch {}
      await new Promise((r) => setTimeout(r, 350));
    }
    throw new Error(`预览服务启动超时（>${Math.round(timeoutMs / 1000)}s），请检查工作区 Astro 配置：\n${logs.trim()}`);
  }

  const server = http.createServer(async (req, res) => {
    const reqStart = Date.now();
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(urlObj.pathname);
    const method = req.method || 'GET';
    if (pathname.startsWith('/api/') && pathname !== '/api/debug/log') {
      res.once('finish', () => {
        if (!logger?.isEnabled()) return;
        const level = res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO';
        logger.log(level, 'api', `${method} ${pathname}${urlObj.search} -> ${res.statusCode} (${Date.now() - reqStart}ms)`);
      });
    }
    try {
      const ws = getWorkspace();

      // 1. 静态界面与离线依赖
      if (method === 'GET' && pathname === '/') return sendFile(req, res, path.join(RENDERER_DIR, 'index.html'));
      if (method === 'GET' && pathname.startsWith('/studio/')) {
        const t = safeJoin(RENDERER_DIR, pathname.slice('/studio/'.length));
        return t ? sendFile(req, res, t) : sendJson(res, 403, { error: 'Forbidden' });
      }
      if (method === 'GET' && pathname === '/vendor/marked.js') {
        return sendFile(req, res, fs.existsSync(MARKED_UMD) ? MARKED_UMD : MARKED_MIN, 'immutable');
      }
      if (method === 'GET' && pathname.startsWith('/vendor/katex/')) {
        const t = safeJoin(KATEX_DIST, pathname.slice('/vendor/katex/'.length));
        return t ? sendFile(req, res, t, 'immutable') : sendJson(res, 403, { error: 'Forbidden' });
      }
      if (method === 'GET' && pathname.startsWith('/vendor/codemirror/')) {
        const t = safeJoin(CODEMIRROR_ROOT, pathname.slice('/vendor/codemirror/'.length));
        return t ? sendFile(req, res, t, 'immutable') : sendJson(res, 403, { error: 'Forbidden' });
      }
      if (method === 'GET' && pathname === '/api/custom-bg') {
        if (customBgPath && fs.existsSync(customBgPath)) return sendFile(req, res, customBgPath, 'revalidate');
        res.writeHead(404);
        res.end('No Custom Background');
        return;
      }
      if (method === 'DELETE' && pathname === '/api/custom-bg') {
        if (customBgPath && fs.existsSync(customBgPath)) fs.unlinkSync(customBgPath);
        return sendJson(res, 200, { cleared: true });
      }

      // 1.5 调试日志 API
      if (method === 'GET' && pathname === '/api/debug/config') {
        return sendJson(res, 200, logger ? logger.getStatus() : { enabled: false, logDir: '', logFile: '', files: [] });
      }
      if (method === 'POST' && pathname === '/api/debug/config') {
        const b = await readJsonBody(req);
        const enabled = Boolean(b.enabled);
        if (logger) {
          logger.setEnabled(enabled, { workspace: ws || '' });
        }
        if (enabled && !logger?.isEnabled()) return sendJson(res, 500, { error: 'LOG_UNWRITABLE' });
        onDebugToggle?.(enabled);
        return sendJson(res, 200, logger ? logger.getStatus() : { enabled, logDir: '', logFile: '', files: [] });
      }
      if (method === 'POST' && pathname === '/api/debug/log') {
        const b = await readJsonBody(req, 256 * 1024);
        if (logger?.isEnabled()) {
          logger.log(b.level || 'INFO', b.scope || 'renderer', b.message || '', b.meta);
        }
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'DELETE' && pathname === '/api/debug/logs') {
        const removed = logger ? logger.clearLogs() : 0;
        return sendJson(res, 200, { removed, ...(logger ? logger.getStatus() : {}) });
      }

      // 2. 当前工作区图片与样式（图片按 ETag + 短期缓存，避免打字重绘闪烁）
      if (method === 'GET' && (pathname.startsWith('/img/') || pathname.startsWith('/assets/'))) {
        if (!ws) return sendJson(res, 404, { error: '未选择工作区' });
        const t = safeJoin(getWorkspacePaths(ws).publicDir, pathname.slice(1));
        return t ? sendFile(req, res, t, 'revalidate') : sendJson(res, 403, { error: 'Forbidden' });
      }
      if (method === 'GET' && pathname === '/api/blog-styles.css') {
        if (ws && fs.existsSync(getWorkspacePaths(ws).globalCss)) {
          const raw = fs.readFileSync(getWorkspacePaths(ws).globalCss, 'utf8')
            .replace(/^@import\s+"tailwindcss";\s*/m, '')
            .replace(/^@plugin\s+"@tailwindcss\/typography";\s*/m, '');
          res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(raw);
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
        res.end('');
        return;
      }

      // 3. 工作区管理 API（支持多工作区列表 CRUD）
      if (method === 'GET' && pathname === '/api/meta') {
        const pkg = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8'));
        const wsList = workspaceManager ? workspaceManager.list() : { workspaces: [], activeWorkspaceId: '' };
        return sendJson(res, 200, {
          version: pkg.version,
          workspaceDir: ws || '',
          workspaceName: (workspaceManager && workspaceManager.getActiveName()) || (ws ? path.basename(ws) : ''),
          workspaceValid: isValidBlogWorkspace(ws),
          hasCustomBg: Boolean(customBgPath && fs.existsSync(customBgPath)),
          appEnvDir: resolvedAppEnvDir,
          ...wsList,
        });
      }
      if (method === 'GET' && pathname === '/api/workspaces') {
        const wsList = workspaceManager ? workspaceManager.list() : { workspaces: [], activeWorkspaceId: '' };
        return sendJson(res, 200, { ...wsList, workspaceDir: ws || '' });
      }
      if (method === 'POST' && pathname === '/api/workspace') {
        const body = await readJsonBody(req);
        if (!body.dir || !fs.existsSync(body.dir)) return sendJson(res, 400, { error: '目录不存在' });
        setWorkspace(path.resolve(body.dir));
        return sendJson(res, 200, {
          workspaceDir: getWorkspace(),
          workspaceName: (workspaceManager && workspaceManager.getActiveName()) || path.basename(getWorkspace()),
          workspaceValid: isValidBlogWorkspace(getWorkspace()),
          ...(workspaceManager ? workspaceManager.list() : {}),
        });
      }
      if (method === 'POST' && pathname === '/api/workspaces/activate' && workspaceManager) {
        const b = await readJsonBody(req);
        const list = workspaceManager.activate(b.id);
        return sendJson(res, 200, { ...list, workspaceDir: getWorkspace(), workspaceName: workspaceManager.getActiveName() });
      }
      if (method === 'POST' && pathname === '/api/workspaces/rename' && workspaceManager) {
        const b = await readJsonBody(req);
        return sendJson(res, 200, workspaceManager.rename(b.id, b.name));
      }
      if (method === 'DELETE' && pathname.startsWith('/api/workspaces/') && workspaceManager) {
        const id = pathname.slice('/api/workspaces/'.length);
        const list = workspaceManager.remove(id);
        return sendJson(res, 200, { ...list, workspaceDir: getWorkspace(), workspaceName: workspaceManager.getActiveName() });
      }

      // 3.5 AI 密钥状态与自动读取模型（独立于工作区，读取管理器目录 .env.local）
      const wsEnv = pathname.startsWith('/api/ai/') ? loadManagerEnv(resolvedAppEnvDir) : {};
      const serverKey = (wsEnv.DEEPSEEK_API_KEY || wsEnv.AI_API_KEY || '').trim();


      if (method === 'GET' && pathname === '/api/ai/config-status') {
        return sendJson(res, 200, {
          hasServerKey: Boolean(serverKey),
          envExists: fs.existsSync(envLocalPath),
          envPath: envLocalPath,
          envDir: resolvedAppEnvDir,
          defaultBaseUrl: (wsEnv.AI_BASE_URL || 'https://api.deepseek.com/v1').trim(),
          defaultModel: (wsEnv.AI_MODEL || 'deepseek-chat').trim(),
        });
      }
      if (method === 'POST' && pathname === '/api/ai/init-env') {
        let created = false;
        if (!fs.existsSync(envLocalPath)) {
          fs.writeFileSync(
            envLocalPath,
            '# HoshinoStudio 管理器 AI 密钥配置（仅本机读取，切勿提交到 Git）\nDEEPSEEK_API_KEY=\n# 可选自定义接口与默认模型\n# AI_BASE_URL=https://api.deepseek.com/v1\n# AI_MODEL=deepseek-chat\n',
            'utf8'
          );
          created = true;
        }
        return sendJson(res, 200, { path: envLocalPath, dir: resolvedAppEnvDir, created });
      }
      if (method === 'GET' && pathname === '/api/ai/ollama/status') {
        return sendJson(res, 200, await checkOllama(urlObj.searchParams.get('baseUrl') || 'http://127.0.0.1:11434'));
      }
      if (method === 'GET' && pathname === '/api/ai/models') {
        const provider = urlObj.searchParams.get('provider') || 'deepseek';
        const base = (urlObj.searchParams.get('baseUrl') || wsEnv.AI_BASE_URL || 'https://api.deepseek.com/v1').trim();
        if (provider === 'ollama') {
          const ol = await checkOllama(base);
          return sendJson(res, 200, {
            ok: ol.online,
            source: 'ollama',
            models: ol.models.map((id) => ({ id, reasoning: /r1|reasoner|thinking|qwq/i.test(id) })),
          });
        }
        if (!serverKey) {
          return sendJson(res, 200, { ok: false, needsKey: true, source: provider, models: [] });
        }
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
          const r = await fetch(`${base.replace(/\/+$/, '')}/models`, {
            headers: { Authorization: `Bearer ${serverKey}` },
            signal: ctrl.signal,
          });
          clearTimeout(timer);
          const raw = await r.text();
          if (!r.ok) return sendJson(res, r.status, { error: `获取模型列表失败 (${r.status}): ${raw.slice(0, 200)}` });
          const parsed = JSON.parse(raw);
          const items = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed?.models) ? parsed.models : [];
          const models = items
            .map((m) => {
              const id = typeof m === 'string' ? m : m?.id || m?.name || '';
              return { id, reasoning: /reasoner|r1|o1|o3|o4|thinking|qwq/i.test(id) };
            })
            .filter((m) => m.id)
            .sort((a, b) => {
              const score = (id) => (id === 'deepseek-chat' ? 0 : id === 'deepseek-reasoner' ? 1 : 2);
              return score(a.id) - score(b.id) || a.id.localeCompare(b.id);
            });
          return sendJson(res, 200, { ok: true, source: provider, models });
        } catch (err) {
          clearTimeout(timer);
          return sendJson(res, 502, { error: `连接模型接口失败：${err instanceof Error ? err.message : String(err)}` });
        }
      }

      if (!ws) return sendJson(res, 400, { error: '请先在顶部工作区菜单中选择一个本地博客文件夹' });

      // 4. 文章 API
      if (method === 'GET' && pathname === '/api/posts') {
        return sendJson(res, 200, { posts: listPosts(ws), stats: getPostStats(ws), sections: SECTIONS });
      }
      if (method === 'POST' && pathname === '/api/posts') {
        const b = await readJsonBody(req);
        if (!b.title?.trim()) return sendJson(res, 400, { error: '标题不能为空' });
        return sendJson(res, 201, { post: createPost(ws, b) });
      }
      if (pathname.startsWith('/api/posts/')) {
        const [rawName, action = ''] = pathname.slice('/api/posts/'.length).split('/');
        const filename = path.basename(rawName);
        if (!filename.endsWith('.md')) return sendJson(res, 400, { error: '无效文件名' });
        if (method === 'POST' && action === 'open-typora') {
          return sendJson(res, 200, openInTypora(path.join(getWorkspacePaths(ws).postsDir, filename)));
        }
        if (method === 'POST' && action === 'toggle-draft') return sendJson(res, 200, { draft: toggleDraft(ws, filename) });
        if (method === 'POST' && action === 'toggle-sticky') return sendJson(res, 200, { sticky: toggleSticky(ws, filename) });
        if (method === 'POST' && action === 'touch') return sendJson(res, 200, { updatedDate: refreshUpdatedDate(ws, filename) });
        if (!action && method === 'GET') {
          const post = getPostByFilename(ws, filename);
          return post ? sendJson(res, 200, { post }) : sendJson(res, 404, { error: '文章不存在' });
        }
        if (!action && method === 'PUT') {
          const b = await readJsonBody(req);
          return sendJson(res, 200, { post: savePostByFilename(ws, filename, b) });
        }
        if (!action && method === 'DELETE') {
          return deletePost(ws, filename) ? sendJson(res, 200, { deleted: true }) : sendJson(res, 404, { error: '不存在' });
        }
      }

      // 5. 图库 & 友链 API
      if (method === 'GET' && pathname === '/api/images') {
        return sendJson(res, 200, { images: listImages(ws), details: listImagesWithUsage(ws) });
      }
      if (method === 'POST' && pathname === '/api/images/upload') {
        const b = await readJsonBody(req);
        const m = String(b.dataUrl || '').match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
        if (!m) return sendJson(res, 400, { error: '无效图片数据' });
        return sendJson(res, 201, await importImageBuffer(ws, { buffer: Buffer.from(m[1], 'base64'), originalName: b.filename || 'paste', preset: b.preset || 'cover', webp: b.webp, quality: b.quality, naming: b.naming, article: b.article }));
      }
      if (method === 'DELETE' && pathname.startsWith('/api/images/')) {
        return deleteImage(ws, pathname.slice('/api/images/'.length)) ? sendJson(res, 200, { deleted: true }) : sendJson(res, 404, { error: '不存在' });
      }
      if (method === 'GET' && pathname === '/api/friends') return sendJson(res, 200, { friends: listFriends(ws) });
      if (method === 'POST' && pathname === '/api/friends') {
        const b = await readJsonBody(req);
        return sendJson(res, 201, { friend: addFriend(ws, b), friends: listFriends(ws) });
      }
      if (method === 'DELETE' && pathname.startsWith('/api/friends/')) {
        const idx = Number(pathname.slice('/api/friends/'.length));
        const removed = removeFriend(ws, idx);
        return removed ? sendJson(res, 200, { removed, friends: listFriends(ws) }) : sendJson(res, 404, { error: '不存在' });
      }

      // 6. Git 与部署 API（只读路径全部异步并发，不阻塞主进程）
      if (method === 'GET' && pathname === '/api/git/status') {
        const snapshot = await getGitStatusSnapshotAsync(ws, urlObj.searchParams.has('brief'));
        return sendJson(res, 200, snapshot);
      }
      if (method === 'GET' && pathname === '/api/git/identity') return sendJson(res, 200, gitIdentity(ws));
      if (method === 'POST' && pathname === '/api/git/merge') {
        try {
          return sendJson(res, 200, mergeDraft(ws, await readJsonBody(req)));
        } catch (err) {
          if (err?.code === 'MERGE_CONFLICT') {
            return sendJson(res, 409, {
              error: 'MERGE_CONFLICT',
              conflicts: err.conflicts || [],
              source: err.source || '',
              target: err.target || '',
              strategy: err.strategy || 'default',
            });
          }
          throw err;
        }
      }
      if (method === 'GET' && pathname === '/api/git/history') {
        const ref = urlObj.searchParams.get('ref') || '';
        const limit = Math.min(100, Math.max(1, Number(urlObj.searchParams.get('limit') || 25) || 25));
        return sendJson(res, 200, { ref, history: await getCommitHistoryAsync(ws, limit, ref, urlObj.searchParams.has("all")) });
      }
      if (method === 'GET' && pathname === '/api/git/branches') return sendJson(res, 200, await listBranchesAsync(ws));
      if (method === 'POST' && pathname === '/api/git/branches/checkout') {
        return sendJson(res, 200, { branches: checkoutBranch(ws, (await readJsonBody(req)).branch) });
      }
      if (method === 'POST' && pathname === '/api/git/branches/create') {
        const b = await readJsonBody(req);
        return sendJson(res, 200, { branches: createBranch(ws, b.name, b.startPoint) });
      }
      if (method === 'POST' && pathname === '/api/git/branches/delete') {
        const b = await readJsonBody(req);
        return sendJson(res, 200, { branches: deleteBranch(ws, b.name, Boolean(b.force)) });
      }
      if (method === 'POST' && pathname === '/api/git/fetch') {
        return sendJson(res, 200, fetchRemote(ws, (await readJsonBody(req)).remote));
      }
      if (method === 'POST' && pathname === '/api/git/pull') {
        return sendJson(res, 200, pullBranch(ws, (await readJsonBody(req)).remote));
      }
      if (method === 'GET' && pathname.startsWith('/api/git/commit/')) {
        return sendJson(res, 200, await getCommitDetailsAsync(ws, pathname.slice('/api/git/commit/'.length)));
      }
      if (method === 'POST' && pathname === '/api/git/revert') {
        return sendJson(res, 200, revertCommit(ws, (await readJsonBody(req)).hash));
      }
      if (method === 'POST' && pathname === '/api/git/reset') {
        const b = await readJsonBody(req);
        return sendJson(res, 200, resetToCommit(ws, b.hash, b.mode));
      }
      if (method === 'GET' && pathname === '/api/git/diff') {
        return sendJson(res, 200, { diff: await getFileDiffAsync(ws, urlObj.searchParams.get('path') || '', urlObj.searchParams.get('staged') === '1', urlObj.searchParams.has('combined')) });
      }
      if (method === 'POST' && pathname === '/api/git/stage') { stageFile(ws, (await readJsonBody(req)).path); return sendJson(res, 200, getDetailedGitStatus(ws)); }
      if (method === 'POST' && pathname === '/api/git/unstage') { unstageFile(ws, (await readJsonBody(req)).path); return sendJson(res, 200, getDetailedGitStatus(ws)); }
      if (method === 'POST' && pathname === '/api/git/stage-all') { stageAll(ws); return sendJson(res, 200, getDetailedGitStatus(ws)); }
      if (method === 'POST' && pathname === '/api/git/discard') { discardFile(ws, (await readJsonBody(req)).path); return sendJson(res, 200, getDetailedGitStatus(ws)); }
      if (method === 'POST' && pathname === '/api/git/build') return sendJson(res, 200, runBuildCheck(ws));
      if (method === 'POST' && pathname === '/api/git/commit') return sendJson(res, 200, commitChanges(ws, await readJsonBody(req)));
      if (method === 'POST' && pathname === '/api/git/push') return sendJson(res, 200, pushChanges(ws, await readJsonBody(req)));
      if (method === 'GET' && pathname === '/api/deploy/config') return sendJson(res, 200, await getDeployConfigAsync(ws));
      if (method === 'POST' && pathname === '/api/deploy/remotes') {
        const b = await readJsonBody(req);
        return sendJson(res, 200, { remotes: addOrUpdateRemote(ws, b.name, b.url), config: getDeployConfig(ws) });
      }
      if (method === 'DELETE' && pathname.startsWith('/api/deploy/remotes/')) {
        return sendJson(res, 200, { remotes: removeRemote(ws, pathname.slice('/api/deploy/remotes/'.length)), config: getDeployConfig(ws) });
      }
      if (method === 'POST' && pathname === '/api/deploy/github-workflow') return sendJson(res, 200, toggleGithubWorkflow(ws, Boolean((await readJsonBody(req)).enable)));
      if (method === 'POST' && pathname === '/api/deploy/vercel-config') return sendJson(res, 200, toggleVercelConfig(ws, Boolean((await readJsonBody(req)).enable)));

      if (method === 'POST' && pathname === '/api/preview/start') {
        const { astroBin } = getWorkspacePaths(ws);
        if (!fs.existsSync(astroBin)) return sendJson(res, 400, { error: '当前工作区未安装 Astro（请先在该目录运行 npm install）' });
        const targetUrl = 'http://127.0.0.1:4321/';
        if (previewProc && !previewProc.killed && previewWorkspace !== ws) {
          try { previewProc.kill(); } catch {}
          previewProc = null;
        }
        let alreadyUp = false;
        if (previewProc && !previewProc.killed) {
          try {
            const r = await fetch(targetUrl);
            if (r.status >= 200 && r.status < 500) alreadyUp = true;
          } catch {}
        }
        if (!alreadyUp) {
          if (previewProc && !previewProc.killed) {
            try { previewProc.kill(); } catch {}
          }
          previewWorkspace = ws;
          const node = resolveExecutable('node');
          if (!node) return sendJson(res, 400, { error: 'NODE_MISSING' });
          const child = previewProc = spawn(node, [astroBin, 'dev', '--port', '4321', '--host', '127.0.0.1'], {
            cwd: ws,
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
            env: { ...toolEnv(), ASTRO_TELEMETRY_DISABLED: '1' },
          });
          previewProc.stdout?.on('data', (chunk) => logger?.info('preview', chunk.toString('utf8').trim()));
          previewProc.stderr?.on('data', (chunk) => logger?.warn('preview', chunk.toString('utf8').trim()));
          child.once('error', err => {
            logger?.error('preview', err.message);
            if (child === previewProc) previewProc = null;
          });
          child.on('exit', (code) => {
            logger?.info('preview', `预览服务已退出 (code=${code})`);
            if (child === previewProc) previewProc = null;
          });
          await waitForPreviewReady(child, targetUrl, 20000);
        }
        return sendJson(res, 200, { url: 'http://localhost:4321', ready: true });
      }

      // 7. AI 对话与提交摘要 API
      if (method === 'POST' && pathname === '/api/ai/chat') {
        const b = await readJsonBody(req);
        const provider = b.provider || 'deepseek';
        const base = String(b.baseUrl || wsEnv.AI_BASE_URL || 'https://api.deepseek.com/v1').trim();
        const model = String(b.model || wsEnv.AI_MODEL || 'deepseek-chat').trim();
        const effort = String(b.reasoningEffort || '').trim();
        if (provider !== 'ollama' && !serverKey) return sendJson(res, 400, { error: '管理器目录 .env.local 未配置 DEEPSEEK_API_KEY' });
        const headers = { 'Content-Type': 'application/json' };
        if (provider !== 'ollama' && serverKey) headers.Authorization = `Bearer ${serverKey}`;

        const isReasoner = /reasoner|r1|o1|o3|o4|thinking|qwq/i.test(model);
        const cleanMessages = [];
        for (const msg of Array.isArray(b.messages) ? b.messages : []) {
          if (!msg || !msg.role || !msg.content) continue;
          const prev = cleanMessages[cleanMessages.length - 1];
          if (isReasoner && prev && prev.role === msg.role && msg.role !== 'system') {
            prev.content = `${prev.content}\n\n${msg.content}`;
          } else {
            cleanMessages.push({ role: msg.role, content: String(msg.content) });
          }
        }

        const payload = { model, messages: cleanMessages };
        if (!isReasoner) payload.temperature = 0.7;
        if (effort && ['low', 'medium', 'high'].includes(effort) && /o1|o3|o4|gpt-5|gemini|claude|thinking/i.test(model)) {
          payload.reasoning_effort = effort;
        }

        const timeoutMs = isReasoner ? 90_000 : 45_000;
        logger?.info('ai', `chat start provider=${provider} model=${model} timeout=${timeoutMs / 1000}s`);
        let up;
        try {
          up = await fetchAiWithTimeout(`${base.replace(/\/+$/, '')}/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
          }, { timeoutMs, res });
        } catch (err) {
          if (err?.code === 'AI_TIMEOUT') {
            logger?.warn('ai', `chat timeout after ${err.timeoutSec}s provider=${provider} model=${model}`);
            if (!res.writableEnded) return sendJson(res, 504, { error: 'AI_TIMEOUT', timeoutSec: err.timeoutSec });
            return;
          }
          if (err?.code === 'AI_ABORTED') {
            logger?.info('ai', `chat aborted provider=${provider} model=${model}`);
            if (!res.writableEnded) return sendJson(res, 499, { error: 'AI_ABORTED' });
            return;
          }
          logger?.warn('ai', `chat network error provider=${provider} model=${model}: ${err.message}`);
          if (!res.writableEnded) return sendJson(res, 502, { error: `连接模型接口失败：${err.message}` });
          return;
        }
        const text = await up.text();
        if (!up.ok) return sendJson(res, up.status, { error: `模型接口报错 (${up.status}): ${text.slice(0, 300)}` });
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          return sendJson(res, 502, { error: `模型接口返回非 JSON 内容：${text.slice(0, 200)}` });
        }
        const msgObj = parsed?.choices?.[0]?.message || {};
        return sendJson(res, 200, {
          reply: msgObj.content || '',
          reasoning: msgObj.reasoning_content || msgObj.reasoning || '',
          modelUsed: parsed?.model || model,
        });
      }
      if (method === 'POST' && pathname === '/api/ai/commit-message') {
        const b = await readJsonBody(req);
        const provider = b.provider || 'deepseek';
        const base = String(b.baseUrl || wsEnv.AI_BASE_URL || 'https://api.deepseek.com/v1').trim();
        const model = String(b.model || wsEnv.AI_MODEL || 'deepseek-chat').trim();
        if (provider !== 'ollama' && !serverKey) return sendJson(res, 400, { error: '管理器目录 .env.local 未配置 DEEPSEEK_API_KEY' });
        const ctx = getCommitDiffContext(ws, 4000, b.paths);
        if (!ctx) return sendJson(res, 400, { error: '当前没有可总结的 Git 变更' });
        const headers = { 'Content-Type': 'application/json' };
        if (provider !== 'ollama' && serverKey) headers.Authorization = `Bearer ${serverKey}`;
        const isReasoner = /reasoner|r1|o1|o3|o4|thinking|qwq/i.test(model);
        const payload = {
          model,
          messages: [
            { role: 'system', content: '只返回 JSON 对象，type 为 content、feat、fix、style、docs 或 chore。summary 为不带前缀的中文提交说明。' + (b.detail ? '首行简述，空行后分点说明。' : '限单行 50 字。') },
            { role: 'user', content: ctx },
          ],
        };
        if (!isReasoner) payload.temperature = 0.3;
        const timeoutMs = isReasoner ? 60_000 : 30_000;
        logger?.info('ai', `commit-message start provider=${provider} model=${model} timeout=${timeoutMs / 1000}s`);
        let up;
        try {
          up = await fetchAiWithTimeout(`${base.replace(/\/+$/, '')}/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
          }, { timeoutMs, res });
        } catch (err) {
          if (err?.code === 'AI_TIMEOUT') {
            logger?.warn('ai', `commit-message timeout after ${err.timeoutSec}s provider=${provider} model=${model}`);
            if (!res.writableEnded) return sendJson(res, 504, { error: 'AI_TIMEOUT', timeoutSec: err.timeoutSec });
            return;
          }
          if (err?.code === 'AI_ABORTED') {
            logger?.info('ai', `commit-message aborted provider=${provider} model=${model}`);
            if (!res.writableEnded) return sendJson(res, 499, { error: 'AI_ABORTED' });
            return;
          }
          logger?.warn('ai', `commit-message network error provider=${provider} model=${model}: ${err.message}`);
          if (!res.writableEnded) return sendJson(res, 502, { error: `连接模型接口失败：${err.message}` });
          return;
        }
        const text = await up.text();
        if (!up.ok) return sendJson(res, up.status, { error: `模型接口报错 (${up.status}): ${text.slice(0, 300)}` });
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          return sendJson(res, 502, { error: `模型接口返回非 JSON 内容：${text.slice(0, 200)}` });
        }
        const msg = (parsed?.choices?.[0]?.message?.content || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
        return sendJson(res, 200, { message: msg });
      }

      sendJson(res, 404, { error: 'API 不存在' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger?.error('api', `${method} ${pathname} 异常: ${message}`, err instanceof Error ? err.stack : undefined);
      sendJson(res, 500, { error: message });
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, close: () => { previewProc?.kill(); server.close(); } });
    });
  });
}
