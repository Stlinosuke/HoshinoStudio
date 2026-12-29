import fs from 'node:fs';
import path from 'node:path';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatTimestamp(d) {
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${formatDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${ms}`;
}

export function sanitizeText(value) {
  return String(value ?? '')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/((?:DEEPSEEK_API_KEY|AI_API_KEY|api[_-]?key|token|authorization)\s*[:=]\s*["']?)[^\s"',;]+/gi, '$1[REDACTED]');
}

function safeSerializeMeta(meta) {
  if (meta === undefined || meta === null) return '';
  if (typeof meta === 'string') return sanitizeText(meta).replace(/\r?\n/g, '\\n');
  try {
    return sanitizeText(JSON.stringify(meta));
  } catch {
    return sanitizeText(String(meta));
  }
}

function ensureWritableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function createDebugLogger({ logDir, enabled = false } = {}) {
  let isDebugEnabled = Boolean(enabled) && ensureWritableDir(logDir);
  function resolveLogDir() {
    return ensureWritableDir(logDir) ? logDir : null;
  }

  function getCurrentLogFile() {
    return path.join(logDir, `studio-${formatDate(new Date())}.log`);
  }

  function writeLine(level, scope, message, meta) {
    if (!isDebugEnabled) return false;
    try {
      const dir = resolveLogDir();
      if (!dir) return false;
      const file = path.join(dir, `studio-${formatDate(new Date())}.log`);
      const ts = formatTimestamp(new Date());
      const cleanLevel = String(level || 'INFO').toUpperCase();
      const cleanScope = String(scope || 'app').trim();
      const cleanMsg = sanitizeText(message).replace(/\r?\n/g, ' | ');
      const metaText = safeSerializeMeta(meta);
      const line = `[${ts}] [${cleanLevel}] [${cleanScope}] ${cleanMsg}${metaText ? ` ${metaText}` : ''}\n`;
      fs.appendFileSync(file, line, 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  function listLogs() {
    try {
      if (!fs.existsSync(logDir)) return [];
      return fs
        .readdirSync(logDir)
        .filter((f) => f.endsWith('.log'))
        .map((name) => {
          const full = path.join(logDir, name);
          const stat = fs.statSync(full);
          return { name, size: stat.size, mtime: stat.mtime.toISOString() };
        })
        .sort((a, b) => b.name.localeCompare(a.name));
    } catch {
      return [];
    }
  }

  function clearLogs() {
    let removed = 0;
    try {
      if (!fs.existsSync(logDir)) return 0;
      for (const name of fs.readdirSync(logDir)) {
        if (!name.endsWith('.log')) continue;
        try {
          fs.unlinkSync(path.join(logDir, name));
          removed++;
        } catch {}
      }
    } catch {}
    return removed;
  }

  return {
    isEnabled: () => isDebugEnabled,
    setEnabled(flag, meta) {
      const next = Boolean(flag);
      if (next && !isDebugEnabled) {
        isDebugEnabled = true;
        isDebugEnabled = writeLine('INFO', 'debug', '调试日志已开启', meta || { logDir });
      } else if (!next && isDebugEnabled) {
        writeLine('INFO', 'debug', '调试日志已关闭');
        isDebugEnabled = false;
      }
      return isDebugEnabled;
    },
    getLogDir() {
      return logDir;
    },
    ensureLogDir() {
      return resolveLogDir();
    },
    getCurrentLogFile,
    listLogs,
    clearLogs,
    log: writeLine,
    info: (scope, msg, meta) => writeLine('INFO', scope, msg, meta),
    warn: (scope, msg, meta) => writeLine('WARN', scope, msg, meta),
    error: (scope, msg, meta) => writeLine('ERROR', scope, msg, meta),
    getStatus() {
      return {
        enabled: isDebugEnabled,
        logDir,
        logFile: getCurrentLogFile(),
        files: listLogs(),
      };
    },
  };
}
