import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const minimum = { node: '22.12.0', npm: '10.0.0', git: '2.30.0' };
const windows = process.platform === 'win32';
const ttl = 300_000;
const paths = new Map();

export function compareVersions(version, baseline) {
  const parts = baseline.split('.').map(Number);
  for (const [i, n] of version.split('.').entries()) {
    const diff = Number(n) - parts[i];
    if (diff) return diff;
  }
  return 0;
}

function candidates(name, env) {
  const entries = (env.PATH || env.Path || '').split(path.delimiter)
    .map(s => s.replace(/^"|"$/g, '')).filter(s => path.isAbsolute(s));
  const defaults = [];
  if (windows) {
    for (const root of [env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)']]) {
      if (root) defaults.push(path.join(root, name === 'git' ? 'Git/cmd' : 'nodejs'));
    }
    if (env.LOCALAPPDATA) defaults.push(path.join(env.LOCALAPPDATA, 'Programs', name === 'git' ? 'Git/cmd' : 'nodejs'));
    if (name === 'npm' && env.APPDATA) defaults.push(path.join(env.APPDATA, 'npm'));
  }
  const file = windows ? (name === 'npm' ? 'node_modules/npm/bin/npm-cli.js' : name + '.exe') : name;
  return [...new Set([...entries, ...defaults])].map(dir => ({
    path: path.join(dir, file), source: entries.includes(dir) ? 'path' : 'fallback',
  }));
}

// Synchronous Git mutations and build checks use the same ordered candidates as probes.
export function resolveExecutable(name) {
  const cached = paths.get(name);
  if (cached && Date.now() < cached.expires) return cached.value;
  const hit = candidates(name, process.env).find(c => {
    try { return fs.statSync(c.path, { throwIfNoEntry: false })?.isFile(); }
    catch { return false; }
  });
  paths.set(name, { value: hit?.path, expires: Date.now() + (hit ? ttl : 5000) });
  return hit?.path;
}

export function toolEnv() {
  const env = { ...process.env };
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH') || 'PATH';
  const dirs = ['node', 'git'].map(resolveExecutable).filter(Boolean).map(p => path.dirname(p));
  env[key] = [...new Set([...dirs, env[key]])].join(path.delimiter);
  return env;
}

async function findTool(name, env, signal) {
  for (const hit of candidates(name, env)) {
    signal.throwIfAborted();
    try {
      if ((await fs.promises.stat(hit.path)).isFile()) return hit;
    } catch { /* Missing PATH entry. */ }
  }
}

export async function probeRuntime(name, env = process.env, execute = run, timeout = 3000) {
  const result = { minimum: minimum[name], version: '', path: '', source: '', status: 'missing' };
  const signal = AbortSignal.timeout(timeout);
  const abort = new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  try {
    const cli = name === 'npm' && windows;
    const [hit, node] = await Promise.race([Promise.all([findTool(name, env, signal), cli && findTool('node', env, signal)]), abort]);
    if (!hit) return result;
    Object.assign(result, hit);
    if (cli && !node) return { ...result, status: 'error' };
    const file = cli ? node.path : hit.path;
    const args = cli ? [hit.path, '--version'] : ['--version'];
    const { stdout } = await Promise.race([execute(file, args, {
      cwd: path.dirname(file), windowsHide: true, timeout, signal, maxBuffer: 16384,
    }), abort]);
    const version = stdout.match(/^(?:git version |v)?(\d+\.\d+\.\d+)(?:\.windows\.\d+)?\s*$/i)?.[1];
    if (!version) throw new Error('Unexpected version');
    return { ...result, version, status: compareVersions(version, minimum[name]) < 0 ? 'outdated' : 'ok' };
  } catch {
    return { ...result, status: 'error' };
  }
}

export function createRuntimeCheck(probe = probeRuntime) {
  let snapshot, pending;
  return function check(force = false) {
    if (pending) return pending;
    if (!force && snapshot && Date.now() - snapshot.checkedAt < ttl) return Promise.resolve(snapshot);
    const names = Object.keys(minimum);
    pending = Promise.all(names.map(name => probe(name))).then(results => {
      const checkedAt = Date.now();
      const tools = Object.fromEntries(names.map((name, i) => [name, results[i]]));
      if (probe === probeRuntime) {
        paths.clear();
        for (const name of ['node', 'git']) {
          if (tools[name].path) paths.set(name, { value: tools[name].path, expires: checkedAt + ttl });
        }
      }
      snapshot = { checkedAt, tools };
      return snapshot;
    }).finally(() => { pending = null; });
    return pending;
  };
}

export const checkRuntime = createRuntimeCheck();
