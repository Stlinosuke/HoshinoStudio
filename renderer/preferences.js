// 可迁移设置采用白名单。工作区、文件路径、凭据和服务地址不进入导出文件。
const colors = /^#[0-9a-f]{6}$/i;
const options = {
  draft: true, updated: true, author: '', category: '', autosave: [0, 3, 10, 30],
  webp: true, quality: 85, naming: ['original', 'date', 'article'],
  build: true, detail: false, reopen: true, accent: '#3b82f6', recent: [], fonts: [],
  theme: ['light', 'dark'], style: ['soft', 'tinted', 'vivid', 'monochrome'],
  black: false, scale: 100, lang: ['zh-CN', 'zh-TW', 'en'], model: '',
};
export function preferences(input = {}) {
  const out = {};
  for (const [key, def] of Object.entries(options)) {
    const val = input?.[key];
    if (key === 'fonts') out[key] = Array.isArray(val) ? val.slice(0,8).map(n => Number.isInteger(n) && n >= 0 && n <= 64 ? n : 0) : [];
    else if (key === 'recent') out[key] = Array.isArray(val) ? val.filter(v => typeof v === 'string' && colors.test(v)).slice(0,5) : [];
    else if (key === 'accent') out[key] = typeof val === 'string' && colors.test(val) ? val : def;
    else if (Array.isArray(def)) out[key] = def.includes(val) ? val : def[0];
    else if (typeof def === 'number') out[key] = Number.isInteger(val) && (key === 'quality' ? val >= 60 && val <= 95 : val >= 85 && val <= 125) ? val : def;
    else if (typeof def === 'string') out[key] = typeof val === 'string' && !/[\\\r\n]|:\/|sk-[a-z0-9]{12}/i.test(val) ? val.trim().slice(0,100) : def;
    else out[key] = typeof val === 'boolean' ? val : def;
  }
  return out;
}
