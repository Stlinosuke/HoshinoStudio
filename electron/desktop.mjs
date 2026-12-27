export const TITLEBAR_HEIGHT = 44;

export function getTitleBarOverlay(dark) {
  return {
    color: '#00000000',
    symbolColor: dark ? '#e5e7eb' : '#374151',
    height: TITLEBAR_HEIGHT,
  };
}

export function windowChrome(dark, platform = process.platform) {
  if (platform !== 'win32') return { frame: false, backgroundColor: '#00000000' };
  // 单层一体标题栏：保留 DWM 原生圆角、阴影、最大化动画与 Snap Layouts，玻璃材质仅在客户区绘制。
  return {
    titleBarStyle: 'hidden',
    titleBarOverlay: getTitleBarOverlay(dark),
    transparent: false,
    thickFrame: true,
    hasShadow: true,
    resizable: true,
    maximizable: true,
    minimizable: true,
    backgroundColor: dark ? '#0e131d' : '#eef2f7',
  };
}
