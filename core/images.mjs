import fs from 'node:fs';
import path from 'node:path';
import { getWorkspacePaths } from './workspace.mjs';

let sharpLoader = null;
async function getSharp() {
  if (!sharpLoader) sharpLoader = (await import('sharp')).default;
  return sharpLoader;
}

const PRESETS = {
  cover: { maxWidth: 1600, quality: 82 },
  background: { maxWidth: 1920, quality: 82 },
  avatar: { maxWidth: 400, quality: 85 },
};

export function listImages(workspaceDir) {
  const { imgDir } = getWorkspacePaths(workspaceDir);
  if (!fs.existsSync(imgDir)) return [];
  return fs
    .readdirSync(imgDir)
    .filter((f) => /\.(webp|png|jpe?g|gif|svg)$/i.test(f))
    .map((f) => `/img/${f}`);
}

export function listImagesWithUsage(workspaceDir) {
  const { imgDir, postsDir, siteConfig, pagesDir } = getWorkspacePaths(workspaceDir);
  if (!fs.existsSync(imgDir)) return [];
  const files = fs.readdirSync(imgDir).filter((f) => /\.(webp|png|jpe?g|gif|svg)$/i.test(f));

  const sources = [];
  if (fs.existsSync(postsDir)) {
    for (const f of fs.readdirSync(postsDir).filter((x) => x.endsWith('.md'))) {
      sources.push({ name: f, text: fs.readFileSync(path.join(postsDir, f), 'utf8') });
    }
  }
  if (fs.existsSync(siteConfig)) {
    sources.push({ name: '站点配置', text: fs.readFileSync(siteConfig, 'utf8') });
  }
  if (fs.existsSync(pagesDir)) {
    for (const f of fs.readdirSync(pagesDir).filter((x) => x.endsWith('.astro'))) {
      sources.push({ name: `页面 (${f})`, text: fs.readFileSync(path.join(pagesDir, f), 'utf8') });
    }
  }

  return files.map((filename) => {
    const fullPath = path.join(imgDir, filename);
    const sizeKB = Math.max(1, Math.round(fs.statSync(fullPath).size / 1024));
    const webPath = `/img/${filename}`;
    const usedBy = sources.filter((s) => s.text.includes(filename)).map((s) => s.name);
    return { filename, webPath, sizeKB, usedBy, markdown: `![${path.parse(filename).name}](${webPath})` };
  });
}

export async function importImageBuffer(workspaceDir, { buffer, originalName = 'image', preset = 'cover' }) {
  const { imgDir } = getWorkspacePaths(workspaceDir);
  fs.mkdirSync(imgDir, { recursive: true });
  const base = path.parse(originalName).name.trim().replace(/[^\w\u4e00-\u9fa5-]/g, '-');
  const finalBase = `${base || 'img'}-${Date.now().toString(36).slice(-5)}`;
  const outFile = `${finalBase}.webp`;
  const outPath = path.join(imgDir, outFile);
  const cfg = PRESETS[preset] || PRESETS.cover;

  const beforeKB = Math.max(1, Math.round(buffer.length / 1024));
  const sharp = await getSharp();
  await sharp(buffer).resize({ width: cfg.maxWidth, withoutEnlargement: true }).webp({ quality: cfg.quality }).toFile(outPath);
  const afterKB = Math.max(1, Math.round(fs.statSync(outPath).size / 1024));
  const webPath = `/img/${outFile}`;
  return { outPath, webPath, markdown: `![${finalBase}](${webPath})`, beforeKB, afterKB };
}

export function deleteImage(workspaceDir, filename) {
  const { imgDir } = getWorkspacePaths(workspaceDir);
  const fullPath = path.join(imgDir, path.basename(filename));
  if (!fullPath.startsWith(imgDir) || !fs.existsSync(fullPath)) return false;
  fs.unlinkSync(fullPath);
  return true;
}
