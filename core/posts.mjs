import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { getWorkspacePaths, formatLocalDateTime, generateAbbrlink, slugifyFilename } from './workspace.mjs';

export const SECTIONS = [
  { value: 'blog', label: '博客 (随笔/综合)', defaultCategory: '随笔' },
  { value: 'gaming', label: '游戏记录', defaultCategory: '游戏记录' },
  { value: 'learning', label: '学习', defaultCategory: '学习记录' },
  { value: 'dev', label: '开发', defaultCategory: '开发记录' },
];

export function countWords(content = '') {
  const cleaned = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_~`>\-\[\]()!]/g, ' ');
  const cjk = (cleaned.match(/[\u4e00-\u9fa5]/g) || []).length;
  const words = (cleaned.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
  return cjk + words;
}

function serializeFrontmatter(data, content) {
  const cleanData = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined && v !== '') cleanData[k] = v;
  }
  return matter.stringify(content, cleanData);
}

export function listPosts(workspaceDir) {
  const { postsDir } = getWorkspacePaths(workspaceDir);
  if (!fs.existsSync(postsDir)) return [];
  const files = fs.readdirSync(postsDir).filter((f) => f.endsWith('.md'));

  const posts = files.map((filename) => {
    const filePath = path.join(postsDir, filename);
    const parsed = matter(fs.readFileSync(filePath, 'utf8'));
    const data = parsed.data || {};
    return {
      filename,
      filePath,
      title: String(data.title || filename),
      description: String(data.description || ''),
      section: String(data.section || 'blog'),
      category: String(data.category || '随笔'),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      pubDate: data.pubDate ? new Date(data.pubDate) : new Date(0),
      updatedDate: data.updatedDate ? new Date(data.updatedDate) : null,
      draft: Boolean(data.draft),
      sticky: typeof data.sticky === 'number' ? data.sticky : 0,
      math: Boolean(data.math),
      cover: data.cover ? String(data.cover) : '',
      abbrlink: data.abbrlink ? String(data.abbrlink) : '',
      words: countWords(parsed.content),
    };
  });

  return posts.sort((a, b) => {
    if (b.sticky !== a.sticky) return b.sticky - a.sticky;
    return b.pubDate.valueOf() - a.pubDate.valueOf();
  });
}

export function createPost(workspaceDir, { title, author, description = '', section = 'blog', category, tags = [], cover = '', math = false, draft = true }) {
  const { postsDir } = getWorkspacePaths(workspaceDir);
  fs.mkdirSync(postsDir, { recursive: true });
  const abbrlink = generateAbbrlink(title);
  const filename = slugifyFilename(title, abbrlink);
  const filePath = path.join(postsDir, filename);
  const secMeta = SECTIONS.find((s) => s.value === section) || SECTIONS[0];

  const frontmatter = {
    title,
    description,
    pubDate: formatLocalDateTime(),
    section,
    category: category || secMeta.defaultCategory,
    topic: category || secMeta.defaultCategory,
    tags,
    ...(cover ? { cover, banner: cover } : {}),
    author: String(author || 'Author').trim(),
    abbrlink,
    ...(math ? { math: true } : {}),
    ...(draft ? { draft: true } : {}),
  };

  try {
    fs.writeFileSync(filePath, serializeFrontmatter(frontmatter, '\n## 前言\n\n在这里开始写作...\n'), { encoding: 'utf8', flag: 'wx' });
  } catch (err) {
    if (err.code === 'EEXIST') throw new Error(`文章已存在：${path.basename(filePath)}`);
    throw err;
  }
  return getPostByFilename(workspaceDir, filename);
}

function sourceVersion(source) {
  return createHash('sha256').update(source).digest('hex');
}

export function getPostByFilename(workspaceDir, filename) {
  const { postsDir } = getWorkspacePaths(workspaceDir);
  const safeName = path.basename(filename);
  const filePath = path.join(postsDir, safeName);
  if (!fs.existsSync(filePath)) return null;
  const source = fs.readFileSync(filePath, 'utf8');
  const parsed = matter(source);
  const data = parsed.data || {};
  return {
    filename: safeName,
    sourceVersion: sourceVersion(source),
    filePath,
    frontmatter: {
      title: String(data.title || ''),
      description: String(data.description || ''),
      pubDate: data.pubDate ? formatLocalDateTime(new Date(data.pubDate)) : formatLocalDateTime(),
      updatedDate: data.updatedDate ? formatLocalDateTime(new Date(data.updatedDate)) : '',
      section: String(data.section || 'blog'),
      category: String(data.category || '随笔'),
      topic: String(data.topic || ''),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      cover: data.cover ? String(data.cover) : '',
      banner: data.banner ? String(data.banner) : '',
      author: String(data.author || ''),
      abbrlink: data.abbrlink ? String(data.abbrlink) : '',
      sticky: typeof data.sticky === 'number' ? data.sticky : 0,
      math: Boolean(data.math),
      draft: Boolean(data.draft),
    },
    content: parsed.content.replace(/^\r?\n/, ''),
    words: countWords(parsed.content),
  };
}

export function savePostByFilename(workspaceDir, filename, { frontmatter, content, mode = 'keep', touchUpdated = false, expectedVersion }) {
  const { postsDir } = getWorkspacePaths(workspaceDir);
  const safeName = path.basename(filename);
  const filePath = path.join(postsDir, safeName);
  if (!fs.existsSync(filePath)) throw new Error(`找不到文章：${safeName}`);

  const nowStr = formatLocalDateTime();
  // 保留博客自定义字段，编辑器管理的可选字段允许被清空。
  const source = fs.readFileSync(filePath, 'utf8');
  if (expectedVersion !== undefined && expectedVersion !== sourceVersion(source)) {
    throw new Error('POST_CHANGED');
  }
  const custom = { ...matter(source).data };
  for (const field of ['updatedDate', 'topic', 'cover', 'banner', 'sticky', 'math']) delete custom[field];
  const nextData = {
    ...custom,
    title: String(frontmatter.title || '').trim() || safeName.replace(/\.md$/, ''),
    description: String(frontmatter.description || '').trim(),
    pubDate: frontmatter.pubDate || nowStr,
    ...(touchUpdated ? { updatedDate: nowStr } : frontmatter.updatedDate ? { updatedDate: frontmatter.updatedDate } : {}),
    section: frontmatter.section || 'blog',
    category: String(frontmatter.category || '随笔').trim(),
    ...(frontmatter.topic ? { topic: String(frontmatter.topic).trim() } : {}),
    tags: Array.isArray(frontmatter.tags) ? frontmatter.tags.map((t) => String(t).trim()).filter(Boolean) : [],
    ...(frontmatter.cover ? { cover: String(frontmatter.cover).trim() } : {}),
    ...(frontmatter.banner ? { banner: String(frontmatter.banner).trim() } : {}),
    author: String(frontmatter.author || 'Author').trim(),
    abbrlink: frontmatter.abbrlink || generateAbbrlink(frontmatter.title || safeName),
    ...(Number(frontmatter.sticky) > 0 ? { sticky: Number(frontmatter.sticky) } : {}),
    ...(frontmatter.math ? { math: true } : {}),
  };

  if (mode === 'draft') nextData.draft = true;
  else if (mode === 'publish') delete nextData.draft;
  else if (frontmatter.draft) nextData.draft = true;

  fs.writeFileSync(filePath, serializeFrontmatter(nextData, '\n' + String(content || '').replace(/^\r?\n/, '')), 'utf8');
  return getPostByFilename(workspaceDir, safeName);
}

function updatePostMeta(workspaceDir, filename, updater) {
  const { postsDir } = getWorkspacePaths(workspaceDir);
  const filePath = path.join(postsDir, path.basename(filename));
  const parsed = matter(fs.readFileSync(filePath, 'utf8'));
  const nextData = updater({ ...(parsed.data || {}) });
  fs.writeFileSync(filePath, serializeFrontmatter(nextData, parsed.content), 'utf8');
  return nextData;
}

export function toggleDraft(workspaceDir, filename) {
  let nextDraft = false;
  updatePostMeta(workspaceDir, filename, (data) => {
    nextDraft = !data.draft;
    if (nextDraft) data.draft = true;
    else delete data.draft;
    return data;
  });
  return nextDraft;
}

export function toggleSticky(workspaceDir, filename) {
  let isSticky = false;
  updatePostMeta(workspaceDir, filename, (data) => {
    if (data.sticky) { delete data.sticky; isSticky = false; }
    else { data.sticky = 10; isSticky = true; }
    return data;
  });
  return isSticky;
}

export function refreshUpdatedDate(workspaceDir, filename) {
  const nowStr = formatLocalDateTime();
  updatePostMeta(workspaceDir, filename, (data) => { data.updatedDate = nowStr; return data; });
  return nowStr;
}

export function deletePost(workspaceDir, filename) {
  const { postsDir } = getWorkspacePaths(workspaceDir);
  const filePath = path.join(postsDir, path.basename(filename));
  if (!fs.existsSync(filePath)) return false;
  fs.unlinkSync(filePath);
  return true;
}

export function getPostStats(workspaceDir) {
  const posts = listPosts(workspaceDir);
  const bySection = { blog: 0, gaming: 0, learning: 0, dev: 0 };
  let totalWords = 0;
  let drafts = 0;
  for (const p of posts) {
    if (p.draft) drafts++;
    totalWords += p.words;
    if (p.section in bySection) bySection[p.section]++;
  }
  return { total: posts.length, published: posts.length - drafts, drafts, totalWords, bySection };
}
