import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspectBlog, startupState } from '../core/workspace.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-beta-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '测试 blog');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'astro.config.ts'), '');
  return { root, dir, workspaces: [{ dir, id: 'one' }, { dir: path.join(root, 'missing'), id: 'two' }] };
}

test('first launch and returning launcher retain independent progress', () => {
  const blank = { workspaces: [] };
  assert.equal(startupState(blank).onboardingCompleted, false);
  const skipped = startupState({ ...blank, onboardingCompleted: true });
  assert.equal(skipped.activeWorkspaceId, '');
  assert.equal(skipped.onboardingCompleted, true);
  assert.equal(skipped.coachmarksCompleted, false);
});

test('legacy profile bypasses both tours without choosing an alternate blog', t => {
  const { workspaces } = fixture(t);
  const raw = { workspaces, activeWorkspaceId: 'one' };
  assert.deepEqual(startupState(raw), { ...raw, onboardingCompleted: true, coachmarksCompleted: true });
  assert.equal(startupState({ ...raw, preferences: { reopen: false } }).activeWorkspaceId, '');
  const lost = startupState({ ...raw, activeWorkspaceId: 'two' });
  assert.equal(lost.activeWorkspaceId, '');
  assert.equal(lost.workspaces.length, 2);
  assert.equal(startupState({ ...raw, onboardingCompleted: true, coachmarksCompleted: false }).coachmarksCompleted, false);
});

test('inspect only direct candidates, reject application and missing folders, check local Astro', async t => {
  const { root, dir } = fixture(t);
  fs.mkdirSync(path.join(root, 'other', 'nested', 'src/content/posts'), { recursive: true });
  assert.equal((await inspectBlog(root, [root])).kind, 'self');
  assert.equal((await inspectBlog(root, [], false)).kind, 'invalid');
  assert.equal((await inspectBlog(path.join(root, 'absent'))).kind, 'invalid');
  const parent = await inspectBlog(root);
  assert.equal(parent.kind, 'parent');
  assert.deepEqual(parent.candidates.map(c => c.dir), [fs.realpathSync.native(dir)]);
  assert.equal(parent.candidates[0].astro, false);
  fs.mkdirSync(path.join(dir, 'node_modules/astro'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules/astro/astro.js'), '');
  assert.equal((await inspectBlog(dir)).astro, true);
  assert.equal((await inspectBlog(path.join(root, 'other/nested'))).kind, 'ok');
});
