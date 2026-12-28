import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auditPortable, packagePortable, validateName } from '../scripts/package-portable.mjs';
import { checksums, portable, setup, version } from '../scripts/audit-package.mjs';

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ZIP 测试 '));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'win-unpacked');
  fs.mkdirSync(path.join(root, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(root, 'HoshinoStudio.exe'), 'test');
  fs.writeFileSync(path.join(root, 'resources/app.asar'), 'abc');
  return { temp, root, zip: path.join(temp, portable) };
}

test('only relative paths in a single HoshinoStudio root are accepted', () => {
  validateName('HoshinoStudio/resources/app.asar');
  for (const p of ['C:/app', '/HoshinoStudio/', 'app.exe', 'HoshinoStudio/../a',
    'HoshinoStudio/./a', 'HoshinoStudio/a:b', 'HoshinoStudio/a\\b', 'HoshinoStudio//a']) {
    assert.throws(() => validateName(p));
  }
});

test('ZIP round trip detects changed, missing and extra files', async t => {
  const { root, zip } = fixture(t);
  await packagePortable(root, zip);
  const file = path.join(root, 'resources/app.asar');
  fs.writeFileSync(file, 'xyz');
  await assert.rejects(auditPortable(root, zip), /Content mismatch/);
  fs.writeFileSync(file, 'abc');
  fs.writeFileSync(path.join(root, 'missing'), '');
  await assert.rejects(auditPortable(root, zip), /Missing entries/);
  fs.unlinkSync(file);
  await assert.rejects(auditPortable(root, zip), /Unexpected or duplicate/);
});

test('release names and manifest use current version, x64, ZIP and SHA-256', async t => {
  const { temp } = fixture(t);
  assert.equal(portable, 'HoshinoStudio-Portable-' + version + '-x64.zip');
  assert.equal(setup, 'HoshinoStudio-Setup-' + version + '-x64.exe');
  fs.writeFileSync(path.join(temp, setup), 'abc');
  assert.equal(await checksums(temp, [setup]),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  ' + setup + '\n');
  assert.doesNotMatch(fs.readFileSync('electron-builder.yml', 'utf8'), /target:\s*portable|^portable:/m);
});
