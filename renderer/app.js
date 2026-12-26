(() => {
  const $ = (id) => document.getElementById(id);

  const state = {
    activeView: 'editor',
    posts: [],
    stats: null,
    images: [],
    imageDetails: [],
    friends: [],
    current: null,
    dirty: false,
    dashFilter: 'all',
    selectedDiffFile: '',
    lastAiReply: '',
  };

  // ---------- 16+ 博客专属样式模板 ----------
  const SNIPPETS = {
    h2: (sel) => `## ${sel || '二级标题'}\n`,
    bold: (sel) => `**${sel || '加粗文本'}**`,
    code: (sel) => `\`${sel || 'code'}\``,
    codeblock: (sel) => `\n\`\`\`js\n${sel || '// 在这里写代码'}\n\`\`\`\n`,
    'math-inline': (sel) => `$${sel || '\\frac{1}{n}'}$`,
    'math-block': (sel) => `\n$$\n${sel || '\\int_{0}^{1} f(x)\\,dx = \\lim_{n \\to \\infty} \\frac{1}{n} \\sum_{k=1}^{n} f\\left(\\frac{k}{n}\\right)'}\n$$\n`,
    'note-info': (sel) => `\n<div class="note-box">\n  <strong>💡 提示</strong>：${sel || '在这里输入提示内容...'}\n</div>\n`,
    'note-warning': (sel) => `\n<div class="note-box note-warning">\n  <strong>⚠️ 注意</strong>：${sel || '在这里输入踩坑或注意事项...'}\n</div>\n`,
    'note-success': (sel) => `\n<div class="note-box note-success">\n  <strong>✅ 结论</strong>：${sel || '在这里输入成功结论或要点...'}\n</div>\n`,
    'mark-yellow': (sel) => `<span class="mark-yellow">${sel || '重点高亮'}</span>`,
    heimu: (sel) => `<span class="heimu" title="你知道的太多了">${sel || '这是一条黑幕剧透/吐槽'}</span>`,
    quot: (sel) => `\n<div class="quot-box">${sel || '无需多言，星之驿站 yyds！'}</div>\n`,
    okr: () => `\n<div class="okr-card">\n  <div style="font-weight:700;margin-bottom:0.35rem;">🎯 阶段目标</div>\n  <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:0.3rem;">\n    <span><strong>KR1</strong>：完成核心里程碑</span>\n    <span style="color:#22c55e;font-weight:600;">60%</span>\n  </div>\n  <div class="okr-bar"><div class="okr-bar-fill" style="width:60%;"></div></div>\n  <ul style="margin:0.5rem 0 0;font-size:0.86rem;">\n    <li>✅ 已完成事项</li>\n    <li>⬜ 待完成事项</li>\n  </ul>\n</div>\n`,
    'link-card': () => `\n<a class="link-card" href="https://blog.stlinosuke.top" target="_blank" rel="noopener noreferrer">\n  <div>\n    <div style="font-weight:600;color:var(--text-p1);">链接标题</div>\n    <div style="font-size:0.75rem;color:var(--text-p3);margin-top:0.2rem;">https://blog.stlinosuke.top</div>\n  </div>\n  <span style="color:var(--theme);font-weight:700;">↗</span>\n</a>\n`,
    fold: (sel) => `\n<details class="fold-box">\n  <summary>点击展开隐藏内容</summary>\n  <p style="margin-top:0.65rem;">${sel || '这里是被折叠的详细内容...'}</p>\n</details>\n`,
    timeline: () => `\n<div class="timeline">\n  <div class="timeline-item">\n    <div class="timeline-date">2026-12-26</div>\n    <div>第一条时间轴记录内容...</div>\n  </div>\n  <div class="timeline-item">\n    <div class="timeline-date">2026-12-27</div>\n    <div>第二条时间轴记录内容...</div>\n  </div>\n</div>\n`,
    tabs: () => `\n<div class="tab-group">\n  <div class="tab-nav">\n    <button type="button" class="tab-btn is-active">选项一</button>\n    <button type="button" class="tab-btn">选项二</button>\n  </div>\n  <div class="tab-panel is-active">这里是选项一的内容。</div>\n  <div class="tab-panel">这里是选项二的内容。</div>\n</div>\n`,
    gallery: () => `\n<div class="gallery-grid">\n  <img src="/img/mzk.webp" alt="图1" />\n  <img src="/img/BG1.webp" alt="图2" />\n</div>\n`,
    badge: (sel) => `<span class="badge badge-green">${sel || '推荐'}</span>`,
    button: (sel) => `<a class="btn-link" href="https://blog.stlinosuke.top" target="_blank" rel="noopener noreferrer">${sel || '点击跳转'} ↗</a>`,
    kbd: (sel) => `<kbd>${sel || 'Ctrl'}</kbd>`,
    compare: () => `\n<div class="compare-grid">\n  <div class="compare-card">\n    <strong>👍 优点 / 方案 A</strong>\n    <p>写下方案 A 的特点...</p>\n  </div>\n  <div class="compare-card">\n    <strong>🤔 缺点 / 方案 B</strong>\n    <p>写下方案 B 的特点...</p>\n  </div>\n</div>\n`,
    'game-card': () => `\n<div class="game-card">\n  <img class="game-card-cover" src="/img/ProjectSekai.webp" alt="游戏封面" />\n  <div>\n    <div class="game-card-title">\n      <span>Project SEKAI</span>\n      <span class="badge badge-orange">音游</span>\n      <span class="badge badge-green">持续游玩中</span>\n    </div>\n    <div class="game-card-score">★★★★★ 9.5 / 10</div>\n    <p class="game-card-desc">写下一句话锐评或通关感想...</p>\n  </div>\n</div>\n`,
  };

  function setStatus(msg) { $('status-msg').textContent = msg; }
  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
  function countWords(text) {
    const cleaned = (text || '').replace(/```[\s\S]*?```/g, ' ').replace(/<[^>]+>/g, ' ');
    const cjk = (cleaned.match(/[\u4e00-\u9fa5]/g) || []).length;
    const words = (cleaned.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
    return cjk + words;
  }
  function markDirty(flag = true) {
    state.dirty = flag;
    $('dirty-dot').classList.toggle('hidden', !flag);
  }
  async function api(url, opts = {}) {
    const resp = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `请求失败 (${resp.status})`);
    return data;
  }

  // ---------- 视图切换 ----------
  function switchView(view) {
    state.activeView = view;
    document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.view === view));
    document.querySelectorAll('.view-pane').forEach((p) => p.classList.toggle('hidden', p.id !== `view-${view}`));
    const isEditor = view === 'editor';
    $('editor-top-controls').classList.toggle('hidden', !isEditor);
    $('editor-action-btns').classList.toggle('hidden', !isEditor);
    if (!isEditor) $('meta-panel').classList.add('hidden');

    if (view === 'editor' && cmEditor) setTimeout(() => cmEditor.refresh(), 20);
    if (view === 'posts') renderPostsDashboard();
    if (view === 'media') loadImages();
    if (view === 'friends') loadFriends();
    if (view === 'publish') loadPublishCenter();
  }

  // ---------- CodeMirror 5 专业高亮与折叠编辑器封装 ----------
  let cmEditor = null;
  let suppressChange = false;

  function initCodeMirror() {
    if (!window.CodeMirror || cmEditor) return;
    cmEditor = window.CodeMirror.fromTextArea($('editor'), {
      mode: 'gfm',
      lineNumbers: true,
      lineWrapping: true,
      styleActiveLine: true,
      foldGutter: true,
      gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
      tabSize: 2,
      indentUnit: 2,
      extraKeys: {
        'Ctrl-S': () => saveCurrent('keep'),
        'Cmd-S': () => saveCurrent('keep'),
        Up: () => (handleSlashKey('ArrowUp') ? undefined : window.CodeMirror.Pass),
        Down: () => (handleSlashKey('ArrowDown') ? undefined : window.CodeMirror.Pass),
        Enter: () => (handleSlashKey('Enter') ? undefined : window.CodeMirror.Pass),
        Esc: () => { closeSlashMenu(); return window.CodeMirror.Pass; },
      },
    });

    cmEditor.on('change', () => {
      if (suppressChange) return;
      markDirty(true);
      updatePreview();
      checkSlashTrigger();
    });

    cmEditor.on('scroll', () => {
      const info = cmEditor.getScrollInfo();
      const pv = $('preview-pane');
      const ratio = info.top / Math.max(1, info.height - info.clientHeight);
      pv.scrollTop = ratio * Math.max(0, pv.scrollHeight - pv.clientHeight);
    });

    cmEditor.on('cursorActivity', () => {
      if (!$('slash-menu').classList.contains('hidden')) checkSlashTrigger();
    });

    cmEditor.getWrapperElement().addEventListener('mouseup', () => {
      if (!window.hoshinoDesktop) setTimeout(() => showBubbleFromEditor(), 15);
    });
    cmEditor.getWrapperElement().addEventListener('contextmenu', (e) => {
      if (!window.hoshinoDesktop) return;
      e.preventDefault();
      const sel = cmEditor.getSelection();
      if (sel && sel.trim()) {
        const from = cmEditor.getCursor('from');
        const to = cmEditor.getCursor('to');
        activeSelection = {
          source: 'editor',
          text: sel,
          range: { start: cmEditor.indexFromPos(from), end: cmEditor.indexFromPos(to) },
        };
      } else {
        activeSelection = null;
      }
      window.hoshinoDesktop.showContextMenu({ hasSelection: Boolean(activeSelection), source: 'editor' });
    });
    cmEditor.getWrapperElement().addEventListener('keyup', () => {
      if (!cmEditor.getSelection()) hideSelectionBubble();
    });

    cmEditor.getWrapperElement().addEventListener('paste', async (e) => {
      for (const item of e.clipboardData?.items || []) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const f = item.getAsFile();
          if (f) await uploadImageFile(f, true);
          return;
        }
      }
    });
  }

  function getEditorValue() {
    return cmEditor ? cmEditor.getValue() : $('editor').value;
  }

  function setEditorValue(val) {
    if (cmEditor) {
      suppressChange = true;
      cmEditor.setValue(val);
      cmEditor.clearHistory();
      suppressChange = false;
      setTimeout(() => cmEditor.refresh(), 10);
    } else {
      $('editor').value = val;
    }
  }

  function getEditorSelection() {
    if (cmEditor) return cmEditor.getSelection();
    const el = $('editor');
    return el.value.slice(el.selectionStart, el.selectionEnd);
  }

  function insertAtCursor(text) {
    if (cmEditor) {
      cmEditor.replaceSelection(text, 'end');
      cmEditor.focus();
      markDirty(true);
      updatePreview();
      return;
    }
    const el = $('editor');
    const start = el.selectionStart;
    const end = el.selectionEnd;
    el.value = el.value.slice(0, start) + text + el.value.slice(end);
    el.focus();
    const pos = start + text.length;
    el.setSelectionRange(pos, pos);
    markDirty(true);
    updatePreview();
  }

  function replaceSourceRange(startIdx, endIdx, newText) {
    const src = getEditorValue();
    const next = src.slice(0, startIdx) + newText + src.slice(endIdx);
    if (cmEditor) {
      const from = cmEditor.posFromIndex(startIdx);
      const to = cmEditor.posFromIndex(endIdx);
      cmEditor.replaceRange(newText, from, to);
      cmEditor.focus();
    } else {
      $('editor').value = next;
    }
    markDirty(true);
    updatePreview();
  }

  // ---------- 可视化卡片构建器 & 点击预览区卡片直接编辑 ----------
  const CARD_BUILDERS = {
    note: {
      title: '彩色提示框',
      tag: 'div',
      cls: 'note-box',
      fields: [
        { name: 'variant', label: '颜色风格', type: 'select', options: [
          { v: '', l: '🔵 信息蓝 (默认)' },
          { v: 'note-warning', l: '🟠 警告橙' },
          { v: 'note-success', l: '🟢 成功绿' },
          { v: 'note-danger', l: '🔴 危险红' },
          { v: 'note-tip', l: '🟣 灵感紫' },
        ] },
        { name: 'heading', label: '前缀标题', type: 'text', placeholder: '例如：💡 提示 / ⚠️ 踩坑记录' },
        { name: 'body', label: '正文内容', type: 'textarea', placeholder: '输入提示框内容...' },
      ],
      extract(el) {
        const cls = el.className || '';
        const variant = ['note-warning', 'note-orange', 'note-success', 'note-green', 'note-danger', 'note-red', 'note-tip', 'note-purple'].find((c) => cls.includes(c)) || '';
        const strong = el.querySelector('strong');
        const heading = strong ? strong.textContent.trim() : '💡 提示';
        const clone = el.cloneNode(true);
        clone.querySelector('strong')?.remove();
        const body = clone.textContent.replace(/^[\s：:]+/, '').trim();
        return { variant, heading, body };
      },
      render(v) {
        const cls = v.variant ? `note-box ${v.variant}` : 'note-box';
        return `<div class="${cls}">\n  <strong>${escapeHtml(v.heading || '💡 提示')}</strong>：${escapeHtml(v.body || '')}\n</div>`;
      },
    },
    quot: {
      title: 'Stellar 名言大引号',
      tag: 'div',
      cls: 'quot-box',
      fields: [{ name: 'text', label: '名言内容', type: 'textarea', placeholder: '无需多言，星之驿站 yyds！' }],
      extract: (el) => ({ text: el.textContent.trim() }),
      render: (v) => `<div class="quot-box">${escapeHtml(v.text || '')}</div>`,
    },
    'link-card': {
      title: '精美外链卡片',
      tag: 'a',
      cls: 'link-card',
      fields: [
        { name: 'title', label: '链接标题', type: 'text', placeholder: '例如：Astro 官方文档' },
        { name: 'url', label: '跳转地址 (URL)', type: 'text', placeholder: 'https://...' },
        { name: 'subtitle', label: '副标题 / 域名显示（可选）', type: 'text', placeholder: '留空自动显示网址' },
      ],
      extract(el) {
        const divs = el.querySelectorAll('div > div');
        return {
          title: divs[0]?.textContent.trim() || el.textContent.trim(),
          url: el.getAttribute('href') || '',
          subtitle: divs[1]?.textContent.trim() || '',
        };
      },
      render(v) {
        const url = v.url || 'https://blog.stlinosuke.top';
        const sub = v.subtitle || url.replace(/^https?:\/\//, '');
        return `<a class="link-card" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">\n  <div>\n    <div style="font-weight:600;color:var(--text-p1);">${escapeHtml(v.title || '链接标题')}</div>\n    <div style="font-size:0.75rem;color:var(--text-p3);margin-top:0.2rem;">${escapeHtml(sub)}</div>\n  </div>\n  <span style="color:var(--theme);font-weight:700;">↗</span>\n</a>`;
      },
    },
    fold: {
      title: '折叠面板',
      tag: 'details',
      cls: 'fold-box',
      fields: [
        { name: 'summary', label: '折叠栏标题', type: 'text', placeholder: '点击展开隐藏内容' },
        { name: 'body', label: '展开后显示的内容', type: 'textarea', placeholder: '详细内容...' },
      ],
      extract(el) {
        const summary = el.querySelector('summary')?.textContent.trim() || '点击展开';
        const clone = el.cloneNode(true);
        clone.querySelector('summary')?.remove();
        return { summary, body: clone.textContent.trim() };
      },
      render: (v) => `<details class="fold-box">\n  <summary>${escapeHtml(v.summary || '点击展开')}</summary>\n  <p style="margin-top:0.65rem;">${escapeHtml(v.body || '')}</p>\n</details>`,
    },
    'game-card': {
      title: '游戏记录卡片',
      tag: 'div',
      cls: 'game-card',
      fields: [
        { name: 'name', label: '游戏名称', type: 'text', placeholder: '例如：Project SEKAI' },
        { name: 'cover', label: '封面图路径', type: 'text', placeholder: '/img/ProjectSekai.webp' },
        { name: 'genre', label: '类型标签', type: 'text', placeholder: '例如：音游 / RPG' },
        { name: 'status', label: '游玩状态', type: 'text', placeholder: '例如：已通关 / 持续游玩中' },
        { name: 'score', label: '评分展示', type: 'text', placeholder: '★★★★★ 9.5 / 10' },
        { name: 'desc', label: '一句话锐评', type: 'textarea', placeholder: '写下你的游玩感想...' },
      ],
      extract(el) {
        const badges = el.querySelectorAll('.badge');
        return {
          name: el.querySelector('.game-card-title > span')?.textContent.trim() || '',
          cover: el.querySelector('.game-card-cover')?.getAttribute('src') || '/img/ProjectSekai.webp',
          genre: badges[0]?.textContent.trim() || '游戏',
          status: badges[1]?.textContent.trim() || '游玩中',
          score: el.querySelector('.game-card-score')?.textContent.trim() || '★★★★★ 9.0 / 10',
          desc: el.querySelector('.game-card-desc')?.textContent.trim() || '',
        };
      },
      render(v) {
        return `<div class="game-card">\n  <img class="game-card-cover" src="${escapeHtml(v.cover || '/img/ProjectSekai.webp')}" alt="${escapeHtml(v.name || '游戏封面')}" />\n  <div>\n    <div class="game-card-title">\n      <span>${escapeHtml(v.name || '未命名游戏')}</span>\n      <span class="badge badge-orange">${escapeHtml(v.genre || '游戏')}</span>\n      <span class="badge badge-green">${escapeHtml(v.status || '游玩中')}</span>\n    </div>\n    <div class="game-card-score">${escapeHtml(v.score || '★★★★★ 9.0 / 10')}</div>\n    <p class="game-card-desc">${escapeHtml(v.desc || '')}</p>\n  </div>\n</div>`;
      },
    },
    okr: {
      title: 'OKR 进度卡片',
      tag: 'div',
      cls: 'okr-card',
      fields: [
        { name: 'goal', label: '总目标标题', type: 'text', placeholder: '🎯 阶段目标' },
        { name: 'kr', label: '关键结果 (KR)', type: 'text', placeholder: '完成核心里程碑' },
        { name: 'percent', label: '完成进度 (0-100)', type: 'text', placeholder: '60' },
        { name: 'items', label: '清单事项（每行一条）', type: 'textarea', placeholder: '✅ 已完成事项\n⬜ 待完成事项' },
      ],
      extract(el) {
        const goal = el.querySelector('div')?.textContent.trim() || '🎯 阶段目标';
        const krSpan = el.querySelector('strong')?.parentElement?.textContent.replace(/^KR\d*[：:]?\s*/i, '').trim() || '阶段任务';
        const fill = el.querySelector('.okr-bar-fill');
        const percent = (fill?.style.width || '60%').replace('%', '');
        const items = [...el.querySelectorAll('li')].map((li) => li.textContent.trim()).join('\n');
        return { goal, kr: krSpan, percent, items };
      },
      render(v) {
        const pct = Math.min(100, Math.max(0, Number(v.percent) || 0));
        const lis = String(v.items || '✅ 已完成事项\n⬜ 待完成事项')
          .split(/\r?\n/)
          .filter(Boolean)
          .map((l) => `    <li>${escapeHtml(l)}</li>`)
          .join('\n');
        return `<div class="okr-card">\n  <div style="font-weight:700;margin-bottom:0.35rem;">${escapeHtml(v.goal || '🎯 阶段目标')}</div>\n  <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:0.3rem;">\n    <span><strong>KR1</strong>：${escapeHtml(v.kr || '关键结果')}</span>\n    <span style="color:#22c55e;font-weight:600;">${pct}%</span>\n  </div>\n  <div class="okr-bar"><div class="okr-bar-fill" style="width:${pct}%;"></div></div>\n  <ul style="margin:0.5rem 0 0;font-size:0.86rem;">\n${lis}\n  </ul>\n</div>`;
      },
    },
    compare: {
      title: '双栏对比卡片',
      tag: 'div',
      cls: 'compare-grid',
      fields: [
        { name: 'leftTitle', label: '左栏标题', type: 'text', placeholder: '👍 优点 / 方案 A' },
        { name: 'leftBody', label: '左栏内容', type: 'textarea', placeholder: '输入左栏内容...' },
        { name: 'rightTitle', label: '右栏标题', type: 'text', placeholder: '🤔 缺点 / 方案 B' },
        { name: 'rightBody', label: '右栏内容', type: 'textarea', placeholder: '输入右栏内容...' },
      ],
      extract(el) {
        const cards = el.querySelectorAll('.compare-card');
        return {
          leftTitle: cards[0]?.querySelector('strong')?.textContent.trim() || '👍 方案 A',
          leftBody: cards[0]?.querySelector('p')?.textContent.trim() || '',
          rightTitle: cards[1]?.querySelector('strong')?.textContent.trim() || '🤔 方案 B',
          rightBody: cards[1]?.querySelector('p')?.textContent.trim() || '',
        };
      },
      render(v) {
        return `<div class="compare-grid">\n  <div class="compare-card">\n    <strong>${escapeHtml(v.leftTitle || '👍 方案 A')}</strong>\n    <p>${escapeHtml(v.leftBody || '')}</p>\n  </div>\n  <div class="compare-card">\n    <strong>${escapeHtml(v.rightTitle || '🤔 方案 B')}</strong>\n    <p>${escapeHtml(v.rightBody || '')}</p>\n  </div>\n</div>`;
      },
    },
  };

  // 按嵌套标签深度精准定位源代码中第 N 个同类 HTML 块
  function findNthHtmlBlock(src, tagName, className, targetIdx) {
    const openRe = new RegExp(`<${tagName}\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>`, 'gi');
    const tagRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, 'gi');
    let match;
    let count = 0;
    while ((match = openRe.exec(src)) !== null) {
      const start = match.index;
      tagRe.lastIndex = start;
      let depth = 0;
      let t;
      let end = -1;
      while ((t = tagRe.exec(src)) !== null) {
        if (t[1] === '/') depth--;
        else depth++;
        if (depth === 0) {
          end = tagRe.lastIndex;
          break;
        }
      }
      if (end !== -1) {
        if (count === targetIdx) return { start, end };
        count++;
        openRe.lastIndex = end;
      }
    }
    return null;
  }

  let activeCardEdit = null; // { type, range: { start, end } | null }

  function openCardBuilder(type, initialValues = {}, range = null) {
    const cfg = CARD_BUILDERS[type];
    if (!cfg) return;
    activeCardEdit = { type, range };
    $('card-modal-title').textContent = range ? `✏️ 编辑「${cfg.title}」` : `＋ 插入「${cfg.title}」`;
    $('card-modal-submit').textContent = range ? '保存修改' : '插入到正文';
    $('card-builder-fields').innerHTML = cfg.fields
      .map((f) => {
        const val = initialValues[f.name] ?? '';
        if (f.type === 'select') {
          const opts = f.options
            .map((o) => `<option value="${escapeHtml(o.v)}" ${o.v === val ? 'selected' : ''}>${escapeHtml(o.l)}</option>`)
            .join('');
          return `<label><span>${escapeHtml(f.label)}</span><select name="${f.name}">${opts}</select></label>`;
        }
        if (f.type === 'textarea') {
          return `<label><span>${escapeHtml(f.label)}</span><textarea name="${f.name}" placeholder="${escapeHtml(f.placeholder || '')}">${escapeHtml(val)}</textarea></label>`;
        }
        return `<label><span>${escapeHtml(f.label)}</span><input type="text" name="${f.name}" value="${escapeHtml(val)}" placeholder="${escapeHtml(f.placeholder || '')}" /></label>`;
      })
      .join('');
    $('card-modal').classList.remove('hidden');
    $('card-builder-fields').querySelector('input, textarea, select')?.focus();
  }

  // ---------- Notion 风格 / 斜杠快捷菜单 ----------
  const SLASH_ITEMS = [
    { key: 'note', label: '彩色提示框', desc: '蓝/橙/绿提示块', kind: 'builder' },
    { key: 'game-card', label: '游戏记录卡片', desc: '封面+评分+短评', kind: 'builder' },
    { key: 'link-card', label: '精美外链卡片', desc: '标题与网址跳转', kind: 'builder' },
    { key: 'okr', label: 'OKR 进度卡', desc: '目标与进度条', kind: 'builder' },
    { key: 'quot', label: '名言大引号', desc: '居中引言块', kind: 'builder' },
    { key: 'fold', label: '折叠面板', desc: '点击展开详情', kind: 'builder' },
    { key: 'compare', label: '双栏对比卡', desc: '左右对比', kind: 'builder' },
    { key: 'heimu', label: '黑幕刮刮乐', desc: '悬停显露吐槽', kind: 'snippet' },
    { key: 'mark-yellow', label: '荧光高亮', desc: '黄底行内标记', kind: 'snippet' },
    { key: 'timeline', label: '时间轴', desc: '按日期记录', kind: 'snippet' },
    { key: 'tabs', label: '标签页切换', desc: '多选项卡', kind: 'snippet' },
    { key: 'gallery', label: '多图画廊', desc: '双列图片墙', kind: 'snippet' },
    { key: 'math-block', label: 'KaTeX 公式块', desc: '$$ ... $$', kind: 'snippet' },
  ];
  let slashActiveIdx = 0;
  let slashRange = null;

  function closeSlashMenu() {
    $('slash-menu').classList.add('hidden');
    slashRange = null;
  }

  function renderSlashMenu() {
    $('slash-menu').innerHTML = SLASH_ITEMS.map(
      (item, i) =>
        `<button type="button" class="slash-item ${i === slashActiveIdx ? 'is-active' : ''}" data-slash-idx="${i}">${escapeHtml(item.label)}<span>${escapeHtml(item.desc)}</span></button>`
    ).join('');
    $('slash-menu').querySelectorAll('[data-slash-idx]').forEach((b) => {
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        executeSlashItem(Number(b.dataset.slashIdx));
      });
    });
  }

  function executeSlashItem(idx) {
    const item = SLASH_ITEMS[idx];
    if (!item || !cmEditor) return;
    if (slashRange) cmEditor.replaceRange('', slashRange.from, slashRange.to);
    closeSlashMenu();
    if (item.kind === 'builder') openCardBuilder(item.key);
    else if (SNIPPETS[item.key]) insertAtCursor(SNIPPETS[item.key](''));
  }

  function checkSlashTrigger() {
    if (!cmEditor) return;
    const cur = cmEditor.getCursor();
    const line = cmEditor.getLine(cur.line) || '';
    const before = line.slice(0, cur.ch);
    if (/(^|\s)\/$/.test(before)) {
      slashRange = { from: { line: cur.line, ch: cur.ch - 1 }, to: cur };
      slashActiveIdx = 0;
      renderSlashMenu();
      const coords = cmEditor.cursorCoords(true, 'window');
      const menu = $('slash-menu');
      menu.style.left = `${Math.min(window.innerWidth - 265, Math.max(12, coords.left))}px`;
      menu.style.top = `${Math.min(window.innerHeight - 300, coords.bottom + 4)}px`;
      menu.classList.remove('hidden');
    } else {
      closeSlashMenu();
    }
  }

  function handleSlashKey(key) {
    if ($('slash-menu').classList.contains('hidden')) return false;
    if (key === 'ArrowDown') {
      slashActiveIdx = (slashActiveIdx + 1) % SLASH_ITEMS.length;
      renderSlashMenu();
      return true;
    }
    if (key === 'ArrowUp') {
      slashActiveIdx = (slashActiveIdx - 1 + SLASH_ITEMS.length) % SLASH_ITEMS.length;
      renderSlashMenu();
      return true;
    }
    if (key === 'Enter') {
      executeSlashItem(slashActiveIdx);
      return true;
    }
    return false;
  }

  // ---------- 1:1 实时预览 ----------
  function renderMathInMarkdown(src) {
    if (!window.katex) return src;
    const blocks = [];
    let text = src.replace(/```[\s\S]*?```|`[^`\n]+`/g, (m) => {
      const idx = blocks.push(m) - 1;
      return `@@CODE_BLOCK_${idx}@@`;
    });
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
      try { return `<div class="katex-display">${window.katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false })}</div>`; }
      catch { return _; }
    });
    text = text.replace(/(?<!\\)\$([^\n$]+?)\$/g, (_, expr) => {
      try { return window.katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false }); }
      catch { return _; }
    });
    return text.replace(/@@CODE_BLOCK_(\d+)@@/g, (_, idx) => blocks[Number(idx)]);
  }

  function updatePreview() {
    const md = getEditorValue();
    const title = $('title-input').value || '未命名文章';
    const desc = $('meta-description').value || '';
    const cover = $('meta-cover').value || '';

    const bannerEl = $('preview-banner');
    if (cover) {
      bannerEl.classList.remove('hidden');
      bannerEl.style.backgroundImage = `url('${cover}')`;
      bannerEl.innerHTML = `<h1>${escapeHtml(title)}</h1>${desc ? `<p>${escapeHtml(desc)}</p>` : ''}`;
    } else {
      bannerEl.classList.add('hidden');
    }

    const withMath = renderMathInMarkdown(md);
    const previewEl = $('preview-content');
    previewEl.innerHTML = window.marked ? window.marked.parse(withMath, { breaks: true, gfm: true }) : withMath;

    previewEl.querySelectorAll('.tab-group').forEach((group) => {
      const btns = group.querySelectorAll('.tab-btn');
      const panels = group.querySelectorAll('.tab-panel');
      btns.forEach((btn, i) => {
        btn.addEventListener('click', () => {
          btns.forEach((b, j) => b.classList.toggle('is-active', j === i));
          panels.forEach((p, j) => p.classList.toggle('is-active', j === i));
        });
      });
    });

    // 为预览区中支持可视化编辑的专属卡片绑定「点击直接编辑」
    Object.entries(CARD_BUILDERS).forEach(([type, cfg]) => {
      const nodes = previewEl.querySelectorAll(`.${cfg.cls}`);
      nodes.forEach((node, idx) => {
        node.classList.add('preview-editable');
        node.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const range = findNthHtmlBlock(getEditorValue(), cfg.tag, cfg.cls, idx);
          if (!range) {
            setStatus('⚠️ 未能在源码中精准定位该卡片，请在左侧直接编辑');
            return;
          }
          openCardBuilder(type, cfg.extract(node), range);
        });
      });
    });

    $('status-words').textContent = `${countWords(md)} 字`;
  }

  // ---------- 文章加载、写作台与总览 ----------
  async function loadPosts(openFirst = false) {
    const data = await api('/api/posts');
    state.posts = data.posts || [];
    state.stats = data.stats || null;
    renderEditorPostList();
    if (state.activeView === 'posts') renderPostsDashboard();
    if (openFirst && !state.current && state.posts.length > 0) {
      await openPost(state.posts[0].filename);
    }
  }

  function renderEditorPostList() {
    const q = $('search-posts').value.trim().toLowerCase();
    const filtered = state.posts.filter((p) => !q || p.title.toLowerCase().includes(q) || p.section.toLowerCase().includes(q));
    $('post-list').innerHTML = filtered
      .map((post) => {
        const active = state.current?.filename === post.filename ? 'is-active' : '';
        const pill = post.draft ? `<span class="pill pill-draft">草稿</span>` : `<span class="pill pill-pub">已发布</span>`;
        return `
          <div class="post-item ${active}" data-filename="${escapeHtml(post.filename)}">
            <div class="post-item-title">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${post.sticky ? '📌 ' : ''}${escapeHtml(post.title)}</span>
            </div>
            <div class="post-item-meta">${pill}<span>${escapeHtml(post.section)}</span><span>·</span><span>${post.words}字</span></div>
          </div>`;
      })
      .join('');

    $('post-list').querySelectorAll('.post-item').forEach((n) => {
      n.addEventListener('click', () => openPost(n.dataset.filename));
    });
  }

  function renderPostsDashboard() {
    if (state.stats) {
      $('posts-summary').textContent = `共 ${state.stats.total} 篇（已发布 ${state.stats.published} · 草稿 ${state.stats.drafts}）· 全站约 ${state.stats.totalWords.toLocaleString()} 字`;
    }
    const f = state.dashFilter;
    const list = state.posts.filter((p) => {
      if (f === 'all') return true;
      if (f === 'published') return !p.draft;
      if (f === 'draft') return p.draft;
      return p.section === f;
    });

    $('dash-posts-grid').innerHTML = list.length
      ? list
          .map((p) => {
            const pill = p.draft ? `<span class="pill pill-draft">草稿</span>` : `<span class="pill pill-pub">已发布</span>`;
            const pub = p.pubDate ? new Date(p.pubDate).toISOString().slice(0, 10) : '--';
            return `
              <div class="dash-post-row">
                <div class="dash-post-info">
                  <div class="dash-post-title">
                    <span>${p.sticky ? '📌 ' : ''}${escapeHtml(p.title)}</span>
                    ${pill}
                    <span class="badge">${escapeHtml(p.section)}</span>
                  </div>
                  <div class="dash-post-sub">${escapeHtml(p.filename)} · 发布 ${pub} · ${p.words} 字</div>
                </div>
                <div class="dash-post-actions">
                  <button class="btn btn-primary" data-dash-edit="${escapeHtml(p.filename)}">✍️ 编辑</button>
                  <button class="btn btn-soft" data-dash-typora="${escapeHtml(p.filename)}">📝 Typora</button>
                  <button class="btn btn-soft" data-dash-touch="${escapeHtml(p.filename)}">🕒 刷新日期</button>
                  <button class="btn btn-soft" data-dash-draft="${escapeHtml(p.filename)}">${p.draft ? '🌍 发布' : '📄 转草稿'}</button>
                  <button class="btn btn-soft" data-dash-sticky="${escapeHtml(p.filename)}">${p.sticky ? '取消置顶' : '📌 置顶'}</button>
                  <button class="btn btn-danger" data-dash-del="${escapeHtml(p.filename)}">删除</button>
                </div>
              </div>`;
          })
          .join('')
      : `<div class="card muted" style="text-align:center;padding:30px;">当前筛选下暂无文章</div>`;

    $('dash-posts-grid').querySelectorAll('[data-dash-edit]').forEach((b) =>
      b.addEventListener('click', async () => { await openPost(b.dataset.dashEdit); switchView('editor'); })
    );
    $('dash-posts-grid').querySelectorAll('[data-dash-typora]').forEach((b) =>
      b.addEventListener('click', async () => {
        const res = await api(`/api/posts/${encodeURIComponent(b.dataset.dashTypora)}/open-typora`, { method: 'POST' });
        setStatus(`已使用 ${res.openedWith} 打开`);
      })
    );
    $('dash-posts-grid').querySelectorAll('[data-dash-touch]').forEach((b) =>
      b.addEventListener('click', async () => {
        const res = await api(`/api/posts/${encodeURIComponent(b.dataset.dashTouch)}/touch`, { method: 'POST' });
        setStatus(`已刷新更新日期：${res.updatedDate}`);
        await loadPosts(false);
      })
    );
    $('dash-posts-grid').querySelectorAll('[data-dash-draft]').forEach((b) =>
      b.addEventListener('click', async () => {
        await api(`/api/posts/${encodeURIComponent(b.dataset.dashDraft)}/toggle-draft`, { method: 'POST' });
        await loadPosts(false);
        await refreshGitBadge();
      })
    );
    $('dash-posts-grid').querySelectorAll('[data-dash-sticky]').forEach((b) =>
      b.addEventListener('click', async () => {
        await api(`/api/posts/${encodeURIComponent(b.dataset.dashSticky)}/toggle-sticky`, { method: 'POST' });
        await loadPosts(false);
      })
    );
    $('dash-posts-grid').querySelectorAll('[data-dash-del]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm(`确定删除文章 ${b.dataset.dashDel} 吗？`)) return;
        await api(`/api/posts/${encodeURIComponent(b.dataset.dashDel)}`, { method: 'DELETE' });
        if (state.current?.filename === b.dataset.dashDel) state.current = null;
        await loadPosts(true);
        await refreshGitBadge();
      })
    );
  }

  async function openPost(filename) {
    if (state.dirty && !confirm('当前文章有未保存改动，确定切换吗？')) return;
    const { post } = await api(`/api/posts/${encodeURIComponent(filename)}`);
    state.current = post;
    const fm = post.frontmatter;
    $('title-input').value = fm.title || '';
    $('meta-section').value = fm.section || 'blog';
    $('meta-category').value = fm.category || '';
    $('meta-tags').value = (fm.tags || []).join(', ');
    $('meta-cover').value = fm.cover || '';
    $('meta-description').value = fm.description || '';
    $('meta-math').checked = Boolean(fm.math);
    $('meta-sticky').checked = Number(fm.sticky) > 0;
    $('meta-file-info').textContent = `文件：${post.filename} · /posts/${fm.abbrlink || ''}/`;
    setEditorValue(post.content || '');
    $('status-state').textContent = fm.draft ? '草稿 (draft: true)' : '已发布到本地仓库';
    markDirty(false);
    renderEditorPostList();
    updatePreview();
    setStatus(`已打开 ${post.filename}`);
  }

  async function saveCurrent(mode) {
    if (!state.current) return alert('请先新建或选择一篇文章');
    const fm = state.current.frontmatter || {};
    const tags = $('meta-tags').value.split(/[,，]+/).map((t) => t.trim()).filter(Boolean);
    const payload = {
      frontmatter: {
        ...fm,
        title: $('title-input').value.trim(),
        section: $('meta-section').value,
        category: $('meta-category').value.trim() || '随笔',
        topic: $('meta-category').value.trim() || '随笔',
        tags,
        cover: $('meta-cover').value,
        banner: $('meta-cover').value,
        description: $('meta-description').value.trim(),
        math: $('meta-math').checked,
        sticky: $('meta-sticky').checked ? 10 : 0,
      },
      content: getEditorValue(),
      mode,
      touchUpdated: $('meta-touch-updated').checked,
    };
    const { post } = await api(`/api/posts/${encodeURIComponent(state.current.filename)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    state.current = post;
    markDirty(false);
    $('status-state').textContent = post.frontmatter.draft ? '草稿 (draft: true)' : '已发布到本地仓库';
    setStatus(`✅ 已${mode === 'draft' ? '保存草稿' : '发布到本地仓库'} (${new Date().toTimeString().slice(0, 8)})`);
    await loadPosts(false);
    await refreshGitBadge();
  }

  async function createNewPost() {
    const title = prompt('请输入新文章标题：');
    if (!title || !title.trim()) return;
    const { post } = await api('/api/posts', {
      method: 'POST',
      body: JSON.stringify({ title: title.trim(), section: 'blog', draft: true }),
    });
    state.dirty = false;
    await loadPosts(false);
    await openPost(post.filename);
    switchView('editor');
    await refreshGitBadge();
  }

  // ---------- 图库中心 & 封面缩略图选择 ----------
  async function loadImages() {
    const data = await api('/api/images');
    state.images = data.images || [];
    state.imageDetails = data.details || [];

    const sel = $('meta-cover');
    const prev = sel.value;
    sel.innerHTML = `<option value="">（无封面图）</option>` + state.images.map((img) => `<option value="${img}">${img}</option>`).join('');
    if (prev) sel.value = prev;

    const totalKB = state.imageDetails.reduce((s, i) => s + i.sizeKB, 0);
    const unusedCount = state.imageDetails.filter((i) => i.usedBy.length === 0).length;
    $('media-summary').textContent = `共 ${state.imageDetails.length} 张图片，总计 ${totalKB} KB${unusedCount ? `（其中 ${unusedCount} 张未引用）` : ''}`;

    $('media-grid').innerHTML = state.imageDetails
      .map((img) => {
        const usageHtml = img.usedBy.length
          ? `<span class="pill pill-pub">已引用 (${img.usedBy.length})</span> ${escapeHtml(img.usedBy.join(', '))}`
          : `<span class="pill pill-unused">未引用</span> 可安全清理`;
        return `
          <div class="media-card">
            <img class="media-thumb" src="${escapeHtml(img.webPath)}" alt="${escapeHtml(img.filename)}" loading="lazy" />
            <div class="media-body">
              <div class="media-name" title="${escapeHtml(img.filename)}">${escapeHtml(img.filename)} · ${img.sizeKB} KB</div>
              <div class="media-usage">${usageHtml}</div>
              <div class="media-actions">
                <button class="btn btn-soft" style="flex:1;" data-copy-md="${escapeHtml(img.markdown)}">📋 复制链接</button>
                <button class="btn btn-danger" data-del-img="${escapeHtml(img.filename)}">删除</button>
              </div>
            </div>
          </div>`;
      })
      .join('');

    $('media-grid').querySelectorAll('[data-copy-md]').forEach((b) =>
      b.addEventListener('click', async () => {
        await navigator.clipboard.writeText(b.dataset.copyMd);
        setStatus(`已复制：${b.dataset.copyMd}`);
      })
    );
    $('media-grid').querySelectorAll('[data-del-img]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm(`确定删除图片 ${b.dataset.delImg} 吗？`)) return;
        await api(`/api/images/${encodeURIComponent(b.dataset.delImg)}`, { method: 'DELETE' });
        await loadImages();
        await refreshGitBadge();
      })
    );
  }

  async function uploadImageFile(file, insertIntoEditor = true) {
    setStatus(`正在压缩 ${file.name} 为 WebP...`);
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const res = await api('/api/images/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename: file.name || 'paste.png', preset: 'cover' }),
    });
    if (insertIntoEditor) insertAtCursor(`\n${res.markdown}\n`);
    await loadImages();
    await refreshGitBadge();
    setStatus(`🖼️ 压缩入库成功：${res.beforeKB}KB → ${res.afterKB}KB`);
  }

  function openCoverPicker() {
    $('cover-picker-grid').innerHTML =
      `<div class="cover-pick-item" data-pick=""><div style="padding:34px 8px;">（无封面图）</div></div>` +
      state.imageDetails
        .map((img) => `<div class="cover-pick-item" data-pick="${escapeHtml(img.webPath)}"><img src="${escapeHtml(img.webPath)}" /><div>${escapeHtml(img.filename)}</div></div>`)
        .join('');
    $('cover-picker-grid').querySelectorAll('[data-pick]').forEach((el) => {
      el.addEventListener('click', () => {
        $('meta-cover').value = el.dataset.pick;
        markDirty(true);
        updatePreview();
        $('cover-modal').classList.add('hidden');
      });
    });
    $('cover-modal').classList.remove('hidden');
  }

  // ---------- 友链管理 ----------
  async function loadFriends() {
    const data = await api('/api/friends');
    state.friends = data.friends || [];
    $('friends-grid').innerHTML = state.friends
      .map((f, idx) => `
        <div class="friend-card">
          <img class="friend-avatar" src="${escapeHtml(f.avatar || '/assets/icon.svg')}" alt="${escapeHtml(f.name)}" />
          <div class="friend-info">
            <div style="font-weight:700;font-size:14px;">${escapeHtml(f.name)} ${f.tag ? `<span class="badge">${escapeHtml(f.tag)}</span>` : ''}</div>
            <div class="muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(f.url)}</div>
            <div style="font-size:12px;margin-top:3px;">${escapeHtml(f.description || '')}</div>
          </div>
          <button class="btn btn-danger" data-del-friend="${idx}">删除</button>
        </div>`)
      .join('');

    $('friends-grid').querySelectorAll('[data-del-friend]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('确定删除该友链吗？')) return;
        await api(`/api/friends/${b.dataset.delFriend}`, { method: 'DELETE' });
        await loadFriends();
        await refreshGitBadge();
      })
    );
  }

  // ---------- 发布与可视化 Git 审阅中心 ----------
  async function refreshGitBadge() {
    try {
      const data = await api('/api/git/status');
      const count = (data.files || []).length;
      const badge = $('git-badge');
      badge.textContent = String(count);
      badge.classList.toggle('hidden', count === 0);
      return data;
    } catch {
      return null;
    }
  }

  function renderDiffHtml(diffText) {
    if (!diffText) return `<div class="muted" style="padding:16px;">（无内容差异）</div>`;
    return diffText
      .split(/\r?\n/)
      .map((line) => {
        let cls = 'diff-line';
        if (line.startsWith('+') && !line.startsWith('+++')) cls += ' diff-add';
        else if (line.startsWith('-') && !line.startsWith('---')) cls += ' diff-del';
        else if (line.startsWith('@@')) cls += ' diff-hunk';
        return `<div class="${cls}">${escapeHtml(line)}</div>`;
      })
      .join('');
  }

  async function viewFileDiff(filePath, staged) {
    state.selectedDiffFile = filePath;
    $('diff-title').textContent = `Diff 审阅：${filePath}`;
    $('git-diff-view').innerHTML = `<div class="muted" style="padding:16px;">加载差异中...</div>`;
    try {
      const { diff } = await api(`/api/git/diff?path=${encodeURIComponent(filePath)}&staged=${staged ? '1' : '0'}`);
      $('git-diff-view').innerHTML = renderDiffHtml(diff);
    } catch (err) {
      $('git-diff-view').innerHTML = `<div style="padding:16px;color:#fca5a5;">${escapeHtml(err.message)}</div>`;
    }
  }

  async function loadPublishCenter() {
    const [gitData, deployData] = await Promise.all([refreshGitBadge(), api('/api/deploy/config')]);
    if (gitData) {
      $('git-branch-info').textContent = `当前分支：${gitData.branch} · 最新版本：${gitData.latest?.tag || '--'} · ${gitData.latest?.commit || ''}`;
      if (!$('commit-msg-input').value.trim() && gitData.suggestedMessage) {
        $('commit-msg-input').value = gitData.suggestedMessage;
      }

      const files = gitData.files || [];
      $('git-files-list').innerHTML = files.length
        ? files
            .map((f) => {
              const badge = f.untracked ? '新增' : f.staged ? '已暂存' : '已修改';
              return `
                <div class="git-file-item ${state.selectedDiffFile === f.path ? 'is-active' : ''}" data-diff-path="${escapeHtml(f.path)}" data-diff-staged="${f.staged ? '1' : '0'}">
                  <input type="checkbox" data-stage-toggle="${escapeHtml(f.path)}" ${f.staged ? 'checked' : ''} title="勾选暂存 / 取消暂存" />
                  <span class="pill ${f.staged ? 'pill-pub' : 'pill-draft'}">${badge}</span>
                  <span class="git-file-path" title="${escapeHtml(f.path)}">${escapeHtml(f.path)}</span>
                  <button class="btn btn-danger" style="padding:2px 6px;font-size:11px;" data-discard="${escapeHtml(f.path)}" title="放弃此文件修改">还原</button>
                </div>`;
            })
            .join('')
        : `<div class="muted" style="padding:24px;text-align:center;">🎉 工作区非常干净，暂无未提交改动</div>`;

      $('git-files-list').querySelectorAll('.git-file-item').forEach((row) => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('input') || e.target.closest('button')) return;
          viewFileDiff(row.dataset.diffPath, row.dataset.diffStaged === '1');
          $('git-files-list').querySelectorAll('.git-file-item').forEach((r) => r.classList.toggle('is-active', r === row));
        });
      });

      $('git-files-list').querySelectorAll('[data-stage-toggle]').forEach((chk) => {
        chk.addEventListener('change', async () => {
          await api(chk.checked ? '/api/git/stage' : '/api/git/unstage', {
            method: 'POST',
            body: JSON.stringify({ path: chk.dataset.stageToggle }),
          });
          await loadPublishCenter();
        });
      });

      $('git-files-list').querySelectorAll('[data-discard]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm(`确定放弃对 ${btn.dataset.discard} 的修改吗？此操作不可恢复！`)) return;
          await api('/api/git/discard', { method: 'POST', body: JSON.stringify({ path: btn.dataset.discard }) });
          await loadPublishCenter();
          await loadPosts(false);
        });
      });

      $('git-history-list').innerHTML = (gitData.history || [])
        .map((c) => `
          <div class="history-row">
            <span class="history-hash">${escapeHtml(c.hash)}</span>
            <span class="muted">${escapeHtml(c.date)}</span>
            <span style="flex:1;">${escapeHtml(c.message)}</span>
            ${c.refs ? `<span class="badge">${escapeHtml(c.refs)}</span>` : ''}
          </div>`)
        .join('');
    }

    if (deployData) {
      $('toggle-vercel-json').checked = Boolean(deployData.hasVercelJson);
      $('toggle-gh-workflow').checked = Boolean(deployData.hasGithubWorkflow);
      $('vercel-import-link').href = deployData.vercelImportUrl || 'https://vercel.com/new';
      $('remotes-list').innerHTML = (deployData.remotes || []).length
        ? deployData.remotes
            .map((r) => `
              <div class="remote-row">
                <div><strong>${escapeHtml(r.name)}</strong> · <span class="muted">${escapeHtml(r.url)}</span></div>
                <button class="btn btn-danger" style="padding:3px 8px;" data-del-remote="${escapeHtml(r.name)}">删除</button>
              </div>`)
            .join('')
        : `<div class="muted">尚未绑定任何远程仓库</div>`;

      $('remotes-list').querySelectorAll('[data-del-remote]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!confirm(`确定移除 Remote「${b.dataset.delRemote}」吗？`)) return;
          await api(`/api/deploy/remotes/${encodeURIComponent(b.dataset.delRemote)}`, { method: 'DELETE' });
          await loadPublishCenter();
        })
      );
    }
  }

  // ---------- AI 写作助手 ----------
  const AI_PRESETS = {
    deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
    custom: { baseUrl: '', model: '' },
  };
  let serverHasAiKey = false;
  function loadAiConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem('hoshino-studio-ai') || '{}');
      if (saved.provider) $('ai-provider').value = saved.provider;
      if (saved.baseUrl !== undefined) $('ai-base-url').value = saved.baseUrl;
      if (saved.model !== undefined) $('ai-model').value = saved.model;
      // 主动清理旧版本可能残留在 localStorage 中的 apiKey
      if ('apiKey' in saved) {
        delete saved.apiKey;
        localStorage.setItem('hoshino-studio-ai', JSON.stringify(saved));
      }
    } catch {}
    syncAiUi();
  }
  function saveAiConfig() {
    localStorage.setItem('hoshino-studio-ai', JSON.stringify({
      provider: $('ai-provider').value,
      baseUrl: $('ai-base-url').value.trim(),
      model: $('ai-model').value.trim(),
    }));
  }
  async function loadAiEnvStatus() {
    try {
      const st = await api('/api/ai/config-status');
      serverHasAiKey = Boolean(st.hasServerKey);
      $('ai-key-status').textContent = serverHasAiKey
        ? '🔒 已从本机 .env.local 安全加载（浏览器零留存）'
        : '⚪ 未配置 .env.local：请复制 .env.example 为 .env.local 并填写 DEEPSEEK_API_KEY 后重启';
      if (!$('ai-base-url').value.trim() && st.defaultBaseUrl) $('ai-base-url').value = st.defaultBaseUrl;
      if (!$('ai-model').value.trim() && st.defaultModel) $('ai-model').value = st.defaultModel;
    } catch {}
  }
  function syncAiUi() {
    const isOllama = $('ai-provider').value === 'ollama';
    $('ai-key-wrap').classList.toggle('hidden', isOllama);
    $('ollama-detect-btn').classList.toggle('hidden', !isOllama);
    $('ollama-status').classList.toggle('hidden', !isOllama);
    if (isOllama) detectOllama();
  }
  async function detectOllama() {
    $('ollama-status').textContent = '检测本地 Ollama...';
    try {
      const res = await api(`/api/ai/ollama/status?baseUrl=${encodeURIComponent($('ai-base-url').value)}`);
      $('ollama-status').textContent = res.online
        ? `✅ 在线，模型：${res.models.join(', ') || '无'}`
        : '⚪ 未检测到本地 Ollama（推荐先用 DeepSeek API）';
    } catch { $('ollama-status').textContent = '⚪ 未检测到本地 Ollama'; }
  }
  // ---------- 选中文字悬浮气泡菜单（编辑区 & 预览区通用） ----------
  let activeSelection = null; // { source: 'editor' | 'preview', text, range?: { start, end } }

  function hideSelectionBubble() {
    $('selection-bubble').classList.add('hidden');
  }

  function positionBubble(rect) {
    const bubble = $('selection-bubble');
    bubble.classList.remove('hidden');
    const bw = bubble.offsetWidth || 420;
    const bh = bubble.offsetHeight || 36;
    const left = Math.min(window.innerWidth - bw - 12, Math.max(12, rect.left + rect.width / 2 - bw / 2));
    const top = rect.top > bh + 16 ? rect.top - bh - 10 : rect.bottom + 10;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
  }

  function showBubbleFromEditor() {
    if (!cmEditor) return;
    const sel = cmEditor.getSelection();
    if (!sel || !sel.trim()) {
      hideSelectionBubble();
      return;
    }
    const from = cmEditor.getCursor('from');
    const to = cmEditor.getCursor('to');
    activeSelection = {
      source: 'editor',
      text: sel,
      range: { start: cmEditor.indexFromPos(from), end: cmEditor.indexFromPos(to) },
    };
    const coords = cmEditor.cursorCoords(from, 'window');
    positionBubble({ left: coords.left, top: coords.top, bottom: coords.bottom, width: 60 });
  }

  function showBubbleFromPreview() {
    const selObj = window.getSelection();
    const text = selObj ? selObj.toString().trim() : '';
    if (!text || !selObj.rangeCount) {
      hideSelectionBubble();
      return;
    }
    const rangeObj = selObj.getRangeAt(0);
    if (!$('preview-content').contains(rangeObj.commonAncestorContainer)) return;

    const src = getEditorValue();
    const idx = src.indexOf(text);
    activeSelection = {
      source: 'preview',
      text,
      range: idx >= 0 ? { start: idx, end: idx + text.length } : null,
    };
    positionBubble(rangeObj.getBoundingClientRect());
  }

  const INLINE_FORMATS = {
    bold: (t) => `**${t}**`,
    italic: (t) => `*${t}*`,
    underline: (t) => `<u>${t}</u>`,
    strike: (t) => `~~${t}~~`,
    code: (t) => `\`${t}\``,
    mark: (t) => `<span class="mark-yellow">${t}</span>`,
    heimu: (t) => `<span class="heimu" title="你知道的太多了">${t}</span>`,
  };

  function applySelectionFormat(fmtKey) {
    if (!activeSelection || !INLINE_FORMATS[fmtKey]) return;
    const wrapped = INLINE_FORMATS[fmtKey](activeSelection.text);
    if (activeSelection.range) {
      replaceSourceRange(activeSelection.range.start, activeSelection.range.end, wrapped);
      setStatus('✅ 已应用选中文本样式');
    } else {
      setStatus('⚠️ 预览选区跨越多段 HTML，请在左侧编辑区选中后操作');
    }
    hideSelectionBubble();
    window.getSelection()?.removeAllRanges();
  }

  async function askAi(instruction, options = {}) {
    saveAiConfig();
    const provider = $('ai-provider').value;
    const baseUrl = $('ai-base-url').value.trim();
    const model = $('ai-model').value.trim();
    if (!baseUrl || !model) return alert('请填写 Base URL 和模型名');
    if (provider !== 'ollama' && !serverHasAiKey) {
      return alert('请先在项目根目录新建 .env.local（可复制 .env.example）并填入 DEEPSEEK_API_KEY，然后重启 npm run studio');
    }

    const mode = options.mode || 'chat'; // 'chat' | 'selection' | 'article'
    const targetText = options.targetText ?? getEditorSelection().trim();
    const targetRange = options.targetRange ?? (cmEditor && cmEditor.getSelection()
      ? { start: cmEditor.indexFromPos(cmEditor.getCursor('from')), end: cmEditor.indexFromPos(cmEditor.getCursor('to')) }
      : null);

    state.lastAiTarget = targetRange ? { range: targetRange, text: targetText } : null;

    const systemPrompt =
      '你是个人博客「HoshinoHotel | 星之驿站」的内置写作助手。规则：1）如果用户是在自由提问（如询问你是谁、问技术问题、聊想法），请直接自然、简短地回答问题，不要擅自续写或重写整篇博客文章；2）如果用户要求润色/改写/扩写/排版某段文本，请直接输出改写后的结果；3）如需使用博客专属样式，必须使用标准 HTML 标签（如 <div class="note-box">...</div>、<span class="mark-yellow">...</span>、<span class="heimu">...</span>、<div class="quot-box">...</div>），严禁使用 ::: ... ::: 容器语法。';

    let userContent = instruction;
    if (mode === 'selection' && targetText) {
      userContent = `请针对下面这段选中的原文执行要求。\n\n【选中原文】：\n${targetText}\n\n【我的要求】：${instruction}`;
    } else if (mode === 'article') {
      const fullText = getEditorValue();
      userContent = `当前文章标题：《${$('title-input').value || '未命名'}》\n\n【文章内容】：\n${(targetText || fullText).slice(0, 2500)}\n\n【我的要求】：${instruction}`;
    } else if (targetText) {
      userContent = `【我选中的参考片段】：\n${targetText}\n\n【问题/要求】：${instruction}`;
    }

    $('ai-drawer').classList.remove('hidden');
    $('ai-output').textContent = '🤔 思考中...';
    $('ai-send-btn').disabled = true;
    $('ai-insert-btn').disabled = true;
    $('ai-replace-btn').disabled = true;
    try {
      const { reply } = await api('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          baseUrl,
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
        }),
      });
      state.lastAiReply = reply;
      $('ai-output').textContent = reply || '（无返回）';
      $('ai-insert-btn').disabled = !reply;
      $('ai-replace-btn').disabled = !(reply && state.lastAiTarget?.range);
    } catch (err) {
      $('ai-output').textContent = `❌ ${err.message}`;
    } finally {
      $('ai-send-btn').disabled = false;
    }
  }

  // ---------- 绑定事件 ----------
  function bindEvents() {
    document.querySelectorAll('.rail-btn').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
    $('toggle-meta-btn').addEventListener('click', () => $('meta-panel').classList.toggle('hidden'));
    $('toggle-ai-btn').addEventListener('click', () => $('ai-drawer').classList.toggle('hidden'));
    $('close-ai-btn').addEventListener('click', () => $('ai-drawer').classList.add('hidden'));
    $('open-cover-picker').addEventListener('click', openCoverPicker);
    $('close-cover-modal').addEventListener('click', () => $('cover-modal').classList.add('hidden'));

    $('preview-mode-btn').addEventListener('click', () => {
      const m = $('preview-wrapper').classList.toggle('mobile-view');
      $('preview-mode-btn').textContent = m ? '📱' : '💻';
    });
    $('theme-btn').addEventListener('click', () => {
      const isDark = document.documentElement.classList.toggle('dark');
      localStorage.setItem('hoshino-studio-theme', isDark ? 'dark' : 'light');
      $('theme-btn').textContent = isDark ? '☀️' : '🌙';
    });

    $('new-post-btn').addEventListener('click', createNewPost);
    $('dash-new-post-btn').addEventListener('click', createNewPost);
    $('search-posts').addEventListener('input', renderEditorPostList);
    $('save-draft-btn').addEventListener('click', () => saveCurrent('draft'));
    $('publish-local-btn').addEventListener('click', () => saveCurrent('publish'));

    ['title-input', 'meta-section', 'meta-category', 'meta-tags', 'meta-cover', 'meta-description', 'meta-math', 'meta-sticky'].forEach((id) => {
      $(id).addEventListener('input', () => { markDirty(true); updatePreview(); });
    });
    // 组件下拉面板与可视化卡片弹窗事件
    $('component-menu-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      $('component-popover').classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.component-menu-wrap')) $('component-popover').classList.add('hidden');
      if (!e.target.closest('#slash-menu')) closeSlashMenu();
      if (!e.target.closest('#selection-bubble') && !e.target.closest('.CodeMirror') && !e.target.closest('#preview-content')) {
        hideSelectionBubble();
      }
    });

    // 预览区划词弹出悬浮菜单（Electron 桌面版优先使用原生右键菜单）
    $('preview-content').addEventListener('mouseup', () => {
      if (!window.hoshinoDesktop) setTimeout(() => showBubbleFromPreview(), 15);
    });
    $('preview-content').addEventListener('contextmenu', (e) => {
      if (!window.hoshinoDesktop) return;
      e.preventDefault();
      const selObj = window.getSelection();
      const text = selObj ? selObj.toString().trim() : '';
      if (text) {
        const src = getEditorValue();
        const idx = src.indexOf(text);
        activeSelection = {
          source: 'preview',
          text,
          range: idx >= 0 ? { start: idx, end: idx + text.length } : null,
        };
      } else {
        activeSelection = null;
      }
      window.hoshinoDesktop.showContextMenu({ hasSelection: Boolean(activeSelection), source: 'preview' });
    });

    // Electron 原生右键菜单回调
    if (window.hoshinoDesktop) {
      window.hoshinoDesktop.onContextMenuAction(({ action, arg }) => {
        if (action === 'format') applySelectionFormat(arg);
        else if (action === 'builder') openCardBuilder(arg);
        else if (action === 'snippet' && SNIPPETS[arg]) insertAtCursor(SNIPPETS[arg](getEditorSelection()));
        else if (action === 'ai' && activeSelection) {
          const selCopy = { ...activeSelection };
          if (arg === 'ask') {
            $('ai-drawer').classList.remove('hidden');
            $('ai-prompt').focus();
            state.lastAiTarget = selCopy.range ? { range: selCopy.range, text: selCopy.text } : null;
            setStatus(`已锁定选中片段（${selCopy.text.length} 字），请在右侧输入问题`);
            return;
          }
          const promptMap = {
            polish: '请润色这段文字，修正病句与错别字，保持自然流畅的个人博客风格，只输出改写后的文本：',
            expand: '请把这段文字适度扩写得更生动具体，保持原有观点和口语博客风格，只输出扩写后的文本：',
            shorten: '请把这段文字精简凝练，保留核心信息，只输出精简后的文本：',
          };
          askAi(promptMap[arg], { mode: 'selection', targetText: selCopy.text, targetRange: selCopy.range });
        }
      });
    }

    // 切换本地工作区按钮
    $('workspace-pick-btn')?.addEventListener('click', async () => {
      if (state.dirty && !confirm('当前文章有未保存改动，确定切换工作区吗？')) return;
      const picked = window.hoshinoDesktop ? await window.hoshinoDesktop.pickWorkspace() : prompt('请输入本地博客目录路径：');
      if (!picked) return;
      await api('/api/workspace', { method: 'POST', body: JSON.stringify({ dir: picked }) });
      state.current = null;
      state.dirty = false;
      const link = document.querySelector('link[href^="/api/blog-styles.css"]');
      if (link) link.href = `/api/blog-styles.css?t=${Date.now()}`;
      await loadWorkbenchData();
      setStatus(`📂 已切换工作区：${picked}`);
    });

    // 悬浮气泡：排版按钮
    document.querySelectorAll('[data-sel-fmt]').forEach((btn) => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        applySelectionFormat(btn.dataset.selFmt);
      });
    });

    // 悬浮气泡：AI 快捷按钮
    document.querySelectorAll('[data-sel-ai]').forEach((btn) => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (!activeSelection) return;
        const selCopy = { ...activeSelection };
        hideSelectionBubble();
        const act = btn.dataset.selAi;
        if (act === 'ask') {
          $('ai-drawer').classList.remove('hidden');
          $('ai-prompt').focus();
          state.lastAiTarget = selCopy.range ? { range: selCopy.range, text: selCopy.text } : null;
          setStatus(`已锁定选中片段（${selCopy.text.length} 字），请在右侧输入问题`);
          return;
        }
        const promptMap = {
          polish: '请润色这段文字，修正病句与错别字，保持自然流畅的个人博客风格，只输出改写后的文本：',
          expand: '请把这段文字适度扩写得更生动具体，保持原有观点和口语博客风格，只输出扩写后的文本：',
          shorten: '请把这段文字精简凝练，保留核心信息，只输出精简后的文本：',
        };
        askAi(promptMap[act], { mode: 'selection', targetText: selCopy.text, targetRange: selCopy.range });
      });
    });

    document.querySelectorAll('[data-snippet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fn = SNIPPETS[btn.dataset.snippet];
        if (!fn) return;
        $('component-popover').classList.add('hidden');
        insertAtCursor(fn(getEditorSelection()));
      });
    });

    document.querySelectorAll('[data-builder]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('component-popover').classList.add('hidden');
        openCardBuilder(btn.dataset.builder);
      });
    });

    const closeCardModal = () => { $('card-modal').classList.add('hidden'); activeCardEdit = null; };
    $('close-card-modal').addEventListener('click', closeCardModal);
    $('cancel-card-modal').addEventListener('click', closeCardModal);
    $('card-builder-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!activeCardEdit) return;
      const cfg = CARD_BUILDERS[activeCardEdit.type];
      const fd = new FormData(e.target);
      const values = Object.fromEntries(fd.entries());
      const html = cfg.render(values);
      if (activeCardEdit.range) {
        replaceSourceRange(activeCardEdit.range.start, activeCardEdit.range.end, html);
        setStatus(`✅ 已更新「${cfg.title}」`);
      } else {
        insertAtCursor(`\n${html}\n`);
        setStatus(`✨ 已插入「${cfg.title}」`);
      }
      closeCardModal();
    });

    $('image-upload-input').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (f) await uploadImageFile(f, true);
      e.target.value = '';
    });
    $('media-upload-input').addEventListener('change', async (e) => {
      for (const f of e.target.files || []) await uploadImageFile(f, false);
      e.target.value = '';
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && state.activeView === 'editor') {
        e.preventDefault();
        saveCurrent('keep');
      }
    });

    // 文章总览筛选
    $('dash-filter-bar').querySelectorAll('.filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.dashFilter = chip.dataset.filter;
        $('dash-filter-bar').querySelectorAll('.filter-chip').forEach((c) => c.classList.toggle('is-active', c === chip));
        renderPostsDashboard();
      });
    });

    // 友链表单
    $('friend-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('/api/friends', {
        method: 'POST',
        body: JSON.stringify({
          name: $('f-name').value,
          url: $('f-url').value,
          avatar: $('f-avatar').value,
          tag: $('f-tag').value,
          description: $('f-desc').value,
        }),
      });
      e.target.reset();
      await loadFriends();
      await refreshGitBadge();
      setStatus('🤝 已添加友链');
    });

    // 发布与 Git 事件
    $('refresh-git-btn').addEventListener('click', loadPublishCenter);
    $('ai-commit-btn').addEventListener('click', async () => {
      const btn = $('ai-commit-btn');
      const oldText = btn.textContent;
      btn.disabled = true;
      btn.textContent = '🤔 总结中...';
      try {
        const res = await api('/api/ai/commit-message', {
          method: 'POST',
          body: JSON.stringify({
            provider: $('ai-provider').value,
            baseUrl: $('ai-base-url').value.trim(),
            model: $('ai-model').value.trim(),
          }),
        });
        if (res.message) {
          $('commit-msg-input').value = res.message;
          setStatus(`✨ AI 已生成提交说明：${res.message}`);
        }
      } catch (err) {
        alert(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    });
    $('stage-all-btn').addEventListener('click', async () => {
      await api('/api/git/stage-all', { method: 'POST' });
      await loadPublishCenter();
    });
    $('run-build-btn').addEventListener('click', async () => {
      const log = $('build-log');
      log.classList.remove('hidden');
      log.textContent = '⏳ 正在运行 astro build 检查...';
      const res = await api('/api/git/build', { method: 'POST' });
      log.textContent = (res.ok ? '✅ 构建检查通过！\n\n' : '❌ 构建失败：\n\n') + res.output;
    });
    $('start-preview-btn').addEventListener('click', async () => {
      setStatus('正在启动整站本地预览...');
      const res = await api('/api/preview/start', { method: 'POST' });
      window.open(res.url, '_blank');
      setStatus(`🌐 整站预览已就绪：${res.url}`);
    });
    $('do-commit-btn').addEventListener('click', async () => {
      try {
        const res = await api('/api/git/commit', {
          method: 'POST',
          body: JSON.stringify({
            message: $('commit-msg-input').value,
            tag: $('commit-tag-input').value,
            stageAllFiles: false,
          }),
        });
        $('commit-msg-input').value = '';
        $('commit-tag-input').value = '';
        setStatus(`✅ 提交成功${res.tagCreated ? ` (已打标签 ${res.tagCreated})` : ''}`);
        await loadPublishCenter();
      } catch (err) { alert(err.message); }
    });
    $('do-push-btn').addEventListener('click', async () => {
      if (!confirm('确认推送到远程仓库并触发线上自动部署？')) return;
      setStatus('🚀 正在推送到远程仓库...');
      try {
        await api('/api/git/push', { method: 'POST', body: JSON.stringify({ remote: 'origin', pushTags: true }) });
        setStatus('🚀 推送成功！Vercel 正在自动部署到 https://blog.stlinosuke.top');
        await loadPublishCenter();
      } catch (err) {
        setStatus(`❌ 推送失败`);
        alert(err.message);
      }
    });
    $('remote-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/deploy/remotes', {
          method: 'POST',
          body: JSON.stringify({ name: $('r-name').value, url: $('r-url').value }),
        });
        $('r-url').value = '';
        await loadPublishCenter();
        setStatus('🔗 Remote 已保存');
      } catch (err) { alert(err.message); }
    });
    $('toggle-vercel-json').addEventListener('change', async (e) => {
      await api('/api/deploy/vercel-config', { method: 'POST', body: JSON.stringify({ enable: e.target.checked }) });
      await loadPublishCenter();
    });
    $('toggle-gh-workflow').addEventListener('change', async (e) => {
      await api('/api/deploy/github-workflow', { method: 'POST', body: JSON.stringify({ enable: e.target.checked }) });
      await loadPublishCenter();
    });

    // AI 助手
    $('ai-provider').addEventListener('change', () => {
      const p = AI_PRESETS[$('ai-provider').value];
      if (p?.baseUrl) $('ai-base-url').value = p.baseUrl;
      if (p?.model) $('ai-model').value = p.model;
      saveAiConfig();
      syncAiUi();
    });
    ['ai-base-url', 'ai-model'].forEach((id) => $(id).addEventListener('change', saveAiConfig));
    $('ollama-detect-btn').addEventListener('click', detectOllama);
    document.querySelectorAll('[data-ai-action]').forEach((b) => {
      const map = {
        polish: '润色内容，修正病句错别字，保持轻松博客口语风，只输出 Markdown：',
        meta: '生成 1 句吸引人的简介（25字内）和 3~5 个标签：',
        style: '改写成星之驿站专属 HTML 样式（必须用标准 HTML 如 <div class="note-box">，禁止使用 ::: 语法）：',
        latex: '转换成规范 KaTeX LaTeX 公式（行内 $...$，块级 $$...$$）：',
      };
      b.addEventListener('click', () => askAi(map[b.dataset.aiAction], { mode: 'article' }));
    });
    $('ai-send-btn').addEventListener('click', () => {
      if ($('ai-prompt').value.trim()) askAi($('ai-prompt').value.trim(), { mode: 'chat' });
    });
    $('ai-prompt').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && $('ai-prompt').value.trim()) {
        askAi($('ai-prompt').value.trim(), { mode: 'chat' });
      }
    });
    $('ai-insert-btn').addEventListener('click', () => { if (state.lastAiReply) insertAtCursor(`\n${state.lastAiReply}\n`); });
    $('ai-replace-btn').addEventListener('click', () => {
      if (state.lastAiReply && state.lastAiTarget?.range) {
        replaceSourceRange(state.lastAiTarget.range.start, state.lastAiTarget.range.end, state.lastAiReply);
        setStatus('✅ 已用 AI 回复替换选中原文');
        state.lastAiTarget = null;
        $('ai-replace-btn').disabled = true;
      }
    });
  }

  async function loadWorkbenchData() {
    const meta = await api('/api/meta');
    $('ver-badge').textContent = `v${meta.version}`;
    if ($('workspace-name')) {
      $('workspace-name').textContent = meta.workspaceName || '选择工作区';
      $('workspace-pick-btn').title = meta.workspaceDir || '点击选择本地博客文件夹';
    }
    if (!meta.workspaceDir) {
      setStatus('请先点击顶部「📂 选择工作区」打开一个本地博客文件夹');
      return;
    }
    await loadAiEnvStatus();
    await loadImages();
    await loadPosts(true);
    await refreshGitBadge();
  }

  async function init() {
    $('theme-btn').textContent = document.documentElement.classList.contains('dark') ? '☀️' : '🌙';
    initCodeMirror();
    bindEvents();
    loadAiConfig();
    await loadWorkbenchData();
  }

  init().catch((err) => setStatus(`初始化失败：${err.message}`));
})();
