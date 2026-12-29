import { resolveExecutable, toolEnv } from './runtime.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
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
  const git = resolveExecutable('git');
  if (!git) return { status: 1, stdout: '', stderr: 'GIT_MISSING' };
  const result = spawnSync(git, ['-c', 'core.quotePath=false', ...args], { cwd: workspaceDir, encoding: 'utf8', windowsHide: true });
  if (result.error) return { status: 1, stdout: '', stderr: result.error.code === 'ENOENT' ? 'GIT_MISSING' : result.error.message };
  return result;
}

function runGitAsync(workspaceDir, args) {
  return new Promise((resolve) => {
    const git = resolveExecutable('git');
    if (!git) return resolve({ status: 1, stdout: '', stderr: 'GIT_MISSING' });
    execFile(
      git,
      ['-c', 'core.quotePath=false', ...args],
      { cwd: workspaceDir, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout = '', stderr = '') => {
        const status = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        resolve({ status, stdout, stderr: stderr || (err && !stdout ? err.message : '') });
      }
    );
  });
}

function nthSpaceTail(line, count) {
  let idx = -1;
  for (let i = 0; i < count; i++) {
    idx = line.indexOf(' ', idx + 1);
    if (idx === -1) return '';
  }
  return line.slice(idx + 1);
}

function parsePorcelainV2(stdout) {
  let branch = '';
  let upstream = '';
  let ahead = null;
  const files = [];
  for (const line of String(stdout || '').split('\0')) {
    if (!line) continue;
    if (line.startsWith('# branch.head ')) {
      const head = line.slice(14).trim();
      branch = head === '(detached)' ? 'HEAD' : head;
    } else if (line.startsWith('# branch.upstream ')) {
      upstream = line.slice(18).trim();
    } else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+)\s+-\d+/);
      if (m) ahead = Number(m[1]);
    } else if (line.startsWith('1 ')) {
      const x = line[2];
      const y = line[3];
      const filePath = nthSpaceTail(line, 8);
      if (!filePath) continue;
      files.push({
        path: filePath,
        deleted: y === 'D' || (x === 'D' && y === '.'),
        staged: x !== '.',
        unstaged: y !== '.',
        untracked: false,
      });
    } else if (line.startsWith('u ')) {
      const filePath = nthSpaceTail(line, 10);
      if (!filePath) continue;
      files.push({
        path: filePath,
        deleted: false,
        staged: true,
        unstaged: true,
        untracked: false,
      });
    } else if (line.startsWith('? ')) {
      const filePath = line.slice(2);
      if (!filePath) continue;
      files.push({
        path: filePath,
        deleted: false,
        staged: false,
        unstaged: true,
        untracked: true,
      });
    }
  }
  return { branch: branch || 'HEAD', upstream, ahead: upstream ? ahead : null, files };
}

function parseHistoryOutput(stdout, unpushedSet) {
  return String(stdout || '')
    .split('\x1e')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((rec) => {
      const [fullHash = '', hash = '', date = '', relDate = '', author = '', refs = '', parents = '', subject = '', body = ''] = rec.split('\x1f');
      const cleanFull = fullHash.trim();
      return {
        fullHash: cleanFull,
        parents: parents.split(' ').filter(Boolean),
        hash: hash.trim(),
        date: date.trim(),
        relDate: relDate.trim(),
        author: author.trim(),
        refs: refs.trim(),
        subject: subject.trim(),
        body: body.trim(),
        message: subject.trim(),
        unpushed: unpushedSet.has(cleanFull),
      };
    });
}

function parseRemoteOutput(stdout) {
  const map = new Map();
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const m = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)/);
    if (m && !map.has(m[1])) map.set(m[1], m[2]);
  }
  return [...map.entries()].map(([name, url]) => ({ name, url }));
}

export function getDetailedGitStatus(workspaceDir, brief = false) {
  const res = runGit(workspaceDir, ['status', '--porcelain', '--no-renames', '-z', '-uall']);
  if (res.status !== 0) {
    return { available: false, missingGit: res.stderr === 'GIT_MISSING', uninitialized: /not a git repository/i.test(res.stderr || ''), branch: '', files: [] };
  }
  if (brief) return { available: true, count: res.stdout.split('\0').length - 1 };
  const branch = runGit(workspaceDir, ['branch', '--show-current']).stdout.trim() || 'HEAD';
  const upstreamRes = runGit(workspaceDir, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']);
  const upstream = upstreamRes.status === 0 ? upstreamRes.stdout.trim() : '';
  const ahead = upstream && runGit(workspaceDir, ['rev-list', '--count', '@{upstream}..HEAD']);
  const files = res.stdout
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const indexStatus = line[0];
      const workTreeStatus = line[1];
      const filePath = line.slice(3);
      const untracked = indexStatus === '?' && workTreeStatus === '?';
      return {
        path: filePath,
        deleted: workTreeStatus === 'D' || (indexStatus === 'D' && workTreeStatus === ' '),
        staged: !untracked && indexStatus !== ' ',
        unstaged: untracked || workTreeStatus !== ' ',
        untracked,
      };
    });
  return { available: true, branch, upstream, files, ahead: ahead.status === 0 ? Number(ahead.stdout.trim()) : null };
}

export function getFileDiff(workspaceDir, filePath, staged = false, combined = false) {
  const safePath = filePath.replace(/\\/g, '/');
  const fullPath = path.resolve(workspaceDir, safePath);
  if (!fullPath.startsWith(path.resolve(workspaceDir) + path.sep)) throw new Error('非法文件路径');

  const statusLine = runGit(workspaceDir, ['--literal-pathspecs', 'status', '--porcelain', '--', safePath]).stdout.trim();
  if (statusLine.startsWith('??')) {
    if (!fs.existsSync(fullPath)) return '';
    if (!fs.realpathSync(fullPath).startsWith(fs.realpathSync(workspaceDir) + path.sep)) throw new Error('非法文件路径');
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) return '';
    if (stat.size > 200 * 1024) return `--- 新文件（二进制或大于 200KB，共 ${Math.round(stat.size / 1024)} KB）---`;
    const buffer = fs.readFileSync(fullPath);
    if (buffer.includes(0)) return 'Binary · ' + stat.size + ' B';
    return buffer.toString('utf8').split(/\r?\n/).slice(0, 300).map((l) => `+${l}`).join('\n');
  }

  if (combined) {
    const diff = runGit(workspaceDir, ['--literal-pathspecs', 'diff', 'HEAD', '--', safePath]);
    if (diff.status === 0) return diff.stdout || '';
  }
  const res = runGit(workspaceDir, staged ? ['--literal-pathspecs', 'diff', '--cached', '--', safePath] : ['--literal-pathspecs', 'diff', '--', safePath]);
  if (res.stdout.trim()) return res.stdout;
  const fallback = runGit(workspaceDir, staged ? ['--literal-pathspecs', 'diff', '--', safePath] : ['--literal-pathspecs', 'diff', '--cached', '--', safePath]);
  return fallback.stdout || '（无文本差异，可能为二进制文件）';
}

export function stageFile(workspaceDir, filePath) {
  const res = runGit(workspaceDir, ['add', '--', filePath]);
  if (res.status !== 0) throw new Error(res.stderr || '暂存失败');
}

export function unstageFile(workspaceDir, filePath) {
  const res = runGit(workspaceDir, ['--literal-pathspecs', 'reset', 'HEAD', '--', filePath]);
  if (res.status !== 0) throw new Error(res.stderr || '取消暂存失败');
}

export function stageAll(workspaceDir) {
  const res = runGit(workspaceDir, ['add', '-A']);
  if (res.status !== 0) throw new Error(res.stderr || '全部暂存失败');
}

export function discardFile(workspaceDir, filePath) {
  const fullPath = path.resolve(workspaceDir, filePath);
  if (!fullPath.startsWith(path.resolve(workspaceDir) + path.sep)) throw new Error('非法文件路径');
  const statusLine = runGit(workspaceDir, ['--literal-pathspecs', 'status', '--porcelain', '--', filePath]).stdout.trim();
  if (statusLine.startsWith('??')) {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    return;
  }
  runGit(workspaceDir, ['--literal-pathspecs', 'reset', 'HEAD', '--', filePath]);
  const res = runGit(workspaceDir, ['--literal-pathspecs', 'checkout', '--', filePath]);
  if (res.status !== 0) throw new Error(res.stderr || '还原失败');
}

export function getCommitHistory(workspaceDir, limit = 25, ref = '', all = false) {
  const cleanRef = String(ref || '').trim();
  const args = ['log', '--topo-order'];
  if (all) args.push('--all');
  if (cleanRef) {
    if (cleanRef.startsWith('-') || !/^[A-Za-z0-9._\/@-]+$/.test(cleanRef)) return [];
    const check = runGit(workspaceDir, ['rev-parse', '--verify', '--quiet', cleanRef]);
    if (check.status !== 0) return [];
    args.push(cleanRef);
  }
  args.push(
    '-n',
    String(limit),
    '--date=format:%Y-%m-%d %H:%M',
    '--pretty=format:%H%x1f%h%x1f%ad%x1f%ar%x1f%an%x1f%D%x1f%P%x1f%s%x1f%b%x1e'
  );
  const res = runGit(workspaceDir, args);
  if (res.status !== 0) return [];

  const unpushedSet = new Set();
  if (!cleanRef && !all) {
    const up = runGit(workspaceDir, ['rev-list', '-n', String(limit), '@{upstream}..HEAD']);
    if (up.status === 0) {
      for (const line of up.stdout.split(/\r?\n/)) {
        const h = line.trim();
        if (h) unpushedSet.add(h);
      }
    }
  }

  return res.stdout
    .split('\x1e')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((rec) => {
      const [fullHash = '', hash = '', date = '', relDate = '', author = '', refs = '', parents = '', subject = '', body = ''] = rec.split('\x1f');
      const cleanFull = fullHash.trim();
      return {
        fullHash: cleanFull,
        parents: parents.split(" ").filter(Boolean),
        hash: hash.trim(),
        date: date.trim(),
        relDate: relDate.trim(),
        author: author.trim(),
        refs: refs.trim(),
        subject: subject.trim(),
        body: body.trim(),
        message: subject.trim(),
        unpushed: unpushedSet.has(cleanFull),
      };
    });
}

export function getCommitDetails(workspaceDir, hash) {
  const cleanHash = String(hash || '').trim();
  if (!/^[0-9a-fA-F]{4,40}$/.test(cleanHash)) throw new Error('无效的 Commit Hash');
  const metaRes = runGit(workspaceDir, [
    'show',
    '-s',
    '--date=format:%Y-%m-%d %H:%M',
    '--pretty=format:%H%x1f%h%x1f%an%x1f%ae%x1f%ad%x1f%D%x1f%s%x1f%b',
    cleanHash,
  ]);
  if (metaRes.status !== 0) throw new Error(metaRes.stderr || '读取 Commit 详情失败');
  const [fullHash = '', shortHash = '', author = '', email = '', date = '', refs = '', subject = '', body = ''] = metaRes.stdout.split('\x1f');

  const filesRes = runGit(workspaceDir, ['show', '--diff-merges=first-parent', '--name-status', '--format=', cleanHash]);
  const files = (filesRes.stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\t+/);
      return { status: parts[0] || 'M', path: parts.slice(1).join(' -> ') };
    });

  const statRes = runGit(workspaceDir, ['show', '--shortstat', '--format=', cleanHash]);
  return {
    fullHash: fullHash.trim(),
    hash: shortHash.trim(),
    author: author.trim(),
    email: email.trim(),
    date: date.trim(),
    refs: refs.trim(),
    subject: subject.trim(),
    body: body.trim(),
    summaryStat: (statRes.stdout || '').trim(),
    files,
  };
}

export function listBranches(workspaceDir) {
  const currentRes = runGit(workspaceDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (currentRes.status !== 0) return { current: '', local: [], remote: [] };
  const current = currentRes.stdout.trim();
  const localRes = runGit(workspaceDir, ['branch', '--format=%(refname:short)%09%(HEAD)%09%(upstream:short)']);
  const local = (localRes.stdout || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [name = '', head = '', upstream = ''] = line.split('\t');
      return { name: name.trim(), isCurrent: head.trim() === '*', upstream: upstream.trim() };
    });
  const remoteRes = runGit(workspaceDir, ['branch', '-r', '--format=%(refname:short)']);
  const remote = (remoteRes.stdout || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.includes('->') && !s.endsWith('/HEAD'));
  return { current, local, remote };
}

export function checkoutBranch(workspaceDir, branchName) {
  const clean = String(branchName || '').trim();
  if (!clean || clean.startsWith('-') || !/^[A-Za-z0-9._\/-]+$/.test(clean)) throw new Error('分支名不合法');
  const branches = listBranches(workspaceDir);
  const isLocal = branches.local.some((b) => b.name === clean);
  let res;
  if (isLocal) {
    res = runGit(workspaceDir, ['checkout', clean]);
  } else if (branches.remote.includes(clean)) {
    const shortName = clean.replace(/^[^/]+\//, '');
    const localExists = branches.local.some((b) => b.name === shortName);
    res = localExists ? runGit(workspaceDir, ['checkout', shortName]) : runGit(workspaceDir, ['checkout', '-t', clean]);
  } else {
    res = runGit(workspaceDir, ['checkout', clean]);
  }
  if (res.status !== 0) throw new Error(res.stderr || res.stdout || '切换分支失败');
  return listBranches(workspaceDir);
}

export function createBranch(workspaceDir, name, startPoint = '') {
  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.startsWith('-') || !/^[A-Za-z0-9._\/-]+$/.test(cleanName)) throw new Error('新分支名不合法');
  const args = ['checkout', '-b', cleanName];
  if (startPoint && String(startPoint).trim()) {
    const cleanStart = String(startPoint).trim();
    if (cleanStart.startsWith('-') || !/^[A-Za-z0-9._\/-]+$/.test(cleanStart)) throw new Error('起点提交不合法');
    args.push(cleanStart);
  }
  const res = runGit(workspaceDir, args);
  if (res.status !== 0) throw new Error(res.stderr || res.stdout || '创建分支失败');
  return listBranches(workspaceDir);
}

export function deleteBranch(workspaceDir, name, force = false) {
  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.startsWith('-') || !/^[A-Za-z0-9._\/-]+$/.test(cleanName)) throw new Error('分支名不合法');
  const res = runGit(workspaceDir, ['branch', force ? '-D' : '-d', cleanName]);
  if (res.status !== 0) throw new Error(res.stderr || res.stdout || '删除分支失败');
  return listBranches(workspaceDir);
}

export function fetchRemote(workspaceDir, remote = 'origin') {
  const clean = String(remote || 'origin').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(clean)) throw new Error('Remote 名称不合法');
  const res = runGit(workspaceDir, ['fetch', '--prune', clean]);
  if (res.status !== 0) throw new Error(res.stderr || res.stdout || 'git fetch 失败');
  return { output: (res.stdout + res.stderr).trim() || 'Fetch 完成', branches: listBranches(workspaceDir) };
}

export function pullBranch(workspaceDir, remote = 'origin') {
  const clean = String(remote || 'origin').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(clean)) throw new Error('Remote 名称不合法');
  const res = runGit(workspaceDir, ['pull', clean]);
  if (res.status !== 0) throw new Error(res.stderr || res.stdout || 'git pull 失败');
  return { output: (res.stdout + res.stderr).trim() || 'Pull 完成' };
}

export function revertCommit(workspaceDir, hash) {
  const cleanHash = String(hash || '').trim();
  if (!/^[0-9a-fA-F]{4,40}$/.test(cleanHash)) throw new Error('无效的 Commit Hash');
  const res = runGit(workspaceDir, ['revert', '--no-edit', cleanHash]);
  if (res.status !== 0) {
    runGit(workspaceDir, ['revert', '--abort']);
    throw new Error(res.stderr || res.stdout || '回滚提交存在冲突，已自动取消回滚');
  }
  return { output: (res.stdout + res.stderr).trim() || '已创建回滚提交' };
}

export function resetToCommit(workspaceDir, hash, mode = 'soft') {
  const cleanHash = String(hash || '').trim();
  if (!/^[0-9a-fA-F]{4,40}$/.test(cleanHash)) throw new Error('无效的 Commit Hash');
  const safeMode = mode === 'mixed' ? 'mixed' : 'soft';
  const res = runGit(workspaceDir, ['reset', `--${safeMode}`, cleanHash]);
  if (res.status !== 0) throw new Error(res.stderr || res.stdout || '重置提交失败');
  return { output: (res.stdout + res.stderr).trim() || `已重置到 ${cleanHash}` };
}

export function getLatestCommitInfo(workspaceDir) {
  return {
    commit: runGit(workspaceDir, ['log', '-n', '1', '--oneline']).stdout.trim() || '无提交记录',
    tag: runGit(workspaceDir, ['describe', '--tags', '--abbrev=0']).stdout.trim() || '无标签',
  };
}

export function getCommitDiffContext(workspaceDir, maxChars = 4000, paths) {
  const detailed = getDetailedGitStatus(workspaceDir);
  const safeFiles = detailed.files.filter((f) => !/(^|\/)\.env(\.|$)/i.test(f.path));
  if (safeFiles.length === 0) return '';
  const staged = safeFiles.filter((f) => f.staged);
  const useStaged = staged.length > 0;
  const targets = Array.isArray(paths) ? safeFiles.filter(f => paths.includes(f.path)) : useStaged ? staged : safeFiles;
  if (!targets.length) return "";
  const summary = targets.map((f) => `- [${f.untracked ? '新增' : f.staged ? '已暂存' : '已修改'}] ${f.path}`).join('\n');
  const diffs = [];
  for (const f of targets.slice(0, 12)) {
    try {
      const d = getFileDiff(workspaceDir, f.path, useStaged, Array.isArray(paths));
      if (d) diffs.push(`### ${f.path}\n${d.slice(0, 900)}`);
    } catch {}
  }
  return `变更范围：${Array.isArray(paths) ? '选中文件' : useStaged ? '已暂存文件' : '工作区未暂存文件'}\n文件列表：\n${summary}\n\n差异片段：\n${diffs.join('\n\n')}`.slice(0, maxChars);
}

function stripAnsi(text) {
  return String(text || '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');
}

export function runBuildCheck(workspaceDir) {
  const { astroBin } = getWorkspacePaths(workspaceDir);
  if (!fs.existsSync(astroBin)) {
    return {
      ok: false,
      summary: '当前工作区未安装 Astro',
      output: '当前工作区未安装 Astro（请先在该目录运行 npm install）',
    };
  }
  const node = resolveExecutable('node');
  if (!node) return { ok: false, summary: 'NODE_MISSING', output: 'NODE_MISSING' };
  const res = spawnSync(node, [astroBin, 'build'], {
    cwd: workspaceDir,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...toolEnv(), ASTRO_TELEMETRY_DISABLED: '1', NO_COLOR: '1', FORCE_COLOR: '0' },
  });
  if (res.error) return { ok: false, summary: res.error.code === 'ENOENT' ? 'NODE_MISSING' : res.error.message, output: res.error.message };
  const ok = res.status === 0;
  const output = stripAnsi((res.stdout || '') + (res.stderr || '')).trim();
  let summary = '';
  if (ok) {
    const m = output.match(/(\d+)\s+page\(s\)\s+built\s+in\s+([^\s\n]+)/i);
    summary = m ? `${m[1]} page(s) built in ${m[2]}` : '';
  } else {
    const errLine = output
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /error|failed|exception|cannot find|syntaxerror|typeerror/i.test(l));
    summary = (errLine || output.split('\n').filter(Boolean).slice(-1)[0] || '').slice(0, 140);
  }
  return { ok, summary, output };
}

export function commitChanges(workspaceDir, { message, tag = '', stageAllFiles = false, paths, branch }) {
  if (!message || !String(message).trim()) throw new Error('提交说明不能为空');
  if (tag && (!/^v?[\w][\w.-]*$/.test(tag) || runGit(workspaceDir, ['check-ref-format', 'refs/tags/' + tag]).status ||
      !runGit(workspaceDir, ['show-ref', '--verify', '--quiet', 'refs/tags/' + tag]).status)) throw new Error('标签无效或已存在');
  if (paths !== undefined) {
    const current = getDetailedGitStatus(workspaceDir);
    const known = new Set(current.files.map(f => f.path));
    if (current.branch !== branch || !Array.isArray(paths) || !paths.length || paths.some(p => !known.has(p))) {
      throw new Error('分支或文件状态已变化，请刷新后重试');
    }
    // 只提交选中的路径，其他文件即使已暂存也不会被带入提交。
    const fresh = current.files.filter(f => f.untracked && paths.includes(f.path));
    if (fresh.length) {
      const add = runGit(workspaceDir, ['--literal-pathspecs', 'add', '--', ...fresh.map(f => f.path)]);
      if (add.status !== 0) throw new Error(add.stderr || 'git add 失败');
    }
  } else if (stageAllFiles) stageAll(workspaceDir);
  if (!paths && !runGit(workspaceDir, ['diff', '--cached', '--name-only']).stdout.trim()) {
    throw new Error('暂存区为空，请先勾选要提交的文件或点击“全部暂存”');
  }
  const commit = runGit(workspaceDir, ['--literal-pathspecs', 'commit', '-m', message.trim(), ...(paths ? ['--only', '--', ...paths] : [])]);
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

export function pushChanges(workspaceDir, { remote = 'origin', branch = '', pushTags = true } = {}) {
  const cleanRemote = String(remote || 'origin').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(cleanRemote)) throw new Error('Remote 名称不合法');
  const args = ['push', '-u', cleanRemote];
  if (branch && /^[A-Za-z0-9._\/-]+$/.test(String(branch).trim())) {
    args.push(String(branch).trim());
  }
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

export function gitIdentity(dir) {
  const read = key => runGit(dir, ['config', '--get', key]).stdout.trim();
  return { name: read('user.name'), email: read('user.email') };
}

export function mergeCandidates(dir) {
  const result = runGit(dir, ['branch', '--no-merged', 'HEAD', '--format=%(refname:short)']);
  return result.status === 0 ? result.stdout.trim().split(/\r?\n/).filter(Boolean) : [];
}

export async function getDetailedGitStatusAsync(workspaceDir, brief = false) {
  if (brief) {
    const res = await runGitAsync(workspaceDir, ['status', '--porcelain', '--no-renames', '-z', '-uall']);
    if (res.status !== 0) {
      return { available: false, missingGit: res.stderr === 'GIT_MISSING', uninitialized: /not a git repository/i.test(res.stderr || ''), branch: '', files: [] };
    }
    return { available: true, count: res.stdout.split('\0').length - 1 };
  }
  const res = await runGitAsync(workspaceDir, ['status', '--porcelain=v2', '--branch', '--no-renames', '-z', '-uall']);
  if (res.status !== 0) {
    return { available: false, missingGit: res.stderr === 'GIT_MISSING', uninitialized: /not a git repository/i.test(res.stderr || ''), branch: '', files: [] };
  }
  return { available: true, ...parsePorcelainV2(res.stdout) };
}

export async function getFileDiffAsync(workspaceDir, filePath, staged = false, combined = false) {
  const safePath = filePath.replace(/\\/g, '/');
  const fullPath = path.resolve(workspaceDir, safePath);
  if (!fullPath.startsWith(path.resolve(workspaceDir) + path.sep)) throw new Error('非法文件路径');

  const statusLine = (await runGitAsync(workspaceDir, ['--literal-pathspecs', 'status', '--porcelain', '--', safePath])).stdout.trim();
  if (statusLine.startsWith('??')) {
    if (!fs.existsSync(fullPath)) return '';
    if (!fs.realpathSync(fullPath).startsWith(fs.realpathSync(workspaceDir) + path.sep)) throw new Error('非法文件路径');
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) return '';
    if (stat.size > 200 * 1024) return `--- 新文件（二进制或大于 200KB，共 ${Math.round(stat.size / 1024)} KB）---`;
    const buffer = fs.readFileSync(fullPath);
    if (buffer.includes(0)) return 'Binary · ' + stat.size + ' B';
    return buffer.toString('utf8').split(/\r?\n/).slice(0, 300).map((l) => `+${l}`).join('\n');
  }

  if (combined) {
    const diff = await runGitAsync(workspaceDir, ['--literal-pathspecs', 'diff', 'HEAD', '--', safePath]);
    if (diff.status === 0) return diff.stdout || '';
  }
  const res = await runGitAsync(workspaceDir, staged ? ['--literal-pathspecs', 'diff', '--cached', '--', safePath] : ['--literal-pathspecs', 'diff', '--', safePath]);
  if (res.stdout.trim()) return res.stdout;
  const fallback = await runGitAsync(workspaceDir, staged ? ['--literal-pathspecs', 'diff', '--', safePath] : ['--literal-pathspecs', 'diff', '--cached', '--', safePath]);
  return fallback.stdout || '（无文本差异，可能为二进制文件）';
}

export async function listBranchesAsync(workspaceDir, currentHint = '') {
  const res = await runGitAsync(workspaceDir, [
    'for-each-ref',
    '--format=%(refname)%09%(HEAD)%09%(upstream:short)',
    'refs/heads',
    'refs/remotes',
  ]);
  if (res.status !== 0) return { current: '', local: [], remote: [] };
  const local = [];
  const remote = [];
  let current = currentHint || '';
  for (const line of String(res.stdout || '').split(/\r?\n/)) {
    if (!line) continue;
    const [refname = '', head = '', upstream = ''] = line.split('\t');
    const cleanRef = refname.trim();
    if (cleanRef.startsWith('refs/heads/')) {
      const name = cleanRef.slice('refs/heads/'.length);
      const isCurrent = head.trim() === '*';
      if (isCurrent && !current) current = name;
      local.push({ name, isCurrent, upstream: upstream.trim() });
    } else if (cleanRef.startsWith('refs/remotes/')) {
      const name = cleanRef.slice('refs/remotes/'.length);
      if (name && !name.includes('->') && !name.endsWith('/HEAD')) remote.push(name);
    }
  }
  if (!current) {
    current = (await runGitAsync(workspaceDir, ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim();
  }
  return { current, local, remote };
}

export async function mergeCandidatesAsync(dir) {
  const result = await runGitAsync(dir, ['branch', '--no-merged', 'HEAD', '--format=%(refname:short)']);
  return result.status === 0 ? result.stdout.trim().split(/\r?\n/).filter(Boolean) : [];
}

export async function getCommitHistoryAsync(workspaceDir, limit = 25, ref = '', all = false, aheadHint = null) {
  const cleanRef = String(ref || '').trim();
  const args = ['log', '--topo-order'];
  if (all) args.push('--all');
  if (cleanRef) {
    if (cleanRef.startsWith('-') || !/^[A-Za-z0-9._\/@-]+$/.test(cleanRef)) return [];
    const check = await runGitAsync(workspaceDir, ['rev-parse', '--verify', '--quiet', cleanRef]);
    if (check.status !== 0) return [];
    args.push(cleanRef);
  }
  args.push(
    '-n',
    String(limit),
    '--date=format:%Y-%m-%d %H:%M',
    '--pretty=format:%H%x1f%h%x1f%ad%x1f%ar%x1f%an%x1f%D%x1f%P%x1f%s%x1f%b%x1e'
  );
  const needUnpushed = !cleanRef && !all && aheadHint !== 0;
  const [res, up] = await Promise.all([
    runGitAsync(workspaceDir, args),
    needUnpushed ? runGitAsync(workspaceDir, ['rev-list', '-n', String(limit), '@{upstream}..HEAD']) : Promise.resolve({ status: 1, stdout: '' }),
  ]);
  if (res.status !== 0) return [];

  const unpushedSet = new Set();
  if (up.status === 0) {
    for (const line of up.stdout.split(/\r?\n/)) {
      const h = line.trim();
      if (h) unpushedSet.add(h);
    }
  }
  return parseHistoryOutput(res.stdout, unpushedSet);
}

export async function getCommitDetailsAsync(workspaceDir, hash) {
  const cleanHash = String(hash || '').trim();
  if (!/^[0-9a-fA-F]{4,40}$/.test(cleanHash)) throw new Error('无效的 Commit Hash');
  const [combinedRes, statRes] = await Promise.all([
    runGitAsync(workspaceDir, [
      'show',
      '--diff-merges=first-parent',
      '--name-status',
      '--date=format:%Y-%m-%d %H:%M',
      '--pretty=format:%H%x1f%h%x1f%an%x1f%ae%x1f%ad%x1f%D%x1f%s%x1f%b%x1e',
      cleanHash,
    ]),
    runGitAsync(workspaceDir, ['show', '--shortstat', '--format=', cleanHash]),
  ]);
  if (combinedRes.status !== 0) throw new Error(combinedRes.stderr || '读取 Commit 详情失败');
  const sepIdx = combinedRes.stdout.indexOf('\x1e');
  const metaPart = sepIdx >= 0 ? combinedRes.stdout.slice(0, sepIdx) : combinedRes.stdout;
  const filesPart = sepIdx >= 0 ? combinedRes.stdout.slice(sepIdx + 1) : '';
  const [fullHash = '', shortHash = '', author = '', email = '', date = '', refs = '', subject = '', body = ''] = metaPart.split('\x1f');
  const files = filesPart
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\t+/);
      return { status: parts[0] || 'M', path: parts.slice(1).join(' -> ') };
    });
  return {
    fullHash: fullHash.trim(),
    hash: shortHash.trim(),
    author: author.trim(),
    email: email.trim(),
    date: date.trim(),
    refs: refs.trim(),
    subject: subject.trim(),
    body: body.trim(),
    summaryStat: (statRes.stdout || '').trim(),
    files,
  };
}

export async function getGitStatusSnapshotAsync(workspaceDir, brief = false) {
  if (brief) return getDetailedGitStatusAsync(workspaceDir, true);
  // 并发执行只读 Git 探测，避免主进程串行等待十余次子进程启动
  const [status, branchesRaw, history, draftCandidates] = await Promise.all([
    getDetailedGitStatusAsync(workspaceDir, false),
    listBranchesAsync(workspaceDir),
    getCommitHistoryAsync(workspaceDir, 100, '', false, null),
    mergeCandidatesAsync(workspaceDir),
  ]);
  if (!status.available) return status;
  const branches = branchesRaw.current ? branchesRaw : { ...branchesRaw, current: status.branch };
  const drafts = ['main', 'master'].includes(status.branch) ? draftCandidates : [];
  let tag = '';
  for (const item of history) {
    const tagRef = item.refs.split(',').map((s) => s.trim()).find((r) => r.startsWith('tag: '));
    if (tagRef) {
      tag = tagRef.slice(5).trim();
      break;
    }
  }
  if (!tag) {
    const tagRes = await runGitAsync(workspaceDir, ['describe', '--tags', '--abbrev=0']);
    if (tagRes.status === 0) tag = tagRes.stdout.trim();
  }
  const latest = {
    commit: history[0] ? `${history[0].hash} ${history[0].subject}`.trim() : '无提交记录',
    tag: tag || '无标签',
  };
  return { ...status, branches, drafts, history, latest };
}

export async function getDeployConfigAsync(workspaceDir) {
  const { ghWorkflow, vercelJson } = getWorkspacePaths(workspaceDir);
  const res = await runGitAsync(workspaceDir, ['remote', '-v']);
  const remotes = res.status === 0 ? parseRemoteOutput(res.stdout) : [];
  const origin = remotes.find((r) => r.name === 'origin')?.url || remotes[0]?.url || '';
  return {
    hasGithubWorkflow: fs.existsSync(ghWorkflow),
    hasVercelJson: fs.existsSync(vercelJson),
    remotes,
    vercelImportUrl: origin ? `https://vercel.com/new/import?s=${encodeURIComponent(origin.replace(/\.git$/, ''))}` : 'https://vercel.com/new',
  };
}

export function mergeDraft(dir, { source, target, strategy = 'default' }) {
  const mode = strategy || 'default';
  if (!['default', 'theirs', 'ours'].includes(mode)) throw new Error('无效的合并策略');
  const current = getDetailedGitStatus(dir);
  if (!runGit(dir, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).status) throw new Error('请先完成正在进行的合并');
  if (current.files.length || !['main', 'master'].includes(target) || target !== current.branch ||
      !mergeCandidates(dir).includes(source)) throw new Error('请先切换到干净的主分支，并确认草稿尚未合并');
  const args = ['merge', '--no-ff'];
  if (mode === 'theirs' || mode === 'ours') args.push('-X', mode);
  args.push('-m', 'content: 合并草稿 ' + source, '--', 'refs/heads/' + source);
  const result = runGit(dir, args);
  if (result.status !== 0) {
    const merging = runGit(dir, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).status === 0;
    if (merging) {
      let conflicts = runGit(dir, ['diff', '--name-only', '--diff-filter=U']).stdout
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
      if (!conflicts.length) {
        const statusOut = runGit(dir, ['status', '--porcelain=v1']).stdout;
        conflicts = statusOut
          .split(/\r?\n/)
          .filter(line => /^(UU|AA|DD|AU|UA|DU|UD)\s/.test(line))
          .map(line => line.slice(3).trim())
          .filter(Boolean);
      }
      runGit(dir, ['merge', '--abort']);
      const combined = `${result.stdout || ''}\n${result.stderr || ''}`;
      if (conflicts.length > 0 || /CONFLICT/.test(combined)) {
        const err = new Error(result.stderr || result.stdout || '合并冲突');
        err.code = 'MERGE_CONFLICT';
        err.statusCode = 409;
        err.conflicts = conflicts;
        err.source = source;
        err.target = target;
        err.strategy = mode;
        throw err;
      }
    }
    throw new Error(result.stderr || result.stdout || '合并失败');
  }
  return { output: result.stdout, strategy: mode };
}
