# Launch via the Windows shell with the default profile, without debugger or manual reveal.
param([switch]$CloseAfterCheck, [ValidateRange(1,10)][int]$Runs = 1)
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME\Modules;" + $env:PSModulePath
Import-Module Microsoft.PowerShell.Utility, Microsoft.PowerShell.Archive
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content "$root/package.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
$release = Join-Path $root "dist/release/$version"
$zip = Get-Item -LiteralPath "$release/HoshinoStudio-Portable-$version-x64.zip"
$hash = (Get-FileHash -LiteralPath $zip.FullName -Algorithm SHA256).Hash
if ((Get-Content -LiteralPath "$release/SHA256SUMS.txt") -notcontains "$hash  $($zip.Name)") {
  throw 'ZIP checksum mismatch'
}
if (Get-Process -Name HoshinoStudio,HoshinoStudio-Portable* -ErrorAction SilentlyContinue) {
  throw 'Close existing instances first.'
}
if (-not ('StudioProbe' -as [type])) {
  Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class StudioProbe {
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [StructLayout(LayoutKind.Sequential)]
  struct Rect { public int left, top, right, bottom; }
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out Rect rect);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  // Sample the actual client area, including a centered welcome screen at high DPI.
  // No screenshots leave memory.
  public static bool HasPaint(IntPtr h) {
    Rect client;
    var previous = SetThreadDpiAwarenessContext(new IntPtr(-4));
    try {
      if (!GetClientRect(h, out client)) return false;
    } finally {
      if (previous != IntPtr.Zero) SetThreadDpiAwarenessContext(previous);
    }
    int width = client.right, height = client.bottom;
    if (width < 100 || height < 150) return false;
    using (var image = new Bitmap(width, height)) {
      using (var graphics = Graphics.FromImage(image)) {
        var dc = graphics.GetHdc();
        try { if (!PrintWindow(h, dc, 3)) return false; }
        finally { graphics.ReleaseHdc(dc); }
      }
      int min = 765, max = 0, edges = 0;
      for (int y = Math.Max(120, height / 6); y < height * 5 / 6; y += Math.Max(5, height / 150)) {
        int last = -1;
        for (int x = width / 8; x < width * 7 / 8; x += Math.Max(4, width / 320)) {
          var c = image.GetPixel(x,y);
          int value = c.R + c.G + c.B;
          min = Math.Min(min, value);
          max = Math.Max(max, value);
          if (last >= 0 && Math.Abs(value-last) > 100) edges++;
          last = value;
        }
      }
      return max - min > 200 && edges > 15;
    }
  }
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int value, int length);
}
"@
}
function Test-StudioWindow($proc) {
  $proc.Refresh()
  $h = $proc.MainWindowHandle
  if (!$h -or $proc.MainWindowTitle -notlike 'HoshinoStudio*') { return $false }
  $hidden = 0
  $hr = [StudioProbe]::DwmGetWindowAttribute($h, 14, [ref]$hidden, 4)
  return ($hr -eq 0 -and !$hidden -and $proc.Responding -and
    [StudioProbe]::IsWindowVisible($h) -and ![StudioProbe]::IsIconic($h) -and
    [StudioProbe]::MonitorFromWindow($h, 0) -ne [IntPtr]::Zero)
}
$shell = New-Object -ComObject Shell.Application
$folder = 'Hoshino ZIP ' + [char]0x9a8c + [char]0x6536 + ' ' + [guid]::NewGuid()
$temp = Join-Path ([IO.Path]::GetTempPath()) $folder
Expand-Archive -LiteralPath $zip.FullName -DestinationPath $temp
$exe = Get-Item -LiteralPath "$temp/HoshinoStudio/HoshinoStudio.exe"
Write-Output "Extracted $($exe.FullName)"
for ($i = 1; $i -le $Runs; $i++) {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $shell.ShellExecute($exe.FullName, '', $exe.DirectoryName, 'open', 1)
  do {
    Start-Sleep -Milliseconds 80
    $win = Get-Process -Name HoshinoStudio -ErrorAction SilentlyContinue |
      Where-Object { $_.Path -eq $exe.FullName -and (Test-StudioWindow $_) } | Select-Object -First 1
  } until ($win -or $clock.Elapsed.TotalSeconds -gt 45)
  if (!$win) { throw 'No visible window within 45 seconds.' }
  $visible = $clock.ElapsedMilliseconds
  while (![StudioProbe]::HasPaint($win.MainWindowHandle)) {
    if ($clock.Elapsed.TotalSeconds -gt 45) { throw 'Cannot verify client paint' }
    # Full-size PrintWindow forces synchronous composition. Leave time for Chromium to paint.
    Start-Sleep -Milliseconds 240
  }
  Write-Output "Run $i PID $($win.Id) visible=$visible ms painted=$($clock.ElapsedMilliseconds) ms"
  1..5 | ForEach-Object {
    Start-Sleep -Seconds 1
    if ([StudioProbe]::IsIconic($win.MainWindowHandle)) { throw 'Window minimized during check' }
    if (!(Test-StudioWindow $win)) { throw 'Window failed visibility recheck' }
  }
  Write-Output 'PASS: visible on monitor and responsive for five seconds'
  if ($CloseAfterCheck -or $i -lt $Runs) {
    if (!$win.CloseMainWindow() -or !$win.WaitForExit(20000)) { throw 'Normal close did not complete.' }
    Start-Sleep -Seconds 1
  }
}
if ($CloseAfterCheck) {
  $resolved = (Resolve-Path -LiteralPath $temp).Path
  if ($resolved -ne [IO.Path]::GetFullPath($temp) -or (Split-Path $resolved -Leaf) -ne $folder) {
    throw 'Unexpected temporary directory'
  }
  Remove-Item -LiteralPath $resolved -Force -Recurse
}
