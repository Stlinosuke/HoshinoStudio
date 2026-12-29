import { listPackage, extractFile } from '@electron/asar';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

import { fileURLToPath } from 'node:url';
import { auditPortable, sha256 } from './package-portable.mjs';

export const root = path.resolve('dist/win-unpacked');
export const { version } = JSON.parse(fs.readFileSync('package.json'));
assert.match(version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
export const releaseDir = path.resolve('dist/release', version);
export const setup = 'HoshinoStudio-Setup-' + version + '-x64.exe';
export const portable = 'HoshinoStudio-Portable-' + version + '-x64.zip';

export function auditPackage() {
  const archive = path.join(root, 'resources/app.asar');
  const normalize = p => p.replaceAll('\\', '/').replace(/^\/+/, '');
  const files = listPackage(archive).map(normalize);
  const disk = fs.readdirSync(root, { recursive: true }).map(normalize);
  const forbidden = /(^|\/)(\.env[^/]*|(?:AGENTS|CHATLOG|COLLAB_LOG)\.md|hoshino-studio-config\.json|custom-bg\.webp|[^/]*\.(?:map|log)|tests|debug|scripts|HoshinoStudio-(?:Setup|Portable)-.*\.exe|builder-debug\.yml)(\/|$)/i;
  assert(disk.includes('HoshinoStudio.exe'), 'Missing executable');
  const leaks = [...files, ...disk].filter(p => forbidden.test(p) || /^dist(\/|$)/i.test(p));
  assert.deepEqual(leaks, [], 'Forbidden package entries: ' + leaks.join(', '));
  for (const name of [
    'package.json', 'electron/main.mjs', 'electron/preload.cjs', 'server/bridge.mjs',
    'core/runtime.mjs', 'core/deps.mjs', 'core/app-paths.mjs', 'renderer/index.html', 'renderer/app.js',
    'renderer/drafts.js', 'renderer/assets/onboarding-lake.webp', 'renderer/onboarding.js', 'renderer/onboarding.css', 'core/workspace.mjs',
    'renderer/i18n.js', 'renderer/workbench.css', 'renderer/studio.css',
    'node_modules/codemirror/lib/codemirror.js', 'node_modules/katex/dist/katex.min.js',
    'node_modules/marked/lib/marked.umd.js', 'node_modules/sharp/package.json',
  ]) assert(files.includes(name), 'Missing ' + name);
  const pkg = JSON.parse(extractFile(archive, 'package.json'));
  assert.equal(pkg.version, JSON.parse(fs.readFileSync('package.json')).version);
  const native = disk.filter(p => p.startsWith('resources/app.asar.unpacked/node_modules/'));
  assert(native.some(p => /@img\/sharp-win32-x64\/.*\.node$/.test(p)), 'Missing sharp binary');
  assert(native.some(p => /@img\/.*win32-x64\/.*\.dll$/.test(p)), 'Missing libvips');
  for (const dep of ['sharp', 'detect-libc']) assert(native.some(p => p.endsWith('/' + dep + '/package.json')), dep);
  console.log('Package audit passed', pkg.version, files.length, 'ASAR entries,', disk.length, 'disk entries');
}

export async function checksums(directory, names) {
  const lines = [];
  for (const name of names) {
    const hash = await sha256(fs.createReadStream(path.join(directory, name)));
    lines.push(hash + '  ' + name);
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  auditPackage();
  if (fs.existsSync(releaseDir)) {
    const names = [setup, portable].filter(name => fs.existsSync(path.join(releaseDir, name)));
    assert(names.length);
    assert.deepEqual(fs.readdirSync(releaseDir).sort(), [...names, 'SHA256SUMS.txt'].sort());
    const manifest = fs.readFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), 'utf8');
    assert.equal(manifest, await checksums(releaseDir, names), 'Release checksum mismatch');
    if (names.includes(portable)) await auditPortable(root, path.join(releaseDir, portable));
  }
}
