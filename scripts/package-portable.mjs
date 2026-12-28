import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sevenZip from '7zip-bin';
import yauzl from 'yauzl';

export async function sha256(stream) {
  const hash = createHash('sha256');
  // yauzl 2.x streams can finish without emitting close.
  return new Promise((resolve, reject) => {
    stream.once('error', reject);
    stream.on('data', chunk => hash.update(chunk));
    stream.once('end', () => resolve(hash.digest('hex')));
  });
}

export function validateName(name) {
  const parts = name.replace(/\/$/, '').split('/');
  assert.equal(parts[0], 'HoshinoStudio', 'Unexpected ZIP root: ' + name);
  for (const part of parts) {
    assert(part && !/[\\:\x00-\x1f]|[. ]$/.test(part), 'Unsafe ZIP entry: ' + name);
  }
}

// Compare the uncompressed stream of every ZIP file with the exact builder output.
export async function auditPortable(root, archive) {
  const expected = new Map();
  const names = new Set();
  for (const rel of fs.readdirSync(root, { recursive: true })) {
    const file = path.join(root, rel);
    const stat = fs.lstatSync(file);
    assert(stat.isFile() || stat.isDirectory(), 'Unexpected link: ' + rel);
    const key = 'HoshinoStudio/' + rel.replaceAll('\\', '/') + (stat.isDirectory() ? '/' : '');
    validateName(key);
    assert(!names.has(key.toLowerCase()), 'Case collision: ' + key);
    names.add(key.toLowerCase());
    expected.set(key, { file, stat });
  }
  assert(expected.has('HoshinoStudio/HoshinoStudio.exe'), 'Missing executable');
  expected.set('HoshinoStudio/', {});
  const count = expected.size;
  const zip = await promisify(yauzl.open)(archive, { lazyEntries: true, strictFileNames: true });
  try {
    await new Promise((resolve, reject) => {
      zip.once('error', reject);
      zip.once('end', resolve);
      zip.on('entry', entry => {
        async function check() {
          const name = entry.fileName;
          validateName(name);
          assert(expected.has(name), 'Unexpected or duplicate entry: ' + name);
          const { file, stat } = expected.get(name);
          expected.delete(name);
          assert.notEqual((entry.externalFileAttributes >>> 16) & 0xf000, 0xa000, 'ZIP symlink');
          if (name.endsWith('/')) return;
          assert.equal(entry.uncompressedSize, stat.size, name);
          const stream = await promisify(zip.openReadStream.bind(zip))(entry);
          const [packed, original] = await Promise.all([sha256(stream), sha256(fs.createReadStream(file))]);
          assert.equal(packed, original, 'Content mismatch: ' + name);
        }
        check().then(() => zip.readEntry()).catch(reject);
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  assert.equal(expected.size, 0, 'Missing entries: ' + [...expected.keys()].join(', '));
  execFileSync(sevenZip.path7za, ['t', archive], { windowsHide: true, stdio: 'pipe' });
  console.log('ZIP integrity and SHA-256 comparison passed:', count, 'entries');
}

export async function packagePortable(root, output) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hoshino-zip-'));
  try {
    const folder = path.join(temp, 'HoshinoStudio');
    fs.cpSync(root, folder, { recursive: true, preserveTimestamps: true });
    const zip = path.join(temp, 'portable.zip');
    execFileSync(sevenZip.path7za, ['a', '-tzip', '-mx=5', zip, 'HoshinoStudio'], {
      cwd: temp, windowsHide: true, stdio: 'pipe',
    });
    await auditPortable(root, zip);
    fs.copyFileSync(zip, output);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
