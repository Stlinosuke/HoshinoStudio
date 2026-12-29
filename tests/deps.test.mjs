import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  REGISTRIES,
  buildInstallCommand,
  detectPackageManager,
  diagnosePreviewFailure,
  findAvailablePort,
  isPortFree,
  killProcessTree,
  parseMinNodeVersion,
} from '../core/deps.mjs';

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-deps-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('detectPackageManager follows pnpm > yarn > npm > default priority', t => {
  const dir = tempDir(t);
  assert.deepEqual(detectPackageManager(dir), { manager: 'npm', lockfile: '' });

  fs.writeFileSync(path.join(dir, 'package-lock.json'), '{}');
  assert.deepEqual(detectPackageManager(dir), { manager: 'npm', lockfile: 'package-lock.json' });

  fs.writeFileSync(path.join(dir, 'yarn.lock'), '');
  assert.deepEqual(detectPackageManager(dir), { manager: 'yarn', lockfile: 'yarn.lock' });

  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), '');
  assert.deepEqual(detectPackageManager(dir), { manager: 'pnpm', lockfile: 'pnpm-lock.yaml' });
});

test('buildInstallCommand isolates registry flag without touching .npmrc', t => {
  const dir = tempDir(t);
  const official = buildInstallCommand({
    manager: 'npm',
    registry: 'official',
    resolved: { file: 'node', argsPrefix: ['npm-cli.js'] },
  });
  assert.deepEqual(official.args, ['npm-cli.js', 'install']);
  assert.deepEqual(official.envPatch, {});
  assert.equal(official.displayCommand, 'npm install');

  const mirror = buildInstallCommand({
    manager: 'pnpm',
    registry: 'npmmirror',
    resolved: { file: 'pnpm', argsPrefix: [] },
  });
  assert.deepEqual(mirror.args, ['install', `--registry=${REGISTRIES.npmmirror}`]);
  assert.equal(mirror.envPatch.npm_config_registry, REGISTRIES.npmmirror);
  assert.equal(mirror.displayCommand, `pnpm install --registry=${REGISTRIES.npmmirror}`);

  const yarnMirror = buildInstallCommand({
    manager: 'yarn',
    registry: 'npmmirror',
    resolved: { file: 'yarn', argsPrefix: [] },
  });
  assert.equal(yarnMirror.envPatch.YARN_REGISTRY, REGISTRIES.npmmirror);
  assert.equal(fs.existsSync(path.join(dir, '.npmrc')), false);
});

test('diagnosePreviewFailure classifies all 6 rules and redacts secrets', () => {
  const okRuntime = { node: { status: 'ok', version: '22.14.0', minimum: '22.12.0' } };

  const missingRt = diagnosePreviewFailure({ runtime: { node: { status: 'missing', version: '', minimum: '22.12.0' } } });
  assert.equal(missingRt.code, 'MISSING_RUNTIME');

  assert.equal(parseMinNodeVersion({ engines: { node: '>=22.16.0' } }), '22.16.0');
  const lowNode = diagnosePreviewFailure({
    runtime: okRuntime,
    packageJson: { engines: { node: '>=24.0.0' } },
  });
  assert.equal(lowNode.code, 'NODE_VERSION_LOW');
  assert.equal(lowNode.currentVersion, '22.14.0');
  assert.equal(lowNode.requiredVersion, '24.0.0');

  const missingDeps = diagnosePreviewFailure({
    runtime: okRuntime,
    hasNodeModules: false,
    hasAstroBin: false,
  });
  assert.equal(missingDeps.code, 'MISSING_DEPS');

  const portBusy = diagnosePreviewFailure({
    runtime: okRuntime,
    hasNodeModules: true,
    hasAstroBin: true,
    output: 'Error: Port 4321 is already in use',
  });
  assert.equal(portBusy.code, 'PORT_IN_USE');
  assert.equal(portBusy.port, 4321);

  const postErr = diagnosePreviewFailure({
    workspaceDir: '/blog',
    runtime: okRuntime,
    hasNodeModules: true,
    hasAstroBin: true,
    output: 'InvalidContentEntryFrontmatterError: /blog/src/content/posts/hello.md:7:3 invalid YAML',
  });
  assert.equal(postErr.code, 'CONFIG_OR_CONTENT_ERROR');
  assert.equal(postErr.isPost, true);
  assert.equal(postErr.filePath, 'src/content/posts/hello.md');
  assert.equal(postErr.line, 7);

  const cfgErr = diagnosePreviewFailure({
    workspaceDir: '/blog',
    runtime: okRuntime,
    hasNodeModules: true,
    hasAstroBin: true,
    output: 'SyntaxError in /blog/astro.config.mjs:12:5',
  });
  assert.equal(cfgErr.code, 'CONFIG_OR_CONTENT_ERROR');
  assert.equal(cfgErr.isPost, false);
  assert.equal(cfgErr.filePath, 'astro.config.mjs');
  assert.equal(cfgErr.line, 12);

  const unknown = diagnosePreviewFailure({
    runtime: okRuntime,
    hasNodeModules: true,
    hasAstroBin: true,
    output: 'Unexpected failure Authorization: Bearer sk-secret-token-123456',
  });
  assert.equal(unknown.code, 'UNKNOWN_PREVIEW_ERROR');
  assert.doesNotMatch(unknown.logs, /sk-secret-token-123456/);
  assert.match(unknown.logs, /\[REDACTED\]/);
});

test('isPortFree and findAvailablePort detect occupied ports accurately', async t => {
  const blocker = net.createServer();
  await new Promise(resolve => blocker.listen(0, '127.0.0.1', resolve));
  t.after(() => blocker.close());
  const occupiedPort = blocker.address().port;

  assert.equal(await isPortFree(occupiedPort), false);
  const next = await findAvailablePort(occupiedPort, '127.0.0.1', 20);
  assert.ok(next !== occupiedPort);
  assert.equal(await isPortFree(next), true);
});

test('killProcessTree terminates a hanging child process', async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
  await new Promise(resolve => setTimeout(resolve, 120));
  await killProcessTree(child);
  const result = await exited;
  assert.ok(result.code !== null || result.signal !== null);
});
