import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRuntimeCheck, probeRuntime, compareVersions } from '../core/runtime.mjs';

test('version thresholds compare numeric components', () => {
  assert(compareVersions('22.9.9', '22.12.0') < 0);
  assert.equal(compareVersions('22.12.0', '22.12.0'), 0);
  assert(compareVersions('23.0.0', '22.12.0') > 0);
});

test('PATH, absolute executable, failure and timeouts', async () => {
  const env = { PATH: path.dirname(process.execPath) };
  assert.equal((await probeRuntime('node', {})).status, 'missing');
  const result = await probeRuntime('node', env);
  assert.equal(result.version, process.versions.node);
  assert.equal(result.source, 'path');
  assert.equal(result.path.toLowerCase(), process.execPath.toLowerCase());
  const invalid = await probeRuntime('node', env, async () => ({ stdout: 'bad' }));
  assert.equal(invalid.status, 'error');
  const timeout = await probeRuntime('node', env, () => new Promise(resolve => setTimeout(resolve, 100)), 30);
  assert.equal(timeout.status, 'error');
});

test('Windows default paths and npm CLI without cmd', { skip: process.platform !== 'win32' }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '中文 QA '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { ProgramFiles: root };
  const node = path.join(root, 'nodejs/node.exe');
  const cli = path.join(root, 'nodejs/node_modules/npm/bin/npm-cli.js');
  fs.mkdirSync(path.dirname(cli), { recursive: true });
  for (const file of [node, cli]) fs.writeFileSync(file, '');
  const result = await probeRuntime('npm', env, async (exe, args, opts) => {
    assert.equal(exe, node);
    assert.deepEqual(args, [cli, '--version']);
    assert.equal(opts.cwd, path.dirname(node));
    return { stdout: '9.9.0' };
  });
  assert.equal(result.source, 'fallback');
  assert.equal(result.status, 'outdated');
  fs.writeFileSync(path.join(root, 'node.exe'), '');
  const first = await probeRuntime('node', { ...env, PATH: root }, async () => ({ stdout: 'v22.12.0' }));
  assert.equal(first.path, path.join(root, 'node.exe'));
});

test('parallel checks share work and manual refresh skips cache', async () => {
  let calls = 0;
  const check = createRuntimeCheck(async () => ++calls);
  const [a,b] = await Promise.all([check(), check(true)]);
  assert.equal(a,b);
  assert.equal(a, await check());
  assert.equal(calls,3);
  assert.notEqual(await check(true), a);
  assert.equal(calls,6);
});
