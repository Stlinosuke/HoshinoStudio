import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { TITLEBAR_HEIGHT, windowChrome } from '../electron/desktop.mjs';
import { preferences } from '../renderer/preferences.js';
import { graphRows, parseMessage, summarizeDiff } from '../renderer/publishing.js';
import { commitChanges, getCommitHistory, getCommitDetails, getCommitDetailsAsync, getDetailedGitStatus, getFileDiff, getFileDiffAsync,
  getCommitDiffContext, getDeployConfig, getDeployConfigAsync, getGitStatusSnapshotAsync, listBranches, mergeCandidates, mergeDraft, pushChanges } from '../core/git.mjs';
import { importImageBuffer } from '../core/images.mjs';
import { createPost } from '../core/posts.mjs';
import { fetchAiWithTimeout } from '../server/bridge.mjs';

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function repo(t) {
  const dir = temporary(t);
  const git = (...args) => execFileSync('git', args, { cwd: dir, windowsHide: true, encoding:'utf8', stdio:'pipe' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'Tester');
  git('config', 'user.email', 'tester@example.org');
  git('config', 'commit.gpgSign', 'false');
  const write = (file, data) => fs.writeFileSync(path.join(dir, file), data);
  write('base.md', 'base\n');
  git('add', '.');
  // Keep Git %ar stable across sequential snapshot reads on slower machines.
  git('commit', '--date=2020-01-01T12:00:00Z', '-m', 'first');
  return { dir, git, write };
}

test('only validated settings cross the preference boundary', () => {
  const prefs = preferences({ accent: '#abcdef', recent: ['#abcdef', 'red'], fonts:[1, 'x'],
    installRegistry: 'npmmirror', previewJump: false,
    fontMap: { globalEn: "'Google Sans', 'Segoe UI'", globalZh: "'MiSans'", edEn: 'bad\\url:http://x', extra: 'nope' },
    key:'secret', dir:'local', autosave:5, quality:300, author:'tester', model:'https://example.org' });
  assert.equal(prefs.accent, '#abcdef');
  assert.deepEqual(prefs.recent, ['#abcdef']);
  assert.deepEqual(prefs.fonts, [1,0]);
  assert.deepEqual(prefs.fontMap, { globalEn: "'Google Sans', 'Segoe UI'", globalZh: "'MiSans'" });
  assert.equal(prefs.model, '');
  assert.equal(prefs.author, 'tester');
  assert.equal(prefs.autosave, 0);
  assert.equal(prefs.quality, 85);
  assert.equal(prefs.installRegistry, 'npmmirror');
  assert.equal(prefs.previewJump, false);
  const fallback = preferences({ installRegistry: 'evil', previewJump: 'yes' });
  assert.equal(fallback.installRegistry, 'official');
  assert.equal(fallback.previewJump, true);
  assert.ok(!('key' in prefs) && !('dir' in prefs));
});

test('new article settings and collision-safe original/WebP naming', async t => {
  const dir = temporary(t);
  fs.mkdirSync(path.join(dir,'src/content/posts'), {recursive:true});
  const post = createPost(dir, { title:'Note', category:'Guide', author:'Editor', draft:false });
  assert.equal(post.frontmatter.author, 'Editor');
  assert.equal(post.frontmatter.category, 'Guide');
  assert.equal(post.frontmatter.draft, false);
  const buffer = await sharp({create:{width:2,height:2,channels:3,background:'white'}}).png().toBuffer();
  const opts = { buffer, originalName:'pic.jpeg', webp:false, naming:'article', article:'note.md' };
  const [a,b] = await Promise.all([importImageBuffer(dir, opts), importImageBuffer(dir, opts)]);
  assert.deepEqual([a.webPath,b.webPath].sort(), ['/img/note-01.png','/img/note-02.png']);
  assert.deepEqual(fs.readFileSync(a.outPath), buffer);
  const c = await importImageBuffer(dir, { buffer, naming:'date', quality:70 });
  assert.match(c.webPath, /^\/img\/\d{8}-[a-f0-9]{6}\.webp$/);
});

test('AI and manual prefixes are normalized and metadata is separated', () => {
  assert.deepEqual(parseMessage('{"type":"feat","summary":"标题"}'), {type:'feat', summary:'标题'});
  assert.deepEqual(parseMessage('fix: fix: 标题\n\n说明'), {type:'fix',summary:'标题\n\n说明'});
  const diff = summarizeDiff('--- a/n.md\n+++ b/n.md\n@@ -1,3 +1,4 @@\n ---\n-title: A\n+title: B\n ---\n+Hello', true);
  assert.deepEqual(diff, { fields:['title · A → B'], added:1, removed:0, changes:['+Hello'] });
});

test('literal selection preserves other staged files and excludes env from AI context', t => {
  const { dir, git, write } = repo(t);
  const file = '中文 [1].md';
  write(file, 'work');
  write('other', 'staged');
  write('.env.local','private-value');
  git('add','other');
  assert.equal(getDetailedGitStatus(dir, true).count, 3);
  assert.match(getCommitDiffContext(dir, 2000, [file,'.env.local']), /work/);
  assert.doesNotMatch(getCommitDiffContext(dir, 2000, [file,'.env.local']), /private-value|other/);
  const opts = { paths:[file], branch:'main', message:'content: 笔记', tag:'v1' };
  assert.throws(() => commitChanges(dir, {...opts,branch:'wrong'}));
  commitChanges(dir, opts);
  assert.equal(getCommitDetails(dir, git('rev-parse','HEAD')).files[0].path, file);
  assert.equal(git('diff','--cached','--name-only'), 'other');
  write('base.md','part 1\n');
  git('add','base.md');
  write('base.md','part 2\n');
  assert.match(getFileDiff(dir,'base.md',true,true), /part 2/);
  assert.throws(() => commitChanges(dir, {...opts,paths:['base.md']}));
  assert.equal(git('log','-1','--format=%s'), opts.message);
});

test('clean draft merge produces two parent lanes and can push to a local bare repository', t => {
  const { dir, git, write } = repo(t);
  git('switch','-c','draft');
  write('draft.md','draft');
  git('add','draft.md');
  git('commit','-m','draft');
  git('switch','main');
  assert.deepEqual(mergeCandidates(dir), ['draft']);
  const opts = { source:'draft',target:'main' };
  write('base.md','dirty');
  assert.throws(() => mergeDraft(dir,opts));
  git('restore','base.md');
  mergeDraft(dir,opts);
  const history = getCommitHistory(dir,100,'',true);
  assert.equal(history[0].parents.length,2);
  assert.equal(graphRows(history).width,2);
  assert.equal(graphRows(history).rows.at(-1).lane, 0);
  assert.equal(getCommitDetails(dir, history[0].fullHash).files[0].path, 'draft.md');
  assert.deepEqual(mergeCandidates(dir), []);
  const bare = temporary(t);
  git('init','--bare',bare);
  git('remote','add','origin',bare);
  pushChanges(dir, {branch:'main',pushTags:false});
  assert.equal(getCommitHistory(dir,100,'origin/main')[0].fullHash, history[0].fullHash);
});

test('Windows uses single-layer hidden titlebar with native overlay and zero subprocess font code', () => {
  const light = windowChrome(false, 'win32');
  const dark = windowChrome(true, 'win32');
  for (const [chrome, symbolColor] of [[light, '#374151'], [dark, '#e5e7eb']]) {
    assert.equal(chrome.titleBarStyle, 'hidden');
    assert.equal(chrome.frame, undefined);
    assert.equal(chrome.transparent, false);
    assert.equal(chrome.hasShadow, true);
    assert.ok(chrome.thickFrame && chrome.minimizable && chrome.maximizable);
    assert.ok(!chrome.backgroundMaterial);
    assert.deepEqual(chrome.titleBarOverlay, {
      color: '#00000000',
      symbolColor,
      height: TITLEBAR_HEIGHT,
    });
  }
  assert.equal(TITLEBAR_HEIGHT, 44);
  assert.equal(windowChrome(false, 'linux').frame, false);
  const desktopSrc = fs.readFileSync(new URL('../electron/desktop.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(desktopSrc, /child_process|powershell|cmd\.exe|reg\s+query/i);
});

test('font map preserves localized names and excludes injected CSS', () => {
  const fontMap = { globalZh: "'华文宋体'", uiEn: "'Segoe UI Variable Display'", edZh: "'思源黑体 (简体)'" };
  assert.deepEqual(preferences({fontMap:{...fontMap, pvEn:'a; color:red', pvZh:'url(file:///font)'}}).fontMap, fontMap);
});

test('async Git snapshot, details, diff, and deploy config match sync helpers', async t => {
  const { dir, git, write } = repo(t);
  git('switch', '-c', 'draft-note');
  write('draft.md', 'hello\n');
  git('add', 'draft.md');
  git('commit', '-m', 'feat: draft note');
  git('switch', 'main');
  git('tag', 'v0.1.0');
  write('中文 [1].md', 'new line\n');
  write('base.md', 'edited\n');
  git('add', 'base.md');
  write('base.md', 'edited again\n');

  const syncStatus = getDetailedGitStatus(dir);
  const asyncSnapshot = await getGitStatusSnapshotAsync(dir);
  assert.equal(asyncSnapshot.available, true);
  assert.equal(asyncSnapshot.branch, syncStatus.branch);
  assert.equal(asyncSnapshot.upstream, syncStatus.upstream);
  assert.equal(asyncSnapshot.ahead, syncStatus.ahead);
  assert.deepEqual(asyncSnapshot.files, syncStatus.files);
  assert.deepEqual(asyncSnapshot.branches, listBranches(dir));
  assert.deepEqual(asyncSnapshot.drafts, mergeCandidates(dir));
  assert.deepEqual(asyncSnapshot.history, getCommitHistory(dir, 100));
  assert.equal(asyncSnapshot.latest.tag, 'v0.1.0');

  const headHash = asyncSnapshot.history[0].fullHash;
  assert.deepEqual(await getCommitDetailsAsync(dir, headHash), getCommitDetails(dir, headHash));
  assert.equal(await getFileDiffAsync(dir, 'base.md', true, true), getFileDiff(dir, 'base.md', true, true));
  assert.equal(await getFileDiffAsync(dir, '中文 [1].md', false, true), getFileDiff(dir, '中文 [1].md', false, true));
  assert.deepEqual(await getDeployConfigAsync(dir), getDeployConfig(dir));

  const brief = await getGitStatusSnapshotAsync(dir, true);
  assert.deepEqual(brief, getDetailedGitStatus(dir, true));
});

import { Drafts, workspaceStatus } from '../renderer/drafts.js';
import { suggestBranch, validBranch } from '../renderer/publishing.js';
import { getPostByFilename, savePostByFilename } from '../core/posts.mjs';

test('only the active valid site is green', () => {
  assert.equal(workspaceStatus({ id:'one', valid:true }, 'one'), 'current');
  assert.equal(workspaceStatus({ id:'two', valid:true }, 'one'), 'standby');
  assert.equal(workspaceStatus({ id:'one', valid:false }, 'one'), 'missing');
});

test('branch examples and cleaned suggestions meet local branch rules', () => {
  const now = new Date(2026, 11, 29);
  assert.equal(suggestBranch('草稿', now), 'draft/20261229');
  assert.equal(suggestBranch('新主題'), 'feat/new-theme');
  assert.equal(suggestBranch('fix/修复', now), 'fix/20261229');
  assert.equal(suggestBranch('feat/New layout'), 'feat/new-layout');
  for (const value of ['-bad', 'HEAD', 'nm.lock','end.', '.bad','foo//bar','foo/..','draft/','a b','备份','草稿']) {
    assert.equal(validBranch(value), false);
    assert.equal(validBranch(suggestBranch(value)), true);
  }
});

test('inactive drafts save serially, retain failed edits and cannot leak between workspaces', async () => {
  const edits = new Drafts();
  edits.bind('one');
  for (const filename of ['a','b','c']) edits.hold({ post:{ filename }, payload:{ content:filename } });
  assert.throws(() => edits.bind('two'));
  assert.deepEqual(edits.files('d'), ['a','b','c','d']);
  let writing = false;
  const failed = await edits.flush(async (file, data) => {
    assert.equal(writing, false);
    writing = true;
    await Promise.resolve();
    writing = false;
    if (file === 'b') throw new Error('disk');
    assert.equal(data.content, file);
  });
  assert.deepEqual(failed.map(item => item.file), ['b']);
  assert.equal(edits.get('b').payload.content, 'b');
  assert.deepEqual(edits.files(), ['b']);
  edits.clear();
  edits.bind('two');
  assert.equal(edits.has('b'), false);
});

test('stale editor buffers never overwrite later disk edits', t => {
  const dir = temporary(t);
  const original = createPost(dir, { title:'Test' });
  const next = savePostByFilename(dir, original.filename, {
    ...original, content:'first', expectedVersion:original.sourceVersion,
  });
  assert.notEqual(next.sourceVersion, original.sourceVersion);
  assert.throws(() => savePostByFilename(dir, original.filename, {
    ...original, content:'stale', expectedVersion:original.sourceVersion,
  }), /POST_CHANGED/);
  assert.equal(getPostByFilename(dir, original.filename).content.trim(), 'first');
});

test('gallery upload with article numbering falls back to a date', async t => {
  const dir = temporary(t);
  const buffer = await sharp({ create:{width:2,height:2,channels:3,background:'red'} }).png().toBuffer();
  const result = await importImageBuffer(dir, {buffer, originalName:'lake.png', naming:'article'});
  assert.match(result.webPath, /^\/img\/\d{8}-[a-f0-9]{6}\.webp$/);
});

test('mergeDraft detects conflicts cleanly and supports theirs/ours resolution', t => {
  const setupConflict = () => {
    const r = repo(t);
    const rel = 'src/content/posts/conflict.md';
    fs.mkdirSync(path.join(r.dir, 'src/content/posts'), { recursive: true });
    r.write(rel, 'line 1\nbase line\n');
    r.git('add', rel);
    r.git('commit', '-m', 'add conflict fixture');
    r.git('switch', '-c', 'draft/conflict');
    r.write(rel, 'line 1\ndraft line\n');
    r.git('add', rel);
    r.git('commit', '-m', 'draft change');
    r.git('switch', 'main');
    r.write(rel, 'line 1\nmain line\n');
    r.git('add', rel);
    r.git('commit', '-m', 'main change');
    return { ...r, rel };
  };

  const first = setupConflict();
  assert.throws(
    () => mergeDraft(first.dir, { source: 'draft/conflict', target: 'main' }),
    err => err.code === 'MERGE_CONFLICT'
      && err.statusCode === 409
      && err.conflicts.includes(first.rel)
  );
  assert.deepEqual(getDetailedGitStatus(first.dir).files, []);
  assert.equal(fs.existsSync(path.join(first.dir, '.git', 'MERGE_HEAD')), false);

  mergeDraft(first.dir, { source: 'draft/conflict', target: 'main', strategy: 'theirs' });
  assert.equal(fs.readFileSync(path.join(first.dir, first.rel), 'utf8').replace(/\r\n/g, '\n'), 'line 1\ndraft line\n');
  assert.equal(getCommitHistory(first.dir, 10, '', true)[0].parents.length, 2);

  const second = setupConflict();
  mergeDraft(second.dir, { source: 'draft/conflict', target: 'main', strategy: 'ours' });
  assert.equal(fs.readFileSync(path.join(second.dir, second.rel), 'utf8').replace(/\r\n/g, '\n'), 'line 1\nmain line\n');
  assert.equal(getCommitHistory(second.dir, 10, '', true)[0].parents.length, 2);
});

test('fetchAiWithTimeout aborts hanging upstream requests with 504 AI_TIMEOUT and reports network errors', async t => {
  const hanging = http.createServer(() => {
    // Intentionally never respond to verify timeout handling.
  });
  await new Promise(resolve => hanging.listen(0, '127.0.0.1', resolve));
  t.after(() => hanging.close());
  const { port } = hanging.address();

  await assert.rejects(
    () => fetchAiWithTimeout(`http://127.0.0.1:${port}/chat/completions`, { method: 'POST' }, { timeoutMs: 120 }),
    err => err.code === 'AI_TIMEOUT' && err.statusCode === 504 && err.timeoutSec === 0
  );

  const closed = http.createServer();
  await new Promise(resolve => closed.listen(0, '127.0.0.1', resolve));
  const closedPort = closed.address().port;
  await new Promise(resolve => closed.close(resolve));

  await assert.rejects(
    () => fetchAiWithTimeout(`http://127.0.0.1:${closedPort}/chat/completions`, { method: 'POST' }, { timeoutMs: 1000 }),
    err => err.code === 'AI_NETWORK' && err.statusCode === 502 && err.message.length > 0
  );
});
