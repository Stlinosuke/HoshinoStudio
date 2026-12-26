import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { getWorkspacePaths } from './workspace.mjs';

const DEFAULT_VERCEL_JSON = {
  framework: 'astro',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  headers: [{ source: '/img/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }],
};

const DEFAULT_GH_WORKFLOW = `name: Deploy Blog to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
`;

function runGit(workspaceDir, args) {
  return spawnSync('git', args, { cwd: workspaceDir, encoding: 'utf8' });
}

export function getDetailedGitStatus(workspaceDir) {
  const res = runGit(workspaceDir, ['status', '--porcelain', '-uall']);
  if (res.status !== 0) return { branch: '未初始化 Git', files: [] };
  const branch = runGit(workspaceDir, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim() || 'main';
  const files = res.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const indexStatus = line[0];
      const workTreeStatus = line[1];
      let filePath = line.slice(3).trim();
      if (filePath.startsWith('"') && filePath.endsWith('"')) filePath = filePath.slice(1, -1);
      const untracked = indexStatus === '?' && workTreeStatus === '?';
      return {
        path: filePath,
        staged: !untracked && indexStatus !== ' ',
        unstaged: untracked || workTreeStatus !== ' ',
        untracked,
      };
    });
  return { branch, files };
}

export function getFileDiff(workspaceDir, filePath, staged = false) {
  const safePath = filePath.replace(/\\/g, '/');
  const fullPath = path.resolve(workspaceDir, safePath);
  if (!fullPath.startsWith(path.resolve(workspaceDir))) throw new Error('非法文件路径');

  const statusLine = runGit(workspaceDir, ['status', '--porcelain', '--', safePath]).stdout.trim();
  if (statusLine.startsWith('??')) {
    if (!fs.existsSync(fullPath)) return '';
    const stat = fs.statSync(fullPath);
    if (stat.size > 200 * 1024) return `--- 新文件（二进制或大于 200KB，共 ${Math.round(stat.size / 1024)} KB）---`;
    return fs.readFileSync(fullPath, 'utf8').split(/\r?\n/).slice(0, 300).map((l) => `+${l}`).join('\n');
  }

  const res = runGit(workspaceDir, staged ? ['diff', '--cached', '--', safePath] : ['diff', '--', safePath]);
  if (res.stdout.trim()) return res.stdout;
  const fallback = runGit(workspaceDir, staged ? ['diff', '--', safePath] : ['diff', '--cached', '--', safePath]);
  return fallback.stdout || '（无文本差异，可能为二进制文件）';
}

export function stageFile(workspaceDir, filePath) {
  const res = runGit(workspaceDir, ['add', '--', filePath]);
  if (res.status !== 0) throw new Error(res.stderr || '暂存失败');
}

export function unstageFile(workspaceDir, filePath) {
  const res = runGit(workspaceDir, ['reset', 'HEAD', '--', filePath]);
  if (res.status !== 0) throw new Error(res.stderr || '取消暂存失败');
}

export function stageAll(workspaceDir) {
  const res = runGit(workspaceDir, ['add', '-A']);
  if (res.status !== 0) throw new Error(res.stderr || '全部暂存失败');
}

export function discardFile(workspaceDir, filePath) {
  const fullPath = path.resolve(workspaceDir, filePath);
  if (!fullPath.startsWith(path.resolve(workspaceDir))) throw new Error('非法文件路径');
  const statusLine = runGit(workspaceDir, ['status', '--porcelain', '--', filePath]).stdout.trim();
  if (statusLine.startsWith('??')) {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    return;
  }
  runGit(workspaceDir, ['reset', 'HEAD', '--', filePath]);
  const res = runGit(workspaceDir, ['checkout', '--', filePath]);
  if (res.status !== 0) throw new Error(res.stderr || '还原失败');
}

export function getCommitHistory(workspaceDir, limit = 12) {
  const res = runGit(workspaceDir, ['log', '-n', String(limit), '--pretty=format:%h\t%ad\t%d\t%s', '--date=short']);
  if (res.status !== 0) return [];
  return res.stdout.split(/\r?\n/).filter(Boolean).map((line) => {
    const [hash, date, refs, ...msg] = line.split('\t');
    return { hash, date, refs: (refs || '').trim(), message: msg.join('\t') };
  });
}

export function getLatestCommitInfo(workspaceDir) {
  return {
    commit: runGit(workspaceDir, ['log', '-n', '1', '--oneline']).stdout.trim() || '无提交记录',
    tag: runGit(workspaceDir, ['describe', '--tags', '--abbrev=0']).stdout.trim() || '无标签',
  };
}

export function getCommitDiffContext(workspaceDir, maxChars = 4000) {
  const detailed = getDetailedGitStatus(workspaceDir);
  const safeFiles = detailed.files.filter((f) => !/(^|\/)\.env(\.|$)/i.test(f.path));
  if (safeFiles.length === 0) return '';
  const staged = safeFiles.filter((f) => f.staged);
  const useStaged = staged.length > 0;
  const targets = useStaged ? staged : safeFiles;
  const summary = targets.map((f) => `- [${f.untracked ? '新增' : f.staged ? '已暂存' : '已修改'}] ${f.path}`).join('\n');
  const diffs = [];
  for (const f of targets.slice(0, 12)) {
    try {
      const d = getFileDiff(workspaceDir, f.path, useStaged);
      if (d) diffs.push(`### ${f.path}\n${d.slice(0, 900)}`);
    } catch {}
  }
  return `变更范围：${useStaged ? '已暂存文件' : '工作区未暂存文件'}\n文件列表：\n${summary}\n\n差异片段：\n${diffs.join('\n\n')}`.slice(0, maxChars);
}

export function runBuildCheck(workspaceDir) {
  const { astroBin } = getWorkspacePaths(workspaceDir);
  if (!fs.existsSync(astroBin)) return { ok: false, output: '当前工作区未安装 Astro（请先在该目录运行 npm install）' };
  const res = spawnSync(process.execPath, [astroBin, 'build'], {
    cwd: workspaceDir,
    encoding: 'utf8',
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
  });
  return { ok: res.status === 0, output: (res.stdout || '') + (res.stderr || '') };
}

export function commitChanges(workspaceDir, { message, tag = '', stageAllFiles = false }) {
  if (!message || !String(message).trim()) throw new Error('提交说明不能为空');
  if (stageAllFiles) stageAll(workspaceDir);
  if (!runGit(workspaceDir, ['diff', '--cached', '--name-only']).stdout.trim()) {
    throw new Error('暂存区为空，请先勾选要提交的文件或点击“全部暂存”');
  }
  const commit = runGit(workspaceDir, ['commit', '-m', message.trim()]);
  if (commit.status !== 0) throw new Error(commit.stderr || commit.stdout || 'git commit 失败');
  let tagCreated = '';
  if (tag && String(tag).trim()) {
    const cleanTag = String(tag).trim();
    const t = runGit(workspaceDir, ['tag', '-a', cleanTag, '-m', `Release ${cleanTag}`]);
    if (t.status !== 0) throw new Error(t.stderr || `创建标签 ${cleanTag} 失败`);
    tagCreated = cleanTag;
  }
  return { commitOut: commit.stdout.trim(), tagCreated };
}

export function pushChanges(workspaceDir, { remote = 'origin', pushTags = true } = {}) {
  const args = ['push', remote];
  if (pushTags) args.push('--follow-tags');
  const push = runGit(workspaceDir, args);
  if (push.status !== 0) throw new Error(push.stderr || push.stdout || 'git push 失败');
  return { pushOut: (push.stdout + push.stderr).trim() };
}

export function listRemotes(workspaceDir) {
  const res = runGit(workspaceDir, ['remote', '-v']);
  if (res.status !== 0) return [];
  const map = new Map();
  for (const line of res.stdout.split(/\r?\n/)) {
    const m = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)/);
    if (m && !map.has(m[1])) map.set(m[1], m[2]);
  }
  return [...map.entries()].map(([name, url]) => ({ name, url }));
}

export function addOrUpdateRemote(workspaceDir, name, url) {
  const cleanName = String(name || '').trim();
  const cleanUrl = String(url || '').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(cleanName)) throw new Error('Remote 名称不合法');
  if (!cleanUrl) throw new Error('仓库地址不能为空');
  const exists = listRemotes(workspaceDir).some((r) => r.name === cleanName);
  const res = runGit(workspaceDir, exists ? ['remote', 'set-url', cleanName, cleanUrl] : ['remote', 'add', cleanName, cleanUrl]);
  if (res.status !== 0) throw new Error(res.stderr || '保存 Remote 失败');
  return listRemotes(workspaceDir);
}

export function removeRemote(workspaceDir, name) {
  const res = runGit(workspaceDir, ['remote', 'remove', name]);
  if (res.status !== 0) throw new Error(res.stderr || '删除 Remote 失败');
  return listRemotes(workspaceDir);
}

export function getDeployConfig(workspaceDir) {
  const { ghWorkflow, vercelJson } = getWorkspacePaths(workspaceDir);
  const remotes = listRemotes(workspaceDir);
  const origin = remotes.find((r) => r.name === 'origin')?.url || remotes[0]?.url || '';
  return {
    hasGithubWorkflow: fs.existsSync(ghWorkflow),
    hasVercelJson: fs.existsSync(vercelJson),
    remotes,
    vercelImportUrl: origin ? `https://vercel.com/new/import?s=${encodeURIComponent(origin.replace(/\.git$/, ''))}` : 'https://vercel.com/new',
  };
}

export function toggleGithubWorkflow(workspaceDir, enable) {
  const { ghWorkflow } = getWorkspacePaths(workspaceDir);
  if (enable) {
    fs.mkdirSync(path.dirname(ghWorkflow), { recursive: true });
    fs.writeFileSync(ghWorkflow, DEFAULT_GH_WORKFLOW, 'utf8');
  } else if (fs.existsSync(ghWorkflow)) {
    fs.unlinkSync(ghWorkflow);
  }
  return getDeployConfig(workspaceDir);
}

export function toggleVercelConfig(workspaceDir, enable) {
  const { vercelJson } = getWorkspacePaths(workspaceDir);
  if (enable) fs.writeFileSync(vercelJson, JSON.stringify(DEFAULT_VERCEL_JSON, null, 2) + '\n', 'utf8');
  else if (fs.existsSync(vercelJson)) fs.unlinkSync(vercelJson);
  return getDeployConfig(workspaceDir);
}
