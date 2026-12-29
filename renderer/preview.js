// 按 Marked 的 token 顺序记录源码区间。定位失败的内容只渲染，不猜测写入位置。
const inline = /^\$((?:\\[^\n]|[^\\$\n])+)\$/;
const display = /^\$\$((?:\\[\s\S]|(?!\$\$)[^\\])+)\$\$/;
export const mathOptions = { trust: false, maxSize: 30, maxExpand: 1000 };

function formula(src, block) {
  const large = src.startsWith('$$');
  if (block && !large) return;
  const match = (large ? display : inline).exec(src);
  if (!match || (block && !/^[ \t]*(?:\n|$)/.test(src.slice(match[0].length)))) return;
  return { type: block ? 'blockMath' : 'inlineMath', raw: match[0], formula: match[0], text: match[1], large };
}

function wrap(token, html) {
  if (token.mediaId == null) return html;
  const kind = token.formula ? (token.large ? 'display' : 'inline') : 'image';
  return `<span class="preview-media media-${kind}" data-media="${token.mediaId}" draggable="true">${html}</span>`;
}

function lineOfOffset(source, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) line++;
  }
  return line;
}

function sourceAttrs(src) {
  if (!src) return '';
  return ` data-source-line="${src.line}" data-source-start="${src.start}" data-source-end="${src.end}"`;
}

function injectSourceAttrs(html, src) {
  if (!src || !html) return html;
  return html.replace(/^(\s*<[a-z][\w-]*)([^>]*>)/i, (match, open, rest) => {
    if (/\bdata-source-line=/.test(rest)) return match;
    return `${open}${sourceAttrs(src)}${rest}`;
  });
}

function trimTrailingNewlinesLen(raw) {
  return raw.length - (raw.match(/\n+$/)?.[0].length || 0);
}

const SOURCE_TOKEN_TYPES = new Set(['heading', 'paragraph', 'list_item', 'blockquote', 'code', 'table']);

export function createPreview(marked, katex) {
  function renderMath(token) {
    const html = katex.renderToString(token.text.trim(), {
      ...mathOptions, displayMode: token.large, throwOnError: false,
    });
    return wrap(token, html);
  }
  const baseRenderer = new marked.Renderer();
  function wrapSourceRenderer(name) {
    return function (token) {
      const rendered = baseRenderer[name].call(this, token);
      return token._src ? injectSourceAttrs(rendered, token._src) : rendered;
    };
  }
  const parser = new marked.Marked({
    breaks: true,
    gfm: true,
    renderer: {
      heading: wrapSourceRenderer('heading'),
      paragraph: wrapSourceRenderer('paragraph'),
      listitem: wrapSourceRenderer('listitem'),
      blockquote: wrapSourceRenderer('blockquote'),
      code: wrapSourceRenderer('code'),
      table: wrapSourceRenderer('table'),
    },
    extensions: [
      {
        name: 'blockMath', level: 'block', start(src) {
          const pos = src.indexOf('\n$$');
          return pos < 0 ? undefined : pos + 1;
        },
        tokenizer: src => formula(src, true), renderer: renderMath,
      },
      {
        name: 'inlineMath', level: 'inline', start: src => src.indexOf('$'),
        tokenizer: src => formula(src, false), renderer: renderMath,
      },
      { name: 'html', renderer(token) {
        return token.mediaId == null ? false : wrap(token, token.raw.trimEnd());
      } },
      { name: 'image', renderer(token) {
        if (token.mediaId == null) return false;
        return wrap(token, this.parser.renderer.image(token));
      } },
    ],
  });

  return function render(source, interactive = true) {
    if (!interactive) return { html: parser.parse(source) };
    const blocks = [];
    const media = [];
    const tokens = parser.lexer(source);
    const output = new marked.Parser(parser.defaults);
    let cursor = 0;
    let html = '';
    function locate(token, start, block, parent = null) {
      if (SOURCE_TOKEN_TYPES.has(token.type)) {
        token._src = {
          line: lineOfOffset(source, start),
          start,
          end: start + trimTrailingNewlinesLen(token.raw),
        };
      }
      // 画廊和卡片中的图片跟随外层组件，独立 HTML 图片可单独移动。
      const htmlImage = token.type === 'html' && !token.inRawBlock && /^<img\b[^>]*>\s*$/i.test(token.raw);
      const raw = htmlImage ? token.raw.trimEnd() : token.formula || token.raw;
      if (token.formula || token.type === 'image' || htmlImage) {
        if (parent?.type === 'link' && parent.tokens.length !== 1) return;
        token.mediaId = media.length;
        media.push({ start, end: start + raw.length, block, text: token.text, large: token.large,
          math: Boolean(token.formula), linked: parent?.type === 'link' ? parent.range : null });
        return;
      }
      if (!token.tokens && !token.items) return;
      let offset = 0;
      token.range = { start, end: start + token.raw.length };
      for (const child of token.items || token.tokens) {
        const local = token.raw.indexOf(child.raw, offset);
        if (local < 0) break;
        locate(child, start + local, block, token);
        offset = local + child.raw.length;
      }
    }
    for (const token of tokens) {
      // Marked 省略引用定义。跨过定义时只接受行首，避免把 URL 当成同名正文。
      let start = source.indexOf(token.raw, cursor);
      while (start > cursor && source[start - 1] !== '\n') {
        start = source.indexOf(token.raw, start + 1);
      }
      if (start < 0 || token.type === 'space') {
        if (start >= 0) cursor = start + token.raw.length;
        html += output.parse([token]);
        continue;
      }
      cursor = start + token.raw.length;
      const block = {
        start,
        end: start + trimTrailingNewlinesLen(token.raw),
        line: lineOfOffset(source, start),
        type: token.type,
      };
      locate(token, start, block);
      const part = output.parse([token]);
      const withBlock = part.replace(/^(\s*<[a-z][\w-]*)\b/i, `$1 data-pv-block="${blocks.length}"`);
      html += injectSourceAttrs(withBlock, block);
      blocks.push(block);
    }
    return { html, blocks, media };
  };
}

// 将原样剪下的 Markdown 放到段落边界。只替换两个位置之间的内容，保留其他空白。
export function moveSource(source, range, target, after) {
  const { start, end } = range.linked || range;
  const pos = after ? target.end : target.start;
  if (pos >= start && pos <= end) return null;
  const item = source.slice(start, end);
  const before = source.slice(0, start);
  const tail = source.slice(end);
  const solo = /(?:^|\n)[ \t]*$/.test(before) && /^[ \t]*(?:\n|$)/.test(tail);
  const inline = range.math && !range.large && !solo && target.type === 'paragraph';
  if (solo && !source.slice(Math.min(pos, end), Math.max(start, pos)).trim()) return null;
  let left = start;
  let right = end;
  if (solo) {
    if (tail.startsWith('\n\n') && (!before || before.endsWith('\n\n'))) right += 2;
    else if (tail.startsWith('\n')) right++;
    else if (!tail && before.endsWith('\n\n')) left -= 2;
  } else {
    if (before.endsWith(' ') && tail.startsWith(' ')) {
      right++;
    }
    // 移出行内元素后清理紧贴闭合/起始强调标记的多余空白，避免破坏 CommonMark 加粗/斜体/删除线语法。
    const closingSpace = /^(?:\*\*|__|~~|\*|_)/.test(tail) && before.match(/[ \t]+$/);
    if (closingSpace) left -= closingSpace[0].length;
    const openingSpace = /(?:\*\*|__|~~|\*|_)$/.test(before) && tail.match(/^[ \t]+/);
    if (openingSpace) right += openingSpace[0].length;
  }
  const rest = source.slice(0, left) + source.slice(right);
  const at = pos > end ? pos - (right - left) : pos > left ? left : pos;
  const prefix = rest.slice(0, at);
  const suffix = rest.slice(at);
  const gap = inline ? ' ' : '\n\n';
  const lead = !prefix || prefix.endsWith('\n\n') ? '' : prefix.endsWith('\n') ? '\n' : gap;
  const trail = !suffix || suffix.startsWith('\n\n') ? '' : suffix.startsWith('\n') ? '\n' : gap;
  const next = prefix + lead + item + trail + suffix;
  if (next === source) return null;
  const from = Math.min(left, pos);
  const to = Math.max(right, pos);
  return { start: from, end: to, text: next.slice(from, next.length - (source.length - to)) };
}
