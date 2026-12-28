import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { resolveAppPaths } from '../core/app-paths.mjs';
import { createDebugLogger } from '../core/logger.mjs';

for (const isPackaged of [true, false]) {
  test('business data stays in ' + (isPackaged ? 'userData' : 'project root'), t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), '路径 QA '));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const appRoot = path.join(root, isPackaged ? 'app.asar' : 'dev');
    const userDataDir = path.join(root, 'profile');
    const paths = resolveAppPaths({ isPackaged, appRoot, userDataDir });
    const dir = isPackaged ? userDataDir : appRoot;
    assert.equal(paths.dataDir, dir);
    assert.equal(paths.configPath, path.join(dir, 'hoshino-studio-config.json'));
    assert.equal(paths.envPath, path.join(dir, '.env.local'));
    assert.equal(paths.customBackgroundPath, path.join(dir, 'custom-bg.webp'));
    assert.equal(paths.logDir, path.join(dir, 'debug/logs'));
    const log = createDebugLogger(paths);
    log.setEnabled(true);
    assert.equal(log.listLogs().length, 1);
    assert.equal(log.clearLogs(), 1);
    assert(!fs.existsSync(isPackaged ? appRoot : userDataDir));
  });
}

test('unwritable log path does not silently redirect', () => {
  const log = createDebugLogger({ logDir: import.meta.filename });
  log.setEnabled(true);
  assert.equal(log.isEnabled(), false);
  assert.equal(log.ensureLogDir(), null);
});
