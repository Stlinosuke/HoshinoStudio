import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { compareVersions, resolveExecutable } from './runtime.mjs';
import { sanitizeText } from './logger.mjs';

export const REGISTRIES = Object.freeze({
  official: '',
  npmmirror: 'https://registry.npmmirror.com',
});

const VALID_MANAGERS = new Set(['npm', 'pnpm', 'yarn']);
const VALID_REGISTRIES = new Set(['official', 'npmmirror']);
const windows = process.platform === 'win32';

function isFile(filePath) {
  try {
    return Boolean(filePath && fs.statSync(filePath, { throwIfNoEntry: false })?.isFile());
  } catch {
    return false;
  }
}

export function detectPackageManager(workspaceDir) {
  const root = path.resolve(workspaceDir);
  if (isFile(path.join(root, 'pnpm-lock.yaml'))) return { manager: 'pnpm', lockfile: 'pnpm-lock.yaml' };
  if (isFile(path.join(root, 'yarn.lock'))) return { manager: 'yarn', lockfile: 'yarn.lock' };
  if (isFile(path.join(root, 'package-lock.json'))) return { manager: 'npm', lockfile: 'package-lock.json' };
  return { manager: 'npm', lockfile: '' };
}

function scanSearchDirs(env = process.env) {
  const entries = (env.PATH || env.Path || '')
    .split(path.delimiter)
    .map(s => s.replace(/^"|"$/g, '').trim())
    .filter(s => path.isAbsolute(s));
  const defaults = [];
  if (windows) {
    if (env.APPDATA) defaults.push(path.join(env.APPDATA, 'npm'));
    if (env.LOCALAPPDATA) {
      defaults.push(path.join(env.LOCALAPPDATA, 'pnpm'));
      defaults.push(path.join(env.LOCALAPPDATA, 'Programs', 'nodejs'));
    }
    for (const root of [env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)']]) {
      if (root) defaults.push(path.join(root, 'nodejs'));
    }
  }
  return [...new Set([...entries, ...defaults])];
}

export function resolvePackageManager(manager, env = process.env) {
  if (!VALID_MANAGERS.has(manager)) {
    return { available: false, manager: String(manager || ''), file: '', argsPrefix: [], displayPath: '' };
  }
  const node = resolveExecutable('node');
  if (manager === 'npm') {
    const npmBin = resolveExecutable('npm');
    if (windows) {
      return {
        available: Boolean(node && npmBin),
        manager: 'npm',
        file: node || '',
        argsPrefix: npmBin ? [npmBin] : [],
        displayPath: npmBin || '',
      };
    }
    return {
      available: Boolean(npmBin),
      manager: 'npm',
      file: npmBin || '',
      argsPrefix: [],
      displayPath: npmBin || '',
    };
  }

  const dirs = scanSearchDirs(env);
  if (!windows) {
    for (const dir of dirs) {
      const bin = path.join(dir, manager);
      if (isFile(bin)) {
        return { available: true, manager, file: bin, argsPrefix: [], displayPath: bin };
      }
    }
    return { available: false, manager, file: '', argsPrefix: [], displayPath: '' };
  }

  const nativeNames = manager === 'pnpm' ? ['pnpm.exe'] : ['yarn.exe'];
  const scriptNames = manager === 'pnpm'
    ? [
      'pnpm.cjs',
      path.join('node_modules', 'pnpm', 'bin', 'pnpm.cjs'),
    ]
    : [
      'yarn.js',
      path.join('node_modules', 'yarn', 'bin', 'yarn.js'),
    ];

  for (const dir of dirs) {
    for (const exe of nativeNames) {
      const candidate = path.join(dir, exe);
      if (isFile(candidate)) {
        return { available: true, manager, file: candidate, argsPrefix: [], displayPath: candidate };
      }
    }
  }
  if (node) {
    for (const dir of dirs) {
      for (const rel of scriptNames) {
        const candidate = path.join(dir, rel);
        if (isFile(candidate)) {
          return { available: true, manager, file: node, argsPrefix: [candidate], displayPath: candidate };
        }
      }
    }
  }
  return { available: false, manager, file: '', argsPrefix: [], displayPath: '' };
}

export function buildInstallCommand({ manager, registry = 'official', resolved }) {
  const safeManager = VALID_MANAGERS.has(manager) ? manager : 'npm';
  const safeRegistry = VALID_REGISTRIES.has(registry) ? registry : 'official';
  const mirrorUrl = REGISTRIES[safeRegistry];
  const args = [...(resolved?.argsPrefix || []), 'install'];
  const envPatch = {};
  if (mirrorUrl) {
    args.push(`--registry=${mirrorUrl}`);
    envPatch.npm_config_registry = mirrorUrl;
    if (safeManager === 'yarn') envPatch.YARN_REGISTRY = mirrorUrl;
  }
  return {
    file: resolved?.file || '',
    args,
    envPatch,
    registry: safeRegistry,
    displayCommand: mirrorUrl ? `${safeManager} install --registry=${mirrorUrl}` : `${safeManager} install`,
  };
}

export function killProcessTree(child) {
  if (!child || !child.pid) return Promise.resolve(false);
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(false);
  const pid = child.pid;
  if (windows) {
    return new Promise(resolve => {
      execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 4000 }, (err) => {
        if (err) {
          try { child.kill(); } catch {}
        }
        resolve(true);
      });
    });
  }
  try {
    child.kill('SIGTERM');
    const timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        try { child.kill('SIGKILL'); } catch {}
      }
    }, 1500);
    timer.unref?.();
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

export function isPortFree(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const server = net.createServer();
    server.unref();
    server.once('error', () => resolve(false));
    server.listen({ port, host }, () => {
      server.close(() => resolve(true));
    });
  });
}

export async function findAvailablePort(startPort = 4322, host = '127.0.0.1', maxTries = 60) {
  for (let i = 0; i < maxTries; i++) {
    const port = startPort + i;
    if (await isPortFree(port, host)) return port;
  }
  throw new Error('NO_FREE_PORT');
}

export function parseMinNodeVersion(packageJson) {
  const raw = packageJson?.engines?.node;
  if (typeof raw !== 'string') return '';
  const match = raw.match(/(\d+(?:\.\d+){0,2})/);
  if (!match) return '';
  const parts = match[1].split('.');
  while (parts.length < 3) parts.push('0');
  return parts.slice(0, 3).join('.');
}

function normalizeRelativeFile(workspaceDir, rawPath) {
  if (!rawPath) return '';
  let clean = rawPath.trim().replace(/^file:\/\//i, '');
  if (windows && /^\/[a-z]:/i.test(clean)) clean = clean.slice(1);
  if (workspaceDir && path.isAbsolute(clean)) {
    const rel = path.relative(workspaceDir, clean);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) clean = rel;
  }
  return clean.replace(/\\/g, '/').replace(/^\.\//, '');
}

function extractLocation(workspaceDir, text) {
  const configMatch = text.match(/((?:[^\s"'`()]+\/)?astro\.config\.(?:mjs|js|ts|mts|cjs|cts))(?::(\d+)(?::(\d+))?)?/i);
  if (configMatch) {
    return {
      filePath: normalizeRelativeFile(workspaceDir, configMatch[1]),
      line: configMatch[2] ? Number(configMatch[2]) : null,
      column: configMatch[3] ? Number(configMatch[3]) : null,
      isPost: false,
    };
  }
  const postMatch = text.match(/((?:[a-zA-Z]:[\\/][^\s"'`()]*?[\\/])?src[\\/]content[\\/]posts[\\/][^\s"'`():]+\.mdx?)(?::(\d+)(?::(\d+))?)?/i);
  if (postMatch) {
    const filePath = normalizeRelativeFile(workspaceDir, postMatch[1]);
    return {
      filePath,
      line: postMatch[2] ? Number(postMatch[2]) : null,
      column: postMatch[3] ? Number(postMatch[3]) : null,
      isPost: /^src\/content\/posts\/.+\.mdx?$/i.test(filePath),
    };
  }
  return { filePath: '', line: null, column: null, isPost: false };
}

export function diagnosePreviewFailure(ctx = {}) {
  const {
    workspaceDir = '',
    runtime = null,
    hasNodeModules = true,
    hasAstroBin = true,
    portInUse = false,
    port = 4321,
    exitCode = null,
    output = '',
    packageJson = null,
  } = ctx;

  const logs = sanitizeText(output).trim();
  const base = {
    code: 'UNKNOWN_PREVIEW_ERROR',
    port: Number(port) || 4321,
    exitCode,
    filePath: '',
    isPost: false,
    line: null,
    column: null,
    currentVersion: runtime?.node?.version || '',
    requiredVersion: runtime?.node?.minimum || '',
    summary: '',
    logs,
  };

  if (!runtime?.node || runtime.node.status === 'missing') {
    return { ...base, code: 'MISSING_RUNTIME', summary: 'Node.js runtime not found' };
  }

  const engineMin = parseMinNodeVersion(packageJson);
  const outputNodeMatch = logs.match(/Node\.js\s*v?(\d+\.\d+\.\d+).*?not supported|requires\s+Node\.js\s*(?:>=?\s*)?v?(\d+\.\d+\.\d+)|Unsupported engine/i);
  const nodeBelowEngine = Boolean(engineMin && runtime.node.version && compareVersions(runtime.node.version, engineMin) < 0);
  if (runtime.node.status === 'outdated' || nodeBelowEngine || outputNodeMatch) {
    const reqVer = outputNodeMatch?.[2] || (nodeBelowEngine ? engineMin : runtime.node.minimum) || engineMin || '';
    const curVer = outputNodeMatch?.[1] || runtime.node.version || '';
    return {
      ...base,
      code: 'NODE_VERSION_LOW',
      currentVersion: curVer,
      requiredVersion: reqVer,
      summary: reqVer ? `Node.js >= ${reqVer} required (current ${curVer || 'unknown'})` : 'Node.js version is too low',
    };
  }

  const isLocalConfigImportError = /astro\.config\.(?:mjs|js|ts|mts|cjs|cts)/i.test(logs) &&
    /Cannot find module\s+['"]\.{1,2}\/|ERR_MODULE_NOT_FOUND.*['"]\.{1,2}\//i.test(logs);
  if (!hasNodeModules || !hasAstroBin || (!isLocalConfigImportError &&
    /Cannot find module\s+['"][^'"]+['"]|ERR_MODULE_NOT_FOUND|Could not resolve\s+['"]astro/i.test(logs))) {
    return { ...base, code: 'MISSING_DEPS', summary: 'Workspace dependencies or Astro are missing' };
  }

  const portMatch = logs.match(/Port\s+(\d+)\s+is\s+(?:already\s+)?in\s+use|EADDRINUSE[^:\n]*:(\d+)/i);
  if (portInUse || /EADDRINUSE/i.test(logs) || portMatch) {
    const usedPort = Number(portMatch?.[1] || portMatch?.[2] || port) || 4321;
    return { ...base, code: 'PORT_IN_USE', port: usedPort, summary: `Port ${usedPort} is already in use` };
  }

  const loc = extractLocation(workspaceDir, logs);
  if (loc.filePath || /InvalidContentEntryFrontmatterError|YAMLException|MarkdownError|frontmatter|SyntaxError|ParseError/i.test(logs)) {
    return {
      ...base,
      code: 'CONFIG_OR_CONTENT_ERROR',
      filePath: loc.filePath,
      line: loc.line,
      column: loc.column,
      isPost: loc.isPost,
      summary: loc.filePath ? `${loc.filePath}${loc.line ? `:${loc.line}` : ''}` : 'Configuration or content syntax error',
    };
  }

  return { ...base, code: 'UNKNOWN_PREVIEW_ERROR', summary: logs.split(/\r?\n/).find(Boolean)?.slice(0, 180) || 'Preview failed to start' };
}
