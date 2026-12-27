import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export function windowChrome(dark, platform = process.platform) {
  if (platform !== 'win32') return { frame: false, backgroundColor: '#00000000' };
  // 保留系统非客户区与不透明的宿主窗口，玻璃材质仅在客户区绘制。
  return {
    frame: true, titleBarStyle: 'default', transparent: false, thickFrame: true,
    hasShadow: true, resizable: true, maximizable: true, minimizable: true,
    backgroundColor: dark ? '#181f2c' : '#fafbfe',
  };
}

// 只读取字体家族名。固定脚本不接受页面参数，不访问字体文件内容。
const fontScript = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing
$collection = [System.Drawing.Text.InstalledFontCollection]::new()
try {
  $rows = foreach ($family in $collection.Families) {
    [PSCustomObject]@{ family = $family.GetName(1033); local = $family.Name; zh = $family.GetName(2052); tw = $family.GetName(1028) }
  }
  ConvertTo-Json -InputObject @($rows) -Compress
} finally { $collection.Dispose() }
`;

let pending;
export function listSystemFonts() {
  if (process.platform !== 'win32' || !process.env.SystemRoot) return Promise.resolve([]);
  if (!pending) {
    const exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    pending = run(exe, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', fontScript],
      { windowsHide: true, timeout: 10000, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' })
      .then(({ stdout }) => JSON.parse(stdout.trim()))
      .catch(() => { pending = null; return []; });
  }
  return pending;
}
