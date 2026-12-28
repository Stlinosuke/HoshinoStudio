import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { auditPackage, checksums, setup, portable, root, releaseDir } from './audit-package.mjs';
import { packagePortable } from './package-portable.mjs';

const mode = process.argv[2];
assert(['dir', 'all', 'portable', 'nsis'].includes(mode));
auditPackage();
if (mode !== 'dir') {
  fs.mkdirSync(releaseDir, { recursive: true });
  const manifest = 'SHA256SUMS.txt';
  const allowed = [setup, portable, manifest];
  for (const file of fs.readdirSync(releaseDir)) {
    assert(allowed.includes(file), 'Unexpected file in release directory: ' + file);
    assert(fs.lstatSync(path.join(releaseDir, file)).isFile(), 'Expected regular file: ' + file);
  }
  // A partial build must not silently bless a modified sibling artifact.
  if (mode !== 'all') {
    const retained = mode === 'nsis' ? portable : setup;
    if (fs.existsSync(path.join(releaseDir, retained))) {
      const old = fs.readFileSync(path.join(releaseDir, manifest), 'utf8').split(/\r?\n/);
      assert(old.includes((await checksums(releaseDir, [retained])).trimEnd()),
        'Existing artifact changed. Run npm run dist to rebuild both.');
    }
  }
  if (mode !== 'nsis') await packagePortable(root, path.join(releaseDir, portable));
  if (mode !== 'portable') fs.copyFileSync(path.join('dist', setup), path.join(releaseDir, setup));

  const names = [setup, portable].filter(name => fs.existsSync(path.join(releaseDir, name)));
  const sums = await checksums(releaseDir, names);
  fs.writeFileSync(path.join(releaseDir, manifest), sums);
  console.log(releaseDir, '\n' + sums);
}
