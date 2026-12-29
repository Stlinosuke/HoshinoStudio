import test from 'node:test';
import assert from 'node:assert/strict';
import * as marked from 'marked';
import katex from 'katex';
import { createPreview, moveSource } from '../renderer/preview.js';

const render = createPreview(marked, katex);
const move = (src, range, dest, after) => {
  const change = moveSource(src, range, dest, after);
  return change ? src.slice(0, change.start) + change.text + src.slice(change.end) : src;
};

test('重复图片、相同段落、标题和括号路径均按源码顺序定位', () => {
  const img = '![星 🌙](img/a(b).png "caption")';
  const src = `## 开头\n\n${img}\n\n相同\n\n${img}\n\n相同\n\n末尾`;
  const { blocks, media } = render(src);
  assert.equal(media.length, 2);
  assert.equal(media[1].start, src.lastIndexOf(img));
  assert.equal(move(src, media[1], blocks[4], true), `## 开头\n\n${img}\n\n相同\n\n相同\n\n${img}\n\n末尾`);
  assert.equal(move(src, media[0], blocks[1], false), src);
});

test('代码、转义和假图片不能成为编辑目标', () => {
  const src = '`$x$ ![a](1)`\n\n~~~md\n$$x$$\n![a](1)\n~~~\n\n\\$5\n\n$x$ + $x$\n\n$$\n\\frac{1}{2}\n$$';
  const { media, html } = render(src);
  assert.deepEqual(media.map(m => src.slice(m.start, m.end)), ['$x$', '$x$', '$$\n\\frac{1}{2}\n$$']);
  assert.equal(media[1].start, src.lastIndexOf('$x$'));
  assert.match(html, /katex-display/);
  assert.doesNotMatch(render(src, false).html, /draggable|data-media/);
});

test('行内公式移动后仍为行内语法，独立公式保留换行', () => {
  const src = '甲 $x$ 乙\n\n$$\ny^2\n$$\n\n结尾';
  const { blocks, media } = render(src);
  assert.equal(move(src, media[0], blocks[2], true), '甲 乙\n\n$$\ny^2\n$$\n\n结尾 $x$');
  assert.equal(move(src, media[1], blocks[0], false), '$$\ny^2\n$$\n\n甲 $x$ 乙\n\n结尾');
});

test('引用式图片移动时保留超链接和引用定义', () => {
  const src = '[![示例][p]](link)\n\n后文\n\n[p]: /img/a.png';
  const { media, blocks } = render(src);
  assert.equal(move(src, media[0], blocks[1], true), '后文\n\n[![示例][p]](link)\n\n[p]: /img/a.png');
});

test('连续图片和 HTML 图片保留相邻段落边界', () => {
  const src = '![a](1)\n![b](2)\n\n末尾';
  const { media, blocks } = render(src);
  assert.equal(move(src, media[1], blocks[1], true), '![a](1)\n\n末尾\n\n![b](2)');
  const html = '<img src="/a.png" alt="封面">';
  const gallery = '<div class="gallery-grid">\n' + html + '\n</div>';
  const result = render(html + '\n\n文字 ' + html + '\n\n' + gallery);
  assert.equal(result.media.length, 2);
  assert.ok(result.html.includes(gallery.slice(gallery.indexOf('class='))));
});

test('引用定义内的同名文本不能作为落点', () => {
  const src = '[pic]: foo\n\nfoo\n\n![a][pic]';
  const { blocks, media } = render(src);
  assert.equal(blocks[0].start, src.lastIndexOf('foo'));
  assert.equal(move(src, media[0], blocks[0], false), '[pic]: foo\n\n![a][pic]\n\nfoo');
});

test('移出行内公式时清理强调标记边界空白以保留加粗语法', () => {
  const src = '特别地，\n\n正在震惊的我一下就有了明确的目的，那就是**从原式中提出一个 $\\frac{1}{n}$**。';
  const { blocks, media } = render(src);
  const moved = move(src, media[0], blocks[1], false);
  assert.equal(moved, '特别地，\n\n$\\frac{1}{n}$ 正在震惊的我一下就有了明确的目的，那就是**从原式中提出一个**。');
  assert.match(render(moved).html, /<strong>从原式中提出一个<\/strong>/);

  const openSrc = '开头\n\n**$\\frac{1}{n}$ 从原式中提出一个**。';
  const openParsed = render(openSrc);
  const openMoved = move(openSrc, openParsed.media[0], openParsed.blocks[0], false);
  assert.equal(openMoved, '$\\frac{1}{n}$ 开头\n\n**从原式中提出一个**。');
  assert.match(render(openMoved).html, /<strong>从原式中提出一个<\/strong>/);
});

test('扩展块级元素携带准确源码行号且非交互模式零污染', () => {
  const src = [
    '# 主标题',            // line 1
    '',
    '第一段文字',           // line 3
    '',
    '- 列表项一',           // line 5
    '- 列表项二',           // line 6
    '',
    '> 引用内容',           // line 8
    '',
    '```md',               // line 10
    '## 假标题',
    '```',
    '',
    '| 列A | 列B |',       // line 14
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '第一段文字',           // line 18 (duplicate paragraph)
    '',
    '![图](/a.png)',       // line 20
    '',
    '$$',                  // line 22
    'E = mc^2',
    '$$',
  ].join('\n');

  const { html, blocks } = render(src);
  assert.equal(blocks[0].line, 1);
  assert.equal(blocks[1].line, 3);
  assert.equal(blocks[2].line, 5);
  assert.equal(blocks[3].line, 8);
  assert.equal(blocks[4].line, 10);
  assert.equal(blocks[5].line, 14);
  assert.equal(blocks[6].line, 18);
  assert.equal(blocks[7].line, 20);
  assert.equal(blocks[8].line, 22);

  assert.match(html, /<h1[^>]*data-source-line="1"/);
  assert.match(html, /<li[^>]*data-source-line="5"/);
  assert.match(html, /<li[^>]*data-source-line="6"/);
  assert.match(html, /<blockquote[^>]*data-source-line="8"/);
  assert.match(html, /<pre[^>]*data-source-line="10"/);
  assert.match(html, /<table[^>]*data-source-line="14"/);
  assert.match(html, /<p[^>]*data-source-line="18"[^>]*>第一段文字<\/p>/);
  assert.match(html, /<span[^>]*data-source-line="22"/);

  const staticHtml = render(src, false).html;
  assert.doesNotMatch(staticHtml, /data-source-line|data-pv-block|draggable/);
});
