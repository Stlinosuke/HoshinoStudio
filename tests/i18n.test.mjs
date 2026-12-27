import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const i18nSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'i18n.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');

function loadI18n(lang = 'en') {
  const sandbox = {
    window: {},
    localStorage: { getItem: () => lang, setItem: () => {} },
    document: { documentElement: {}, querySelectorAll: () => [] },
  };
  vm.runInNewContext(i18nSrc, sandbox);
  return sandbox.window.hoshinoI18n;
}

test('zh-CN, zh-TW, and en dictionaries have identical non-empty keys', () => {
  const { DICT } = loadI18n('en');
  const cnKeys = Object.keys(DICT['zh-CN']).sort();
  const twKeys = Object.keys(DICT['zh-TW']).sort();
  const enKeys = Object.keys(DICT.en).sort();

  assert.deepEqual(twKeys, cnKeys, 'zh-TW keys must match zh-CN');
  assert.deepEqual(enKeys, cnKeys, 'en keys must match zh-CN');

  for (const locale of ['zh-CN', 'zh-TW', 'en']) {
    for (const key of cnKeys) {
      assert.equal(typeof DICT[locale][key], 'string', `${locale}.${key} must be string`);
      assert.ok(DICT[locale][key].trim().length > 0, `${locale}.${key} must not be empty`);
    }
  }
});

test('all HTML data-i18n* bindings and JS t() keys exist in dictionary', () => {
  const { DICT, t } = loadI18n('en');
  const htmlKeys = [...htmlSrc.matchAll(/data-i18n(?:-(?:placeholder|tip|title|aria))?="([^"]+)"/g)].map((m) => m[1]);
  const missingHtml = [...new Set(htmlKeys)].filter((k) => !(k in DICT['zh-CN']));
  assert.deepEqual(missingHtml, [], `Unknown HTML i18n keys: ${missingHtml.join(', ')}`);

  const jsKeys = [...appSrc.matchAll(/\bt\('([^']+)'\s*[,)]/g)].map((m) => m[1]);
  const missingJs = [...new Set(jsKeys)].filter((k) => !(k in DICT['zh-CN']));
  assert.deepEqual(missingJs, [], `Unknown JS i18n keys: ${missingJs.join(', ')}`);

  assert.equal(t('ai.modelsLoadedReason', { n: 2, r: 1 }), 'Loaded 2 models (1 reasoning)');
  assert.equal(t('notify.pushOkBody', { branch: 'main', remote: 'origin' }), 'Pushed main → origin');
});

test('index.html has no untranslated Chinese UI lines outside data-i18n* and language options', () => {
  const lines = htmlSrc.split(/\r?\n/);
  const leaked = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/[\u4e00-\u9fa5]/.test(line)) continue;
    if (/<!--|data-i18n|<option\s+value="zh-(?:CN|TW)"/.test(line)) continue;
    leaked.push(`L${i + 1}: ${line.trim()}`);
  }
  assert.deepEqual(leaked, [], `Untranslated Chinese lines in index.html:\n${leaked.join('\n')}`);
});

test('app.js dynamic status, notification, dialog, and AI model status calls do not hardcode Chinese', () => {
  const lines = appSrc.split(/\r?\n/);
  const leaked = [];
  const uiCallPattern = /\b(setStatus|pushNotification|askConfirm|showNotice|askText)\s*\(|(?:statusEl|\$\('ollama-status'\))\.textContent\s*=/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(\/\/|\*)/.test(line)) continue;
    if (!uiCallPattern.test(line)) continue;
    const codePart = line.replace(/\/\/.*$/, '');
    if (/[\u4e00-\u9fa5]/.test(codePart)) {
      leaked.push(`L${i + 1}: ${line.trim()}`);
    }
  }
  assert.deepEqual(leaked, [], `Hardcoded Chinese UI strings in app.js:\n${leaked.join('\n')}`);
});
