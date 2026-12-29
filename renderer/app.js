import { createOnboarding } from './onboarding.js';
import { Drafts, workspaceStatus } from './drafts.js';
import { validBranch, suggestBranch, parseMessage, summarizeDiff, graphRows, graphRail } from './publishing.js';
import { preferences } from './preferences.js';
import { createPreview, mathOptions, moveSource } from './preview.js';

(() => {
  const { t } = window.hoshinoI18n;
  const $ = (id) => document.getElementById(id);

  let prefs = preferences();
  let autoTimer;
  let publishing = false;
  const state = {
    activeView: 'editor',
    posts: [],
    stats: null,
    images: [],
    imageDetails: [],
    friends: [],
    current: null,
    dirty: false,
    workspaceDir: '',
    workspaceValid: false,
    switching: false,
    openId: 0,
    postScroll: 0,
    saving: false,
    revision: 0,
    sortBy: localStorage.getItem('hoshino-studio-sort-by') || 'updated',
    sortDesc: localStorage.getItem('hoshino-studio-sort-dir') !== 'asc',
    selectedDiffFile: '',
    historyScope: 'local',
    historyRemoteRef: '',
    upstream: '',
    deployConfig: null,
    debugEnabled: false,
    debugLogDir: '',
    lastAiReply: '',
    lastAiTarget: null,
    chatMessages: [],
    workspaces: [],
    activeWorkspaceId: '',
  };

  // ---------- 16+ 博客专属样式模板 ----------
  const SNIPPETS = {
    h2: (sel) => `## ${sel || '二级标题'}\n`,
    bold: (sel) => `**${sel || '加粗文本'}**`,
    code: (sel) => `\`${sel || 'code'}\``,
    codeblock: (sel) => `\n\`\`\`js\n${sel || '// 在这里写代码'}\n\`\`\`\n`,
    'note-info': (sel) => `\n<div class="note-box">\n  <strong>💡 提示</strong>：${sel || '在这里输入提示内容...'}\n</div>\n`,
    'note-warning': (sel) => `\n<div class="note-box note-warning">\n  <strong>⚠️ 注意</strong>：${sel || '在这里输入踩坑或注意事项...'}\n</div>\n`,
    'note-success': (sel) => `\n<div class="note-box note-success">\n  <strong>✅ 结论</strong>：${sel || '在这里输入成功结论或要点...'}\n</div>\n`,
    'mark-yellow': (sel) => `<span class="mark-yellow">${sel || '重点高亮'}</span>`,
    heimu: (sel) => `<span class="heimu" title="你知道的太多了">${sel || '这是一条黑幕剧透/吐槽'}</span>`,
    quot: (sel) => `\n<div class="quot-box">${sel || '写下你想引用的名言或金句...'}</div>\n`,
    okr: () => `\n<div class="okr-card">\n  <div style="font-weight:700;margin-bottom:0.35rem;">🎯 阶段目标</div>\n  <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:0.3rem;">\n    <span><strong>KR1</strong>：完成核心里程碑</span>\n    <span style="color:#22c55e;font-weight:600;">60%</span>\n  </div>\n  <div class="okr-bar"><div class="okr-bar-fill" style="width:60%;"></div></div>\n  <ul style="margin:0.5rem 0 0;font-size:0.86rem;">\n    <li>✅ 已完成事项</li>\n    <li>⬜ 待完成事项</li>\n  </ul>\n</div>\n`,
    'link-card': () => `\n<a class="link-card" href="https://example.com" target="_blank" rel="noopener noreferrer">\n  <div>\n    <div style="font-weight:600;color:var(--text-p1);">链接标题</div>\n    <div style="font-size:0.75rem;color:var(--text-p3);margin-top:0.2rem;">https://example.com</div>\n  </div>\n  <span style="color:var(--theme);font-weight:700;">↗</span>\n</a>\n`,
    fold: (sel) => `\n<details class="fold-box">\n  <summary>点击展开隐藏内容</summary>\n  <p style="margin-top:0.65rem;">${sel || '这里是被折叠的详细内容...'}</p>\n</details>\n`,
    timeline: () => `\n<div class="timeline">\n  <div class="timeline-item">\n    <div class="timeline-date">2026-12-26</div>\n    <div>第一条时间轴记录内容...</div>\n  </div>\n  <div class="timeline-item">\n    <div class="timeline-date">2026-12-27</div>\n    <div>第二条时间轴记录内容...</div>\n  </div>\n</div>\n`,
    tabs: () => `\n<div class="tab-group">\n  <div class="tab-nav">\n    <button type="button" class="tab-btn is-active">选项一</button>\n    <button type="button" class="tab-btn">选项二</button>\n  </div>\n  <div class="tab-panel is-active">这里是选项一的内容。</div>\n  <div class="tab-panel">这里是选项二的内容。</div>\n</div>\n`,
    gallery: () => `\n<div class="gallery-grid">\n  <img src="/img/mzk.webp" alt="图1" />\n  <img src="/img/BG1.webp" alt="图2" />\n</div>\n`,
    badge: (sel) => `<span class="badge badge-green">${sel || '推荐'}</span>`,
    button: (sel) => `<a class="btn-link" href="https://example.com" target="_blank" rel="noopener noreferrer">${sel || '点击跳转'} ↗</a>`,
    kbd: (sel) => `<kbd>${sel || 'Ctrl'}</kbd>`,
    compare: () => `\n<div class="compare-grid">\n  <div class="compare-card">\n    <strong>👍 优点 / 方案 A</strong>\n    <p>写下方案 A 的特点...</p>\n  </div>\n  <div class="compare-card">\n    <strong>🤔 缺点 / 方案 B</strong>\n    <p>写下方案 B 的特点...</p>\n  </div>\n</div>\n`,
    'game-card': () => `\n<div class="game-card">\n  <img class="game-card-cover" src="/img/ProjectSekai.webp" alt="游戏封面" />\n  <div>\n    <div class="game-card-title">\n      <span>Project SEKAI</span>\n      <span class="badge badge-orange">音游</span>\n      <span class="badge badge-green">持续游玩中</span>\n    </div>\n    <div class="game-card-score">★★★★★ 9.5 / 10</div>\n    <p class="game-card-desc">写下一句话锐评或通关感想...</p>\n  </div>\n</div>\n`,
  };

  let statusTimer;
  function setStatus(msg) {
    const bar = document.querySelector('.statusbar');
    $('status-msg').textContent = msg;
    bar.hidden = !msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { bar.hidden = true; }, 3600);
  }

  function reportDebugLog(level, scope, message, meta) {
    if (!state.debugEnabled) return;
    fetch('/api/debug/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level, scope, message, meta }),
    }).catch(() => {});
  }

  // Bootstrap Icons 风格语义图标（用于确认弹窗与右上角通知）
  const STATUS_ICON_SVG = {
    success: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0m-3.97-3.03a.75.75 0 0 0-1.08.022L7.477 9.417 5.384 7.323a.75.75 0 0 0-1.06 1.06L6.97 11.03a.75.75 0 0 0 1.079-.02l3.992-4.99a.75.75 0 0 0-.01-1.05z"/></svg>',
    warning: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8.982 1.566a1.13 1.13 0 0 0-1.96 0L.165 13.233c-.457.778.091 1.767.98 1.767h13.713c.889 0 1.438-.99.98-1.767zM8 5c.535 0 .954.462.9.995l-.35 3.507a.552.552 0 0 1-1.1 0L7.1 5.995A.905.905 0 0 1 8 5m.002 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2"/></svg>',
    error: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0M5.354 4.646a.5.5 0 1 0-.708.708L7.293 8l-2.647 2.646a.5.5 0 0 0 .708.708L8 8.707l2.646 2.647a.5.5 0 0 0 .708-.708L8.707 8l2.647-2.646a.5.5 0 0 0-.708-.708L8 7.293z"/></svg>',
    info: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 16A8 8 0 1 0 8 0a8 8 0 0 0 0 16m.93-9.412-1 4.705c-.07.34.029.533.304.533.194 0 .487-.07.686-.246l-.088.416c-.287.346-.92.598-1.465.598-.703 0-1.002-.422-.808-1.319l.738-3.468c.064-.293.006-.399-.287-.47l-.451-.081.082-.381 2.29-.287zM8 5.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2"/></svg>',
  };

  let activeNotifyDetail = null;

  function openNotificationDetail(item) {
    const dialog = $('notify-detail-dialog');
    if (!dialog) return;
    activeNotifyDetail = item;
    const iconEl = $('notify-detail-icon');
    const kind = item.type === 'error' ? 'danger' : item.type === 'warning' ? 'warning' : item.type === 'success' ? 'success' : 'info';
    iconEl.className = `dialog-icon is-${kind}`;
    iconEl.innerHTML = STATUS_ICON_SVG[item.type] || STATUS_ICON_SVG.info;
    $('notify-detail-title').textContent = item.title || '';
    $('notify-detail-time').textContent = item.time || '';
    $('notify-detail-body').textContent = item.body || '';
    const logEl = $('notify-detail-log');
    if (item.detail) {
      logEl.textContent = item.detail;
      logEl.classList.remove('hidden');
    } else {
      logEl.textContent = '';
      logEl.classList.add('hidden');
    }
    const logDirBtn = $('notify-detail-logdir');
    if (logDirBtn) {
      const showDir = Boolean(state.debugLogDir && (item.type === 'error' || state.debugEnabled));
      logDirBtn.classList.toggle('hidden', !showDir);
    }
    if (!dialog.open) dialog.showModal();
  }

  function pushNotification({ type = 'success', title = '', body = '', detail = '', duration } = {}) {
    const stack = $('notify-stack');
    if (!stack) return;
    const safeType = ['success', 'warning', 'error'].includes(type) ? type : 'success';
    const ms = Number(duration) || (safeType === 'error' ? 8000 : 5500);
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    const item = { type: safeType, title, body, detail, time: timeStr };

    while (stack.children.length >= 5) {
      stack.lastElementChild?.remove();
    }

    const toast = document.createElement('div');
    toast.className = `notify-toast glass-surface is-${safeType}`;
    toast.style.setProperty('--notify-duration', `${ms}ms`);
    toast.innerHTML = `
      <span class="notify-ico">${STATUS_ICON_SVG[safeType]}</span>
      <div class="notify-content">
        <div class="notify-title">${escapeHtml(title)}<small>${t('wb.pause')}</small></div>
        ${body ? `<div class="notify-body">${escapeHtml(body)}</div>` : ''}
      </div>
      ${detail ? `<button class="btn btn-soft notify-view">${t('wb.view')}</button>` : ''}
      <button type="button" class="notify-close" aria-label="${escapeHtml(t('notify.close'))}"><svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3l1-1 5 5 5-5 1 1-5 5 5 5-1 1-5-5-5 5-1-1 5-5z"/></svg></button>
      <div class="notify-progress"><div class="notify-progress-fill"></div></div>`;

    let closed = false;
    let remaining = ms;
    let startedAt = Date.now();
    let timerId = 0;

    const dismiss = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timerId);
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 220);
    };

    const startTimer = () => {
      startedAt = Date.now();
      clearTimeout(timerId);
      timerId = setTimeout(dismiss, Math.max(50, remaining));
    };

    let paused = false;
    function updatePause() {
      const next = toast.matches(':hover,:focus-within');
      if (closed || next === paused) return;
      paused = next;
      if (!paused) return startTimer();
      clearTimeout(timerId);
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    }
    for (const event of ['mouseenter','mouseleave','focusin','focusout']) toast.addEventListener(event, updatePause);
    toast.querySelector('.notify-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dismiss();
    });
    toast.querySelector('.notify-view')?.addEventListener('click', () => {
      dismiss();
      openNotificationDetail(item);
    });

    stack.prepend(toast);
    startTimer();
  }

  // Electron 不支持 window.prompt，且原生 window.confirm/alert 在 Windows 无边框窗口下风格割裂且易触发失焦，统一用页内玻璃 <dialog> 处理。
  function setDialogIcon(kind = '') {
    const iconEl = $('dialog-icon');
    if (!iconEl) return;
    if (!kind) {
      iconEl.className = 'dialog-icon hidden';
      iconEl.innerHTML = '';
      return;
    }
    const svgKey = kind === 'danger' ? 'warning' : kind;
    iconEl.className = `dialog-icon is-${kind}`;
    iconEl.innerHTML = STATUS_ICON_SVG[svgKey] || STATUS_ICON_SVG.info;
  }

  function resetDialogChrome() {
    const input = $('dialog-value');
    const cancelBtn = $('dialog-cancel');
    const okBtn = $('dialog-ok');
    setDialogIcon('');
    if (input) input.hidden = false;
    if (cancelBtn) {
      cancelBtn.hidden = false;
      cancelBtn.textContent = t('common.cancel');
    }
    if (okBtn) {
      okBtn.textContent = t('common.confirm');
      okBtn.classList.remove('btn-danger');
      okBtn.classList.add('btn-primary');
    }
  }

  function askBranch(initial = '') {
    const dialog = $('branch-dialog');
    const input = $('branch-input');
    if (dialog.open) return Promise.resolve(null);
    dialog.returnValue = '';
    input.value = initial;
    function update() {
      const name = input.value;
      const valid = validBranch(name);
      const suggestion = name && !valid ? suggestBranch(name) : '';
      $('branch-ok').disabled = !valid;
      $('branch-hint').textContent = t(!name ? 'branch.prompt' : valid ? 'branch.valid' : 'branch.suggest');
      $('branch-hint').classList.toggle('is-valid', valid);
      $('branch-suggestion').hidden = !suggestion;
      $('branch-suggestion').textContent = suggestion;
      $('branch-track').textContent = suggestion || name || suggestBranch('draft/');
    }
    function fill(value) {
      input.value = value;
      update();
      input.focus();
      input.setSelectionRange(value.length, value.length);
    }
    input.oninput = update;
    for (const btn of dialog.querySelectorAll('[data-prefix]')) {
      btn.onclick = () => fill(btn.dataset.prefix + input.value.replace(/^[^/]+\//, ''));
    }
    for (const btn of dialog.querySelectorAll('[data-example]')) {
      btn.onclick = () => fill(suggestBranch(btn.dataset.example));
    }
    $('branch-suggestion').onclick = () => fill($('branch-suggestion').textContent);
    update();
    dialog.showModal();
    input.select();
    return new Promise(resolve => {
      dialog.onclose = () => resolve(dialog.returnValue === 'ok' && validBranch(input.value) ? input.value : null);
    });
  }

  function askText(label, initial = '') {
    const dialog = $('text-dialog');
    const input = $('dialog-value');
    if (dialog.open) return Promise.resolve(null);
    resetDialogChrome();
    $('dialog-label').textContent = label;
    input.hidden = false;
    input.disabled = false;
    input.readOnly = false;
    input.value = initial;
    dialog.returnValue = '';
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => {
        const ok = dialog.returnValue === 'ok';
        const val = input.value;
        resetDialogChrome();
        resolve(ok ? val : null);
      }, { once: true });
      dialog.showModal();
      input.focus();
      input.select();
      requestAnimationFrame(() => {
        if (dialog.open) {
          input.focus();
          if (initial) input.select();
        }
      });
    });
  }

  // 保留原生 dialog 的焦点限制与关闭后焦点恢复。只有确认按钮能执行任务。
  function askConfirm(message, opts = {}) {
    const dialog = $('confirm-dialog');
    const cancel = $('confirm-cancel');
    const accept = $('confirm-accept');
    if (dialog.open || dialog.oncancel || $('text-dialog').open) return Promise.resolve(false);
    const tone = opts.danger ? 'danger' : opts.tone || 'primary';
    dialog.dataset.tone = tone;
    $('confirm-title').textContent = opts.title || opts.okText || t('common.confirm');
    $('confirm-description').textContent = message;
    cancel.hidden = !!opts.notice;
    cancel.textContent = opts.cancelText || t('common.cancel');
    accept.textContent = opts.okText || t('common.confirm');
    accept.disabled = cancel.disabled = false;
    dialog.returnValue = '';
    return new Promise(resolve => {
      let busy = false;
      let outside = false;
      const dismiss = () => { if (!busy && dialog.open) dialog.close('cancel'); };
      const onBackdrop = e => {
        const r = dialog.getBoundingClientRect();
        return e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
      };
      dialog.onpointerdown = e => { outside = onBackdrop(e); };
      dialog.onclick = e => { if (outside && onBackdrop(e)) dismiss(); };
      dialog.oncancel = e => { e.preventDefault(); dismiss(); };
      dialog.onkeydown = e => {
        if (e.key === 'Enter' && (busy || e.repeat || (tone === 'danger' && e.target !== accept))) e.preventDefault();
      };
      cancel.onclick = dismiss;
      accept.onclick = async () => {
        if (busy || !dialog.open) return;
        if (!opts.run) return dialog.close('ok');
        busy = true;
        accept.disabled = cancel.disabled = true;
        dialog.setAttribute('aria-busy', 'true');
        accept.textContent = t('confirm.busy');
        try {
          await opts.run();
          dialog.close('ok');
          if (opts.success) pushNotification({ title: opts.success });
        } catch (err) {
          dialog.close('error');
          reportFailure(err);
        }
      };
      dialog.addEventListener('close', () => {
        dialog.removeAttribute('aria-busy');
        dialog.onpointerdown = dialog.onclick = dialog.oncancel = dialog.onkeydown = null;
        cancel.onclick = accept.onclick = null;
        resolve(dialog.returnValue === 'ok');
      }, { once: true });
      dialog.showModal();
      (tone === 'danger' ? cancel : accept).focus({ preventScroll: true });
    });
  }

  function confirmTask(title, message, okText, run, tone = 'danger') {
    return askConfirm(message, { title, okText, run, tone, success: t('confirm.done') });
  }

  function showNotice(message, okText = '', icon = 'warning') {
    const dialog = $('text-dialog');
    const input = $('dialog-value');
    const cancelBtn = $('dialog-cancel');
    const okBtn = $('dialog-ok');
    if (dialog.open) {
      setStatus(message);
      return Promise.resolve();
    }
    resetDialogChrome();
    setDialogIcon(icon);
    $('dialog-label').textContent = message;
    input.hidden = true;
    input.value = '';
    if (cancelBtn) cancelBtn.hidden = true;
    if (okBtn) okBtn.textContent = okText || t('common.confirm');
    dialog.returnValue = '';
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => {
        resetDialogChrome();
        resolve();
      }, { once: true });
      dialog.showModal();
      okBtn?.focus();
    });
  }

  const edits = new Drafts();
  const pendingFiles = () => edits.files(state.dirty && state.current?.filename);
  let batchSaving = false;
  function syncDraftList() {
    const files = new Set(pendingFiles());
    const all = $('save-all');
    all.hidden = !files.size;
    all.disabled = batchSaving || state.saving;
    all.textContent = t('draft.saveAll', { n: files.size });
    for (const row of $('post-list').children) {
      row.classList.toggle('has-edit', files.has(row.dataset.filename));
    }
  }

  function snapshotEditor() {
    const fields = {};
    for (const id of ['title-input','meta-category','meta-tags','meta-description']) fields[id] = $(id).value;
    return {
      post: state.current, payload: editorPayload(), fields,
      selections: cmEditor?.listSelections(), scroll: cmEditor?.getScrollInfo(),
      preview: $('preview-pane').scrollTop,
    };
  }

  async function saveAll() {
    if (batchSaving || state.saving || state.switching || publishing) return false;
    batchSaving = true;
    syncDraftList();
    try {
      const failures = await edits.flush(async (file, payload) => {
        await api('/api/posts/' + encodeURIComponent(file), { method:'PUT', body:JSON.stringify(payload) });
      });
      if (state.dirty && state.current) {
        const file = state.current.filename;
        const error = await saveCurrent(true);
        if (error) failures.push({ file, error });
      } else {
        await loadPosts().catch(reportFailure);
        await refreshGitBadge();
      }
      if (failures.length) {
        pushNotification({ type:'error', title:t('draft.failed'),
          body: failures.map(item => item.file).join(', '),
          detail: failures.map(item => item.file + ' · ' + item.error.message).join('\n') });
      }
      return !pendingFiles().length;
    } finally {
      batchSaving = false;
      syncDraftList();
    }
  }

  async function canLeave() {
    if (inFlightSave) await inFlightSave;
    if (state.saving || batchSaving || state.switching || $('pending-dialog').open) return false;
    const files = pendingFiles();
    if (!files.length) return true;
    const dialog = $('pending-dialog');
    $('pending-list').replaceChildren(...files.map(file => {
      const row = document.createElement('li');
      row.textContent = file;
      return row;
    }));
    dialog.returnValue = '';
    const choice = await new Promise(resolve => {
      dialog.onclose = () => resolve(dialog.returnValue);
      dialog.showModal();
      $('pending-cancel').focus();
    });
    if (choice === 'save') return saveAll();
    if (choice !== 'discard') return false;
    if (state.dirty && state.current) {
      try {
        if (!await openPost(state.current.filename, true)) return false;
      } catch (err) {
        // A removed file or disconnected workspace cannot be reloaded after discard.
        if (![400, 404].includes(err.status)) {
          reportFailure(err);
          return false;
        }
        state.posts = state.posts.filter(p => p.filename !== state.current.filename);
        clearArticle();
        renderStartPage();
      }
    }
    edits.clear();
    renderEditorPostList();
    syncDraftList();
    return true;
  }
  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
  function countWords(text) {
    const cleaned = (text || '').replace(/```[\s\S]*?```/g, ' ').replace(/<[^>]+>/g, ' ');
    const cjk = (cleaned.match(/[\u4e00-\u9fa5]/g) || []).length;
    const words = (cleaned.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
    return cjk + words;
  }
  function scheduleSave() {
    if (!prefs.autosave || !state.dirty) { clearTimeout(autoTimer); autoTimer = null; return; }
    if (prefs.autosave === 30 && autoTimer) return;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => {
      autoTimer = null;
      if (!state.dirty || !state.current) return;
      if (batchSaving || state.saving || state.switching || publishing || document.querySelector('dialog[open]')) return scheduleSave();
      saveCurrent();
    }, prefs.autosave * 1000);
  }

  function markDirty(flag = true) {
    state.revision++;
    const changed = state.dirty !== flag;
    state.dirty = flag;
    if (changed) syncDraftList();
    scheduleSave();
    $('save-status').textContent = t(flag ? 'ui.unsaved' : 'ui.saved');
    $('dirty-dot').classList.toggle('hidden', !flag);
  }
  async function api(url, opts = {}) {
    const { timeoutMs, signal: externalSignal, ...fetchOpts } = opts;
    let ctrl = null;
    let timer = null;
    let timedOut = false;
    const onExternalAbort = () => ctrl?.abort();
    if (timeoutMs || externalSignal) {
      ctrl = new AbortController();
      if (externalSignal) {
        if (externalSignal.aborted) ctrl.abort();
        else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
      if (timeoutMs) {
        timer = setTimeout(() => {
          timedOut = true;
          ctrl.abort();
        }, timeoutMs);
      }
    }
    let resp;
    try {
      resp = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(fetchOpts.headers || {}) },
        ...fetchOpts,
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
    } catch (err) {
      if (timedOut) {
        const timeoutErr = new Error(t('ai.timeout', { sec: Math.round(timeoutMs / 1000) }));
        timeoutErr.code = 'AI_TIMEOUT';
        throw timeoutErr;
      }
      if (err?.name === 'AbortError' && externalSignal?.aborted) {
        const abortErr = new Error(t('ai.aborted'));
        abortErr.code = 'AI_ABORTED';
        throw abortErr;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    }
    const data = await resp.json();
    if (data.error === 'POST_CHANGED') throw new Error(t('draft.conflict'));
    if (data.error === 'LOG_UNWRITABLE') throw new Error(t('runtime.logs'));
    if (data.error === 'NODE_MISSING') throw new Error(t('runtime.node'));
    if (data.error === 'GIT_MISSING') throw new Error(t('runtime.git'));
    if (data.error === 'AI_TIMEOUT') {
      const timeoutErr = new Error(t('ai.timeout', { sec: data.timeoutSec || 45 }));
      timeoutErr.code = 'AI_TIMEOUT';
      throw timeoutErr;
    }
    if (data.error === 'AI_ABORTED') {
      const abortErr = new Error(t('ai.aborted'));
      abortErr.code = 'AI_ABORTED';
      throw abortErr;
    }
    if (data.summary === 'NODE_MISSING') data.summary = data.output = t('runtime.node');
    if (!resp.ok) {
      const error = new Error(data.error || t('ui.reqFailed', { status: resp.status }));
      error.status = resp.status;
      error.code = data.error;
      error.data = data;
      throw error;
    }
    return data;
  }

  // ---------- 视图切换与平滑导航动画 ----------
  function updateRailIndicator() {
    const active = document.querySelector('#rail-items .rail-btn.is-active');
    const indicator = $('rail-indicator');
    if (!active || !indicator) return;
    const top = active.offsetTop + (active.offsetHeight - 20) / 2;
    indicator.style.transform = `translateY(${top}px)`;
    indicator.style.opacity = '1';
  }

  function switchView(view) {
    if (!state.workspaceValid && !['settings', 'ai', 'editor'].includes(view)) view = 'editor';
    if (view === state.activeView) return;
    if (state.activeView === 'posts') state.postScroll = $('view-posts').scrollTop;
    state.activeView = view;
    document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.view === view));
    document.querySelectorAll('.view-pane').forEach((p) => {
      const isTarget = p.id === `view-${view}`;
      p.classList.toggle('hidden', !isTarget);
    });
    updateRailIndicator();

    closePanels();
    closeFloatingMenu();
    closeSlashMenu();
    closeDrawer();
    $('nav-rail').classList.remove('is-hover-open');

    if (view === 'editor' && cmEditor) setTimeout(() => cmEditor.refresh(), 20);
    if (view === 'ai') syncAiPreviewPane();
    if (view === 'posts') { renderPostsDashboard(); $('view-posts').scrollTop = state.postScroll || 0; }
    if (view === 'media') loadImages();
    if (view === 'friends') loadFriends();
    if (view === 'publish') {
      // 命中同工作区快照时首帧秒显，下一帧再静默拉取最新状态，避免切页动画卡顿
      if (publishSnapshot.workspace === state.workspaceDir && publishSnapshot.gitData) {
        applyPublishSnapshot(publishSnapshot.workspace, publishSnapshot.gitData, publishSnapshot.deployData);
      }
      requestAnimationFrame(() => loadPublishCenter());
    } else closeDeploy();
    if (view === 'settings') { renderSettingsView(); loadRuntime(); }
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
        'Ctrl-S': () => saveCurrent(),
        'Cmd-S': () => saveCurrent(),
        Up: () => (handleSlashKey('ArrowUp') ? undefined : window.CodeMirror.Pass),
        Down: () => (handleSlashKey('ArrowDown') ? undefined : window.CodeMirror.Pass),
        Enter: () => (handleSlashKey('Enter') ? undefined : window.CodeMirror.Pass),
        Esc: () => { closeSlashMenu(); return window.CodeMirror.Pass; },
      },
    });

    cmEditor.on('change', () => {
      if (suppressChange) return;
      markDirty(true);
      schedulePreview();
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
      window.hoshinoDesktop.showContextMenu({ hasSelection: Boolean(activeSelection), source: 'editor', lang: window.hoshinoI18n?.getLang() || 'zh-CN' });
    });
    cmEditor.getWrapperElement().addEventListener('keyup', () => {
      if (!cmEditor.getSelection()) hideSelectionBubble();
    });

    cmEditor.getWrapperElement().addEventListener('drop', e => {
      const files = [...(e.dataTransfer?.files || [])];
      if (!files.length) return;
      e.preventDefault();
      e.stopPropagation();
      const file = files.find(item => item.type.startsWith('image/'));
      if (!file || !state.current) return;
      cmEditor.setCursor(cmEditor.coordsChar({ left:e.clientX, top:e.clientY }, 'window'));
      uploadImageFile(file, true).catch(reportFailure);
    }, true);
    cmEditor.getWrapperElement().addEventListener('paste', async (e) => {
      for (const item of e.clipboardData?.items || []) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const f = item.getAsFile();
          if (f) await uploadImageFile(f, true).catch(reportFailure);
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
    if (cmEditor) {
      const from = cmEditor.posFromIndex(startIdx);
      const to = cmEditor.posFromIndex(endIdx);
      cmEditor.replaceRange(newText, from, to, 'studio-edit');
      cmEditor.focus();
      return; // CodeMirror change 事件负责标记修改并刷新预览。
    }
    $('editor').setRangeText(newText, startIdx, endIdx, 'end');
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
      fields: [{ name: 'text', label: '名言内容', type: 'textarea', placeholder: '写下你想引用的名言或金句...' }],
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
        const url = v.url || 'https://example.com';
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
    $('card-modal-title').textContent = range ? t('ui.editCompTitle', { title: cfg.title }) : t('ui.insertCompTitle', { title: cfg.title });
    $('card-modal-submit').textContent = range ? t('ui.saveEdit') : t('ui.insertBtn');
    $('delete-card-modal')?.classList.toggle('hidden', !range);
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

  // ---------- 斜杠快捷菜单 ----------
  const SLASH_ITEMS = [
    { key: 'note', label: '提示框', desc: '信息 / 警告 / 结论', kind: 'builder' },
    { key: 'quot', label: '引用块', desc: '居中引言', kind: 'builder' },
    { key: 'link-card', label: '外链卡片', desc: '标题与链接', kind: 'builder' },
    { key: 'fold', label: '折叠块', desc: '可展开详情', kind: 'builder' },
    { key: 'compare', label: '双栏对比', desc: '并排对照', kind: 'builder' },
    { key: 'okr', label: '进度卡片', desc: '目标与进度条', kind: 'builder' },
    { key: 'game-card', label: '评分卡片', desc: '封面与短评', kind: 'builder' },
    { key: 'heimu', label: '剧透遮罩', desc: '悬停显示', kind: 'snippet' },
    { key: 'mark-yellow', label: '高亮', desc: '重点标记', kind: 'snippet' },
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
    $('slash-menu').querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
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
    if (item.key === 'math-block' && slashRange) {
      const range = { start: cmEditor.indexFromPos(slashRange.from), end: cmEditor.indexFromPos(slashRange.to) };
      closeSlashMenu();
      openMathEditor(true, range);
      return;
    }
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
      menu.classList.remove('hidden');
      placePopup(menu, { getBoundingClientRect: () => coords }, false, 280);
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
  const renderMarkdown = createPreview(window.marked, window.katex);
  const mathTemplates = {
    fraction: '\\frac{a}{b}', root: '\\sqrt{x}', integral: '\\int_{0}^{1} x\\,dx',
    sum: '\\sum_{i=1}^{n} i', matrix: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
  };
  let mathEdit = null;
  let mathFrame = 0;

  function previewEquation() {
    cancelAnimationFrame(mathFrame);
    mathFrame = 0;
    const output = $('math-output');
    const input = $('math-source').value.trim();
    const large = $('math-form').elements['math-mode'].value === 'display';
    try {
      if (!input) throw new Error(t('math.empty'));
      if (/(^|[^\\])(?:\\\\)*\$/.test(input) || (!large && input.includes('\n'))) {
        throw new Error(t('math.invalid'));
      }
      window.katex.render(input, output, { ...mathOptions, displayMode: large, throwOnError: true });
      output.classList.remove('is-error');
      $('math-apply').disabled = false;
      return true;
    } catch (err) {
      output.classList.add('is-error');
      output.textContent = err.message;
      $('math-apply').disabled = true;
      return false;
    }
  }

  function openMathEditor(large, range = null) {
    const source = getEditorValue();
    const editor = $('editor');
    const start = range?.start ?? (cmEditor ? cmEditor.indexFromPos(cmEditor.getCursor('from')) : editor.selectionStart);
    const end = range?.end ?? (cmEditor ? cmEditor.indexFromPos(cmEditor.getCursor('to')) : editor.selectionEnd);
    mathEdit = { source, start, end, range, post: state.current };
    const input = $('math-source');
    const selected = range ? range.text?.trim() : source.slice(start, end);
    input.value = selected || (large ? '\\int_{0}^{1} f(x)\\,dx' : '\\frac{1}{n}');
    $('math-form').elements['math-mode'].value = large ? 'display' : 'inline';
    hideSelectionBubble();
    closePanels();
    $('math-dialog').showModal();
    input.select();
    previewEquation();
  }

  function initMathEditor() {
    const dialog = $('math-dialog');
    const input = $('math-source');
    const form = $('math-form');
    form.oninput = () => {
      if (!mathFrame) mathFrame = requestAnimationFrame(previewEquation);
    };
    dialog.onkeydown = e => {
      e.stopPropagation();
      if (e.isComposing || !(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'Enter') { e.preventDefault(); form.requestSubmit(); }
      if (e.key.toLowerCase() === 's') e.preventDefault();
    };
    dialog.onclose = () => {
      cancelAnimationFrame(mathFrame);
      mathFrame = 0;
      mathEdit = null;
    };
    $('math-cancel').onclick = () => dialog.close();
    for (const btn of dialog.querySelectorAll('[data-template]')) {
      btn.onclick = () => {
        input.setRangeText(mathTemplates[btn.dataset.template], input.selectionStart, input.selectionEnd, 'end');
        input.focus();
        previewEquation();
      };
    }
    form.onsubmit = e => {
      e.preventDefault();
      if (!mathEdit || !previewEquation()) return;
      const { source, post, start, end, range } = mathEdit;
      if (post !== state.current || source !== getEditorValue()) {
        $('math-output').textContent = t('math.changed');
        return;
      }
      const large = form.elements['math-mode'].value === 'display';
      const value = input.value.trim();
      let text;
      if (range?.math && large === range.large) {
        const marker = large ? '$$' : '$';
        const original = range.text;
        text = marker + original.slice(0, original.length - original.trimStart().length)
          + value + original.slice(original.trimEnd().length) + marker;
      } else if (large) {
        const before = start && source[start - 1] !== '\n' ? '\n\n' : '';
        const after = end < source.length && source[end] !== '\n' ? '\n\n' : '';
        text = before + '$$\n' + value + '\n$$' + after;
      } else {
        // 拖动卡片后光标可能紧贴 HTML 结束标签，需要另起一段才能渲染行内公式。
        const afterCard = !range && /<\/(?:div|section|details|figure)>[ \t]*\n?$/i.test(source.slice(0, start));
        const gap = afterCard ? (source[start - 1] === '\n' ? '\n' : '\n\n') : '';
        text = gap + '$' + value + '$';
      }
      dialog.close();
      if (source.slice(start, end) !== text) replaceSourceRange(start, end, text);
    };
  }

  let previewDebounceTimer = 0;
  function schedulePreview() {
    clearTimeout(previewDebounceTimer);
    previewDebounceTimer = setTimeout(() => {
      previewDebounceTimer = 0;
      updatePreview();
    }, 80);
  }

  function normalizeBlockHtml(html) {
    return String(html || '')
      .replace(/\sdata-pv-block="\d+"/g, '')
      .replace(/\sdata-media="\d+"/g, '')
      .replace(/\sdata-source-(?:line|start|end)="\d+"/g, '');
  }

  function syncSourceAttrs(targetNode, freshNode) {
    for (const attr of ['data-source-line', 'data-source-start', 'data-source-end']) {
      if (freshNode.hasAttribute(attr)) targetNode.setAttribute(attr, freshNode.getAttribute(attr));
      else targetNode.removeAttribute(attr);
    }
  }

  function syncBlockIndices(targetNode, freshNode) {
    if (targetNode.nodeType !== 1 || freshNode.nodeType !== 1) return;
    if (freshNode.hasAttribute('data-pv-block')) {
      targetNode.setAttribute('data-pv-block', freshNode.getAttribute('data-pv-block'));
    } else {
      targetNode.removeAttribute('data-pv-block');
    }
    if (freshNode.hasAttribute('data-media')) {
      targetNode.setAttribute('data-media', freshNode.getAttribute('data-media'));
    } else {
      targetNode.removeAttribute('data-media');
    }
    syncSourceAttrs(targetNode, freshNode);
    const oldMedias = targetNode.querySelectorAll('.preview-media[data-media]');
    const newMedias = freshNode.querySelectorAll('.preview-media[data-media]');
    if (oldMedias.length === newMedias.length) {
      for (let i = 0; i < oldMedias.length; i++) {
        oldMedias[i].setAttribute('data-media', newMedias[i].getAttribute('data-media'));
      }
    }
    const oldSources = targetNode.querySelectorAll('[data-source-line]');
    const newSources = freshNode.querySelectorAll('[data-source-line]');
    if (oldSources.length === newSources.length) {
      for (let i = 0; i < oldSources.length; i++) {
        syncSourceAttrs(oldSources[i], newSources[i]);
      }
    }
  }

  function patchPreviewDom(previewEl, html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const newNodes = [...tpl.content.childNodes];

    // 1. 建立旧顶层块指纹池（忽略块/媒体索引，插入段落时后续图片块可直接原节点复用零闪烁）
    const oldNodes = [...previewEl.childNodes];
    const pool = new Map();
    const loadedImgs = new Map();
    for (const node of oldNodes) {
      const key = node.__pvNormKey;
      if (key) {
        if (!pool.has(key)) pool.set(key, []);
        pool.get(key).push(node);
      }
      if (node.nodeType === 1) {
        const imgs = node.tagName === 'IMG' ? [node] : [...node.querySelectorAll('img')];
        for (const img of imgs) {
          const src = img.getAttribute('src');
          if (src && img.complete && img.naturalWidth > 0) {
            if (!loadedImgs.has(src)) loadedImgs.set(src, []);
            loadedImgs.get(src).push(img);
          }
        }
      }
    }

    const reused = new Set();
    const resolved = newNodes.map((fresh) => {
      const raw = fresh.nodeType === 1 ? fresh.outerHTML : fresh.textContent || '';
      const normKey = fresh.nodeType === 1 ? `E:${normalizeBlockHtml(raw)}` : `T:${raw}`;
      const bucket = pool.get(normKey);
      if (bucket && bucket.length) {
        const existing = bucket.shift();
        syncBlockIndices(existing, fresh);
        reused.add(existing);
        return existing;
      }
      fresh.__pvNormKey = normKey;
      return fresh;
    });

    // 2. 对发生变化的块，从被淘汰旧节点中挽救同 src 已解码 <img>，彻底杜绝打字闪图
    const availableImgs = new Map();
    for (const [src, list] of loadedImgs.entries()) {
      const free = list.filter((img) => {
        let cur = img;
        while (cur && cur.parentNode !== previewEl) cur = cur.parentNode;
        return !cur || !reused.has(cur);
      });
      if (free.length) availableImgs.set(src, free);
    }
    for (const node of resolved) {
      if (reused.has(node) || node.nodeType !== 1) continue;
      const imgs = node.tagName === 'IMG' ? [node] : [...node.querySelectorAll('img')];
      for (const freshImg of imgs) {
        const src = freshImg.getAttribute('src');
        const freeList = src && availableImgs.get(src);
        if (!freeList || !freeList.length) continue;
        const oldImg = freeList.shift();
        for (const attr of [...oldImg.attributes]) {
          if (attr.name !== 'src' && !freshImg.hasAttribute(attr.name)) oldImg.removeAttribute(attr.name);
        }
        for (const attr of [...freshImg.attributes]) {
          if (attr.name !== 'src') oldImg.setAttribute(attr.name, attr.value);
        }
        freshImg.replaceWith(oldImg);
      }
    }

    // 3. 最小化移动/插入，未变化节点留在原地不动
    let cursor = previewEl.firstChild;
    for (const node of resolved) {
      if (node === cursor) {
        cursor = cursor.nextSibling;
      } else {
        previewEl.insertBefore(node, cursor);
      }
    }
    while (cursor) {
      const next = cursor.nextSibling;
      cursor.remove();
      cursor = next;
    }
  }

  function updatePreview() {
    clearTimeout(previewDebounceTimer);
    previewDebounceTimer = 0;
    const md = getEditorValue();
    const title = $('title-input').value || t('editor.untitled');
    const desc = $('meta-description').value || '';
    const cover = $('meta-cover').value || '';

    const bannerEl = $('preview-banner');
    if (cover) {
      bannerEl.classList.remove('hidden');
      const nextBg = `url('${cover}')`;
      if (bannerEl.style.backgroundImage !== nextBg) bannerEl.style.backgroundImage = nextBg;
      const nextBannerHtml = `<h1>${escapeHtml(title)}</h1>${desc ? `<p>${escapeHtml(desc)}</p>` : ''}`;
      if (bannerEl.innerHTML !== nextBannerHtml) bannerEl.innerHTML = nextBannerHtml;
    } else {
      bannerEl.classList.add('hidden');
    }

    const previewEl = $('preview-content');
    const { html, media, blocks } = renderMarkdown(md);
    patchPreviewDom(previewEl, html);

    previewEl.querySelectorAll('.tab-group').forEach((group) => {
      const btns = group.querySelectorAll('.tab-btn');
      const panels = group.querySelectorAll('.tab-panel');
      btns.forEach((btn, i) => {
        btn.onclick = () => {
          btns.forEach((b, j) => b.classList.toggle('is-active', j === i));
          panels.forEach((p, j) => p.classList.toggle('is-active', j === i));
        };
      });
    });

    // 区间仅在生成该预览的正文版本内有效，重绘后旧拖动不能写回。
    let dragging = null;
    let indicator = null;
    function clearDrop() {
      indicator?.classList.remove('drop-target-before', 'drop-target-after');
      indicator = null;
    }
    function bindMove(node, resolveRange, kind) {
      node.draggable = true;
      node.ondragstart = e => {
        e.stopPropagation();
        const range = resolveRange();
        if (md !== getEditorValue() || !range) { e.preventDefault(); return; }
        dragging = { range };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('application/x-studio-preview', kind);
        if (kind !== 'card') {
          const ghost = node.cloneNode(true);
          ghost.className = 'preview-ghost';
          document.body.appendChild(ghost);
          e.dataTransfer.setDragImage(ghost, 12, 12);
          requestAnimationFrame(() => ghost.remove());
        }
        node.classList.add('is-dragging');
      };
      node.ondragend = () => {
        node.classList.remove('is-dragging');
        clearDrop();
        dragging = null;
      };
    }
    for (const node of previewEl.querySelectorAll('.preview-media[data-media]')) {
      const range = media[node.dataset.media];
      if (!range) continue;
      node.dataset.tip = t(range.math ? 'math.edit' : 'math.drag');
      node.querySelector('img')?.setAttribute('draggable', 'false');
      bindMove(node, () => range, range.math ? 'math' : 'image');
      if (range.math) {
        node.tabIndex = 0;
        node.setAttribute('role', 'button');
        node.setAttribute('aria-label', t('math.edit') + ' · ' + range.text);
        node.ondblclick = e => {
          e.preventDefault();
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
          openMathEditor(range.large, range);
        };
        node.onkeydown = e => {
          if (e.key === 'Enter') { e.preventDefault(); openMathEditor(range.large, range); }
        };
      }
    }

    Object.entries(CARD_BUILDERS).forEach(([type, cfg]) => {
      const nodes = previewEl.querySelectorAll(`.${cfg.cls}`);
      nodes.forEach((node, idx) => {
        node.classList.add('preview-editable');
        node.setAttribute('draggable', 'true');
        node.dataset.cardType = type;
        node.dataset.cardIdx = String(idx);

        node.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          const range = findNthHtmlBlock(getEditorValue(), cfg.tag, cfg.cls, idx);
          if (!range) {
            setStatus(t('ui.compNotFound'));
            return;
          }
          openCardBuilder(type, cfg.extract(node), range);
        };

        bindMove(node, () => findNthHtmlBlock(md, cfg.tag, cfg.cls, idx), 'card');
      });
    });

    function destination(e) {
      const el = e.target.closest('.preview-media[data-media], [data-pv-block], [data-card-type]');
      if (!el || !previewEl.contains(el)) return null;
      const item = media[el.dataset.media];
      let target = blocks[el.dataset.pvBlock] || item?.block;
      if (!target && el.dataset.cardType) {
        const cfg = CARD_BUILDERS[el.dataset.cardType];
        target = cfg && findNthHtmlBlock(md, cfg.tag, cfg.cls, Number(el.dataset.cardIdx));
      }
      if (!target) return null;
      // 同段内连续插入的独立图片也可逐张排序。
      if (item && !item.linked && (item.start === 0 || md[item.start - 1] === '\n')
          && (item.end === md.length || md[item.end] === '\n')) target = item;
      const rect = el.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      const position = after ? target.end : target.start;
      const src = dragging.range.linked || dragging.range;
      if (position >= src.start && position <= src.end) return null;
      return { el, target, after };
    }
    previewEl.ondragover = e => {
      if (!dragging) return;
      e.preventDefault();
      const dest = destination(e);
      if (!dest) return clearDrop();
      const cls = dest.after ? 'drop-target-after' : 'drop-target-before';
      if (indicator === dest.el && indicator.classList.contains(cls)) return;
      clearDrop();
      indicator = dest.el;
      indicator.classList.add(cls);
    };
    previewEl.ondragleave = e => {
      if (!previewEl.contains(e.relatedTarget)) clearDrop();
    };
    previewEl.ondrop = e => {
      if (!dragging) return;
      e.preventDefault();
      const dest = destination(e);
      const { range } = dragging;
      dragging = null;
      clearDrop();
      if (!dest || md !== getEditorValue()) return;
      const change = moveSource(md, range, dest.target, dest.after);
      if (!change) return;
      replaceSourceRange(change.start, change.end, change.text);
      setStatus(t('math.moved'));
    };

    $('status-words').textContent = `${countWords(md)} ${t('ui.wordUnit')}`;
    if (state.activeView === 'ai') syncAiPreviewPane();
  }

  // ---------- 文章排序、写作台列表与总览 ----------
  function sortPostList(list) {
    const dir = state.sortDesc ? -1 : 1;
    return [...list].sort((a, b) => {
      if (state.sortBy === 'words') return ((a.words || 0) - (b.words || 0)) * dir;
      if (state.sortBy === 'section') {
        const sc = String(a.section || '').localeCompare(String(b.section || '')) * dir;
        return sc || String(a.title || '').localeCompare(String(b.title || ''));
      }
      if (state.sortBy === 'created') {
        return (new Date(a.pubDate || 0).getTime() - new Date(b.pubDate || 0).getTime()) * dir;
      }
      const ta = new Date(a.updatedDate || a.pubDate || 0).getTime();
      const tb = new Date(b.updatedDate || b.pubDate || 0).getTime();
      return (ta - tb) * dir;
    });
  }

  async function loadPosts(openFirst = false) {
    const workspace = state.workspaceDir;
    const data = await api('/api/posts');
    if (workspace !== state.workspaceDir) return;
    state.posts = data.posts || [];
    state.stats = data.stats || null;
    renderEditorPostList();
    if (state.activeView === 'posts') renderPostsDashboard();
    if (openFirst && !state.current && state.posts.length > 0) {
      await openPost(state.posts[0].filename);
    }
    renderStartPage();
  }

  // 分支、同步和还原可能改写磁盘上的文章。编辑中的内容始终留在编辑器内。
  async function reloadAfterGitChange() {
    const workspace = state.workspaceDir;
    const current = state.current;
    await loadPosts(true);
    if (!current || workspace !== state.workspaceDir || current !== state.current) return;
    if (state.dirty || state.saving) {
      setStatus(t('ui.wsUpdatedKeep'));
      return;
    }
    if (state.posts.some(p => p.filename === current.filename)) await openPost(current.filename, true);
    else {
      clearArticle();
      if (state.posts.length) await openPost(state.posts[0].filename);
      renderStartPage();
    }
  }

  function sectionName(section) {
    return ['blog', 'gaming', 'dev', 'learning'].includes(section) ? t('posts.' + section) : section;
  }

  function postDate(post) {
    const date = new Date(post.updatedDate || post.pubDate);
    return date.getTime() > 0 ? date.toLocaleDateString(document.documentElement.lang, {
      year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
      month: 'short', day: 'numeric',
    }) : '—';
  }

  function matchesPost(post, query) {
    return !query || [post.title, post.section, sectionName(post.section), ...post.tags]
      .some((v) => v.toLowerCase().includes(query));
  }

  function postTitleHtml(post) {
    const title = escapeHtml(post.title);
    if (!post.sticky) return title;
    return `<span role="img" aria-label="${t('ui.pin')}" style="display:inline-flex;vertical-align:-0.17em;margin-inline-end:5px;color:var(--studio-accent)">${ICON_SVG.pinOff}</span>${title}`;
  }

  function renderEditorPostList() {
    const q = $('search-posts').value.trim().toLowerCase();
    const host = $('post-list');
    const scroll = host.scrollTop;
    const listed = [...state.posts];
    // Keep a deleted file reachable until the user has recovered or discarded the text.
    for (const filename of pendingFiles()) {
      if (listed.some(post => post.filename === filename)) continue;
      const post = edits.get(filename)?.post || state.current;
      if (post) listed.push({ ...post.frontmatter, filename });
    }
    host.innerHTML = sortPostList(listed.filter((p) => matchesPost(p, q))).map((post) => `
      <button class="post-item ${state.current?.filename === post.filename ? 'is-active' : ''}" data-filename="${escapeHtml(post.filename)}" data-tip="${escapeHtml(post.title)}">
        <span class="post-item-title">${postTitleHtml(post)}</span>
        <span class="draft-caption">${escapeHtml(t('ui.unsaved'))}</span>
        <span class="post-item-meta">${post.draft ? `<span class="post-state draft">${t('posts.draft')}</span>` : escapeHtml(sectionName(post.section))} · ${postDate(post)}</span>
      </button>`).join('') || `<p class="muted empty-message">${t('ui.none')}</p>`;
    host.scrollTop = scroll;
    syncDraftList();
  }

  let activeFloatingMenu = null;
  let menuAnchor = null;
  let workspaceMenuRequest = 0;
  function closeFloatingMenu(focus = false) {
    workspaceMenuRequest++;
    activeFloatingMenu?.remove();
    activeFloatingMenu = null;
    if (menuAnchor) {
      menuAnchor.classList.remove('is-open');
      menuAnchor.setAttribute('aria-expanded', 'false');
    }
    if (focus) menuAnchor?.focus({ preventScroll: true });
    menuAnchor = null;
    document.querySelectorAll('.cselect-trigger.is-open, [aria-expanded="true"].is-open').forEach((el) => {
      el.classList.remove('is-open');
      el.setAttribute('aria-expanded', 'false');
    });
  }

  function placePopup(menu, anchor, alignRight = false, limit = Infinity) {
    const rect = anchor.getBoundingClientRect();
    const below = innerHeight - rect.bottom - 18;
    const above = rect.top - 18;
    menu.style.maxHeight = Math.min(limit, Math.max(below, above)) + 'px';
    const left = alignRight ? rect.right - menu.offsetWidth : rect.left;
    menu.style.left = Math.max(12, Math.min(left, innerWidth - menu.offsetWidth - 12)) + 'px';
    menu.style.top = (menu.offsetHeight <= below || below >= above
      ? rect.bottom + 6 : rect.top - menu.offsetHeight - 6) + 'px';
  }

  function showMenu(menu, anchor, right = false, limit) {
    menu.classList.add('glass-surface');
    trackGlass(menu);
    document.body.appendChild(menu);
    activeFloatingMenu = menu;
    menuAnchor = anchor;
    anchor?.classList.add('is-open');
    anchor?.setAttribute('aria-expanded', 'true');
    placePopup(menu, anchor, right, limit);
    const search = menu.querySelector('input[type=search]');
    if (search) return search.focus({ preventScroll:true });
    const selected = menu.querySelector('.is-selected') || menu.querySelector('button');
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: 'nearest' });
  }

  const panels = { 'meta-panel': 'toggle-meta-btn', 'component-popover': 'component-menu-btn' };
  function closePanels(focus = false) {
    for (const [panel, trigger] of Object.entries(panels)) {
      if (focus && !$(panel).classList.contains('hidden')) $(trigger).focus();
      $(panel).classList.add('hidden');
      $(trigger).classList.remove('is-open');
      $(trigger).setAttribute('aria-expanded', 'false');
    }
  }

  function togglePanel(id) {
    const opening = $(id).classList.contains('hidden');
    closeFloatingMenu();
    closePanels();
    if (!opening) return;
    const anchor = $(panels[id]);
    $(id).classList.remove('hidden');
    $(id).scrollTop = 0;
    anchor.classList.add('is-open');
    anchor.setAttribute('aria-expanded', 'true');
    placePopup($(id), anchor, id === 'meta-panel');
    $(id).querySelector('button, input')?.focus({ preventScroll: true });
  }

  function postActionIcon(action) {
    if (action === 'toggle-sticky') return ICON_SVG.pinOff;
    const paths = {
      folder: 'M3 18V5a1 1 0 0 1 1-1h5l2 3h8a1 1 0 0 1 1 1v2M3 19l3-8h16l-3 8H3z',
      chevron: 'M5 9l7 7 7-7',
      openwith: 'M14 4h6v6m0-6L10 14M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4',
      touch: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 3v4m8-4v4M4 10h16M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1',
      'toggle-draft': 'M13 3H5v18h14v-6M10 13l9-9 2 2-9 9-3 1z',
      delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
    };
    const extraCls = action === 'chevron' ? ' dropdown-arrow' : '';
    return `<svg class="ui-ico${extraCls}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[action]}"/></svg>`;
  }

  function formatLines(kind) {
    if (!cmEditor) return;
    const start = cmEditor.getCursor('from');
    const end = cmEditor.getCursor('to');
    const last = end.line - Number(end.line > start.line && end.ch === 0);
    const from = { line: start.line, ch: 0 };
    const to = { line: last, ch: cmEditor.getLine(last).length };
    const lines = cmEditor.getRange(from, to).split('\n').map((line, i) => {
      if (typeof kind === 'number') {
        return (kind ? '#'.repeat(kind) + ' ' : '') + line.replace(/^ {0,3}#{1,6}(?:[ \t]+|$)/, '');
      }
      if (kind === 'quote') return '> ' + line;
      return (kind === 'ol' ? (i + 1) + '. ' : '- ') + line.replace(/^([-+*]|\d+\.)\s+/, '');
    });
    cmEditor.replaceRange(lines.join('\n'), from, to);
    cmEditor.focus();
  }

  function formatMenu(anchor, headings) {
    if (menuAnchor === anchor) return closeFloatingMenu();
    closeFloatingMenu();
    closePanels();
    const menu = document.createElement('div');
    menu.className = 'floating-menu';
    for (const kind of headings ? [0, 1, 2, 3, 4, 5, 6] : ['quote', 'ul', 'ol', 'link']) {
      const button = document.createElement('button');
      button.className = 'floating-menu-item';
      button.textContent = headings && kind ? 'H' + kind + ' · ' + t('editor.heading') : t('fmt.' + (kind || 'body'));
      button.onclick = () => {
        closeFloatingMenu();
        if (kind === 'link') insertAtCursor('[' + (getEditorSelection() || t('fmt.link')) + '](https://)');
        else formatLines(kind);
      };
      menu.appendChild(button);
    }
    showMenu(menu, anchor);
  }

  function initListWidth() {
    const grip = $('list-grip');
    const key = 'hoshino-studio-list-width';
    let preferred = Number(localStorage.getItem(key)) || 224;
    let frame = 0;
    const limit = () => Math.min(420, Math.max(200, $('sidebar').parentElement.clientWidth - 660));
    function resize() {
      frame = 0;
      const max = limit();
      const width = Math.round(Math.max(200, Math.min(max, preferred)));
      grip.setAttribute('aria-valuemax', max);
      grip.setAttribute('aria-valuenow', width);
      $('sidebar').style.setProperty('--list-width', width + 'px');
      cmEditor?.refresh();
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(resize);
    }
    function set(width) {
      preferred = Math.round(Math.max(200, Math.min(limit(), width)));
      queue();
    }
    let changed = false;
    window.hoshinoDesktop?.getWindowState?.().then(st => {
      if (!changed && st?.listWidth) { preferred = st.listWidth; queue(); }
    });
    const save = () => {
      changed = true;
      localStorage.setItem(key, String(preferred));
      window.hoshinoDesktop?.setListWidth?.(preferred).catch(() => {});
    };
    grip.onpointerdown = e => {
      if (e.button === 0) grip.setPointerCapture(e.pointerId);
    };
    grip.onpointermove = e => {
      if (grip.hasPointerCapture(e.pointerId)) set(e.clientX - $('sidebar').getBoundingClientRect().left);
    };
    grip.onlostpointercapture = save;
    grip.ondblclick = () => { set(224); save(); };
    grip.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      set(Math.min(limit(), preferred) + (e.key === 'ArrowRight' ? 10 : -10));
      save();
    };
    new ResizeObserver(queue).observe($('sidebar').parentElement);
    resize();
  }

  function openMore(anchor, post, opening) {
    if (menuAnchor === anchor) return closeFloatingMenu();
    closeFloatingMenu();
    const menu = document.createElement('div');
    menu.className = 'floating-menu post-actions-menu';
    const choices = opening ? [
      ['folder', 'ui.folder'], ['openwith', 'ui.other'],
    ] : [
      ['toggle-sticky', post.sticky ? 'ui.unpin' : 'ui.pin'], ['touch', 'ui.touch'],
      ['toggle-draft', post.draft ? 'ui.ready' : 'ui.draft'], ['delete', 'common.delete'],
    ];
    for (const [act, label] of choices) {
      const item = document.createElement('button');
      item.className = 'floating-menu-item';
      item.innerHTML = postActionIcon(act) + escapeHtml(t(label));
      if (act === 'touch') item.dataset.tip = t('ui.touchHelp');
      if (act === 'delete') item.classList.add('danger-action');
      item.onclick = () => {
        closeFloatingMenu(true);
        postAction(act, post).catch((err) => showNotice(err.message));
      };
      menu.appendChild(item);
    }
    showMenu(menu, anchor, true);
  }

  async function postAction(action, post) {
    const file = post.filename;
    const path = '/api/posts/' + encodeURIComponent(file);
    const current = state.current?.filename === file;
    const desktop = window.hoshinoDesktop;
    if (action === 'edit') {
      if (current || await openPost(file)) switchView('editor');
      return;
    }
    const open = { open: desktop?.openPath, folder: desktop?.showInFolder, openwith: desktop?.openWithSystem };
    if (Object.hasOwn(open, action)) {
      if (!await open[action]?.(post.filePath)) await showNotice(t('fmt.failed'));
      return;
    }
    if (edits.has(file) || batchSaving || (current && (state.dirty || state.saving))) {
      await showNotice(t('dialog.saveBeforeAction'));
      return;
    }
    const ws = state.workspaceDir;
    const apply = () => api(action === 'delete' ? path : path + '/' + action, { method: action === 'delete' ? 'DELETE' : 'POST' });
    if (action === 'delete') {
      if (!await confirmTask(t('confirm.deletePost'), t('dialog.confirmDeletePost', { title: post.title, file }), t('common.delete'), apply)) return;
    } else if (action === 'touch') {
      if (!await confirmTask(post.title, t('ui.touchHelp'), t('common.confirm'), apply, 'primary')) return;
    } else await apply();
    if (state.workspaceDir !== ws) return;
    if (state.current?.filename === file && !state.dirty && !state.saving) {
      if (action === 'delete') clearArticle();
      else await openPost(file, true);
    }
    await loadPosts(true);
    await refreshGitBadge();
  }

  function renderPostsDashboard() {
    const query = $('dash-search').value.trim().toLowerCase();
    const section = $('dash-section').value;
    const status = $('dash-status').value;
    const list = sortPostList(state.posts.filter((p) =>
      (status === 'all' || (status === 'draft') === p.draft) &&
      (section === 'all' || p.section === section) && matchesPost(p, query)
    ));
    const drafts = list.filter(p => p.draft).length;
    $('posts-summary').textContent = `${list.length} ${t('ui.count')} · ${t('posts.draft')} ${drafts} · ${t('ui.words')} ${list.reduce((n, p) => n + p.words, 0).toLocaleString()}`;
    const header = ['title','topic','status','date','words'].map(k => `<span>${t('ui.' + k)}</span>`).join('');
    $('dash-posts-grid').innerHTML = `<div class="dash-post-row dash-head">${header}</div>` +
      (list.map(p => `
        <div class="dash-post-row" data-file="${escapeHtml(p.filename)}">
          <button class="dash-title" data-act="edit" data-tip="${escapeHtml(p.title)} · ${escapeHtml(p.filename)}">${postTitleHtml(p)}</button>
          <span>${escapeHtml(sectionName(p.section))}</span>
          <span class="post-state ${p.draft ? 'draft' : ''}">${t(p.draft ? 'posts.draft' : 'posts.published')}</span>
          <span>${postDate(p)}</span><span>${p.words.toLocaleString()}</span>
          <div class="dash-actions">
            <div class="open-group"><button class="btn" data-act="open">${postActionIcon('openwith')}${t('ui.open')}</button>
            <button class="btn" data-act="open-menu" aria-haspopup="true" aria-label="${t('ui.other')}">${postActionIcon('chevron')}</button></div>
            <button class="icon-btn" data-act="more" aria-label="${t('ui.more')}" data-tip="${t('ui.more')}">•••</button>
          </div>
        </div>`).join('') || `<div class="muted empty-message">${t('ui.none')}</div>`);
  }

  function clearArticle() {
    state.current = null;
    setAiQuote(null);
    ++state.openId;
    markDirty(false);
    $('title-input').value = '';
    setEditorValue('');
    $('preview-content').replaceChildren();
    $('preview-banner').classList.add('hidden');
    closePanels();
  }

  function setSelectValue(id, value) {
    const select = $(id);
    if (value && !Array.from(select.options).some(opt => opt.value === value)) {
      select.add(new Option(value, value));
    }
    select.value = value;
    syncCustomSelectLabel(select);
  }

  async function openPost(filename, refresh = false) {
    if (inFlightSave) await inFlightSave;
    if (state.saving || batchSaving) return false;
    if (state.current?.filename === filename && !refresh) { closeDrawer(); return true; }
    const revision = state.revision;
    const id = ++state.openId;
    const edit = edits.get(filename);
    const post = edit?.post || (await api('/api/posts/' + encodeURIComponent(filename))).post;
    if (!post || id !== state.openId || state.revision !== revision || batchSaving || state.saving) return false;
    if (state.dirty && state.current && state.current.filename !== filename) edits.hold(snapshotEditor());
    edits.take(filename);
    clearTimeout(autoTimer);
    autoTimer = null;
    closeDrawer();
    closePanels();
    setAiQuote(null);
    state.current = post;
    const fm = edit?.payload.frontmatter || post.frontmatter;
    $('title-input').value = fm.title || '';
    setSelectValue('meta-section', fm.section || 'blog');
    $('meta-category').value = fm.category || '';
    $('meta-tags').value = (fm.tags || []).join(', ');
    setSelectValue('meta-cover', fm.cover || '');
    $('meta-description').value = fm.description || '';
    $('meta-math').checked = Boolean(fm.math);
    $('meta-touch-updated').checked = prefs.updated;
    $('meta-sticky').checked = Number(fm.sticky) > 0;
    $('meta-file-info').textContent = post.filename + (fm.abbrlink ? ` · /posts/${fm.abbrlink}/` : '');
    setEditorValue(edit?.payload.content ?? post.content ?? '');
    const draft = edit && edit.payload.mode !== 'keep' ? edit.payload.mode === 'draft' : fm.draft;
    setSelectValue('article-state', draft ? 'draft' : 'ready');
    if (edit) {
      for (const [key, value] of Object.entries(edit.fields)) $(key).value = value;
      $('meta-touch-updated').checked = edit.payload.touchUpdated;
      if (edit.selections) cmEditor.setSelections(edit.selections);
      requestAnimationFrame(() => {
        if (state.openId !== id) return;
        if (edit.scroll) cmEditor.scrollTo(edit.scroll.left, edit.scroll.top);
        $('preview-pane').scrollTop = edit.preview;
      });
    }
    markDirty(!!edit);
    syncDraftList();
    // 仅切换高亮状态，不重建 DOM，彻底避免切换文章时列表跳动
    const existingItems = $('post-list').querySelectorAll('.post-item');
    if (existingItems.length) {
      existingItems.forEach((el) => el.classList.toggle('is-active', el.dataset.filename === post.filename));
    } else {
      renderEditorPostList();
    }
    updatePreview();
    syncAllCustomSelects();
    renderStartPage();
    maybeShowPreviewJumpHint();
    return true;
  }

  function editorPayload() {
    const draft = $('article-state').value === 'draft';
    const mode = draft === state.current.frontmatter.draft ? 'keep' : draft ? 'draft' : 'publish';
    const fm = state.current.frontmatter || {};
    const tags = $('meta-tags').value.split(/[,，]+/).map((t) => t.trim()).filter(Boolean);
    return {
      expectedVersion: state.current.sourceVersion,
      frontmatter: {
        ...fm,
        title: $('title-input').value.trim(),
        section: $('meta-section').value,
        category: $('meta-category').value.trim() || '随笔',
        topic: $('meta-category').value.trim() === fm.category ? fm.topic : $('meta-category').value.trim(),
        tags,
        cover: $('meta-cover').value,
        banner: $('meta-cover').value === fm.cover ? fm.banner : $('meta-cover').value,
        description: $('meta-description').value.trim(),
        math: $('meta-math').checked,
        sticky: $('meta-sticky').checked ? fm.sticky || 10 : 0,
      },
      content: getEditorValue(),
      mode,
      touchUpdated: $('meta-touch-updated').checked,
    };
  }

  let inFlightSave = null;
  async function saveCurrent(fromBatch = false) {
    if (!state.current || state.saving || state.switching || (batchSaving && fromBatch !== true) ||
        document.querySelector('dialog[open]')) return;
    const current = state.current;
    const revision = state.revision;
    const payload = editorPayload();
    state.saving = true;
    let unlock;
    inFlightSave = new Promise(resolve => { unlock = resolve; });
    syncDraftList();
    $('save-post').disabled = true;
    $('save-status').textContent = t('ui.saving');
    try {
      const { post } = await api(`/api/posts/${encodeURIComponent(current.filename)}`, {
        method: 'PUT', body: JSON.stringify(payload),
      });
      if (state.current !== current) return;
      state.current = post;
      markDirty(revision !== state.revision);
    } catch (err) {
      markDirty();
      clearTimeout(autoTimer);
      autoTimer = null;
      $('save-status').textContent = t('ui.retry');
      setStatus(err.message);
      return err;
    } finally {
      state.saving = false;
      inFlightSave = null;
      unlock();
      syncDraftList();
      $('save-post').disabled = false;
    }
    await loadPosts().catch(err => setStatus(err.message));
    await refreshGitBadge();
  }

  async function createNewPost() {
    if (batchSaving || state.saving || state.switching) return;
    const title = await askText(t('ui.postTitle'));
    if (!title || !title.trim()) return;
    const workspace = state.workspaceDir;
    const revision = state.revision;
    const { post } = await api('/api/posts', {
      method: 'POST',
      body: JSON.stringify({ title: title.trim(), section: 'blog', draft: prefs.draft, author: prefs.author, category: prefs.category }),
    });
    if (workspace !== state.workspaceDir) return;
    await loadPosts(false);
    if (workspace !== state.workspaceDir || revision !== state.revision) return;
    if (await openPost(post.filename)) switchView('editor');
    await refreshGitBadge();
  }

  // ---------- 图库中心 & 封面缩略图选择 ----------
  async function loadImages() {
    const workspace = state.workspaceDir;
    const data = await api('/api/images');
    if (workspace !== state.workspaceDir) return;
    state.images = data.images || [];
    state.imageDetails = data.details || [];

    const sel = $('meta-cover');
    const prev = sel.value;
    sel.innerHTML = `<option value="">${escapeHtml(t('meta.noCover'))}</option>` + state.images.map((img) => `<option value="${escapeHtml(img)}">${escapeHtml(img)}</option>`).join('');
    setSelectValue('meta-cover', prev);

    const totalKB = state.imageDetails.reduce((s, i) => s + i.sizeKB, 0);
    const unusedCount = state.imageDetails.filter((i) => i.usedBy.length === 0).length;
    $('media-summary').textContent = unusedCount
      ? t('media.summaryUnused', { n: state.imageDetails.length, kb: totalKB, u: unusedCount })
      : t('media.summary', { n: state.imageDetails.length, kb: totalKB });

    $('media-grid').innerHTML = state.imageDetails
      .map((img) => {
        const usageHtml = img.usedBy.length
          ? `<span class="pill pill-pub">${escapeHtml(t('media.usedCount', { n: img.usedBy.length }))}</span> <span>${escapeHtml(img.usedBy.join(' · '))}</span>`
          : `<span class="pill pill-unused">${escapeHtml(t('media.unused'))}</span> <span>${escapeHtml(t('media.cleanable'))}</span>`;
        return `
          <div class="media-card">
            <img class="media-thumb" src="${escapeHtml(img.webPath)}" alt="${escapeHtml(img.filename)}" loading="lazy" />
            <div class="media-body">
              <div class="media-name" title="${escapeHtml(img.filename)}">${escapeHtml(img.filename)} · ${img.sizeKB} KB</div>
              <div class="media-usage">${usageHtml}</div>
              <div class="media-actions">
                <button class="btn btn-soft" style="flex:1;" data-copy-md="${escapeHtml(img.markdown)}">${escapeHtml(t('media.copyLink'))}</button>
                <button class="btn btn-danger" data-del-img="${escapeHtml(img.filename)}">${escapeHtml(t('common.delete'))}</button>
              </div>
            </div>
          </div>`;
      })
      .join('') || `<div class="muted empty-message">${t('ui.noImages')}</div>`;

    $('media-grid').querySelectorAll('[data-copy-md]').forEach((b) =>
      b.addEventListener('click', async () => {
        await navigator.clipboard.writeText(b.dataset.copyMd);
        setStatus(t('media.copied', { md: b.dataset.copyMd }));
      })
    );
    $('media-grid').querySelectorAll('[data-del-img]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!await confirmTask(t('confirm.deleteImage'), t('dialog.confirmDeleteImg', { name: b.dataset.delImg }), t('common.delete'),
            () => api(`/api/images/${encodeURIComponent(b.dataset.delImg)}`, { method: 'DELETE' }))) return;
        await loadImages();
        await refreshGitBadge();
      })
    );
  }

  async function uploadImageFile(file, insertIntoEditor = true) {
    const workspace = state.workspaceDir;
    const article = insertIntoEditor ? state.current?.filename : undefined;
    if (insertIntoEditor && !article) return;
    setStatus(file.name + ' …');
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    if (workspace !== state.workspaceDir || state.switching) return;
    const res = await api('/api/images/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename: file.name || 'paste.png', preset: 'cover', webp: prefs.webp, quality: prefs.quality, naming: prefs.naming, article }),
    });
    if (workspace !== state.workspaceDir) return;
    if (insertIntoEditor && article === state.current?.filename) insertAtCursor(`\n${res.markdown}\n`);
    await loadImages();
    await refreshGitBadge();
    setStatus(t('media.compressed', { before: res.beforeKB, after: res.afterKB }));
  }

  function openCoverPicker() {
    $('cover-picker-grid').innerHTML =
      `<div class="cover-pick-item" data-pick=""><div style="padding:34px 8px;">${escapeHtml(t('meta.noCover'))}</div></div>` +
      state.imageDetails
        .map((img) => `<div class="cover-pick-item" data-pick="${escapeHtml(img.webPath)}"><img src="${escapeHtml(img.webPath)}" /><div>${escapeHtml(img.filename)}</div></div>`)
        .join('');
    $('cover-picker-grid').querySelectorAll('[data-pick]').forEach((el) => {
      el.addEventListener('click', () => {
        setSelectValue('meta-cover', el.dataset.pick);
        markDirty(true);
        updatePreview();
        $('cover-modal').classList.add('hidden');
      });
    });
    $('cover-modal').classList.remove('hidden');
  }

  // ---------- 友链管理 ----------
  async function loadFriends() {
    const workspace = state.workspaceDir;
    const data = await api('/api/friends');
    if (workspace !== state.workspaceDir) return;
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
          <button class="btn btn-danger" data-del-friend="${idx}">${escapeHtml(t('common.delete'))}</button>
        </div>`)
      .join('') || `<div class="muted empty-message">${t('ui.noFriends')}</div>`;

    $('friends-grid').querySelectorAll('[data-del-friend]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!await confirmTask(t('confirm.deleteFriend'), t('dialog.confirmDeleteFriend', { name:state.friends[b.dataset.delFriend].name }), t('common.delete'),
            () => api(`/api/friends/${b.dataset.delFriend}`, { method: 'DELETE' }))) return;
        await loadFriends();
        await refreshGitBadge();
      })
    );
  }

  // ---------- 发布与可视化 Git 审阅中心 ----------
  async function refreshGitBadge(full = false) {
    try {
      const workspace = state.workspaceDir;
      const data = await api(full ? '/api/git/status' : '/api/git/status?brief=1');
      if (workspace !== state.workspaceDir) return null;
      const count = data.count ?? data.files?.length ?? 0;
      const badge = $('git-badge');
      badge.textContent = String(count);
      badge.classList.toggle('hidden', count === 0);
      return data;
    } catch {
      return null;
    }
  }

  function renderDiffHtml(diffText) {
    if (!diffText) return `<div class="muted" style="padding:16px;">${escapeHtml(t('ui.diffNoChanges'))}</div>`;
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
    const workspace = state.workspaceDir;
    $('git-diff-view').classList.remove('is-empty');
    state.selectedDiffFile = filePath;
    $('diff-title').textContent = filePath;
    $('diff-summary').textContent = t('publish.diffLoading');
    $('git-diff-view').innerHTML = `<div class="muted" style="padding:16px;">${escapeHtml(t('publish.diffLoading'))}</div>`;
    try {
      const { diff } = await api(`/api/git/diff?combined=1&path=${encodeURIComponent(filePath)}&staged=${staged ? '1' : '0'}`);
      if (workspace !== state.workspaceDir || state.selectedDiffFile !== filePath) return;
      const { fields, added, removed, changes } = summarizeDiff(diff || '', /\.mdx?$/i.test(filePath));
      $('diff-summary').innerHTML = `${fields.length ? `<strong>${t('wb.fields')}</strong><p>${fields.map(escapeHtml).join('<br>')}</p>` : ''}
        <strong>${t('wb.body')} <span class="diff-count">+${added} / −${removed}</span></strong>
        ${changes.map(line => `<p class="excerpt">${escapeHtml(line)}</p>`).join('')}
        ${!added && !removed && !fields.length ? escapeHtml(diff.slice(0, 160)) : ''}`;
      $('git-diff-view').innerHTML = renderDiffHtml(diff);
    } catch (err) {
      if (workspace !== state.workspaceDir || state.selectedDiffFile !== filePath) return;
      $('diff-summary').textContent = err.message;
      $('git-diff-view').innerHTML = `<div style="padding:16px;color:#fca5a5;">${escapeHtml(err.message)}</div>`;
    }
  }

  const commitDetailCache = new Map();

  function renderRefBadges(refsStr) {
    if (!refsStr) return '';
    return refsStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((ref) => {
        let cls = 'git-ref-badge';
        if (ref.startsWith('tag:')) cls += ' is-tag';
        else if (ref.includes('/')) cls += ' is-remote';
        return `<span class="${cls}">${escapeHtml(ref.replace(/^tag:\s*/, '🏷 '))}</span>`;
      })
      .join('');
  }

  function formatPushSuccess(branch, remote) {
    return `${remote}/${branch} · ${t('wb.pushDone')}`;
  }

  function getActiveRemoteRef() {
    const remote = $('git-remote-select')?.value || 'origin';
    const remoteBranches = state.branchesData?.remote || [];
    const preferred = state.currentBranch ? `${remote}/${state.currentBranch}` : '';
    if (preferred && remoteBranches.includes(preferred)) return preferred;
    if (state.upstream && state.upstream.startsWith(`${remote}/`) && remoteBranches.includes(state.upstream)) {
      return state.upstream;
    }
    const firstForRemote = remoteBranches.find((r) => r.startsWith(`${remote}/`));
    return firstForRemote || '';
  }

  function updateHistoryScopeButtons(remoteRef) {
    const localBtn = $('git-local-history-btn');
    if (localBtn) {
      localBtn.textContent = state.currentBranch
        ? `${t('publish.localHistory')} (${state.currentBranch})`
        : t('publish.localHistory');
    }
    const remoteBtn = $('git-remote-history-btn');
    if (remoteBtn) {
      remoteBtn.disabled = !remoteRef;
      remoteBtn.textContent = remoteRef
        ? `${t('publish.remoteHistory')} (${remoteRef})`
        : t('publish.remoteHistory');
    }
    document.querySelectorAll('#git-history-scope [data-history-scope]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.historyScope === state.historyScope);
    });
  }

  let historyRequest = 0, centerRequest = 0;
  let records = [], lane = '', drafts = [];
  const historyCache = new Map();
  async function showHistory(ref = getActiveRemoteRef()) {
    const request = ++historyRequest;
    const scope = state.historyScope;
    const key = scope === 'remote' ? 'remote:' + ref : scope;
    const workspace = state.workspaceDir;
    const viewport = $('history-viewport');
    viewport.setAttribute('aria-busy', 'true');
    try {
      let data = scope === 'local' ? state.localHistoryCache : historyCache.get(key);
      if (!data) {
        const query = scope === 'all' ? 'all=1' : 'ref=' + encodeURIComponent(ref);
        const result = await api('/api/git/history?limit=100&' + query);
        if (workspace !== state.workspaceDir || request !== historyRequest) return;
        data = result.history || [];
        historyCache.set(key, data);
      }
      records = data;
      lane = '';
      const branches = scope === 'all' ? state.branchesData.local.filter(b =>
        data.some(c => c.refs.split(', ').some(r => r.replace('HEAD -> ', '') === b.name))) : [];
      $('lanes').replaceChildren(...branches.map(b => {
        const button = document.createElement('button');
        button.className = 'btn btn-soft';
        button.textContent = b.name;
        button.onclick = () => {
          lane = lane === b.name ? '' : b.name;
          for (const el of $('lanes').children) el.classList.toggle('chosen', el.textContent === lane);
          filterHistory();
        };
        return button;
      }));
      filterHistory();
    } catch (err) {
      if (request === historyRequest) { records = []; filterHistory(); reportFailure(err); }
    } finally {
      if (request === historyRequest) viewport.removeAttribute('aria-busy');
    }
  }

  function filterHistory() {
    const query = $('history-search').value.trim().toLowerCase();
    const ancestry = new Set();
    const visible = records.filter(c => {
      if (lane) {
        if (!ancestry.has(c.fullHash) && !c.refs.split(', ').some(r => r.replace('HEAD -> ', '') === lane)) return false;
        c.parents.forEach(hash => ancestry.add(hash));
      }
      return !query || [c.fullHash, c.author, c.subject, c.body, c.refs].join(' ').toLowerCase().includes(query);
    });
    const tags = visible.flatMap(c => c.refs.split(', ').filter(r => r.startsWith('tag: ')).map(r => new Option(r.slice(5), c.fullHash)));
    $('milestones').replaceChildren(new Option(t('wb.milestones'), ''), ...tags);
    syncCustomSelectLabel($('milestones'));
    renderGitTimeline(visible, { isRemote: state.historyScope === 'remote' });
    $('history-viewport').scrollTop = 0;
  }

  function fileKind(path) {
    if (/\.(jpg|jpeg|png|webp|gif|svg|avif)$/i.test(path)) return 'image';
    if (/\.(mdx?|txt)$/i.test(path)) return path.startsWith('src/content/posts/') ? 'post' : 'doc';
    return 'config';
  }

  function renderCommitDetailHtml(detail, commitHash, isRemote = false) {
    if (!detail) return `<div class="muted">${escapeHtml(t('publish.loadingDetail'))}</div>`;
    const groups = new Map();
    for (const file of detail.files || []) {
      const kind = fileKind(file.path);
      if (!groups.has(kind)) groups.set(kind, []);
      groups.get(kind).push(file);
    }
    const filesHtml = groups.size
      ? `<div class="git-detail-files">${[...groups].map(([kind, items]) =>
          `<strong>${t('wb.' + kind)} · ${items.length}</strong>${items.map(f =>
            `<div class="git-detail-file"><span class="git-file-tag">${escapeHtml(f.status[0])}</span><span>${escapeHtml(f.path)}</span></div>`
          ).join('')}`
        ).join('')}</div>`
      : `<div class="muted">${escapeHtml(t('publish.noFiles'))}</div>`;
    const source = drafts.find(name => detail.refs.split(', ').includes(name));
    const merge = source && !isRemote && !$('merge-draft').disabled
      ? `<button class="btn btn-soft" data-node-action="merge" data-source="${escapeHtml(source)}">${t('wb.merge')}</button>` : '';
    const actionsHtml = isRemote
      ? `<button type="button" class="btn btn-soft" data-node-action="branch" data-hash="${escapeHtml(commitHash)}">${escapeHtml(t('publish.branchFromCommit'))}</button>`
      : `<button type="button" class="btn btn-soft" data-node-action="branch" data-hash="${escapeHtml(commitHash)}">${escapeHtml(t('publish.newBranch'))}</button>
         <button type="button" class="btn btn-soft" data-node-action="revert" data-hash="${escapeHtml(commitHash)}">${escapeHtml(t('publish.revert'))}</button>
         <button type="button" class="btn btn-danger" data-node-action="reset" data-hash="${escapeHtml(commitHash)}">${escapeHtml(t('publish.reset'))}</button>`;

    return `
      <div class="git-detail-meta">
        <button class="btn btn-soft" data-node-action="copy" data-hash="${escapeHtml(commitHash)}">⧉ ${escapeHtml(detail.fullHash.slice(0, 12))}</button>
        <span><strong>${escapeHtml(t('publish.time'))}:</strong> ${escapeHtml(detail.date)}</span>
        ${detail.summaryStat ? `<span>${escapeHtml(detail.summaryStat)}</span>` : ''}
      </div>
      ${detail.body ? `<div class="git-detail-msg">${escapeHtml(detail.subject)}\n\n${escapeHtml(detail.body)}</div>` : ''}
      ${filesHtml}
      <div class="git-node-actions">${merge}${actionsHtml}</div>`;
  }

  async function ensureCommitDetailLoaded(hash, detailEl, isRemote = false) {
    if (!detailEl) return;
    if (commitDetailCache.has(hash)) {
      detailEl.classList.remove('is-loading');
      detailEl.innerHTML = renderCommitDetailHtml(commitDetailCache.get(hash), hash, isRemote);
      bindNodeActionButtons(detailEl);
      return;
    }
    detailEl.classList.add('is-loading');
    detailEl.innerHTML = `<div class="muted">${escapeHtml(t('publish.loadingDetail'))}</div>`;
    const workspace = state.workspaceDir;
    try {
      const detail = await api(`/api/git/commit/${encodeURIComponent(hash)}`);
      if (workspace !== state.workspaceDir || !detailEl.isConnected) return;
      commitDetailCache.set(hash, detail);
      detailEl.classList.remove('is-loading');
      detailEl.innerHTML = renderCommitDetailHtml(detail, hash, isRemote);
      detailEl.classList.remove('is-ready');
      detailEl.classList.add('is-ready');
      bindNodeActionButtons(detailEl);
    } catch (err) {
      detailEl.classList.remove('is-loading');
      detailEl.innerHTML = `<div style="color:#ef4444;">${escapeHtml(err.message)}</div>`;
    }
  }

  function bindNodeActionButtons(container) {
    container.querySelectorAll('[data-node-action]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const action = btn.dataset.nodeAction;
        const hash = btn.dataset.hash;
        try {
          if (action === 'merge') return mergeBranch(btn.dataset.source, state.currentBranch);
          if (action === 'copy') {
            await navigator.clipboard.writeText(hash);
            setStatus(t('notify.copied'));
            return;
          }
          if (['revert','reset'].includes(action) && !await canLeave()) return;
          if (action === 'branch') {
            const name = await askBranch(`feat/${hash.slice(0, 7)}`);
            if (!name || !await canLeave()) return;
            await api('/api/git/branches/create', { method: 'POST', body: JSON.stringify({ name: name.trim(), startPoint: hash }) });
            await reloadAfterGitChange();
            state.historyScope = 'local';
            setStatus(`Branch: ${name.trim()}`);
            commitDetailCache.clear();
            await loadPublishCenter();
          } else if (action === 'revert') {
            if (!await confirmTask(t('publish.revert'), t('dialog.confirmRevert', { hash: hash.slice(0, 7) }), t('publish.revert'),
                () => api('/api/git/revert', { method: 'POST', body: JSON.stringify({ hash }) }), 'primary')) return;
            setStatus(`Revert ${hash.slice(0, 7)}`);
            commitDetailCache.clear();
            await loadPublishCenter();
            await reloadAfterGitChange();
          } else if (action === 'reset') {
            if (!await confirmTask(t('publish.reset'), t('dialog.confirmReset', { hash: hash.slice(0, 7) }), t('dialog.confirmResetBtn'),
                () => api('/api/git/reset', { method: 'POST', body: JSON.stringify({ hash, mode: 'soft' }) }))) return;
            setStatus(`Reset -> ${hash.slice(0, 7)}`);
            commitDetailCache.clear();
            await loadPublishCenter();
          }
        } catch (err) {
          pushNotification({
            type: 'error',
            title: action === 'push' ? t('notify.pushFailTitle') : t('notify.actionFailTitle'),
            body: err.message,
            detail: err.message,
          });
        }
      });
    });
  }

  function renderGitTimeline(history, { isRemote = false, refLabel = '' } = {}) {
    const host = $('git-history-list');
    const countEl = $('git-history-count');
    if (countEl) {
      const prefix = isRemote && refLabel ? `${refLabel} · ` : '';
      countEl.textContent = history.length
        ? `${prefix}${t('publish.commitCount', { n: history.length })}`
        : `${prefix}${t('publish.noCommits')}`;
    }
    if (!history.length) {
      const emptyHint = isRemote ? t('publish.noRemoteCommits') : t('publish.noLocalCommits');
      host.innerHTML = `<div class="muted" style="padding:16px;text-align:center;">${escapeHtml(emptyHint)}</div>`;
      return;
    }

    if (!state.expandedCommitHash || !history.some((c) => c.fullHash === state.expandedCommitHash)) {
      state.expandedCommitHash = history[0].fullHash;
    }

    const graph = graphRows(history);
    for (const btn of $('lanes').children) {
      const index = history.findIndex(c => c.refs.split(', ').some(r => r.replace('HEAD -> ', '') === btn.textContent));
      btn.dataset.lane = graph.rows[index]?.lane ?? '';
    }
    host.innerHTML = history
      .map((c, index) => {
        const isExpanded = c.fullHash === state.expandedCommitHash;
        const unpushedBadge = !isRemote && c.unpushed
          ? `<span class="git-ref-badge is-unpushed">${escapeHtml(t('publish.unpushed'))}</span>`
          : '';
        return `
          <div class="git-node ${isExpanded ? 'is-expanded' : ''}" data-commit-node="${escapeHtml(c.fullHash)}">
            ${graphRail(graph.rows[index], graph.width)}
            <div class="git-node-card">
              <div class="git-node-head">
                <span class="git-node-hash">(${escapeHtml(c.hash)})</span>
                <span class="git-node-subject">${escapeHtml(c.subject || c.message)}</span>
                <span class="git-node-refs">${unpushedBadge}${renderRefBadges(c.refs)}</span>
                <span class="git-node-time" title="${escapeHtml(c.date)}">${escapeHtml(c.relDate || c.date)}</span>
              </div>
              <div class="git-node-collapse">
                <div class="git-node-body">
                  <div class="git-node-detail" data-detail-for="${escapeHtml(c.fullHash)}"></div>
                </div>
              </div>
            </div>
          </div>`;
      })
      .join('');

    host.querySelectorAll('.git-node').forEach((node) => {
      const hash = node.dataset.commitNode;
      const detailEl = node.querySelector('.git-node-detail');
      const toggleNode = () => {
        const willExpand = !node.classList.contains('is-expanded');
        host.querySelectorAll('.git-node.is-expanded').forEach((n) => n.classList.remove('is-expanded'));
        if (willExpand) {
          node.classList.add('is-expanded');
          state.expandedCommitHash = hash;
          ensureCommitDetailLoaded(hash, detailEl, isRemote);
        } else {
          state.expandedCommitHash = null;
        }
      };
      node.querySelector('.git-node-head').addEventListener('click', toggleNode);
      const dot = node.querySelector('.git-node-dot');
      dot.title = node.querySelector('.git-node-subject').textContent;
      dot.addEventListener('click', toggleNode);
      if (node.classList.contains('is-expanded')) {
        ensureCommitDetailLoaded(hash, detailEl, isRemote);
      }
    });

  }

  const omitted = new Set();
  let selectionContext = '';
  function checkedPaths() {
    return [...$('git-files-list').querySelectorAll('input:checked')].map(el => el.dataset.stageToggle);
  }
  function updateSelection() {
    const count = checkedPaths().length;
    const all = $('git-files-list').querySelectorAll('input:not(:disabled)').length;
    $('stage-all-btn').textContent = t(count && count === all ? 'wb.selectNone' : 'wb.select');
    $('stage-all-btn').disabled = !all;
    $('do-commit-btn').disabled = !count && !pendingFiles().length;
    $('save-publish').disabled = (!count && !pendingFiles().length) || !state.deployConfig?.remotes?.length;
  }
  function fullscreen(on) {
    $('history-card').classList.toggle('expanded-view', on);
    $('timeline-full').textContent = t(on ? 'wb.exit' : 'wb.full');
    $('view-publish').classList.toggle('history-full', on);
  }
  function closeDeploy() {
    $('drawer-shade').classList.add('hidden');
    $('deploy-drawer').classList.add('hidden');
    fullscreen(false);
  }
  async function saveRevision(push) {
    if (publishing || state.switching) return;
    const branch = state.currentBranch;
    const remote = $('git-remote-select').value;
    const pending = pendingFiles().length;
    const before = checkedPaths();
    if (!await canLeave()) return;
    if (!await confirmStopInstallIfBusy()) return;
    if (pending) {
      await loadPublishCenter();
      if (!before.length || JSON.stringify(before) !== JSON.stringify(checkedPaths())) {
        setStatus(t('draft.review'));
        return;
      }
    }
    const paths = checkedPaths();
    const { type, summary } = parseMessage($('commit-msg-input').value, $('commit-type').value);
    const tag = $('commit-tag-input').value.trim();
    if (!paths.length) return setStatus(t('wb.choose'));
    if (!summary) return $('commit-msg-input').focus();
    const run = async () => {
      publishing = true;
      $('view-publish').inert = true;
      try {
        if (push && prefs.build) {
          setStatus(t('publish.building'));
          const check = await api('/api/git/build', { method: 'POST' });
          if (!check.ok) return pushNotification({ type:'error', title:t('notify.buildFailTitle'), body:check.summary, detail:check.output });
        }
        const res = await api('/api/git/commit', { method:'POST', body:JSON.stringify({
          message: type + ': ' + summary, tag, paths, branch
        }) });
        $('commit-msg-input').value = $('commit-tag-input').value = '';
        $('tag-box').open = false;
        state.expandedCommitHash = null;
        commitDetailCache.clear();
        pushNotification({ type:'success', title:t('notify.commitOkTitle'),
          body:t(tag ? 'notify.commitOkTagBody' : 'notify.commitOkBody', { branch, tag }), detail:res.commitOut });
        if (push) {
          const result = await api('/api/git/push', { method:'POST', body:JSON.stringify({ remote, branch, pushTags:!!tag }) });
          pushNotification({ type:'success', title:t('notify.pushOkTitle'), body:formatPushSuccess(branch, remote), detail:result.pushOut });
        }
      } catch (err) { reportFailure(err); }
      finally {
        publishing = false;
        $('view-publish').inert = false;
        await loadPublishCenter();
      }
    };
    if (!push) return run();
    return askConfirm(t('confirm.publishInfo', { n:paths.length, branch, remote }),
      { title:t('confirm.publish'), okText:t('wb.publish'), run });
  }
  function askMergeConflict(source, target, conflicts = []) {
    const dialog = $('merge-conflict-dialog');
    if (dialog.open) return Promise.resolve('cancel');
    $('merge-conflict-desc').textContent = t('merge.conflictDesc', { source, target });
    $('merge-conflict-hint').textContent = t('merge.conflictHint');
    const list = $('merge-conflict-list');
    list.replaceChildren(...conflicts.map(file => {
      const li = document.createElement('li');
      li.textContent = file;
      return li;
    }));
    list.hidden = !conflicts.length;
    dialog.returnValue = '';
    return new Promise(resolve => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue || 'cancel'), { once: true });
      dialog.showModal();
      $('merge-conflict-theirs').focus({ preventScroll: true });
    });
  }

  async function mergeBranch(source, target) {
    if (publishing || state.switching) return;
    if (!await canLeave()) return;
    if (!await confirmStopInstallIfBusy()) return;
    let conflict = null;
    const executeMerge = async (strategy = 'default') => {
      publishing = true;
      $('view-publish').inert = true;
      try {
        await api('/api/git/merge', { method:'POST', body:JSON.stringify({ source, target, strategy }) });
        await reloadAfterGitChange();
        state.expandedCommitHash = null;
        state.historyScope = 'local';
        $('history-search').value = '';
        await loadPublishCenter();
        $('git-history-list').firstElementChild?.classList.add('just-merged');
        const body = strategy === 'theirs'
          ? t('merge.resolvedTheirs', { source, target })
          : strategy === 'ours'
            ? t('merge.resolvedOurs', { source, target })
            : source + ' → ' + target;
        pushNotification({ title:t('wb.saved'), body });
        return { ok: true };
      } catch (err) {
        if (err?.code === 'MERGE_CONFLICT') {
          if (strategy === 'default') return { conflict: err.data || {} };
          reportFailure(new Error(t('merge.treeConflict')));
          return { ok: false };
        }
        reportFailure(err);
        return { ok: false };
      } finally {
        publishing = false;
        $('view-publish').inert = false;
      }
    };
    const confirmed = await askConfirm(`${source} → ${target}\n${t('wb.mergeAsk')}`, {
      title: t('wb.merge'),
      okText: t('wb.merge'),
      run: async () => {
        const res = await executeMerge('default');
        if (res.conflict) conflict = res.conflict;
      },
    });
    if (!confirmed || !conflict) return;
    const choice = await askMergeConflict(source, target, conflict.conflicts || []);
    if (choice === 'theirs' || choice === 'ours') {
      await executeMerge(choice);
    }
  }

  function initPublishing() {
    let hovered;
    const host = $('git-history-list');
    $('history-card').addEventListener('pointerover', e => {
      const id = e.target.closest('[data-lane]')?.dataset.lane;
      if (hovered === id) return;
      hovered = id;
      host.querySelectorAll('.lit-track').forEach(el => el.classList.remove('lit-track'));
      if (id) host.querySelectorAll(`[data-track="${id}"]`).forEach(el => el.classList.add('lit-track'));
    });
    $('history-card').addEventListener('pointerleave', () => {
      hovered = null;
      host.querySelectorAll('.lit-track').forEach(el => el.classList.remove('lit-track'));
    });
    $('do-commit-btn').onclick = () => saveRevision(false);
    $('save-publish').onclick = () => saveRevision(true);
    $('git-files-list').onchange = e => {
      const input = e.target;
      if (input.checked) omitted.delete(input.dataset.stageToggle);
      else omitted.add(input.dataset.stageToggle);
      updateSelection();
    };
    $('stage-all-btn').onclick = () => {
      const inputs = [...$('git-files-list').querySelectorAll('input:not(:disabled)')];
      const select = inputs.some(input => !input.checked);
      omitted.clear();
      inputs.forEach(input => {
        input.checked = select;
        if (!select) omitted.add(input.dataset.stageToggle);
      });
      updateSelection();
    };
    for (const source of [true, false]) {
      $(source ? 'source-tab' : 'summary-tab').onclick = () => {
        $('source-tab').classList.toggle('is-active', source);
        $('summary-tab').classList.toggle('is-active', !source);
        $('diff-summary').classList.toggle('hidden', source);
        $('git-diff-view').classList.toggle('hidden', !source);
      };
    }
    for (const id of ['sync-open', 'deploy-open']) $(id).onclick = () => {
      const sync = id === 'sync-open';
      $('deploy-drawer').querySelector('.card-head strong').textContent = t(sync ? 'wb.sync' : 'wb.deploy');
      $('deploy-drawer').classList.toggle('sync-only', sync);
      $('drawer-shade').classList.remove('hidden');
      $('deploy-drawer').classList.remove('hidden');
      $('deploy-drawer').scrollTop = 0;
      $('drawer-close').focus({ preventScroll:true });
    };
    $('drawer-close').onclick = $('drawer-shade').onclick = closeDeploy;
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !activeFloatingMenu) closeDeploy();
    });
    $('timeline-full').onclick = () => fullscreen(!$('history-card').classList.contains('expanded-view'));
    let timer;
    $('history-search').oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(filterHistory, 140);
    };
    $('milestones').onchange = e => {
      const hash = e.target.value;
      const node = [...$('git-history-list').children].find(n => n.dataset.commitNode === hash);
      if (!node) return;
      if (!node.classList.contains('is-expanded')) node.querySelector('.git-node-head').click();
      $('history-viewport').scrollTop += node.getBoundingClientRect().top - $('history-viewport').getBoundingClientRect().top;
    };
    $('merge-draft').onclick = e => {
      closeFloatingMenu();
      const target = state.currentBranch;
      const menu = document.createElement('div');
      menu.className = 'floating-menu';
      for (const source of drafts) {
        const button = document.createElement('button');
        button.textContent = source;
        button.className = 'floating-menu-item';
        button.onclick = async () => {
          closeFloatingMenu();
          await mergeBranch(source, target);
        };
        menu.append(button);
      }
      showMenu(menu, e.currentTarget, true);
    };
  }

  let publishSnapshot = { workspace: '', gitData: null, deployData: null, headHash: '' };
  let publishWarmTimer = 0;

  async function applyPublishSnapshot(workspace, gitData, deployData) {
    if (workspace !== state.workspaceDir) return;
    state.deployConfig = deployData;
    const available = !!gitData?.available;
    $('view-publish').classList.toggle('no-git', !available);
    if (!available) closeDeploy();
    $('git-empty').classList.toggle('hidden', available);
    $('git-empty-title').textContent = t(gitData?.missingGit ? 'runtime.git' : gitData?.uninitialized ? 'ui.git' : 'ui.gitError');
    $('git-branch-info').textContent = '';

    document.querySelector('#view-publish .deploy-grid').classList.toggle('hidden', !deployData);
    if (deployData) {
      $('toggle-vercel-json').checked = Boolean(deployData.hasVercelJson);
      $('toggle-gh-workflow').checked = Boolean(deployData.hasGithubWorkflow);
      $('vercel-import-link').href = deployData.vercelImportUrl || 'https://vercel.com/new';
      const rSel = $('git-remote-select');
      if (rSel) {
        const prev = rSel.value;
        const remotes = deployData.remotes || [];
        for (const id of ['git-fetch-btn', 'git-pull-btn', 'do-push-btn']) $(id).disabled = !remotes.length;
        rSel.innerHTML = remotes.length
          ? remotes.map((r) => `<option value="${escapeHtml(r.name)}">${escapeHtml(r.name)}</option>`).join('')
          : `<option value="origin">${escapeHtml(t('publish.unbound'))}</option>`;
        if (prev && remotes.some((r) => r.name === prev)) rSel.value = prev;
      }
      $('remotes-list').innerHTML = (deployData.remotes || []).length
        ? deployData.remotes
            .map((r) => `
              <div class="remote-row">
                <div><strong>${escapeHtml(r.name)}</strong> · <span class="muted">${escapeHtml(r.url)}</span></div>
                <button class="btn btn-danger" style="padding:3px 8px;" data-del-remote="${escapeHtml(r.name)}">${escapeHtml(t('common.delete'))}</button>
              </div>`)
            .join('')
        : `<div class="muted">${escapeHtml(t('publish.noRemotes'))}</div>`;

      $('remotes-list').querySelectorAll('[data-del-remote]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!await confirmTask(t('confirm.deleteRemote'), t('dialog.confirmDelRemote', { name: b.dataset.delRemote }), t('wb.remove'),
              () => api(`/api/deploy/remotes/${encodeURIComponent(b.dataset.delRemote)}`, { method: 'DELETE' }), 'neutral')) return;
          await loadPublishCenter();
        })
      );
    }

    if (available) {
      state.currentBranch = gitData.branch || 'main';
      state.upstream = gitData.upstream || '';
      state.branchesData = gitData.branches || { current: state.currentBranch, local: [], remote: [] };
      state.localHistoryCache = gitData.history || [];
      const progress = [t('wb.pending', { n:gitData.files.length })];
      if (gitData.ahead) progress.push(t('wb.ahead', { n:gitData.ahead }));
      if (gitData.latest?.tag && gitData.latest.tag !== '无标签') progress.push(gitData.latest.tag);
      $('git-branch-info').textContent = progress.join(' · ');
      drafts = gitData.drafts || [];
      $('merge-draft').classList.toggle('hidden', !drafts.length);
      $('merge-draft').disabled = !!gitData.files.length;
      $('merge-draft').title = gitData.files.length ? t('wb.cleanMerge') : '';

      // 分支选择器：只列本地分支 + 尚未在本地检出的远程分支（避免 origin/main 与本地 main 重复）
      const bSel = $('git-branch-select');
      if (bSel) {
        const localList = state.branchesData.local || [];
        const localNames = new Set(localList.map((b) => b.name));
        const localOpts = localList
          .map((b) => `<option value="${escapeHtml(b.name)}" ${b.isCurrent ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
          .join('');
        const untrackedRemotes = (state.branchesData.remote || []).filter((r) => !localNames.has(r.replace(/^[^/]+\//, '')));
        const remoteOpts = untrackedRemotes
          .map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`)
          .join('');
        bSel.innerHTML =
          `<optgroup label="${escapeHtml(t('publish.localBranches'))}">${localOpts || `<option value="">${escapeHtml(state.currentBranch)}</option>`}</optgroup>` +
          (remoteOpts ? `<optgroup label="${escapeHtml(t('publish.checkoutRemote'))}">${remoteOpts}</optgroup>` : '');
      }

      const files = gitData.files || [];
      const context = JSON.stringify([workspace, state.currentBranch]);
      if (selectionContext !== context) omitted.clear();
      for (const f of files) if (/(^|\/)\.env(\.|$)/i.test(f.path)) omitted.add(f.path);
      selectionContext = context;
      const selected = files.find(f => f.path === state.selectedDiffFile) || files.find(f => !/(^|\/)\.env(\.|$)/i.test(f.path));
      if (selected) viewFileDiff(selected.path, selected.staged);
      else {
        state.selectedDiffFile = '';
        $('diff-title').textContent = '';
        $('git-diff-view').textContent = $('diff-summary').textContent = t('ui.clean');
      }
      const titles = new Map(state.posts.map(p => [p.filename, p.title]));
      $('git-files-list').innerHTML = files.length
        ? files
            .map((f) => {
              const filename = f.path.split('/').pop();
              const title = titles.get(filename) || filename;
              const kind = fileKind(f.path);
              return `
                <div class="git-file-item ${state.selectedDiffFile === f.path ? 'is-active' : ''}" data-diff-path="${escapeHtml(f.path)}" data-diff-staged="${f.staged ? '1' : '0'}">
                  <input type="checkbox" data-stage-toggle="${escapeHtml(f.path)}" aria-label="${escapeHtml(title)}" ${/(^|\/)\.env(\.|$)/i.test(f.path) ? 'disabled' : omitted.has(f.path) ? '' : 'checked'} />
                  <span class="git-file-path" title="${escapeHtml(f.path)}">${escapeHtml(title)}<small>${escapeHtml(f.path)}</small></span>
                  <small>${f.deleted ? t('wb.deleted') : t('wb.' + kind)}</small>
                  <button class="btn btn-danger" style="padding:2px 6px;font-size:11px;" data-discard="${escapeHtml(f.path)}" title="${escapeHtml(t('publish.discardTip'))}">${escapeHtml(t('publish.discard'))}</button>
                </div>`;
            })
            .join('')
        : `<div class="muted" style="padding:24px;text-align:center;">${escapeHtml(t('ui.clean'))}</div>`;

      $('git-files-list').querySelectorAll('.git-file-item').forEach((row) => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('input') || e.target.closest('button') || row.querySelector('input:disabled')) return;
          viewFileDiff(row.dataset.diffPath, row.dataset.diffStaged === '1');
          $('git-files-list').querySelectorAll('.git-file-item').forEach((r) => r.classList.toggle('is-active', r === row));
        });
      });

      updateSelection();
      $('git-files-list').querySelectorAll('[data-discard]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!await canLeave()) return;
    if (!await confirmStopInstallIfBusy()) return;
          if (!await confirmTask(t('dialog.confirmDiscardBtn'), t('dialog.confirmDiscardFile', { path: btn.dataset.discard }), t('dialog.confirmDiscardBtn'),
              () => api('/api/git/discard', { method: 'POST', body: JSON.stringify({ path: btn.dataset.discard }) }))) return;
          await loadPublishCenter();
          await reloadAfterGitChange();
        });
      });

      const remoteRef = getActiveRemoteRef();
      state.historyRemoteRef = remoteRef;
      if (state.historyScope === 'remote' && !remoteRef) state.historyScope = 'local';
      updateHistoryScopeButtons(remoteRef);
      await showHistory(remoteRef);
    }
    syncAllCustomSelects();
  }

  async function loadPublishCenter() {
    const request = ++centerRequest;
    const workspace = state.workspaceDir;
    const [gitData, deployData] = await Promise.all([refreshGitBadge(true), api('/api/deploy/config').catch(() => null)]);
    if (workspace !== state.workspaceDir || request !== centerRequest) return;
    const headHash = gitData?.history?.[0]?.fullHash || '';
    if (publishSnapshot.workspace !== workspace || publishSnapshot.headHash !== headHash) {
      commitDetailCache.clear();
    }
    historyCache.clear();
    publishSnapshot = { workspace, gitData, deployData, headHash };
    await applyPublishSnapshot(workspace, gitData, deployData);
  }

  function schedulePublishWarmup(workspace) {
    clearTimeout(publishWarmTimer);
    if (!workspace) return;
    publishWarmTimer = setTimeout(async () => {
      if (workspace !== state.workspaceDir || state.activeView === 'publish') return;
      if (publishSnapshot.workspace === workspace && publishSnapshot.gitData) return;
      try {
        const [gitData, deployData] = await Promise.all([refreshGitBadge(true), api('/api/deploy/config').catch(() => null)]);
        if (workspace !== state.workspaceDir) return;
        const headHash = gitData?.history?.[0]?.fullHash || '';
        publishSnapshot = { workspace, gitData, deployData, headHash };
      } catch {}
    }, 600);
  }

  // ---------- AI 写作对话（独立 Gemini Chat 视图 + 设置同步） ----------
  const AI_PRESETS = {
    deepseek: { baseUrl: 'https://api.deepseek.com/v1', models: 'deepseek-chat, deepseek-reasoner' },
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', models: 'qwen2.5:7b, deepseek-r1:8b' },
    custom: { baseUrl: '', models: 'gpt-4o, o3-mini' },
  };
  let serverHasAiKey = false;
  let aiEnvPath = '';
  let aiEnvDir = '';
  let remoteModelsCache = [];

  function getConfiguredModels() {
    const raw = ($('ai-models-list')?.value || 'deepseek-chat, deepseek-reasoner')
      .split(/[,，\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return raw.length ? raw : ['deepseek-chat'];
  }

  function isReasoningModelId(id) {
    const hit = remoteModelsCache.find((m) => m.id === id);
    if (hit) return Boolean(hit.reasoning);
    return /reasoner|r1|o1|o3|o4|thinking|qwq/i.test(id || '');
  }

  function syncAiModelDropdown() {
    const sel = $('ai-chat-model');
    if (!sel) return;
    const prev = prefs.model || sel.value || localStorage.getItem('hoshino-studio-ai-active-model') || '';
    const models = getConfiguredModels();
    sel.innerHTML = models
      .map((m) => {
        const label = isReasoningModelId(m) ? `${m} · ${t('ai.reasonTag')}` : m;
        return `<option value="${escapeHtml(m)}">${escapeHtml(label)}</option>`;
      })
      .join('');
    if (prev && models.includes(prev)) sel.value = prev;
    syncCustomSelectLabel(sel);
    $('model-pills').replaceChildren(...models.map(model => {
      const btn = document.createElement('button');
      btn.textContent = model;
      btn.className = 'btn btn-soft' + (model === sel.value ? ' chosen' : '');
      btn.onclick = () => { sel.value = model; sel.dispatchEvent(new Event('change', { bubbles: true })); };
      return btn;
    }));
  }

  let modelRequest = 0;
  async function fetchAvailableModels(manual = false) {
    const request = ++modelRequest;
    const provider = $('ai-provider')?.value || 'deepseek';
    const baseUrl = ($('ai-base-url')?.value || 'https://api.deepseek.com/v1').trim();
    const statusEl = $('ai-models-status');
    const btn = $('ai-refresh-models-btn');
    if (btn) btn.disabled = true;
    if (statusEl && manual) statusEl.textContent = t('ai.modelsLoading');
    try {
      const res = await api(`/api/ai/models?provider=${encodeURIComponent(provider)}&baseUrl=${encodeURIComponent(baseUrl)}`);
      if (request !== modelRequest) return;
      if (res.ok && Array.isArray(res.models) && res.models.length) {
        remoteModelsCache = res.models;
        const ids = res.models.map((m) => m.id);
        if ($('ai-models-list')) $('ai-models-list').value = ids.join(', ');
        saveAiConfig();
        const reasonCount = res.models.filter((m) => m.reasoning).length;
        if (statusEl) {
          statusEl.textContent = reasonCount
            ? t('ai.modelsLoadedReason', { n: ids.length, r: reasonCount })
            : t('ai.modelsLoaded', { n: ids.length });
        }
        if (manual) setStatus(t('ai.modelsToast', { n: ids.length }));
        return true;
      } else if (res.needsKey) {
        if (statusEl) statusEl.textContent = t('ai.modelsNeedKey');
      } else {
        if (statusEl) statusEl.textContent = t('ai.modelsEmpty');
      }
    } catch (err) {
      if (request !== modelRequest) return;
      if (statusEl) statusEl.textContent = manual ? t('ai.modelsFailed', { err: err.message }) : t('ai.modelsSavedHint');
    } finally {
      if (btn && request === modelRequest) btn.disabled = false;
    }
  }

  function loadAiConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem('hoshino-studio-ai') || '{}');
      if (saved.provider && $('ai-provider')) $('ai-provider').value = saved.provider;
      if (saved.baseUrl !== undefined && $('ai-base-url')) $('ai-base-url').value = saved.baseUrl;
      if (saved.modelsList !== undefined && $('ai-models-list')) $('ai-models-list').value = saved.modelsList;
      if (saved.effort && $('ai-chat-effort')) $('ai-chat-effort').value = saved.effort;
      if ('apiKey' in saved) {
        delete saved.apiKey;
        localStorage.setItem('hoshino-studio-ai', JSON.stringify(saved));
      }
    } catch {}
    syncAiModelDropdown();
    syncAiUi();
  }

  function saveAiConfig() {
    localStorage.setItem('hoshino-studio-ai', JSON.stringify({
      provider: $('ai-provider')?.value || 'deepseek',
      baseUrl: ($('ai-base-url')?.value || '').trim(),
      modelsList: ($('ai-models-list')?.value || '').trim(),
      effort: $('ai-chat-effort')?.value || 'medium',
    }));
    syncAiModelDropdown();
  }

  let envRequest = 0;
  async function loadAiEnvStatus() {
    const request = ++envRequest;
    const status = $('ai-key-status');
    try {
      const st = await api('/api/ai/config-status', { cache: 'no-store' });
      if (request !== envRequest) return false;
      serverHasAiKey = Boolean(st.hasServerKey);
      aiEnvPath = st.envPath || '';
      aiEnvDir = st.envDir || '';
      const message = serverHasAiKey ? 'loaded' : st.envExists ? 'noKey' : 'noFile';
      status.textContent = t('settings.' + message) + ' · ' + aiEnvPath;
      if (!$('ai-base-url').value.trim() && st.defaultBaseUrl) $('ai-base-url').value = st.defaultBaseUrl;
      return true;
    } catch {
      if (request !== envRequest) return false;
      serverHasAiKey = false;
      status.textContent = t('settings.readFailed');
      return false;
    }
  }

  async function reloadAiEnv() {
    const button = $('reload-env');
    button.disabled = true;
    $('ai-key-status').textContent = t('settings.reading');
    try {
      if (await loadAiEnvStatus()) await fetchAvailableModels(true);
    } finally {
      button.disabled = false;
    }
  }

  function syncAiUi() {
    const isOllama = $('ai-provider')?.value === 'ollama';
    $('ollama-detect-btn')?.classList.toggle('hidden', !isOllama);
    $('ollama-status-row')?.classList.toggle('hidden', !isOllama);
    if (isOllama) detectOllama();
  }

  async function detectOllama() {
    if ($('ollama-status')) $('ollama-status').textContent = t('ai.ollamaChecking');
    try {
      const res = await api(`/api/ai/ollama/status?baseUrl=${encodeURIComponent($('ai-base-url').value)}`);
      if ($('ollama-status')) {
        $('ollama-status').textContent = res.online
          ? t('ai.ollamaOnline', { models: res.models.join(', ') || t('ai.ollamaNone') })
          : t('ai.ollamaOffline');
      }
      if (res.online && res.models.length && $('ai-models-list')) {
        $('ai-models-list').value = res.models.join(', ');
        saveAiConfig();
      }
    } catch {
      if ($('ollama-status')) $('ollama-status').textContent = t('ai.ollamaOffline');
    }
  }

  function syncAiPreviewPane() {
    const titleEl = $('ai-doc-title');
    const previewEl = $('ai-preview-content');
    if (!previewEl) return;
    if (titleEl) titleEl.textContent = $('title-input')?.value || state.current?.filename || t('editor.noDoc');
    const md = getEditorValue();
    previewEl.innerHTML = renderMarkdown(md, false).html;
  }

  function setAiQuote(target) {
    state.lastAiTarget = target;
    const bar = $('ai-quote-bar');
    const txt = $('ai-quote-text');
    if (!bar || !txt) return;
    if (target && target.text) {
      const snippet = `${target.text.slice(0, 56)}${target.text.length > 56 ? '...' : ''}`;
      txt.textContent = t('ai.quotedBar', { n: target.text.length, text: snippet });
      bar.classList.remove('hidden');
    } else {
      bar.classList.add('hidden');
    }
  }

  function renderAiChatStream() {
    const host = $('ai-chat-stream');
    if (!host) return;
    if (!state.chatMessages.length) {
      host.innerHTML = `
        <div class="ai-welcome">
          <h3>${escapeHtml(t('ai.title'))}</h3>
          <p class="muted">${escapeHtml(t('ai.welcomeDesc'))}</p>
        </div>`;
      return;
    }
    host.innerHTML = state.chatMessages
      .map((m, idx) => {
        if (m.role === 'user') {
          return `<div class="chat-msg is-user"><div class="chat-bubble">${escapeHtml(m.display || m.content)}</div></div>`;
        }
        const reasoningHtml = m.reasoning
          ? `<details class="ai-thinking"><summary>${escapeHtml(t('ai.thinking'))}</summary><div class="ai-thinking-body">${escapeHtml(m.reasoning)}</div></details>`
          : '';
        const rendered = window.marked ? window.marked.parse(m.content || '', { breaks: true, gfm: true }) : escapeHtml(m.content || '');
        const actions = m.loading
          ? ''
          : `<div class="chat-actions">
              <button type="button" class="btn btn-soft" data-chat-insert="${idx}">${escapeHtml(t('ai.insertCursor'))}</button>
              ${state.lastAiTarget?.range ? `<button type="button" class="btn btn-soft" data-chat-replace="${idx}">${escapeHtml(t('ai.replaceSel'))}</button>` : ''}
              <button type="button" class="btn btn-soft" data-chat-copy="${idx}">${escapeHtml(t('ai.copy'))}</button>
            </div>`;
        return `
          <div class="chat-msg is-ai">
            <div class="chat-bubble">${reasoningHtml}${m.loading ? `<span class="muted">${escapeHtml(t('ai.thinkingNow'))}</span>` : rendered}</div>
            ${actions}
          </div>`;
      })
      .join('');

    host.querySelectorAll('[data-chat-insert]').forEach((b) =>
      b.addEventListener('click', () => {
        const msg = state.chatMessages[Number(b.dataset.chatInsert)];
        if (msg?.content) {
          insertAtCursor(`\n${msg.content}\n`);
          setStatus(t('ai.inserted'));
        }
      })
    );
    host.querySelectorAll('[data-chat-replace]').forEach((b) =>
      b.addEventListener('click', () => {
        const msg = state.chatMessages[Number(b.dataset.chatReplace)];
        if (msg?.content && state.lastAiTarget?.range) {
          replaceSourceRange(state.lastAiTarget.range.start, state.lastAiTarget.range.end, msg.content);
          setAiQuote(null);
          syncAiPreviewPane();
          setStatus(t('ai.replaced'));
        }
      })
    );
    host.querySelectorAll('[data-chat-copy]').forEach((b) =>
      b.addEventListener('click', async () => {
        const msg = state.chatMessages[Number(b.dataset.chatCopy)];
        if (msg?.content) {
          await navigator.clipboard.writeText(msg.content);
          setStatus(t('ai.copied'));
        }
      })
    );
    host.scrollTop = host.scrollHeight;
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
      setStatus(t('ai.styleApplied'));
    } else {
      setStatus(t('ai.multiSpanWarn'));
    }
    hideSelectionBubble();
    window.getSelection()?.removeAllRanges();
  }

  let aiChatController = null;
  async function askAi(instruction, options = {}) {
    if (aiChatController) return;
    saveAiConfig();
    const provider = $('ai-provider')?.value || 'deepseek';
    const baseUrl = ($('ai-base-url')?.value || 'https://api.deepseek.com/v1').trim();
    const model = ($('ai-chat-model')?.value || getConfiguredModels()[0] || 'deepseek-chat').trim();
    const reasoningEffort = $('ai-chat-effort')?.value || 'medium';
    if (!baseUrl || !model) {
      await showNotice(t('dialog.needAiConfig'));
      return;
    }
    if (provider !== 'ollama' && !serverHasAiKey) {
      if (await askConfirm(t('dialog.needAiKey'), { title:t('wb.ai'), okText: t('dialog.goSettings') })) {
        switchView('settings');
      }
      return;
    }

    const mode = options.mode || 'chat';
    const targetText = options.targetText ?? state.lastAiTarget?.text ?? getEditorSelection().trim();
    const targetRange = options.targetRange ?? state.lastAiTarget?.range ?? (cmEditor && cmEditor.getSelection()
      ? { start: cmEditor.indexFromPos(cmEditor.getCursor('from')), end: cmEditor.indexFromPos(cmEditor.getCursor('to')) }
      : null);

    if (targetText) setAiQuote({ text: targetText, range: targetRange });

    if (state.activeView !== 'ai') switchView('ai');

    const systemPrompt =
      '你是 Astro 博客桌面工作台 HoshinoStudio 的内置写作助手。规则：1）如果用户是在自由提问，请直接自然、简短地回答；2）如果用户要求润色/改写/扩写/排版某段文本，请直接输出改写后的结果；3）如需使用博客专属样式，必须使用标准 HTML 标签（如 <div class="note-box">...</div>、<span class="mark-yellow">...</span>、<span class="heimu">...</span>、<div class="quot-box">...</div>），严禁使用 ::: ... ::: 容器语法。';

    let userContent = instruction;
    if (mode === 'selection' && targetText) {
      userContent = `请针对下面这段选中的原文执行要求。\n\n【选中原文】：\n${targetText}\n\n【我的要求】：${instruction}`;
    } else if (mode === 'article') {
      const fullText = getEditorValue();
      userContent = `当前文章标题：《${$('title-input').value || '未命名'}》\n\n【文章内容】：\n${(targetText || fullText).slice(0, 3000)}\n\n【我的要求】：${instruction}`;
    } else if (targetText) {
      userContent = `【参考片段】：\n${targetText}\n\n【问题/要求】：${instruction}`;
    }

    const historyForApi = state.chatMessages
      .filter((m) => !m.loading && m.content)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    state.chatMessages.push({ role: 'user', display: instruction, content: userContent });
    const aiPlaceholder = { role: 'assistant', content: '', reasoning: '', loading: true };
    state.chatMessages.push(aiPlaceholder);
    renderAiChatStream();

    const isReasoner = /reasoner|r1|o1|o3|o4|thinking|qwq/i.test(model);
    const sendBtn = $('ai-send-btn');
    aiChatController = new AbortController();
    if (sendBtn) {
      sendBtn.textContent = t('ai.stop');
      sendBtn.dataset.stopping = '1';
    }
    try {
      const { reply, reasoning } = await api('/api/ai/chat', {
        method: 'POST',
        timeoutMs: isReasoner ? 95_000 : 50_000,
        signal: aiChatController.signal,
        body: JSON.stringify({
          provider,
          baseUrl,
          model,
          reasoningEffort,
          messages: [
            { role: 'system', content: systemPrompt },
            ...historyForApi,
            { role: 'user', content: userContent },
          ],
        }),
      });
      state.lastAiReply = reply || '';
      aiPlaceholder.loading = false;
      aiPlaceholder.content = reply || t('ai.noReply');
      aiPlaceholder.reasoning = reasoning || '';
      renderAiChatStream();
    } catch (err) {
      aiPlaceholder.loading = false;
      aiPlaceholder.content = err?.code === 'AI_ABORTED'
        ? t('ai.aborted')
        : t('ai.reqFailed', { err: err.message });
      renderAiChatStream();
    } finally {
      aiChatController = null;
      if (sendBtn) {
        sendBtn.textContent = t('ai.send');
        delete sendBtn.dataset.stopping;
      }
    }
  }

  // ---------- 外观、主题、自定义背景智能取色、材质与字体引擎 ----------
  const ICON_SVG = {
    sun: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    moon: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
    desktop: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="8" y1="20" x2="16" y2="20"/><line x1="12" y1="16" x2="12" y2="20"/></svg>',
    mobile: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/></svg>',
    // 未固定：斜放线框图钉（bi-pin-angle）；已固定：竖直居中实心图钉（bi-pin-fill）
    pinOff: '<svg class="ui-ico" viewBox="0 0 16 16" fill="currentColor"><path d="M9.828.722a.5.5 0 0 1 .354.146l4.95 4.95a.5.5 0 0 1 0 .707c-.48.48-1.072.588-1.503.588-.177 0-.335-.018-.46-.039l-3.134 3.134a6 6 0 0 1 .16 1.013c.046.702-.032 1.687-.72 2.375a.5.5 0 0 1-.707 0l-2.829-2.828-3.182 3.182c-.195.195-1.219.902-1.414.707s.512-1.22.707-1.414l3.182-3.182-2.828-2.829a.5.5 0 0 1 0-.707c.688-.688 1.673-.767 2.375-.72a6 6 0 0 1 1.013.16l3.134-3.133a3 3 0 0 1-.04-.461c0-.43.108-1.022.589-1.503a.5.5 0 0 1 .353-.146m.122 2.112v-.002zm0-.002v.002a.5.5 0 0 1-.122.51L6.293 6.878a.5.5 0 0 1-.511.12H5.78l-.014-.004a5 5 0 0 0-.288-.076 5 5 0 0 0-.765-.116c-.422-.028-.836.008-1.175.15l5.51 5.509c.141-.34.177-.753.149-1.175a5 5 0 0 0-.192-1.054l-.004-.013v-.001a.5.5 0 0 1 .12-.512l3.536-3.535a.5.5 0 0 1 .532-.115l.096.022c.087.017.208.034.344.034q.172.002.343-.04L9.927 2.028q-.042.172-.04.343a1.8 1.8 0 0 0 .062.46z"/></svg>',
    pinOn: '<svg class="ui-ico" viewBox="0 0 16 16" fill="currentColor"><path d="M4.146.146A.5.5 0 0 1 4.5 0h7a.5.5 0 0 1 .5.5c0 .68-.342 1.174-.646 1.479-.126.125-.25.224-.354.298v4.431l.078.048c.203.127.476.314.751.555C12.36 7.775 13 8.527 13 9.5a.5.5 0 0 1-.5.5h-4v4.5c0 .276-.224 1.5-.5 1.5s-.5-1.224-.5-1.5V10h-4a.5.5 0 0 1-.5-.5c0-.973.64-1.725 1.17-2.189A6 6 0 0 1 5 6.708V2.277a3 3 0 0 1-.354-.298C4.342 1.674 4 1.179 4 .5a.5.5 0 0 1 .146-.354"/></svg>',
  };

  function hexToRgba(hex, alpha) {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(59, 130, 246, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function applyFlClashColorScheme(previewColor) {
    const seedHex = previewColor || localStorage.getItem('hoshino-studio-accent') || '#3b82f6';
    const colorStyle = localStorage.getItem('hoshino-studio-color-style') || 'soft';
    const isDark = document.documentElement.classList.contains('dark');
    const pureBlack = isDark && localStorage.getItem('hoshino-studio-pure-black') === '1';
    const hasBg = document.documentElement.classList.contains('has-custom-bg');

    const clean = seedHex.replace('#', '');
    const r = clean.length === 6 ? parseInt(clean.slice(0, 2), 16) : 59;
    const g = clean.length === 6 ? parseInt(clean.slice(2, 4), 16) : 130;
    const b = clean.length === 6 ? parseInt(clean.slice(4, 6), 16) : 246;
    const [h, s, l] = rgbToHsl(r, g, b);
    const hue = Math.round(h * 360);

    // 以用户选择的种子色生成强调色。
    let primaryHex = seedHex;
    let onPrimary = '#ffffff';
    if (colorStyle === 'monochrome') {
      primaryHex = isDark ? '#e6ebf2' : '#1f2430';
      onPrimary = isDark ? '#11151d' : '#ffffff';
    } else if (colorStyle === 'soft') {
      primaryHex = hslToHex(h, Math.min(0.42, Math.max(0.18, s * 0.65)), isDark ? 0.64 : 0.45);
    } else {
      // vivid / tinted 按亮暗主题限制明度范围。
      const clampedL = isDark ? Math.max(0.56, Math.min(0.70, l + 0.08)) : Math.max(0.36, Math.min(0.52, l));
      primaryHex = hslToHex(h, Math.max(0.22, s), clampedL);
    }

    // 2. 计算 FlClash 4 层表面色调（chrome / page / card / block / inset）
    const surfSat = colorStyle === 'tinted' ? (isDark ? 16 : 12) : colorStyle === 'monochrome' ? 0 : (isDark ? 6 : 4);
    const alphaPage = hasBg ? 0.82 : 1;
    const alphaChrome = hasBg ? 0.90 : 1;
    const alphaCard = hasBg ? 0.95 : 1;
    const alphaBlock = hasBg ? 0.94 : 1;
    const alphaInset = hasBg ? 0.92 : 1;
    if (colorStyle === 'soft' && seedHex.toLowerCase() === '#3b82f6') {
      primaryHex = isDark ? '#91baff' : '#235fcb';
      onPrimary = isDark ? '#10284d' : '#ffffff';
    } else {
      const linear = primaryHex.slice(1).match(/../g).map(pair => {
        const v = parseInt(pair, 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      onPrimary = luminance > 0.18 ? '#000000' : '#ffffff';
    }

    document.documentElement.classList.toggle('pure-black', pureBlack);
    document.documentElement.classList.toggle('monochrome', colorStyle === 'monochrome');
    const root = document.documentElement.style;
    root.setProperty('--studio-accent', primaryHex);
    root.setProperty('--studio-on-accent', onPrimary);
    root.setProperty('--studio-accent-soft', hexToRgba(primaryHex, isDark ? 0.18 : 0.13));

    if (colorStyle === 'soft' && !pureBlack) {
      const palette = isDark ? ['#111316', '#1b1d21', '#24262a', '#303339'] : ['#eff0f3', '#e6e8ec', '#fbfbfd', '#edeff3'];
      root.setProperty('--fl-page', hexToRgba(palette[0], alphaPage));
      root.setProperty('--fl-chrome', hexToRgba(palette[1], alphaChrome));
      root.setProperty('--fl-card', hexToRgba(palette[2], alphaCard));
      root.setProperty('--fl-block', hexToRgba(palette[3], alphaBlock));
      root.setProperty('--fl-inset', hexToRgba(isDark ? '#404348' : '#dfe3ea', alphaInset));
    } else if (!isDark) {
      // FlClash light: page tone 94, card tone 98 (paper, not glaring #fff), chrome tone 90, block tone 94, inset tone 90
      root.setProperty('--fl-page', `hsla(${hue}, ${surfSat}%, 94%, ${alphaPage})`);
      root.setProperty('--fl-chrome', `hsla(${hue}, ${surfSat}%, 90.5%, ${alphaChrome})`);
      root.setProperty('--fl-card', `hsla(${hue}, ${Math.max(0, surfSat - 3)}%, 98%, ${alphaCard})`);
      root.setProperty('--fl-block', `hsla(${hue}, ${surfSat}%, 93.5%, ${alphaBlock})`);
      root.setProperty('--fl-inset', `hsla(${hue}, ${surfSat}%, 89%, ${alphaInset})`);
    } else if (pureBlack) {
      // Pure Black OLED Dark Mode
      root.setProperty('--fl-page', `rgba(0, 0, 0, ${hasBg ? 0.56 : 0.96})`);
      root.setProperty('--fl-chrome', `rgba(10, 12, 16, ${alphaChrome})`);
      root.setProperty('--fl-card', `rgba(20, 23, 30, ${alphaCard})`);
      root.setProperty('--fl-block', `rgba(30, 35, 45, ${alphaBlock})`);
      root.setProperty('--fl-inset', `rgba(42, 48, 60, ${alphaInset})`);
    } else {
      // FlClash dark: page tone 6, chrome tone 10, card tone 15, block tone 21, inset tone 27
      root.setProperty('--fl-page', `hsla(${hue}, ${surfSat}%, 7%, ${alphaPage})`);
      root.setProperty('--fl-chrome', `hsla(${hue}, ${surfSat}%, 10.5%, ${alphaChrome})`);
      root.setProperty('--fl-card', `hsla(${hue}, ${surfSat}%, 15%, ${alphaCard})`);
      root.setProperty('--fl-block', `hsla(${hue}, ${surfSat}%, 20.5%, ${alphaBlock})`);
      root.setProperty('--fl-inset', `hsla(${hue}, ${surfSat}%, 26%, ${alphaInset})`);
    }

    document.querySelectorAll('#accent-palette .swatch-btn[data-accent]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.accent.toLowerCase() === seedHex.toLowerCase());
    });
    document.querySelectorAll('[data-color-style]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.colorStyle === colorStyle);
    });
    if ($('setting-pure-black')) $('setting-pure-black').checked = localStorage.getItem('hoshino-studio-pure-black') === '1';
  }

  const PRESET_ACCENTS = new Set(['#3b82f6', '#0f766e', '#6366f1', '#d97706', '#e11d48', '#475569']);
  const MAX_CUSTOM_COLORS = 4;

  function applyAccentColor(hex) {
    if (!hex) return;
    localStorage.setItem('hoshino-studio-accent', hex);
    if ($('color-picker')) $('color-picker').value = hex;
    persistPreferences();
    applyFlClashColorScheme();
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }

  function hslToHex(h, s, l) {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const r = Math.round(hue2rgb(p, q, h + 1 / 3) * 255);
    const g = Math.round(hue2rgb(p, q, h) * 255);
    const b = Math.round(hue2rgb(p, q, h - 1 / 3) * 255);
    return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
  }

  function extractContrastAccentFromImage(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = 32;
        cv.height = 32;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, 32, 32);
        const data = ctx.getImageData(0, 0, 32, 32).data;
        let rSum = 0, gSum = 0, bSum = 0, weightSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const [, s, l] = rgbToHsl(r, g, b);
          const w = (s > 0.12 && l > 0.12 && l < 0.9) ? (0.4 + s * 2) : 0.1;
          rSum += r * w; gSum += g * w; bSum += b * w; weightSum += w;
        }
        const avgR = rSum / Math.max(1, weightSum);
        const avgG = gSum / Math.max(1, weightSum);
        const avgB = bSum / Math.max(1, weightSum);
        const [h, s] = rgbToHsl(avgR, avgG, avgB);
        const isDark = document.documentElement.classList.contains('dark');
        // 钳制饱和度与亮度，确保浅/深色模式下按钮和文字永远清晰可读
        const safeS = Math.min(0.66, Math.max(0.38, s));
        const safeL = isDark ? 0.62 : 0.44;
        resolve(hslToHex(h, safeS, safeL));
      };
      img.onerror = () => resolve('#3b82f6');
      img.src = dataUrl;
    });
  }

  function applyBgOpacity(percent) {
    const clamped = Math.min(90, Math.max(20, Number(percent) || 75));
    document.documentElement.style.setProperty('--bg-opacity', String(clamped / 100));
    localStorage.setItem('hoshino-studio-bg-opacity', String(clamped));
    if ($('setting-bg-opacity')) $('setting-bg-opacity').value = String(clamped);
    if ($('bg-opacity-badge')) $('bg-opacity-badge').textContent = `${clamped}%`;
  }

  function applyCustomBackground(dataUrl) {
    const layer = $('custom-bg-layer');
    const miniBg = $('mini-bg-layer');
    if (!layer) return;
    if (dataUrl) {
      layer.style.backgroundImage = `url("${dataUrl}")`;
      layer.classList.add('has-bg');
      if (miniBg) { miniBg.style.backgroundImage = `url("${dataUrl}")`; miniBg.classList.add('has-bg'); }
      document.documentElement.classList.add('has-custom-bg');
      $('setting-bg-opacity-row')?.classList.remove('hidden');
      if ($('setting-bg-status')) $('setting-bg-status').textContent = t('settings.bgCustom');
    } else {
      layer.style.backgroundImage = '';
      layer.classList.remove('has-bg');
      if (miniBg) { miniBg.style.backgroundImage = ''; miniBg.classList.remove('has-bg'); }
      document.documentElement.classList.remove('has-custom-bg');
      $('setting-bg-opacity-row')?.classList.add('hidden');
      if ($('setting-bg-status')) $('setting-bg-status').textContent = t('settings.bgDefault');
    }
    applyFlClashColorScheme();
  }

  // FlClash ThemeTextScaleItem：拖动时仅预览 Aa 盒子，松手再应用到全站（彻底消灭跳动！）
  function previewFontScale(percent) {
    const clamped = Math.min(125, Math.max(85, Number(percent) || 100));
    $('setting-font-scale').style.setProperty('--progress', ((clamped - 85) / 40 * 100) + '%');
    document.querySelectorAll('.scale-ticks span').forEach((dot, i) => {
      dot.classList.toggle('passed', 85 + i * 5 < clamped);
      dot.classList.toggle('current', 85 + i * 5 === clamped);
    });
    if ($('font-scale-preview')) {
      $('font-scale-preview').style.setProperty('--preview-scale', String(clamped / 100));
    }
    if ($('font-scale-badge')) $('font-scale-badge').textContent = `${clamped}%`;
    $('font-scale-reset')?.classList.toggle('hidden', clamped === 100);
  }

  function applyFontScale(percent) {
    const clamped = Math.min(125, Math.max(85, Number(percent) || 100));
    document.documentElement.style.setProperty('--text-scale', String(clamped / 100));
    localStorage.setItem('hoshino-studio-font-scale', String(clamped));
    if ($('setting-font-scale')) $('setting-font-scale').value = String(clamped);
    previewFontScale(clamped);
    if (cmEditor) setTimeout(() => cmEditor.refresh(), 30);
  }

  const FONT_UNICODE_LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
  const FONT_UNICODE_CJK = 'U+2E80-2FFF, U+3000-303F, U+31C0-31EF, U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF, U+FE30-FE4F, U+FF00-FFEF';
  const FONT_GENERICS = new Set(['sans-serif', 'serif', 'monospace', 'system-ui', '-apple-system', 'blinkmacsystemfont', 'ui-sans-serif', 'ui-monospace']);
  const DEFAULT_GLOBAL_EN = "'Google Sans', 'Segoe UI'";
  const DEFAULT_GLOBAL_ZH = "'MiSans'";
  const DEFAULT_EDITOR_EN = "'JetBrains Mono'";
  const DEFAULT_EDITOR_ZH = "'MiSans'";

  const FONT_ALIASES = {
    'pingfang sc': ['苹方', '蘋方'],
    'harmonyos sans sc': ['鸿蒙黑体', '鴻蒙黑體'],
    'noto sans sc': ['思源黑体', '思源黑體'],
    'source han sans sc': ['思源黑体', '思源黑體'],
    'source han serif sc': ['思源宋体', '思源宋體'],
    'lxgw wenkai': ['霞鹜文楷', '霞鶩文楷'],
    'lxgw wenkai screen': ['霞鹜文楷屏幕版', '霞鶩文楷螢幕版'],
    'lxgw wenkai mono': ['霞鹜文楷等宽', '霞鶩文楷等寬'],
    'microsoft yahei ui': ['微软雅黑', '微軟雅黑'],
    'microsoft yahei': ['微软雅黑', '微軟雅黑'],
    'kaiti': ['楷体', '楷體'],
    'stkaiti': ['华文楷体', '華文楷體'],
    'simsun': ['宋体', '宋體'],
    'nsimsun': ['新宋体', '新宋體'],
    'stsong': ['华文宋体', '華文宋體'],
    'fangsong': ['仿宋'],
    'stfangsong': ['华文仿宋', '華文仿宋'],
    'simhei': ['黑体', '黑體'],
    'dengxian': ['等线', '等線'],
    'sarasa mono sc': ['更纱黑体', '更紗黑體'],
  };
  const CJK_FONT_RE = /[\u3400-\u9fff]|\b(?:sc|tc|cn|hk|jp|kr|cjk|hei|song|kai|fang|yuan|ming|gothic|meiryo|yu|noto|source han|harmony|misans|lxgw|pingfang|yahei|simsun|kaiti|fangsong|simhei|dengxian|sarasa|wenkai)\b/i;

  let systemFonts;
  let fontRequest;
  const fontAliases = new Map();
  const fontKey = name => name.trim().toLowerCase();

  function buildFontEntry(family, extraNames = []) {
    const aliases = FONT_ALIASES[fontKey(family)] || [];
    const names = [...new Set([family, ...extraNames, ...aliases].filter(Boolean))];
    return { family, names, search: fontKey(names.join(' ')) };
  }

  function detectPresetFontsByCanvas() {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    const presets = new Set();
    document.querySelectorAll('select[id^="font-"] option').forEach((opt) => {
      for (const fam of parseFontFamilies(opt.value)) presets.add(fam);
    });
    const probeText = {
      cjk: 'HoshinoStudio 博客排版测试 0123456789',
      latin: 'mmmmmmmmmmlli HoshinoStudio 0123456789',
    };
    const baselines = ['monospace', 'sans-serif', 'serif'];
    const found = [];
    for (const fam of presets) {
      const text = CJK_FONT_RE.test(fam) ? probeText.cjk : probeText.latin;
      const quoted = `"${fam.replace(/"/g, '\\"')}"`;
      let detected = false;
      for (const base of baselines) {
        ctx.font = `72px ${base}`;
        const baseWidth = ctx.measureText(text).width;
        ctx.font = `72px ${quoted}, ${base}`;
        if (Math.abs(ctx.measureText(text).width - baseWidth) > 0.1) {
          detected = true;
          break;
        }
      }
      if (detected) found.push({ family: fam, extraNames: [] });
    }
    return found;
  }

  // 只在首次打开字体菜单时通过 Chromium Local Font Access API 懒加载枚举（零子进程），不可用时降级为 Canvas 探测。
  async function getFontCatalog() {
    if (systemFonts) return systemFonts;
    if (fontRequest) return fontRequest;
    fontRequest = (async () => {
      const rawMap = new Map();
      let loadedFromApi = false;
      if (typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function') {
        try {
          const rows = await window.queryLocalFonts();
          if (Array.isArray(rows) && rows.length) {
            loadedFromApi = true;
            for (const row of rows) {
              const family = String(row?.family || '').trim();
              if (!family) continue;
              const extras = rawMap.get(family) || [];
              const fullName = String(row?.fullName || '').trim();
              if (fullName && fontKey(fullName) !== fontKey(family) && !extras.includes(fullName)) {
                extras.push(fullName);
              }
              rawMap.set(family, extras);
            }
          }
        } catch {
          // 降级到纯前端 Canvas 预设探测
        }
      }
      if (!loadedFromApi) {
        for (const item of detectPresetFontsByCanvas()) {
          if (!rawMap.has(item.family)) rawMap.set(item.family, item.extraNames);
        }
      }
      const families = new Map();
      for (const [family, extras] of rawMap.entries()) {
        if (families.has(family)) continue;
        const entry = buildFontEntry(family, extras);
        families.set(family, entry);
        for (const name of entry.names) {
          const key = fontKey(name);
          if (!fontAliases.has(key)) fontAliases.set(key, entry);
        }
      }
      systemFonts = [...families.values()].sort((a, b) => a.family.localeCompare(b.family));
      // Do not mistake the generated Studio* aliases for installed families.
      for (const face of document.fonts) {
        const name = face.family.replace(/^['"]+|['"]+$/g, '');
        if (fontKey(name) === 'misans' && !fontAliases.has(fontKey(name))) {
          const entry = buildFontEntry(name);
          fontAliases.set(fontKey(name), entry);
        }
      }
      updateFontLivePreview(resolvedFonts);
      return systemFonts;
    })();
    return fontRequest;
  }

  function parseFontFamilies(stackStr) {
    return String(stackStr || '')
      .split(',')
      .map((s) => s.trim().replace(/^['"]+|['"]+$/g, '').trim())
      .filter((name) => name && !FONT_GENERICS.has(name.toLowerCase()));
  }

  function isStackAvailable(stack) {
    if (!systemFonts?.length) return true;
    const [primary] = parseFontFamilies(stack);
    return !primary || fontAliases.has(fontKey(primary));
  }

  function setFontSelection(select, value) {
    const custom = select.querySelector('[data-system-font]');
    if (custom && custom.value !== value) custom.remove();
    if (value && !Array.from(select.options).some(opt => opt.value === value)) {
      const opt = new Option(parseFontFamilies(value)[0] || value, value);
      opt.dataset.systemFont = 'true';
      select.add(opt);
    }
    select.value = value || '';
  }

  function buildWeightFaceRules(alias, families, unicodeRange, fallbackFamilies = []) {
    const all = [...new Set([...families, ...fallbackFamilies])];
    if (!all.length) return '';
    const weights = [
      { w: 400, suffixes: [' Regular', ''] },
      { w: 500, suffixes: [' Medium'] },
      { w: 600, suffixes: [' SemiBold', ' Semibold', ' Demibold'] },
      { w: 700, suffixes: [' Bold', ' SemiBold', ' Semibold'] },
    ];
    return weights.map(({ w, suffixes }) => {
      const srcs = [];
      for (const fam of all) {
        const clean = fam.replace(/"/g, '\\"');
        for (const suf of suffixes) {
          const candidate = `${clean}${suf}`;
          if (!srcs.includes(`local("${candidate}")`)) srcs.push(`local("${candidate}")`);
        }
      }
      return `@font-face{font-family:"${alias}";src:${srcs.join(',')};font-weight:${w};font-style:normal;unicode-range:${unicodeRange};font-display:swap;}`;
    }).join('\n');
  }

  function injectUnicodeFontFaces({ uiEn, uiZh, pvEn, pvZh, edEn, edZh }) {
    let styleEl = $('studio-font-faces');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'studio-font-faces';
      document.head.appendChild(styleEl);
    }
    const rules = [
      buildWeightFaceRules('StudioUiLatin', parseFontFamilies(uiEn), FONT_UNICODE_LATIN, ['Google Sans', 'Segoe UI']),
      buildWeightFaceRules('StudioUiCJK', parseFontFamilies(uiZh), FONT_UNICODE_CJK, ['MiSans']),
      buildWeightFaceRules('StudioPreviewLatin', parseFontFamilies(pvEn), FONT_UNICODE_LATIN, ['Google Sans', 'Segoe UI']),
      buildWeightFaceRules('StudioPreviewCJK', parseFontFamilies(pvZh), FONT_UNICODE_CJK, ['MiSans']),
      buildWeightFaceRules('StudioEditorLatin', parseFontFamilies(edEn), FONT_UNICODE_LATIN, ['JetBrains Mono', 'Cascadia Code', 'Consolas']),
      buildWeightFaceRules('StudioEditorCJK', parseFontFamilies(edZh), FONT_UNICODE_CJK, ['MiSans']),
    ].filter(Boolean);
    const css = rules.join('\n');
    if (styleEl.textContent !== css) styleEl.textContent = css;
  }

  function buildIsolatedStack(latinAlias, cjkAlias, zhRaw, generic) {
    const zhFams = parseFontFamilies(zhRaw);
    const hasExplicitNonMiSans = zhFams.length && !zhFams.every((f) => f.toLowerCase() === 'misans');
    const cjkTail = hasExplicitNonMiSans
      ? `"${cjkAlias}", ${zhFams.map((f) => `"${f}"`).join(', ')}, "MiSans"`
      : `"${cjkAlias}", "MiSans"`;
    return `"${latinAlias}", ${cjkTail}, ${generic}`;
  }

  function readFontFormState() {
    return {
      globalEn: $('font-global-en')?.value || '',
      globalZh: $('font-global-zh')?.value || '',
      uiEn: $('font-ui-en')?.value || '',
      uiZh: $('font-ui-zh')?.value || '',
      pvEn: $('font-preview-en')?.value || '',
      pvZh: $('font-preview-zh')?.value || '',
      edEn: $('font-editor-en')?.value || '',
      edZh: $('font-editor-zh')?.value || '',
    };
  }

  let resolvedFonts;
  function updateFontLivePreview(resolved) {
    if (!resolved) return;
    function describe(stack, defaults) {
      const names = parseFontFamilies(stack);
      if (!systemFonts?.length) return { name: names.join(' / ') };
      const candidates = [...names, ...defaults];
      const name = candidates.find(f => fontAliases.has(fontKey(f)));
      if (!name) return { name: names[0], warn:true };
      return { name, warn:false };
    }
    function display(id, ...choices) {
      const element = $(id);
      const warn = choices.some(choice => choice.warn);
      element.textContent = choices.map(choice => choice.name).join(' + ') + (warn ? t('font.fallbackWarn') : '');
      element.classList.toggle('is-fallback', warn);
    }
    display('font-live-latin-name', describe(resolved.uiEn, ['Google Sans', 'Segoe UI']));
    display('font-live-cjk-name', describe(resolved.uiZh, ['MiSans']));
    display('font-live-code-name', describe(resolved.edEn, ['JetBrains Mono', 'Cascadia Code', 'Consolas']),
      describe(resolved.edZh, ['MiSans']));
  }

  function applyFontPreferences() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('hoshino-studio-fonts') || '{}'); } catch {}
    const gEn = saved.globalEn || DEFAULT_GLOBAL_EN;
    const gZh = saved.globalZh || DEFAULT_GLOBAL_ZH;
    const uiEn = saved.uiEn || gEn;
    const uiZh = saved.uiZh || gZh;
    const pvEn = saved.pvEn || gEn;
    const pvZh = saved.pvZh || gZh;
    const edEn = saved.edEn || DEFAULT_EDITOR_EN;
    const edZh = saved.edZh || DEFAULT_EDITOR_ZH;

    resolvedFonts = { uiEn, uiZh, pvEn, pvZh, edEn, edZh };
    injectUnicodeFontFaces(resolvedFonts);

    document.documentElement.style.setProperty('--font-ui', buildIsolatedStack('StudioUiLatin', 'StudioUiCJK', uiZh, 'sans-serif'));
    document.documentElement.style.setProperty('--font-preview', buildIsolatedStack('StudioPreviewLatin', 'StudioPreviewCJK', pvZh, 'sans-serif'));
    document.documentElement.style.setProperty('--font-editor', buildIsolatedStack('StudioEditorLatin', 'StudioEditorCJK', edZh, 'monospace'));

    setFontSelection($('font-global-en'), saved.globalEn);
    setFontSelection($('font-global-zh'), saved.globalZh);
    setFontSelection($('font-ui-en'), saved.uiEn);
    setFontSelection($('font-ui-zh'), saved.uiZh);
    setFontSelection($('font-preview-en'), saved.pvEn);
    setFontSelection($('font-preview-zh'), saved.pvZh);
    setFontSelection($('font-editor-en'), saved.edEn);
    setFontSelection($('font-editor-zh'), saved.edZh);
    updateFontLivePreview(resolvedFonts);
    syncAllCustomSelects();
    if (cmEditor) setTimeout(() => cmEditor.refresh(), 30);
  }

  function saveFontPreferences(shouldPersist = true) {
    const fontPrefs = readFontFormState();
    localStorage.setItem('hoshino-studio-fonts', JSON.stringify(fontPrefs));
    applyFontPreferences();
    if (shouldPersist) persistPreferences();
  }

  // ---------- FlClash 风格自定义玻璃下拉菜单（全局替换原生蓝底 Select） ----------
  const customSelectRegistry = new Map();

  function syncCustomSelectLabel(selectEl) {
    const entry = customSelectRegistry.get(selectEl);
    if (!entry) return;
    const opt = selectEl.options[selectEl.selectedIndex];
    entry.wrap.dataset.value = selectEl.value;
    entry.labelEl.textContent = opt ? opt.textContent : t('ui.selectPlaceholder');
  }

  function syncAllCustomSelects() {
    customSelectRegistry.forEach((_, sel) => syncCustomSelectLabel(sel));
  }

  async function showFontMenu(select, trigger) {
    const menu = document.createElement('div');
    menu.className = 'floating-menu select-popup font-popup';
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'search-input';
    search.placeholder = t('font.search');
    search.setAttribute('aria-label', search.placeholder);
    const list = document.createElement('div');
    list.className = 'select-scroll';
    list.setAttribute('role', 'listbox');
    list.textContent = t('font.loading');
    menu.append(search, list);
    showMenu(menu, trigger, false, 370);

    const catalog = await getFontCatalog();
    if (!menu.isConnected) return;
    const isCjkSlot = /-zh$/.test(select.id);
    const recommendations = [];
    const choices = new Set();
    for (const opt of select.options) {
      const fams = parseFontFamilies(opt.value);
      const [primary] = fams;
      const entry = primary ? fontAliases.get(fontKey(primary)) : undefined;
      if (opt.dataset.systemFont && entry) continue;
      const aliasNames = [...new Set(fams.flatMap(f => FONT_ALIASES[fontKey(f)] || []))];
      const searchEntry = entry || (fams.length ? { family: primary, names: [...new Set([primary, ...aliasNames])], search: fontKey([primary, ...aliasNames].join(' ')) } : undefined);
      const available = !primary || isStackAvailable(opt.value);
      recommendations.push({ label: opt.textContent, value: opt.value, entry: searchEntry, available, isDefault: !opt.value });
      if (entry) choices.add(entry.family);
    }
    const installed = catalog
      .filter(f => !choices.has(f.family))
      .map(entry => ({ label: entry.family, value: `'${entry.family}'`, entry, available: true, isDefault: false }));
    if (isCjkSlot) {
      installed.sort((a, b) => {
        const aCjk = CJK_FONT_RE.test(a.entry.search) ? 0 : 1;
        const bCjk = CJK_FONT_RE.test(b.entry.search) ? 0 : 1;
        return aCjk - bCjk || a.label.localeCompare(b.label);
      });
    }
    const current = select.value;
    const selectedFamily = fontAliases.get(fontKey(parseFontFamilies(current)[0] || ''));
    function render() {
      const query = fontKey(search.value);
      const fragment = document.createDocumentFragment();
      const group = (text, items, hideUnavailableWhenIdle = false) => {
        const matches = items.filter(i => {
          if (hideUnavailableWhenIdle && !query && !i.isDefault && !i.available) return false;
          return !query || i.entry?.search.includes(query) || fontKey(i.label).includes(query);
        });
        if (!matches.length) return;
        const title = document.createElement('div');
        title.className = 'cselect-group-label';
        title.textContent = text;
        fragment.append(title);
        for (const { label, value, entry, available } of matches) {
          const button = document.createElement('button');
          const selected = current === value || (entry && entry === selectedFamily);
          button.type = 'button';
          button.className = 'floating-menu-item';
          button.dataset.font = value;
          button.setAttribute('role','option');
          button.setAttribute('aria-selected', String(!!selected));
          button.classList.toggle('is-selected', !!selected);
          const caption = document.createElement('span');
          caption.textContent = label;
          if (available && value) caption.style.fontFamily = value;
          const alias = entry?.names.find(name => fontKey(name) !== fontKey(label) && !fontKey(label).includes(fontKey(name)));
          if (alias) {
            const subtitle = document.createElement('small');
            subtitle.textContent = alias;
            caption.append(subtitle);
          }
          button.append(caption);
          if (!available) {
            button.disabled = true;
            button.classList.add('is-unavailable');
            const badge = document.createElement('span');
            badge.className = 'font-unavail-tag';
            badge.textContent = t('font.unavailable');
            button.append(badge);
          } else if (selected) button.append('✓');
          fragment.append(button);
        }
      };
      group(t('font.recommended'), recommendations, true);
      group(t('font.installed'), installed, false);
      if (!fragment.childElementCount || !catalog.length) {
        const hint = document.createElement('div');
        hint.className = 'cselect-group-label';
        hint.textContent = t(catalog.length ? 'font.noMatch' : 'font.listUnavailable');
        fragment.append(hint);
      }
      list.replaceChildren(fragment);
      list.scrollTop = 0;
      if (!query) list.querySelector('.is-selected')?.scrollIntoView({ block:'nearest' });
    }
    let timer;
    search.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (menu.isConnected) render(); }, 90);
    };
    list.onclick = e => {
      const button = e.target.closest('[data-font]');
      if (!button || button.disabled) return;
      setFontSelection(select, button.dataset.font);
      closeFloatingMenu(true);
      select.dispatchEvent(new Event('change', { bubbles:true }));
    };
    menu.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); return; }
      if (e.key === 'Enter' && e.target === search && !e.isComposing) {
        clearTimeout(timer);
        render();
        return list.querySelector('button:enabled')?.click();
      }
      if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const buttons = [...list.querySelectorAll('button:enabled')];
      const index = buttons.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
      (buttons[Math.min(index, buttons.length - 1)] || search).focus();
    };
    render();
  }

  function enhanceSelectElement(selectEl) {
    if (!selectEl || customSelectRegistry.has(selectEl)) return;
    const wrap = document.createElement('div');
    wrap.className = 'cselect-wrap';
    if (selectEl.closest('.font-pair')) {
      const caption = document.createElement('span');
      caption.dataset.i18n = 'fmt.' + selectEl.id.split('-').pop();
      caption.textContent = t(caption.dataset.i18n);
      wrap.appendChild(caption);
    }
    if (selectEl.style.minWidth) wrap.style.minWidth = selectEl.style.minWidth;
    if (selectEl.classList.contains('sort-select')) wrap.style.flex = '1';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    if (selectEl.id === 'article-state') trigger.dataset.tip = t('ui.folderState');
    if (selectEl.hasAttribute('aria-label')) trigger.setAttribute('aria-label', selectEl.getAttribute('aria-label'));
    trigger.className = 'cselect-trigger';
    trigger.innerHTML = `<span class="cselect-label"></span><svg class="cselect-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;

    selectEl.parentNode.insertBefore(wrap, selectEl);
    wrap.appendChild(selectEl);
    wrap.appendChild(trigger);
    selectEl.classList.add('cselect-native');

    const labelEl = trigger.querySelector('.cselect-label');
    customSelectRegistry.set(selectEl, { wrap, trigger, labelEl });
    syncCustomSelectLabel(selectEl);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const alreadyOpen = trigger.classList.contains('is-open');
      closeFloatingMenu();
      if (alreadyOpen) return;
      if (selectEl.closest('.font-pair')) return showFontMenu(selectEl, trigger);

      trigger.classList.add('is-open');
      const rect = trigger.getBoundingClientRect();
      const menu = document.createElement('div');
      menu.className = 'floating-menu';
      menu.style.minWidth = `${Math.max(rect.width, 130)}px`;
      menu.classList.add('select-popup');
      const list = document.createElement('div');
      list.className = 'select-scroll';
      menu.append(list);

      const appendOption = (opt) => {
        const isSelected = opt.value === selectEl.value;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `floating-menu-item${isSelected ? ' is-selected' : ''}`;
        item.innerHTML = `<span>${escapeHtml(opt.textContent)}</span>${isSelected ? '<span>✓</span>' : ''}`;
        item.addEventListener('click', () => {
          selectEl.value = opt.value;
          syncCustomSelectLabel(selectEl);
          closeFloatingMenu(true);
          selectEl.dispatchEvent(new Event('input', { bubbles: true }));
          selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        });
        list.appendChild(item);
      };

      Array.from(selectEl.children).forEach((child) => {
        if (child.tagName === 'OPTGROUP') {
          const grp = document.createElement('div');
          grp.className = 'cselect-group-label';
          grp.textContent = child.label;
          list.appendChild(grp);
          Array.from(child.children).forEach(appendOption);
        } else if (child.tagName === 'OPTION') {
          appendOption(child);
        }
      });

      if (selectEl.id === 'git-branch-select') {
        const add = document.createElement('button');
        add.className = 'floating-menu-item';
        add.textContent = '+ ' + t('wb.addBranch');
        add.onclick = () => { closeFloatingMenu(); $('new-branch-btn').click(); };
        list.append(add);
      }
      showMenu(menu, trigger, false, 280);
    });

    selectEl.addEventListener('change', () => syncCustomSelectLabel(selectEl));
  }

  function enhanceAllSelects() {
    document.querySelectorAll('select').forEach(enhanceSelectElement);
  }

  // 统一显示悬浮提示，避免原生提示重复出现。
  function initCustomTooltips() {
    const tipEl = document.createElement('div');
    tipEl.className = 'fl-tooltip';
    document.body.appendChild(tipEl);
    let showTimer = null;
    let currentHost = null;

    const hideTip = () => {
      clearTimeout(showTimer);
      currentHost = null;
      tipEl.classList.remove('is-visible');
    };

    document.addEventListener('mouseover', (e) => {
      const host = e.target?.closest?.('[data-tip]');
      if (!host) return;
      const text = host.getAttribute('data-tip');
      if (!text) return;
      if (host === currentHost) return;
      currentHost = host;
      clearTimeout(showTimer);
      showTimer = setTimeout(() => {
        if (currentHost !== host || !document.body.contains(host)) return;
        tipEl.textContent = host.getAttribute('data-tip') || '';
        const rect = host.getBoundingClientRect();
        tipEl.style.left = '0px';
        tipEl.style.top = '0px';
        const tw = tipEl.offsetWidth || 64;
        const th = tipEl.offsetHeight || 28;
        const left = Math.min(window.innerWidth - tw - 8, Math.max(8, rect.left + rect.width / 2 - tw / 2));
        const top = rect.bottom + th + 10 > window.innerHeight ? rect.top - th - 6 : rect.bottom + 6;
        tipEl.style.left = `${Math.round(left)}px`;
        tipEl.style.top = `${Math.round(top)}px`;
        tipEl.classList.add('is-visible');
      }, 220);
    });

    document.addEventListener('mouseout', (e) => {
      if (currentHost && !currentHost.contains(e.relatedTarget)) hideTip();
    });
    document.addEventListener('mousedown', hideTip);
    window.addEventListener('scroll', hideTip, true);
  }

  // ---------- 顶栏全局工作区下拉管理菜单（图标操作 + 状态小圆点） ----------
  async function renameWorkspace(id) {
    closeFloatingMenu();
    const target = state.workspaces.find(w => w.id === id);
    const name = (await askText(t('wb.defaultName'), target?.name || ''))?.trim();
    if (!name || target?.name === name) return;
    try {
      const data = await api('/api/workspaces/rename', { method: 'POST', body: JSON.stringify({ id, name }) });
      closeFloatingMenu();
      state.workspaces = data.workspaces;
      const current = data.workspaces.find(w => w.id === data.activeWorkspaceId);
      $('workspace-name').textContent = current?.name || t('top.workspace');
      renderStartPage();
      await renderSettingsWorkspaces(data);
    } catch (err) { reportFailure(err); }
  }

  function syncWorkspaceDot() {
    const current = state.workspaces.find(w => w.id === state.activeWorkspaceId);
    const dot = $('workspace-dot');
    dot.hidden = !current;
    const status = workspaceStatus(current, state.activeWorkspaceId);
    dot.className = 'ws-status-dot ' + status;
    dot.title = t('ws.' + status);
  }

  async function openWorkspaceDropdown(anchorEl) {
    const alreadyOpen = activeFloatingMenu?.classList.contains('ws-dropdown-menu');
    closeFloatingMenu();
    if (alreadyOpen) return;
    const request = workspaceMenuRequest;
    try {
      const data = await api('/api/workspaces');
      if (request !== workspaceMenuRequest) return;
      state.workspaces = data.workspaces || [];
      state.activeWorkspaceId = data.activeWorkspaceId || '';
      syncWorkspaceDot();
    } catch (err) { return reportFailure(err); }

    const menu = document.createElement('div');
    menu.className = 'floating-menu ws-dropdown-menu';

    const rowsHtml = state.workspaces.length
      ? state.workspaces
          .map((w) => {
            const isActive = w.id === state.activeWorkspaceId;
            const dotCls = workspaceStatus(w, state.activeWorkspaceId);
            const dotTip = t('ws.' + dotCls);
            return `
              <div class="ws-drop-row ${isActive ? 'is-active' : ''}" data-ws-drop-pick="${escapeHtml(w.id)}">
                <div class="ws-drop-main">
                  <span class="ws-status-dot ${dotCls}" data-tip="${escapeHtml(dotTip)}"></span>
                  <div class="ws-drop-text">
                    <span class="ws-drop-name"><small class="ws-state">${escapeHtml(dotTip)}</small>${escapeHtml(w.name)}</span>
                    <span class="ws-drop-path">${escapeHtml(w.dir)}</span>
                  </div>
                </div>
                <div class="ws-drop-icons">
                  <button type="button" class="ws-drop-ico-btn" data-ws-drop-rename="${escapeHtml(w.id)}" data-tip="${escapeHtml(t('ws.rename'))}">
                    <svg class="ui-ico" style="width:14px;height:14px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                  </button>
                  <button type="button" class="ws-drop-ico-btn" data-ws-drop-open="${escapeHtml(w.dir)}" data-tip="${escapeHtml(t('ws.openDir'))}">
                    <svg class="ui-ico" style="width:14px;height:14px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>
                  </button>
                  <button type="button" class="ws-drop-ico-btn is-danger" data-ws-drop-remove="${escapeHtml(w.id)}" data-tip="${escapeHtml(t('ws.removeList'))}">
                    <svg class="ui-ico" style="width:14px;height:14px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                  </button>
                </div>
              </div>`;
          })
          .join('')
      : `<div class="muted" style="padding:10px;text-align:center;">${escapeHtml(t('ws.noneSaved'))}</div>`;

    menu.innerHTML = `
      <div class="ws-drop-header">${escapeHtml(t('ws.listTitle'))}</div>
      ${rowsHtml}
      <div class="ws-drop-divider"></div>
      <button type="button" class="floating-menu-item" id="ws-drop-add-btn">
        <span style="display:inline-flex;align-items:center;gap:7px;font-weight:600;color:var(--studio-accent);">
          <svg class="ui-ico" style="width:15px;height:15px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          ${escapeHtml(t('ws.addNew'))}
        </span>
      </button>`;

    showMenu(menu, anchorEl);

    menu.querySelectorAll('[data-ws-drop-pick]').forEach((row) => {
      row.addEventListener('click', async (e) => {
        if (e.target.closest('button')) return;
        const id = row.dataset.wsDropPick;
        closeFloatingMenu();
        await changeWorkspace(id);
      });
    });

    menu.querySelectorAll('[data-ws-drop-rename]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await renameWorkspace(btn.dataset.wsDropRename);
      });
    });

    menu.querySelectorAll('[data-ws-drop-open]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.hoshinoDesktop?.openPath?.(btn.dataset.wsDropOpen);
        closeFloatingMenu();
      });
    });

    menu.querySelectorAll('[data-ws-drop-remove]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.dataset.wsDropRemove;
        closeFloatingMenu();
        await removeWorkspace(id);
      });
    });

    menu.querySelector('#ws-drop-add-btn')?.addEventListener('click', async () => {
      closeFloatingMenu();
      await changeWorkspace();
    });
  }

  async function removeWorkspace(id) {
    const entry = state.workspaces.find(w => w.id === id);
    if (!entry || publishing || state.switching) return;
    if (!await askConfirm(t('confirm.removeInfo', { name:entry.name }), {
      title:t('confirm.remove'), okText:t('wb.remove'),
    })) return;
    if (id === state.activeWorkspaceId && !await canLeave()) return;
    state.switching = true;
    try {
      await api('/api/workspaces/' + encodeURIComponent(id), { method:'DELETE' });
      await loadWorkbenchData();
      if (state.activeView === 'settings') await Promise.all([renderSettingsWorkspaces(), refreshIdentity()]);
    } catch (err) { reportFailure(err); }
    finally { state.switching = false; }
  }

  async function changeWorkspace(id) {
    if (publishing || state.switching) return;
    if (id && !state.workspaces.find(w => w.id === id)?.valid) return showNotice(t('ws.unavailable'));
    if (id && id === state.activeWorkspaceId) return;
    let dir;
    if (!id) {
      dir = window.hoshinoDesktop ? await window.hoshinoDesktop.pickWorkspace() : await askText(t('ui.pick'));
      if (!dir) return;
    }
    if (!await canLeave()) return;
    if (!await confirmStopInstallIfBusy()) return;
    const settings = state.activeView === 'settings';
    const overlay = $('ws-transition');
    const y = $('view-settings').scrollTop;
    state.switching = true;
    try {
      document.body.inert = true;
      overlay.classList.remove('hidden');
      const delay = new Promise(resolve => setTimeout(resolve, reduceEffects.matches ? 0 : 700));
      // 遮罩先覆盖旧页面，待新内容就绪后再揭开，避免直接露出壁纸。
      const animate = !reduceEffects.matches && !readGlassOptions().performance;
      if (animate) await overlay.animate({ opacity: [0, 1] }, { duration: 110, easing: 'ease-out' }).finished;
      await api(id ? '/api/workspaces/activate' : '/api/workspace', { method: 'POST', body: JSON.stringify(id ? { id } : { dir }) });
      await loadWorkbenchData();
      if (settings) {
        await Promise.all([renderSettingsWorkspaces(), refreshIdentity()]);
        $('view-settings').scrollTop = y;
      }
      await delay;
      if (animate) {
        await overlay.animate({ opacity: [1, 0] }, { duration: 180, easing: 'ease-out' }).finished;
      }
    } catch (err) { reportFailure(err); }
    finally {
      overlay.classList.add('hidden');
      state.switching = false;
      document.body.inert = false;
    }
  }

  function renderStartPage() {
    const empty = !state.workspaceValid || (!state.current && !state.posts.length && !pendingFiles().length);
    $('view-editor').classList.toggle('is-empty', empty);
    $('start-page').classList.toggle('hidden', !empty);
    for (const btn of document.querySelectorAll('.rail-btn')) {
      btn.disabled = !state.workspaceValid && !['editor', 'ai', 'settings'].includes(btn.dataset.view);
    }
    if (!empty) return;
    $('start-title').textContent = t(state.workspaceValid ? 'ui.empty' : state.workspaceDir ? 'ui.invalid' : 'ui.welcome');
    $('start-help').textContent = state.workspaceValid ? state.workspaceDir : t('ui.help');
    $('start-action').textContent = t(state.workspaceValid ? 'ui.first' : 'ui.pick');
    const host = $('recent-workspaces');
    host.replaceChildren();
    if (state.workspaceValid) return;
    for (const w of state.workspaces.filter(w => w.valid && w.id !== state.activeWorkspaceId)) {
      if (!host.children.length) host.textContent = t('ui.recent');
      const button = document.createElement('button');
      button.className = 'btn btn-soft';
      button.textContent = w.name;
      button.dataset.tip = w.dir;
      button.onclick = () => changeWorkspace(w.id);
      host.append(button);
    }
  }

  const materialKey = 'hoshino-studio-material';
  const reduceEffects = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)');

  const glassRanges = ['transparency', 'blur'];
  const glassToggles = ['highlights', 'performance'];
  let highlightsEnabled = false;

  function readGlassOptions() {
    return {
      transparency: $('glass-transparency').valueAsNumber,
      blur: $('glass-blur').valueAsNumber,
      highlights: $('glass-highlights').checked,
      performance: $('glass-performance').checked,
    };
  }

  function applyGlassRanges(target) {
    const blur = $('glass-blur').valueAsNumber;
    const floor = Math.max(32, 96 - blur * 4);
    target.style.setProperty('--glass-floor', ($('glass-performance').checked ? 94 : floor) + '%');
    for (const key of glassRanges) {
      const input = $('glass-' + key);
      const unit = key === 'blur' ? 'px' : '%';
      $('glass-' + key + '-value').value = input.value + unit;
      target.style.setProperty('--glass-' + key, input.value + unit);
    }
  }

  function syncGlassOptions() {
    const root = document.documentElement;
    const { performance, highlights } = readGlassOptions();
    const frosted = root.dataset.material === 'frosted';
    highlightsEnabled = highlights && !performance && !frosted && !reduceEffects.matches;
    if (!highlightsEnabled) document.querySelectorAll('.pointer-lit').forEach(el => el.classList.remove('pointer-lit'));
    root.classList.toggle('glass-economy', performance);
    $('glass-transparency').disabled = performance;
    $('glass-blur').disabled = performance;
    $('glass-highlights').disabled = performance || frosted || reduceEffects.matches;
    $('glass-tip').textContent = t(performance ? 'settings.performanceTip' : 'settings.glassTip');
    applyGlassRanges(root);
    for (const key of [...glassRanges, 'floor']) document.querySelector('.sample-menu').style.removeProperty('--glass-' + key);
  }

  // 仅跟踪交互控件和浮层，不在滚动列表的每一行绑定光效。
  function trackGlass(surface) {
    const hasRim = surface.classList.contains('glass-surface');
    let frame = 0;
    let x, y;
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      surface.classList.remove('pointer-lit');
    };
    surface.addEventListener('pointerleave', clear);
    surface.addEventListener('pointercancel', clear);
    surface.addEventListener('pointermove', (event) => {
      if (!highlightsEnabled || event.pointerType === 'touch' || event.buttons) return;
      if (!hasRim && event.target.closest('.glass-surface')) return;
      if (surface.classList.contains('rail-btn') && !surface.classList.contains('is-active')) return;
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!highlightsEnabled) return;
        const rect = surface.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const u = (x - rect.left) / rect.width;
        const v = (y - rect.top) / rect.height;
        surface.style.setProperty('--light-x', (u * 100).toFixed(1) + '%');
        surface.style.setProperty('--light-y', (v * 100).toFixed(1) + '%');
        surface.classList.add('pointer-lit');
      });
    });
  }

  function syncMaterial() {
    const material = document.documentElement.dataset.material;
    document.querySelectorAll('[data-inline]').forEach(btn => btn.dataset.tip = t('fmt.' + btn.dataset.inline));
    $('block-menu').dataset.tip = t('fmt.block');
    document.querySelectorAll('[data-set-material]').forEach((button) => {
      const selected = button.dataset.setMaterial === material;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    $('material-description').textContent = t(`settings.${material}Hint`);
    syncGlassOptions();
  }

  async function saveMaterial(material) {
    localStorage.setItem(materialKey, material);
    if (!window.hoshinoDesktop?.setMaterial) return;
    const saved = await window.hoshinoDesktop.setMaterial(material, readGlassOptions()).catch(() => false);
    if (!saved) setStatus(t('settings.materialError'));
  }

  // Chromium 原生滚动条不直接过渡边框，改为在滚动容器上动画插值。
  function initScrollbarHover() {
    const scrollable = '.page-scroll, .post-list, .preview-pane, .CodeMirror-vscrollbar, .CodeMirror-hscrollbar, .ai-preview-scroll, .ai-chat-stream, .git-files-list, .git-diff-view, .git-detail-files, .build-log, .modal-box, .meta-panel, .component-popover, .floating-menu, .select-scroll, .slash-menu, #start-page, #recent-workspaces';
    let active;
    const animations = new WeakMap();
    function animateInset(el, inset) {
      const from = getComputedStyle(el).getPropertyValue('--scroll-inset');
      animations.get(el)?.cancel();
      el.style.setProperty('--scroll-inset', inset);
      if (!reduceEffects.matches && !$('glass-performance').checked) {
        animations.set(el, el.animate({ '--scroll-inset': [from, inset] }, { duration: 170, easing: 'ease-out' }));
      }
    }
    function highlight(el) {
      if (active === el) return;
      if (active) animateInset(active, '3px');
      active = el;
      if (active) animateInset(active, '1px');
    }
    document.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' || e.buttons) return;
      const el = e.target;
      if (!el.matches(scrollable)) return highlight(null);
      const rect = el.getBoundingClientRect();
      const vertical = rect.right - e.clientX <= 11 && el.scrollHeight > el.clientHeight;
      const horizontal = rect.bottom - e.clientY <= 11 && el.scrollWidth > el.clientWidth;
      highlight(vertical || horizontal ? el : null);
    }, { passive: true });
    document.addEventListener('pointerleave', () => highlight(null));
  }

  function initMaterials() {
    document.querySelectorAll('.glass-surface, .toolbar, .ai-composer, .rail-btn, #save-post, #new-post-btn, #dash-new-post-btn').forEach(trackGlass);
    reduceEffects.addEventListener('change', syncGlassOptions);
    document.querySelectorAll('.sample-menu [data-icon]').forEach(el => {
      el.innerHTML = postActionIcon(el.dataset.icon);
    });
    let userSelected = false;
    const sample = document.querySelector('.sample-menu');
    for (const key of glassRanges) {
      $('glass-' + key).addEventListener('input', () => applyGlassRanges(sample));
    }
    for (const key of [...glassRanges, ...glassToggles]) {
      $('glass-' + key).addEventListener('change', () => {
        userSelected = true;
        syncGlassOptions();
        saveMaterial(document.documentElement.dataset.material);
      });
    }
    document.querySelectorAll('[data-set-material]').forEach(button => {
      button.addEventListener('click', () => {
        userSelected = true;
        document.documentElement.dataset.material = button.dataset.setMaterial;
        syncMaterial();
        saveMaterial(button.dataset.setMaterial);
      });
    });
    syncMaterial();
    // 同一次启动仍可使用本地缓存；换端口后优先恢复桌面配置。
    window.hoshinoDesktop?.getWindowState?.().then(st => {
      syncPinButton(st?.alwaysOnTop);
      if (userSelected) return;
      if (st?.glass) {
        for (const key of glassRanges) $('glass-' + key).value = st.glass[key];
        for (const key of glassToggles) $('glass-' + key).checked = st.glass[key];
      }
      if (st?.material) {
        document.documentElement.dataset.material = st.material;
        localStorage.setItem(materialKey, st.material);
      } else if (localStorage.getItem(materialKey)) {
        saveMaterial(document.documentElement.dataset.material);
      }
      syncMaterial();
    }).catch(() => {});
  }

  function triggerThemeRipple() {
    const btn = $('theme-btn');
    if (!btn) return;
    btn.classList.remove('is-rippling');
    requestAnimationFrame(() => {
      btn.classList.add('is-rippling');
      btn.addEventListener('animationend', () => btn.classList.remove('is-rippling'), { once: true });
    });
  }

  function syncThemeIcons(deferTitleBar = false) {
    const isDark = document.documentElement.classList.contains('dark');
    document.querySelectorAll('[data-set-theme]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.setTheme === (isDark ? 'dark' : 'light'));
    });
    if (!deferTitleBar) window.hoshinoDesktop?.setTitleBarTheme?.(isDark);
    applyFlClashColorScheme();
  }

  let viewTransitionWarmed = false;
  function warmUpViewTransition() {
    if (viewTransitionWarmed || readGlassOptions().performance || reduceEffects.matches || !document.startViewTransition) return;
    if (document.documentElement.classList.contains('theme-transitioning')) return;
    viewTransitionWarmed = true;
    try {
      const vt = document.startViewTransition(() => {});
      let anim = null;
      vt.ready.then(() => {
        anim = document.documentElement.animate(
          { clipPath: ['circle(100% at 0% 100%)', 'circle(100% at 0% 100%)'] },
          { duration: 1, pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
      vt.finished.finally(() => anim?.cancel());
    } catch {}
  }

  function toggleThemeWithDarkTide(nextIsDark, extraBeforeApply) {
    const root = document.documentElement;
    const toDark = Boolean(nextIsDark);
    const currentIsDark = root.classList.contains('dark');
    if (currentIsDark === toDark) {
      if (extraBeforeApply) {
        extraBeforeApply();
        syncThemeIcons();
      }
      return;
    }

    const applyTheme = (deferTitleBar) => {
      extraBeforeApply?.();
      root.classList.toggle('dark', toDark);
      localStorage.setItem('hoshino-studio-theme', toDark ? 'dark' : 'light');
      syncThemeIcons(deferTitleBar);
    };

    triggerThemeRipple();
    const performanceMode = readGlassOptions().performance;
    if (performanceMode || reduceEffects.matches || !document.startViewTransition) {
      applyTheme(false);
      persistPreferences();
      return;
    }

    viewTransitionWarmed = true;
    const maxRadius = Math.hypot(window.innerWidth, window.innerHeight);
    root.classList.remove('theme-to-dark', 'theme-to-light');
    root.classList.add('theme-transitioning', toDark ? 'theme-to-dark' : 'theme-to-light');

    const transition = document.startViewTransition(() => applyTheme(true));

    let titleBarSynced = false;
    let titleBarTimer = 0;
    const syncTitleBarNow = () => {
      if (titleBarSynced) return;
      titleBarSynced = true;
      window.hoshinoDesktop?.setTitleBarTheme?.(toDark);
    };

    let activeAnim = null;
    transition.ready.then(() => {
      titleBarTimer = setTimeout(syncTitleBarNow, toDark ? 720 : 680);
      const clipFrames = toDark
        ? ['circle(0px at 0% 100%)', `circle(${maxRadius}px at 0% 100%)`]
        : [`circle(${maxRadius}px at 100% 0%)`, 'circle(0px at 100% 0%)'];

      activeAnim = root.animate(
        { clipPath: clipFrames },
        {
          duration: toDark ? 1050 : 960,
          easing: toDark
            ? 'cubic-bezier(0.22, 1, 0.36, 1)'
            : 'cubic-bezier(0.4, 0, 0.2, 1)',
          fill: 'both',
          pseudoElement: toDark
            ? '::view-transition-new(root)'
            : '::view-transition-old(root)',
        }
      );
    }).catch(() => {});

    transition.finished.finally(() => {
      clearTimeout(titleBarTimer);
      syncTitleBarNow();
      activeAnim?.cancel();
      root.classList.remove('theme-transitioning', 'theme-to-dark', 'theme-to-light');
      persistPreferences();
    });
  }

  let pinInitialized = false;
  let lastPinnedState = false;
  function syncPinButton(isPinned) {
    const btn = $('win-pin-btn');
    if (!btn) return;
    const pinned = Boolean(isPinned);
    const changed = pinInitialized && lastPinnedState !== pinned;
    btn.classList.toggle('is-pinned', pinned);
    btn.innerHTML = pinned ? ICON_SVG.pinOn : ICON_SVG.pinOff;
    btn.setAttribute('data-tip', t(pinned ? 'top.unpinTip' : 'top.pinTip'));
    if (changed) {
      btn.classList.remove('anim-pin-in', 'anim-pin-out');
      void btn.offsetWidth;
      const cls = pinned ? 'anim-pin-in' : 'anim-pin-out';
      btn.classList.add(cls);
      btn.addEventListener('animationend', () => btn.classList.remove(cls), { once: true });
    }
    pinInitialized = true;
    lastPinnedState = pinned;
  }

  function setEditorMode(mode) {
    const split = $('editor-split');
    if (!split) return;
    split.classList.remove('mode-code', 'mode-split', 'mode-preview');
    split.classList.add(`mode-${mode}`);
    $('editor-mode-switch').dataset.mode = mode;
    document.querySelectorAll('[data-editor-mode]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.editorMode === mode);
      b.setAttribute('aria-pressed', String(b.dataset.editorMode === mode));
    });
    localStorage.setItem('hoshino-studio-editor-mode', mode);
    if (cmEditor) setTimeout(() => cmEditor.refresh(), 20);
    maybeShowPreviewJumpHint();
  }

  function initSplitResizer() {
    const resizer = $('editor-resizer');
    const split = $('editor-split');
    const leftPane = $('editor-pane');
    if (!resizer || !split || !leftPane) return;

    const savedPct = Number(localStorage.getItem('hoshino-studio-split-pct'));
    if (savedPct >= 22 && savedPct <= 78) {
      leftPane.style.flex = `0 0 ${savedPct}%`;
    }

    let dragging = false;
    resizer.addEventListener('mousedown', (e) => {
      e.preventDefault();
      dragging = true;
      resizer.classList.add('is-dragging');
      document.body.style.cursor = 'col-resize';
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const rect = split.getBoundingClientRect();
      const pct = Math.min(78, Math.max(22, ((e.clientX - rect.left) / rect.width) * 100));
      leftPane.style.flex = `0 0 ${pct.toFixed(2)}%`;
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('is-dragging');
      document.body.style.cursor = '';
      const rect = split.getBoundingClientRect();
      const leftRect = leftPane.getBoundingClientRect();
      const pct = Math.min(78, Math.max(22, (leftRect.width / rect.width) * 100));
      localStorage.setItem('hoshino-studio-split-pct', pct.toFixed(1));
      if (cmEditor) cmEditor.refresh();
    });
  }

  let wsRevision = 0;
  async function renderSettingsWorkspaces(snapshot) {
    const rev = ++wsRevision;
    const host = $('settings-ws-list');
    if (!host) return;
    try {
      const data = snapshot || await api('/api/workspaces');
      if (rev !== wsRevision) return;
      state.workspaces = data.workspaces || [];
      state.activeWorkspaceId = data.activeWorkspaceId || '';
      syncWorkspaceDot();
    } catch {}
    const current = state.workspaces.find(w => w.id === state.activeWorkspaceId);
    $('about-context').textContent = t('pref.context', { name:current?.name || '—', n:state.workspaces.length });
    if (!state.workspaces.length) {
      host.innerHTML = `<div class="settings-row"><span class="muted">${escapeHtml(t('ws.emptySettings'))}</span></div>`;
      return;
    }
    host.innerHTML = state.workspaces
      .map((w) => {
        const isActive = w.id === state.activeWorkspaceId;
        return `
          <div class="ws-item">
            <div class="ws-item-info">
              <div class="ws-item-name">
                <span>${escapeHtml(w.name)}</span>
                ${isActive ? `<span class="pill ws-current">● ${t('wb.current')}</span>` : ''}
              </div>
              <div class="ws-item-dir" title="${escapeHtml(w.dir)}">${escapeHtml(w.dir)}</div>
            </div>
            <div class="ws-item-actions">
              ${isActive ? '' : `<button class="btn btn-soft" data-ws-activate="${escapeHtml(w.id)}">${t('wb.switch')}</button>`}
              <button class="icon-btn" data-ws-open="${escapeHtml(w.dir)}" data-tip="${t('wb.folder')}">${postActionIcon('folder')}</button>
              <button class="icon-btn" data-ws-more="${escapeHtml(w.id)}" aria-label="${t('ui.more')}">•••</button>
            </div>
          </div>`;
      })
      .join('');

    host.querySelectorAll('[data-ws-activate]').forEach((b) =>
      b.addEventListener('click', async () => {
        await changeWorkspace(b.dataset.wsActivate);
      })
    );
    host.querySelectorAll('[data-ws-open]').forEach(b => b.onclick = () => window.hoshinoDesktop?.openPath?.(b.dataset.wsOpen));
    host.querySelectorAll('[data-ws-more]').forEach(b => b.onclick = () => {
      const id = b.dataset.wsMore;
      const same = menuAnchor === b;
      closeFloatingMenu();
      if (same) return;
      const menu = document.createElement('div');
      menu.className = 'floating-menu';
      menu.innerHTML = `<button class="floating-menu-item">${t('wb.rename')}</button><button class="floating-menu-item danger-action">${t('wb.remove')}</button>`;
      menu.firstElementChild.onclick = () => renameWorkspace(id);
      menu.lastElementChild.onclick = async () => {
        closeFloatingMenu();
        await removeWorkspace(id);
      };
      showMenu(menu, b, true);
    });
  }

  function reportFailure(error) {
    pushNotification({ type: 'error', title: t('wb.failed'), body: error.message });
  }

  function persistPreferences() {
    prefs = preferences({ ...prefs,
      fonts: [...document.querySelectorAll('.font-pair select')].map(el => el.selectedIndex),
      fontMap: readFontFormState(),
      accent: localStorage.getItem('hoshino-studio-accent') || prefs.accent,
      theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
      style: localStorage.getItem('hoshino-studio-color-style') || 'soft',
      scale: Number($('setting-font-scale').value),
      black: $('setting-pure-black').checked, lang: window.hoshinoI18n.getLang(),
    });
    window.hoshinoDesktop?.savePreferences?.(prefs).then(ok => {
      if (!ok) reportFailure(new Error(t('wb.invalid')));
    }).catch(reportFailure);
  }

  function syncPrefs() {
    for (const el of document.querySelectorAll('[data-pref]')) {
      const val = prefs[el.dataset.pref];
      if (el.type === 'checkbox') el.checked = val;
      else el.value = val;
    }
    $('naming-example').textContent = { original:'lake.webp', date:'20261228-a3f9c2.webp', article:'post-01.webp' }[prefs.naming];
    document.querySelector('[data-pref=quality]').disabled = !prefs.webp;
    $('quality-value').value = prefs.quality + '%';
    if (!state.dirty) $('meta-touch-updated').checked = prefs.updated;
    if ($('color-picker')) $('color-picker').value = prefs.accent;
    const customList = prefs.recent.filter((c) => !PRESET_ACCENTS.has(c.toLowerCase())).slice(0, MAX_CUSTOM_COLORS);
    const activeHex = (localStorage.getItem('hoshino-studio-accent') || prefs.accent || '#3b82f6').toLowerCase();
    $('recent-colors').replaceChildren(...customList.map((color) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch-btn';
      b.dataset.accent = color;
      b.style.setProperty('--sw', color);
      b.title = color;
      b.classList.toggle('is-active', color.toLowerCase() === activeHex);
      b.onclick = () => chooseColor(color);
      return b;
    }));
    syncAllCustomSelects();
  }

  function chooseColor(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return syncPrefs();
    const clean = hex.toLowerCase();
    if (!PRESET_ACCENTS.has(clean)) {
      const customs = prefs.recent.filter((c) => !PRESET_ACCENTS.has(c.toLowerCase()) && c.toLowerCase() !== clean);
      prefs.recent = [clean, ...customs].slice(0, MAX_CUSTOM_COLORS);
    }
    applyAccentColor(clean);
    syncPrefs();
  }

  let identityRequest = 0, emailTimer;
  async function refreshIdentity() {
    const ws = state.workspaceDir;
    const request = ++identityRequest;
    clearTimeout(emailTimer);
    const toggle = $('identity-toggle');
    toggle.classList.add('hidden');
    toggle.setAttribute('aria-pressed', 'false');
    toggle.onclick = toggle.onblur = null;
    $('identity-value').textContent = '…';
    const id = ws && await api('/api/git/identity').catch(() => null);
    if (request !== identityRequest || ws !== state.workspaceDir) return;
    const email = id?.email || '';
    const at = email.lastIndexOf('@');
    const masked = at > 0 ? email.slice(0, Math.min(2, at - 1)) + '***' + email.slice(at) : email && '***';
    const show = reveal => {
      clearTimeout(emailTimer);
      $('identity-value').textContent = [id?.name, reveal ? email : masked].filter(Boolean).join(' · ') || t('pref.noIdentity');
      toggle.setAttribute('aria-pressed', String(reveal));
      if (reveal) emailTimer = setTimeout(() => show(false), 6000);
    };
    show(false);
    toggle.classList.toggle('hidden', !email);
    toggle.setAttribute('aria-label', t('pref.email'));
    toggle.onclick = () => show(toggle.getAttribute('aria-pressed') !== 'true');
    toggle.onblur = () => show(false);
  }

  function restorePrefs(input) {
    prefs = preferences(input);
    const { accent, theme, style, black, scale, lang } = prefs;
    for (const [key, value] of Object.entries({ accent, theme, 'color-style': style, 'pure-black': +black, 'font-scale': scale })) {
      localStorage.setItem('hoshino-studio-' + key, value);
    }
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.hoshinoI18n.setLang(lang);
    const hasFontMap = prefs.fontMap && Object.keys(prefs.fontMap).length > 0;
    if (hasFontMap) {
      localStorage.setItem('hoshino-studio-fonts', JSON.stringify(prefs.fontMap));
      applyFontPreferences();
    } else if (prefs.fonts.length) {
      document.querySelectorAll('.font-pair select').forEach((select, i) => {
        const index = prefs.fonts[i];
        if (Number.isInteger(index) && index < select.length) select.selectedIndex = index;
      });
      saveFontPreferences(false);
    }
  }

  function initSettings() {
    const panel = $('view-settings');
    const nav = $('pref-nav');
    const sentinel = $('pref-nav-sentinel');
    const tabs = [...nav.children];
    const sections = tabs.map(btn => $(btn.id.replace('nav-', 'sec-')));
    const content = nav.parentElement;
    let frame, stops = [];
    function follow() {
      frame = 0;
      const y = panel.scrollTop;
      if (y <= 0) nav.classList.remove('is-stuck');
      const index = Math.max(0, stops.findLastIndex(stop => stop <= y + 1));
      tabs.forEach((btn, i) => btn.classList.toggle('chosen', i === index));
    }
    function measureSections() {
      if (!panel.clientHeight) return;
      const style = getComputedStyle(panel);
      const inset = parseFloat(style.paddingTop) + nav.offsetHeight + 12;
      const origin = panel.getBoundingClientRect().top + panel.clientTop + inset - panel.scrollTop;
      stops = sections.map((section, i) => i ? section.getBoundingClientRect().top - origin : 0);
      // 只补足末栏对齐导航所缺的距离。测量关于卡片底边，避免绝对定位装饰层干扰计算。
      const endAnchor = $('settings-about-card') || content.lastElementChild;
      const end = endAnchor.getBoundingClientRect().bottom;
      const remaining = end - origin - stops.at(-1);
      const extra = panel.clientHeight - inset - parseFloat(style.paddingBottom) - remaining;
      const padBottom = Math.max(0, Math.ceil(extra));
      content.style.paddingBottom = padBottom + 'px';
      content.style.setProperty('--settings-spacer-h', padBottom + 'px');
      $('settings-spacer-deco')?.classList.toggle('is-compact', padBottom < 180);
      scheduleFollow();
    }
    function scheduleFollow() {
      if (!frame) frame = requestAnimationFrame(follow);
    }
    tabs.forEach((btn, i) => btn.onclick = () => {
      measureSections();
      panel.scrollTo({ top: stops[i],
        behavior: reduceEffects.matches || readGlassOptions().performance ? 'instant' : 'smooth' });
    });
    panel.addEventListener('scroll', scheduleFollow, { passive:true });
    if (sentinel && 'IntersectionObserver' in window) {
      const stickyObserver = new IntersectionObserver(
        ([entry]) => {
          nav.classList.toggle('is-stuck', !entry.isIntersecting && panel.scrollTop > 0);
        },
        { root: panel, threshold: 0 }
      );
      stickyObserver.observe(sentinel);
    }
    const layoutObserver = new ResizeObserver(measureSections);
    for (const el of [panel, nav, content]) layoutObserver.observe(el);
    syncPrefs();
    for (const el of panel.querySelectorAll('[data-pref]')) {
      el.onchange = () => {
        const key = el.dataset.pref;
        prefs[key] = el.type === 'checkbox' ? el.checked : ['quality','autosave'].includes(key) ? +el.value : el.value;
        persistPreferences();
        syncPrefs();
        if (key === 'autosave') { clearTimeout(autoTimer); autoTimer = null; scheduleSave(); }
      };
    }
    const quality = panel.querySelector('[data-pref=quality]');
    quality.oninput = () => $('quality-value').value = quality.value + '%';
    $('color-add-btn').onclick = () => {
      const picker = $('color-picker');
      picker.value = localStorage.getItem('hoshino-studio-accent') || prefs.accent || '#3b82f6';
      picker.click();
    };
    $('color-picker').oninput = e => {
      applyFlClashColorScheme(e.target.value);
    };
    $('color-picker').onchange = e => chooseColor(e.target.value);
    $('color-reset').onclick = () => {
      prefs.recent = [];
      applyAccentColor('#3b82f6');
      syncPrefs();
    };
    $('identity-reload').onclick = refreshIdentity;
    $('connection-result').textContent = t('pref.connect');
    const about = (title, message) => askConfirm(message, { title, notice:true, okText:t('confirm.close'), tone:'neutral' });
    $('about-log').onclick = () => about(t('pref.log') + ' · v' + state.appVersion, t('pref.notes'));
    $('about-credits').onclick = () => about(t('pref.credits'),
      t('pref.thanks') + '\n\nAstro · Electron · Bootstrap Icons\nCodeMirror · Marked · KaTeX\nSharp · gray-matter · Git');
    $('test-model').onclick = async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      $('connection-result').textContent = '…';
      const start = performance.now();
      const ok = await fetchAvailableModels(true);
      $('connection-result').textContent = ok ? Math.round(performance.now() - start) + ' ms' : t('wb.testFail');
      btn.disabled = false;
    };
    $('ai-chat-model').addEventListener('change', e => {
      prefs.model = e.target.value;
      persistPreferences();
      syncAiModelDropdown();
    });
    $('show-keys').onclick = () => showNotice('Ctrl+S / Ctrl+Z / Ctrl+Enter\n' + t('wb.keyHelp'), '', 'info');
    $('copy-env').onclick = async () => {
      await navigator.clipboard.writeText('HoshinoStudio Desktop ' + state.appVersion + '\n' + navigator.userAgent);
      pushNotification({ title: t('wb.copy'), body: '✓' });
    };
    $('pref-export').onclick = () => {
      const settings = { version:1, prefs: preferences(prefs), material:document.documentElement.dataset.material, glass:readGlassOptions() };
      const a = document.createElement('a');
      a.download = 'HoshinoStudio.json';
      a.href = URL.createObjectURL(new Blob([JSON.stringify(settings,null,2)], {type:'application/json'}));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href),1000);
    };
    $('pref-import').onclick = () => $('pref-file').click();
    $('pref-file').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      try {
        if (file.size > 65536) throw Error();
        const data = JSON.parse(await file.text());
        if (data.version !== 1 || !data.prefs || typeof data.prefs !== 'object' || Array.isArray(data.prefs) || !['soft','crystal','frosted'].includes(data.material)) throw Error();
        if (!await askConfirm(t('wb.confirmImport'), { title:t('confirm.import'), okText:t('wb.import') })) return;
        restorePrefs(data.prefs);
        syncPrefs();
        syncThemeIcons();
        applyFontScale(prefs.scale);
        setSelectValue('setting-lang', prefs.lang);
        syncAiModelDropdown();
        for (const k of glassRanges) if (Number.isInteger(data.glass?.[k])) $('glass-' + k).value = data.glass[k];
        for (const k of glassToggles) if (typeof data.glass?.[k] === 'boolean') $('glass-' + k).checked = data.glass[k];
        document.documentElement.dataset.material = data.material;
        syncMaterial();
        await saveMaterial(data.material);
        persistPreferences();
        scheduleSave();
        renderSettingsView();
        pushNotification({title:t('wb.saved')});
      } catch { reportFailure(new Error(t('wb.invalid'))); }
    };
    panel.addEventListener('change', e => {
      if (e.target.matches('#setting-lang,#setting-font-scale,#setting-pure-black,.font-pair select')) persistPreferences();
      if (e.target.id === 'setting-lang') {
        $('connection-result').textContent = t('pref.connect');
        renderSettingsWorkspaces();
        refreshIdentity();
      }
    });
    document.addEventListener('click', e => {
      if (e.target.closest('[data-color-style],#font-scale-reset')) persistPreferences();
    });
  }

  async function renderSettingsView() {
    if ($('setting-lang') && window.hoshinoI18n) $('setting-lang').value = window.hoshinoI18n.getLang();
    syncThemeIcons();
    applyFontPreferences();
    await Promise.all([renderSettingsWorkspaces(), loadAiEnvStatus(), refreshIdentity()]);
  }

  function closeDrawer() {
    $('view-editor').classList.remove('drawer-open');
  }

  function syncLayout() {
    const collapsed = innerWidth < 1280 || localStorage.getItem('hoshino-studio-rail-collapsed') === '1';
    $('nav-rail').classList.toggle('is-collapsed', collapsed);
    $('nav-rail').classList.remove('is-hover-open');
    $('rail-toggle-btn').dataset.tip = t(collapsed ? 'rail.expandTip' : 'rail.collapseTip');
    $('view-editor').classList.toggle('list-closed', localStorage.getItem('hoshino-studio-list-closed') === '1');
    closeDrawer();
    updateRailIndicator();
  }

  function bindWindowEvents() {
    if (window.hoshinoDesktop?.onRequestClose) {
      window.hoshinoDesktop.onRequestClose(async () => {
        if ($('confirm-dialog').open || state.switching || batchSaving) return;
        if (!await confirmStopInstallIfBusy()) return;
        if (await canLeave()) window.hoshinoDesktop.confirmClose?.();
      });
    } else {
      window.addEventListener('beforeunload', e => {
        if (pendingFiles().length || batchSaving || state.saving || depsInstalling) e.returnValue = false;
      });
    }

    // 自绘悬浮窗口控制按钮
    $('win-min-btn')?.addEventListener('click', () => window.hoshinoDesktop?.windowMinimize?.());
    $('win-max-btn')?.addEventListener('click', () => window.hoshinoDesktop?.windowMaximizeToggle?.());
    $('win-close-btn')?.addEventListener('click', () => window.hoshinoDesktop?.windowClose?.());
    $('win-pin-btn')?.addEventListener('click', async () => {
      const next = !$('win-pin-btn').classList.contains('is-pinned');
      const pinned = window.hoshinoDesktop?.setAlwaysOnTop
        ? await window.hoshinoDesktop.setAlwaysOnTop(next)
        : next;
      syncPinButton(pinned);
    });
    window.hoshinoDesktop?.onWindowStateChanged?.((st) => {
      syncPinButton(st.alwaysOnTop);
      document.documentElement.classList.toggle('is-maximized', Boolean(st.maximized));
      document.documentElement.classList.toggle('is-fullscreen', Boolean(st.fullScreen));
      if (st.nativeTitleBar !== undefined) {
        document.documentElement.classList.toggle('native-titlebar', Boolean(st.nativeTitleBar));
      }
    });

    $('theme-btn').addEventListener('click', () => {
      toggleThemeWithDarkTide(!document.documentElement.classList.contains('dark'));
    });
  }

  function bindEvents() {
    const rail = $('nav-rail');
    let hoverTimer;
    document.querySelectorAll('.rail-btn').forEach((b) => b.addEventListener('click', () => {
      clearTimeout(hoverTimer);
      switchView(b.dataset.view);
    }));
    $('rail-toggle-btn').addEventListener('click', () => {
      clearTimeout(hoverTimer);
      if (innerWidth < 1280) return rail.classList.toggle('is-hover-open');
      localStorage.setItem('hoshino-studio-rail-collapsed', rail.classList.contains('is-collapsed') ? '0' : '1');
      syncLayout();
    });
    rail.addEventListener('mouseenter', () => {
      clearTimeout(hoverTimer);
      if (rail.classList.contains('is-collapsed')) hoverTimer = setTimeout(() => rail.classList.add('is-hover-open'), 230);
    });
    rail.addEventListener('mouseleave', () => {
      clearTimeout(hoverTimer);
      rail.classList.remove('is-hover-open');
    });
    $('article-toggle').addEventListener('click', () => {
      if (innerWidth < 1160) return $('view-editor').classList.toggle('drawer-open');
      const closed = $('view-editor').classList.toggle('list-closed');
      localStorage.setItem('hoshino-studio-list-closed', closed ? '1' : '0');
    });
    new ResizeObserver(() => cmEditor?.refresh()).observe($('editor-pane'));
    for (const [id, trigger] of Object.entries(panels)) {
      document.body.append($(id));
      $(trigger).addEventListener('click', () => togglePanel(id));
    }
    document.addEventListener('click', e => {
      if (e.target.closest('.floating-menu')) return;
      if (!menuAnchor?.contains(e.target)) closeFloatingMenu();
      if (!e.target.closest('#sidebar, #article-toggle')) closeDrawer();
      if (!e.target.closest('#meta-panel, #toggle-meta-btn, #component-menu-btn, #component-popover, #cover-modal')) closePanels();
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      clearTimeout(hoverTimer);
      if (activeFloatingMenu) return closeFloatingMenu(true);
      if (!$('slash-menu').classList.contains('hidden')) return closeSlashMenu();
      if (!$('cover-modal').classList.contains('hidden')) {
        $('cover-modal').classList.add('hidden');
        return $('open-cover-picker').focus();
      }
      closePanels(true);
      if ($('view-editor').classList.contains('drawer-open')) $('article-toggle').focus();
      closeDrawer();
      rail.classList.remove('is-hover-open');
    });
    window.addEventListener('resize', () => {
      closeFloatingMenu();
      closeSlashMenu();
      syncLayout();
      for (const [id, trigger] of Object.entries(panels)) {
        if (!$(id).classList.contains('hidden')) placePopup($(id), $(trigger), id === 'meta-panel');
      }
    });
    document.addEventListener('scroll', e => {
      if (activeFloatingMenu && e.target.contains(menuAnchor)) closeFloatingMenu();
    }, true);
    window.addEventListener('error', (e) => {
      reportDebugLog('ERROR', 'renderer', e.message || '未捕获前端错误', {
        source: e.filename,
        line: e.lineno,
        col: e.colno,
      });
    });
    window.addEventListener('unhandledrejection', (e) => {
      reportDebugLog('ERROR', 'renderer', '未处理的 Promise 拒绝', {
        reason: e.reason instanceof Error ? e.reason.message : String(e.reason),
      });
    });

    // 通知详情模态框事件
    const notifyDialog = $('notify-detail-dialog');
    const closeNotifyDetail = () => { if (notifyDialog?.open) notifyDialog.close(); };
    $('notify-detail-close')?.addEventListener('click', closeNotifyDetail);
    $('notify-detail-x')?.addEventListener('click', closeNotifyDetail);
    notifyDialog?.addEventListener('click', (e) => {
      if (e.target === notifyDialog) closeNotifyDetail();
    });
    $('notify-detail-copy')?.addEventListener('click', async () => {
      if (!activeNotifyDetail) return;
      const payload = [activeNotifyDetail.title, activeNotifyDetail.body, activeNotifyDetail.detail].filter(Boolean).join('\n\n');
      try {
        await navigator.clipboard.writeText(payload);
        setStatus(t('notify.copied'));
      } catch {}
    });
    $('notify-detail-logdir')?.addEventListener('click', () => {
      if (state.debugLogDir) window.hoshinoDesktop?.openPath?.(state.debugLogDir);
    });

    $('open-cover-picker').addEventListener('click', openCoverPicker);
    $('close-cover-modal').addEventListener('click', () => $('cover-modal').classList.add('hidden'));

    // 三态编辑器视图切换
    document.querySelectorAll('[data-editor-mode]').forEach((b) => {
      b.addEventListener('click', () => setEditorMode(b.dataset.editorMode));
    });

    $('preview-mode-btn').innerHTML = ICON_SVG.desktop;
    $('preview-mode-btn').addEventListener('click', () => {
      const m = $('preview-wrapper').classList.toggle('mobile-view');
      $('preview-mode-btn').innerHTML = m ? ICON_SVG.mobile : ICON_SVG.desktop;
    });
    // 排序同步（写作台侧边栏 & 文章总览）
    const applySortChange = (by, desc) => {
      state.sortBy = by;
      state.sortDesc = desc;
      localStorage.setItem('hoshino-studio-sort-by', by);
      localStorage.setItem('hoshino-studio-sort-dir', desc ? 'desc' : 'asc');
      if ($('editor-post-sort')) $('editor-post-sort').value = by;
      if ($('dash-post-sort')) $('dash-post-sort').value = by;
      if ($('editor-sort-dir')) $('editor-sort-dir').textContent = desc ? '↓' : '↑';
      if ($('dash-sort-dir')) $('dash-sort-dir').textContent = desc ? '↓' : '↑';
      syncAllCustomSelects();
      renderEditorPostList();
      if (state.activeView === 'posts') renderPostsDashboard();
    };
    $('editor-post-sort')?.addEventListener('change', (e) => applySortChange(e.target.value, state.sortDesc));
    $('dash-post-sort')?.addEventListener('change', (e) => applySortChange(e.target.value, state.sortDesc));
    $('editor-sort-dir')?.addEventListener('click', () => applySortChange(state.sortBy, !state.sortDesc));
    $('dash-sort-dir')?.addEventListener('click', () => applySortChange(state.sortBy, !state.sortDesc));

    const create = () => createNewPost().catch(err => setStatus(err.message));
    $('start-action').onclick = () => state.workspaceValid ? create() : changeWorkspace();
    $('new-post-btn').onclick = $('dash-new-post-btn').onclick = create;
    $('dialog-cancel').onclick = () => $('text-dialog').close();
    $('dialog-value').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.isComposing) e.preventDefault();
    });
    $('search-posts').addEventListener('input', renderEditorPostList);
    $('save-post').onclick = saveCurrent;
    $('save-all').onclick = saveAll;
    $('article-state').onchange = () => markDirty();
    $('meta-touch-updated').onchange = () => { if (state.current) markDirty(); };
    $('post-list').onclick = e => {
      const file = e.target.closest('[data-filename]')?.dataset.filename;
      if (!file) return;
      if (file === state.current?.filename) return closeDrawer();
      openPost(file).catch(err => setStatus(err.message));
    };
    $('git-return').onclick = () => switchView('editor');
    $('git-switch').onclick = () => openWorkspaceDropdown($('git-switch'));

    ['title-input', 'meta-section', 'meta-category', 'meta-tags', 'meta-cover', 'meta-description', 'meta-math', 'meta-sticky'].forEach((id) => {
      $(id).addEventListener('input', () => { markDirty(true); updatePreview(); });
    });
    // 组件下拉面板与可视化卡片弹窗事件
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#slash-menu')) closeSlashMenu();
      if (!e.target.closest('#selection-bubble') && !e.target.closest('.CodeMirror') && !e.target.closest('#preview-content')) {
        hideSelectionBubble();
      }
    });

    const JUMP_HINT_KEY = 'hoshino-studio-preview-jump-hint-seen';
    let pendingPreviewJumpTarget = null;
    let cmFlashTimer = 0;

    function hidePreviewJumpHint(persist = false) {
      $('preview-jump-hint')?.classList.add('hidden');
      if (persist) localStorage.setItem(JUMP_HINT_KEY, '1');
    }

    window.maybeShowPreviewJumpHint = () => {
      if (localStorage.getItem(JUMP_HINT_KEY) === '1') return;
      const split = $('editor-split');
      if (!split || !split.classList.contains('mode-split') || !state.current) return;
      $('preview-jump-hint')?.classList.remove('hidden');
    };

    function resolvePreviewSourceTarget(node) {
      if (!(node instanceof Element)) return null;
      const previewEl = $('preview-content');
      if (!previewEl || !previewEl.contains(node)) return null;
      const el = node.closest('[data-source-line]');
      if (!el || !previewEl.contains(el)) return null;
      const line = Number(el.dataset.sourceLine);
      if (!Number.isInteger(line) || line < 1) return null;
      return {
        line,
        start: el.dataset.sourceStart != null ? Number(el.dataset.sourceStart) : null,
        end: el.dataset.sourceEnd != null ? Number(el.dataset.sourceEnd) : null,
      };
    }

    function jumpToSourceLine(target) {
      if (!target || !cmEditor) return;
      const split = $('editor-split');
      if (split?.classList.contains('mode-preview')) {
        setEditorMode('split');
      }
      const maxLine = Math.max(0, cmEditor.lineCount() - 1);
      const lineIndex = Math.max(0, Math.min(maxLine, Number(target.line || 1) - 1));
      const doJump = () => {
        cmEditor.refresh();
        cmEditor.setCursor({ line: lineIndex, ch: 0 });
        cmEditor.focus();
        const coords = cmEditor.charCoords({ line: lineIndex, ch: 0 }, 'local');
        const scroller = cmEditor.getScrollerElement();
        const top = Math.max(0, coords.top - scroller.clientHeight * 0.32);
        scroller.scrollTo({ top, behavior: reduceEffects.matches ? 'auto' : 'smooth' });
        cmEditor.addLineClass(lineIndex, 'background', 'cm-source-flash');
        clearTimeout(cmFlashTimer);
        cmFlashTimer = setTimeout(() => {
          cmEditor.removeLineClass(lineIndex, 'background', 'cm-source-flash');
        }, 1300);
        hidePreviewJumpHint(true);
      };
      if (split?.classList.contains('mode-preview')) setTimeout(doJump, 40);
      else doJump();
    }

    $('preview-jump-hint-close')?.addEventListener('click', () => hidePreviewJumpHint(true));

    // 预览区划词弹出悬浮菜单（Electron 桌面版优先使用原生右键菜单）
    $('preview-content').addEventListener('mouseup', () => {
      if (!window.hoshinoDesktop) setTimeout(() => showBubbleFromPreview(), 15);
    });
    $('preview-content').addEventListener('dblclick', (e) => {
      if (!prefs.previewJump) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      if (!targetEl) return;
      if (targetEl.closest('.katex, .preview-media.media-inline, .preview-media.media-display, a, button, summary, input, textarea')) return;
      const jumpTarget = resolvePreviewSourceTarget(targetEl);
      if (!jumpTarget) return;
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      jumpToSourceLine(jumpTarget);
    });
    $('preview-content').addEventListener('contextmenu', (e) => {
      if (!window.hoshinoDesktop) return;
      e.preventDefault();
      pendingPreviewJumpTarget = resolvePreviewSourceTarget(e.target);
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
      window.hoshinoDesktop.showContextMenu({
        hasSelection: Boolean(activeSelection),
        canJumpToSource: Boolean(pendingPreviewJumpTarget),
        source: 'preview',
        lang: window.hoshinoI18n?.getLang() || 'zh-CN',
      });
    });

    // Electron 原生右键菜单回调
    if (window.hoshinoDesktop) {
      window.hoshinoDesktop.onContextMenuAction(({ action, arg }) => {
        if (action === 'jump-source') {
          if (pendingPreviewJumpTarget) jumpToSourceLine(pendingPreviewJumpTarget);
          pendingPreviewJumpTarget = null;
          return;
        }
        if (action === 'format') applySelectionFormat(arg);
        else if (action === 'builder') openCardBuilder(arg);
        else if (action === 'snippet' && SNIPPETS[arg]) insertAtCursor(SNIPPETS[arg](getEditorSelection()));
        else if (action === 'ai' && activeSelection) {
          const selCopy = { ...activeSelection };
          if (arg === 'ask') {
            setAiQuote({ range: selCopy.range, text: selCopy.text });
            switchView('ai');
            $('ai-prompt')?.focus();
            setStatus(t('ai.quotedStatus', { n: selCopy.text.length }));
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

    // 顶部全局工作区下拉管理菜单
    $('workspace-pick-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openWorkspaceDropdown($('workspace-pick-btn'));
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
          setAiQuote({ range: selCopy.range, text: selCopy.text });
          switchView('ai');
          $('ai-prompt')?.focus();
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

    initMathEditor();
    initListWidth();
    initScrollbarHover();
    $('heading-menu').onclick = e => formatMenu(e.currentTarget, true);
    $('block-menu').onclick = e => formatMenu(e.currentTarget, false);
    document.querySelectorAll('[data-inline]').forEach(btn => {
      const kind = btn.dataset.inline;
      btn.onclick = () => insertAtCursor(INLINE_FORMATS[kind](getEditorSelection() || t('fmt.' + kind)));
    });
    document.querySelectorAll('[data-snippet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.snippet;
        if (key === 'math-block' || key === 'math-inline') return openMathEditor(key === 'math-block');
        const fn = SNIPPETS[key];
        if (!fn) return;
        closePanels();
        insertAtCursor(fn(getEditorSelection()));
      });
    });

    document.querySelectorAll('[data-builder]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closePanels();
        openCardBuilder(btn.dataset.builder);
      });
    });

    const closeCardModal = () => { $('card-modal').classList.add('hidden'); activeCardEdit = null; };
    $('close-card-modal').addEventListener('click', closeCardModal);
    $('cancel-card-modal').addEventListener('click', closeCardModal);
    $('delete-card-modal')?.addEventListener('click', async () => {
      if (!activeCardEdit?.range) return;
      if (!(await askConfirm(t('dialog.confirmDeleteComp'), { title:t('confirm.deleteComponent'), okText: t('common.delete'), danger: true }))) return;
      replaceSourceRange(activeCardEdit.range.start, activeCardEdit.range.end, '');
      closeCardModal();
    });
    $('card-builder-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!activeCardEdit) return;
      const cfg = CARD_BUILDERS[activeCardEdit.type];
      const fd = new FormData(e.target);
      const values = Object.fromEntries(fd.entries());
      const html = cfg.render(values);
      if (activeCardEdit.range) {
        replaceSourceRange(activeCardEdit.range.start, activeCardEdit.range.end, html);
        setStatus(t('ui.compUpdated', { title: cfg.title }));
      } else {
        insertAtCursor(`\n${html}\n`);
        setStatus(t('ui.compInserted', { title: cfg.title }));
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
        saveCurrent();
      }
    });

    // 文章总览筛选
    $('dash-search').oninput = renderPostsDashboard;
    $('dash-status').onchange = $('dash-section').onchange = renderPostsDashboard;
    $('dash-posts-grid').onclick = e => {
      const action = e.target.closest('[data-act]');
      if (!action) return;
      const post = state.posts.find(p => p.filename === action.closest('[data-file]').dataset.file);
      if (!post) return;
      if (['more', 'open-menu'].includes(action.dataset.act)) openMore(action, post, action.dataset.act === 'open-menu');
      else postAction(action.dataset.act, post).catch(err => setStatus(err.message));
    };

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
      setStatus(t('ui.friendAdded'));
    });

    // 发布与 Git 事件
    $('refresh-git-btn').addEventListener('click', () => {
      commitDetailCache.clear();
      loadPublishCenter();
    });

    $('git-branch-select')?.addEventListener('change', async (e) => {
      const target = e.target.value;
      if (!target || target === state.currentBranch) return;
      const isRemoteBranch = (state.branchesData?.remote || []).includes(target);
      const shortLocal = isRemoteBranch ? target.replace(/^[^/]+\//, '') : '';
      const hasSameLocal = isRemoteBranch && (state.branchesData?.local || []).some((b) => b.name === shortLocal);

      // 当远程分支对应的本地分支已存在且就是当前分支时，直接切到只读远程历史视角，避免原地切回本地造成“没读到远程”的错觉
      if (hasSameLocal && shortLocal === state.currentBranch) {
        const remoteName = target.split('/')[0];
        const rSel = $('git-remote-select');
        if (rSel && [...rSel.options].some((o) => o.value === remoteName)) rSel.value = remoteName;
        e.target.value = state.currentBranch;
        syncAllCustomSelects();
        state.historyScope = 'remote';
        state.historyRemoteRef = target;
        updateHistoryScopeButtons(target);
        setStatus(t('git.viewingRemote', { target }));
        await showHistory(target);
        return;
      }

      try {
        if (!await canLeave()) {
          e.target.value = state.currentBranch;
          syncAllCustomSelects();
          return;
        }
        setStatus(t('git.switchingBranch', { target }));
        await api('/api/git/branches/checkout', { method: 'POST', body: JSON.stringify({ branch: target }) });
        commitDetailCache.clear();
        state.expandedCommitHash = null;
        state.historyScope = 'local';
        setStatus(t('git.switchedBranch', { target }));
        await loadPublishCenter();
        await reloadAfterGitChange();
      } catch (err) {
        await showNotice(err.message);
        await loadPublishCenter();
      }
    });

    $('git-remote-select')?.addEventListener('change', async () => {
      const remoteRef = getActiveRemoteRef();
      state.historyRemoteRef = remoteRef;
      if (state.historyScope === 'remote' && !remoteRef) state.historyScope = 'local';
      updateHistoryScopeButtons(remoteRef);
      if (state.historyScope === 'remote' && remoteRef) {
        await showHistory(remoteRef);
      } else {
        const remote = $('git-remote-select')?.value || 'origin';
        setStatus(remoteRef ? t('git.activeRemoteTrack', { remote, ref: remoteRef }) : t('git.activeRemote', { remote }));
      }
    });

    document.querySelectorAll('#git-history-scope [data-history-scope]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextScope = btn.dataset.historyScope;
        if (nextScope === state.historyScope) return;
        const remoteRef = getActiveRemoteRef();
        if (nextScope === 'remote' && !remoteRef) {
          setStatus(t('git.noSyncedRemote'));
          return;
        }
        state.historyScope = nextScope;
        state.expandedCommitHash = null;
        updateHistoryScopeButtons(remoteRef);
        await showHistory(remoteRef);
      });
    });

    $('new-branch-btn')?.addEventListener('click', async () => {
      const name = await askBranch();
      if (!name || !await canLeave()) return;
      try {
        await api('/api/git/branches/create', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
        commitDetailCache.clear();
        state.historyScope = 'local';
        setStatus(t('git.createdBranch', { name: name.trim() }));
        await loadPublishCenter();
      } catch (err) { await showNotice(err.message); }
    });

    $('delete-branch-btn')?.addEventListener('click', async () => {
      const others = (state.branchesData?.local || []).filter((b) => !b.isCurrent).map((b) => b.name);
      if (!others.length) return showNotice(t('dialog.noOtherBranches'));
      const target = await askText(`${t('publish.delBranch')} (${others.join(', ')})`, others[0]);
      if (!target || !target.trim()) return;
      if (!await confirmTask(t('confirm.deleteBranch'), t('dialog.confirmDelBranch', { name:target.trim() }), t('common.delete'),
          () => api('/api/git/branches/delete', { method:'POST', body:JSON.stringify({ name:target.trim() }) }))) return;
      try {
        await loadPublishCenter();
      } catch (err) { await showNotice(err.message); }
    });

    $('git-fetch-btn')?.addEventListener('click', async () => {
      const btn = $('git-fetch-btn');
      const remote = $('git-remote-select')?.value || 'origin';
      btn.disabled = true;
      try {
        const res = await api('/api/git/fetch', { method: 'POST', body: JSON.stringify({ remote }) });
        pushNotification({
          type: 'success',
          title: t('notify.fetchOkTitle'),
          body: t('notify.fetchOkBody', { remote }),
          detail: res.output || '',
        });
        await loadPublishCenter();
      } catch (err) {
        pushNotification({ type: 'error', title: t('notify.actionFailTitle'), body: err.message, detail: err.message });
      } finally { btn.disabled = false; }
    });

    $('git-pull-btn')?.addEventListener('click', async () => {
      if (!await canLeave()) return;
    if (!await confirmStopInstallIfBusy()) return;
      const btn = $('git-pull-btn');
      const remote = $('git-remote-select')?.value || 'origin';
      btn.disabled = true;
      try {
        const res = await api('/api/git/pull', { method: 'POST', body: JSON.stringify({ remote }) });
        commitDetailCache.clear();
        pushNotification({
          type: 'success',
          title: t('notify.pullOkTitle'),
          body: t('notify.pullOkBody', { remote }),
          detail: res.output || '',
        });
        await loadPublishCenter();
        await reloadAfterGitChange();
      } catch (err) {
        pushNotification({ type: 'error', title: t('notify.actionFailTitle'), body: err.message, detail: err.message });
      } finally { btn.disabled = false; }
    });

    $('ai-commit-btn').addEventListener('click', async () => {
      const paths = checkedPaths();
      if (!paths.length) {
        setStatus(t('wb.choose'));
        pushNotification({ type: 'warning', title: t('wb.choose'), body: t('wb.choose') });
        return;
      }
      const context = selectionContext;
      const previousText = $('commit-msg-input').value;
      const btn = $('ai-commit-btn');
      const oldText = btn.textContent;
      const model = ($('ai-chat-model')?.value || getConfiguredModels()[0] || 'deepseek-chat').trim();
      const isReasoner = /reasoner|r1|o1|o3|o4|thinking|qwq/i.test(model);
      btn.disabled = true;
      btn.textContent = t('publish.summarizing');
      try {
        const res = await api('/api/ai/commit-message', {
          method: 'POST',
          timeoutMs: isReasoner ? 65_000 : 35_000,
          body: JSON.stringify({ paths, detail: prefs.detail,
            provider: $('ai-provider')?.value || 'deepseek',
            baseUrl: ($('ai-base-url')?.value || 'https://api.deepseek.com/v1').trim(),
            model,
          }),
        });
        if (res.message && previousText === $('commit-msg-input').value && context === selectionContext && JSON.stringify(paths) === JSON.stringify(checkedPaths())) {
          const { type, summary } = parseMessage(res.message, $('commit-type').value);
          setSelectValue('commit-type', type);
          $('commit-msg-input').value = summary;
        }
      } catch (err) {
        pushNotification({ type: 'error', title: t('notify.actionFailTitle'), body: err.message, detail: err.message });
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    });
    $('run-build-btn').addEventListener('click', async () => {
      if (!await canLeave()) return;
    if (!await confirmStopInstallIfBusy()) return;
      const btn = $('run-build-btn');
      const labelSpan = btn.querySelector('span');
      const oldText = labelSpan ? labelSpan.textContent : btn.textContent;
      const workspace = state.workspaceDir;
      btn.disabled = true;
      if (labelSpan) labelSpan.textContent = t('publish.building');
      try {
        const res = await api('/api/git/build', { method: 'POST' });
        if (workspace !== state.workspaceDir) return;
        pushNotification({
          type: res.ok ? 'success' : 'error',
          title: t(res.ok ? 'notify.buildOkTitle' : 'notify.buildFailTitle'),
          body: res.summary || t(res.ok ? 'notify.buildOkBody' : 'notify.buildFailBody'),
          detail: res.output || '',
        });
      } catch (err) {
        if (workspace !== state.workspaceDir) return;
        pushNotification({
          type: 'error',
          title: t('notify.buildFailTitle'),
          body: err.message,
          detail: err.message,
        });
      } finally {
        btn.disabled = false;
        if (labelSpan) labelSpan.textContent = oldText;
      }
    });
    $('start-preview-btn').addEventListener('click', () => startBlogPreview({ autoPort: false }));
    $('do-push-btn').addEventListener('click', async () => {
      if (!await canLeave()) return;
    if (!await confirmStopInstallIfBusy()) return;
      const remote = $('git-remote-select')?.value || 'origin';
      const branch = state.currentBranch || '';
      const run = async () => {
        try {
          const res = await api('/api/git/push', { method: 'POST', body: JSON.stringify({ remote, branch, pushTags: true }) });
          pushNotification({
            type: 'success',
            title: t('notify.pushOkTitle'),
            body: formatPushSuccess(branch, remote),
            detail: res.pushOut || '',
          });
          commitDetailCache.clear();
          await loadPublishCenter();
        } catch (err) {
          pushNotification({
            type: 'error',
            title: t('notify.pushFailTitle'),
            body: err.message,
            detail: err.message,
          });
        }
      };
      await askConfirm(t('dialog.confirmPush', { branch:branch || 'HEAD', remote }), {
        title:t('confirm.push'), okText:t('wb.push'), run
      });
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
        setStatus(t('ui.remoteSaved'));
      } catch (err) { await showNotice(err.message); }
    });
    $('toggle-vercel-json').addEventListener('change', async (e) => {
      await api('/api/deploy/vercel-config', { method: 'POST', body: JSON.stringify({ enable: e.target.checked }) });
      await loadPublishCenter();
    });
    $('toggle-gh-workflow').addEventListener('change', async (e) => {
      await api('/api/deploy/github-workflow', { method: 'POST', body: JSON.stringify({ enable: e.target.checked }) });
      await loadPublishCenter();
    });

    // 独立 AI 聊天页与设置页事件
    $('ai-back-editor-btn')?.addEventListener('click', () => switchView('editor'));
    $('ai-clear-chat-btn')?.addEventListener('click', () => {
      state.chatMessages = [];
      renderAiChatStream();
    });
    $('ai-quote-clear')?.addEventListener('click', () => setAiQuote(null));
    $('ai-preview-content')?.addEventListener('mouseup', () => {
      const text = window.getSelection()?.toString().trim();
      if (text && text.length >= 2) {
        const src = getEditorValue();
        const idx = src.indexOf(text);
        setAiQuote({ text, range: idx >= 0 ? { start: idx, end: idx + text.length } : null });
      }
    });
    $('ai-chat-model')?.addEventListener('change', (e) => {
      localStorage.setItem('hoshino-studio-ai-active-model', e.target.value);
    });
    $('ai-chat-effort')?.addEventListener('change', saveAiConfig);

    $('ai-provider')?.addEventListener('change', () => {
      const p = AI_PRESETS[$('ai-provider').value];
      if (p?.baseUrl) $('ai-base-url').value = p.baseUrl;
      if (p?.models) $('ai-models-list').value = p.models;
      saveAiConfig();
      syncAiUi();
      fetchAvailableModels(false);
    });
    $('ai-base-url')?.addEventListener('change', () => {
      saveAiConfig();
      fetchAvailableModels(false);
    });
    $('ai-models-list')?.addEventListener('change', saveAiConfig);
    $('reload-env').addEventListener('click', reloadAiEnv);
    $('ai-refresh-models-btn')?.addEventListener('click', () => fetchAvailableModels(true));
    $('ollama-detect-btn')?.addEventListener('click', detectOllama);

    document.querySelectorAll('[data-ai-action]').forEach((b) => {
      const map = {
        polish: '润色内容，修正病句错别字，保持自然流畅的博客风格，只输出改写后的 Markdown：',
        expand: '适度扩写这段内容，补充清晰细节与例子，保持自然风格：',
        meta: '生成 1 句吸引人的简介（25字内）和 3~5 个标签：',
        style: '改写成博客专属 HTML 组件样式（使用标准 HTML 如 <div class="note-box">，禁止 ::: 语法）：',
        latex: '转换成规范 KaTeX LaTeX 公式（行内 $...$，块级 $$...$$）：',
      };
      b.addEventListener('click', () => askAi(map[b.dataset.aiAction], { mode: state.lastAiTarget?.text ? 'selection' : 'article' }));
    });
    $('ai-send-btn')?.addEventListener('click', () => {
      if (aiChatController) {
        aiChatController.abort();
        return;
      }
      const val = $('ai-prompt').value.trim();
      if (val) {
        $('ai-prompt').value = '';
        askAi(val, { mode: 'chat' });
      }
    });
    $('ai-prompt')?.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && $('ai-prompt').value.trim()) {
        const val = $('ai-prompt').value.trim();
        $('ai-prompt').value = '';
        askAi(val, { mode: 'chat' });
      }
    });

    // 设置页交互
    $('settings-add-ws-btn')?.addEventListener('click', () => changeWorkspace());

    $('setting-lang')?.addEventListener('change', (e) => {
      window.hoshinoI18n?.setLang(e.target.value);
      intro?.translate();
      syncWorkspaceDot();
      syncDraftList();
      $('setting-bg-status').textContent = t(document.documentElement.classList.contains('has-custom-bg') ? 'settings.bgCustom' : 'settings.bgDefault');
      loadAiEnvStatus();
      fetchAvailableModels(false);
      loadDebugConfig();
      renderRuntime();
      syncMaterial();
      syncAiModelDropdown();
      applyFontPreferences();
      syncAllCustomSelects();
      renderStartPage();
      renderAiChatStream();
      syncAiPreviewPane();
      syncPinButton($('win-pin-btn')?.classList.contains('is-pinned'));
      $('rail-toggle-btn').dataset.tip = t($('nav-rail').classList.contains('is-collapsed') ? 'rail.expandTip' : 'rail.collapseTip');
      $('workspace-name').textContent = state.workspaces.find(w => w.id === state.activeWorkspaceId)?.name || t('top.workspace');
      if (state.appVersion && $('settings-about-ver')) {
        $('settings-about-ver').textContent = `v${state.appVersion} · ${t('settings.aboutDesc')}`;
      }
      $('article-state').nextElementSibling.dataset.tip = t('ui.folderState');
      $('status-words').textContent = `${countWords(getEditorValue())} ${t('ui.wordUnit')}`;
      renderEditorPostList();
      if (state.activeView === 'posts') renderPostsDashboard();
      if (state.activeView === 'publish') loadPublishCenter();
      if (state.activeView === 'media') loadImages();
      if (state.activeView === 'friends') loadFriends();
      if (state.activeView === 'settings') renderSettingsWorkspaces();
      $('save-status').textContent = t(state.dirty ? 'ui.unsaved' : 'ui.saved');
    });

    document.querySelectorAll('[data-set-theme]').forEach((b) =>
      b.addEventListener('click', () => {
        toggleThemeWithDarkTide(b.dataset.setTheme === 'dark');
      })
    );

    $('setting-pure-black')?.addEventListener('change', (e) => {
      const checked = e.target.checked;
      if (checked && !document.documentElement.classList.contains('dark')) {
        toggleThemeWithDarkTide(true, () => {
          localStorage.setItem('hoshino-studio-pure-black', '1');
        });
        return;
      }
      localStorage.setItem('hoshino-studio-pure-black', checked ? '1' : '0');
      syncThemeIcons();
    });

    document.querySelectorAll('[data-color-style]').forEach((b) =>
      b.addEventListener('click', () => {
        localStorage.setItem('hoshino-studio-color-style', b.dataset.colorStyle);
        applyFlClashColorScheme();
      })
    );

    document.querySelectorAll('#accent-swatches .swatch-btn').forEach((b) =>
      b.addEventListener('click', () => applyAccentColor(b.dataset.accent))
    );

    $('setting-pick-bg')?.addEventListener('click', async () => {
      try {
        const bgUrl = window.hoshinoDesktop?.pickImage ? await window.hoshinoDesktop.pickImage() : null;
        if (!bgUrl) return;
        localStorage.removeItem('hoshino-studio-custom-bg');
        applyCustomBackground(bgUrl);
        const autoHex = await extractContrastAccentFromImage(bgUrl);
        applyAccentColor(autoHex);
        setStatus(t('ui.bgApplied', { hex: autoHex }));
      } catch (err) { await showNotice(err.message); }
    });

    $('setting-clear-bg')?.addEventListener('click', async () => {
      localStorage.removeItem('hoshino-studio-custom-bg');
      try { await api('/api/custom-bg', { method: 'DELETE' }); } catch {}
      applyCustomBackground('');
      setStatus(t('settings.bgReset'));
    });

    $('setting-bg-opacity')?.addEventListener('input', (e) => applyBgOpacity(e.target.value));

    // FlClash 零跳动滑条：拖动仅实时更新 Aa 预览，松手应用到全站
    $('setting-font-scale')?.addEventListener('input', (e) => previewFontScale(e.target.value));
    $('setting-font-scale')?.addEventListener('change', (e) => applyFontScale(e.target.value));
    $('font-scale-reset')?.addEventListener('click', () => applyFontScale(100));

    ['font-global-en', 'font-global-zh', 'font-ui-en', 'font-ui-zh', 'font-preview-en', 'font-preview-zh', 'font-editor-en', 'font-editor-zh'].forEach((id) => {
      $(id)?.addEventListener('change', () => saveFontPreferences(true));
    });

    $('setting-open-ws-dir')?.addEventListener('click', () => {
      window.hoshinoDesktop?.openPath?.(aiEnvDir || undefined);
    });
    $('setting-init-env')?.addEventListener('click', async () => {
      try {
        const res = await api('/api/ai/init-env', { method: 'POST' });
        await loadAiEnvStatus();
        setStatus(t(res.created ? 'ui.envCreated' : 'ui.envExists'));
        window.hoshinoDesktop?.openPath?.(res.path);
      } catch (err) { await showNotice(err.message); }
    });

    $('runtime-refresh').onclick = () => loadRuntime(true);
    $('runtime-diagnose-btn').onclick = () => runPreviewDiagnose();
    $('runtime-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('runtime-command').textContent);
        setStatus(t('ai.copied'));
      } catch { showNotice(t('runtime.unavailable')); }
    };
    $('open-data-dir').onclick = async () => {
      if (!await window.hoshinoDesktop?.openDataDirectory()) showNotice(t('runtime.unavailable'));
    };

    // 调试日志设置
    $('setting-debug-logging')?.addEventListener('change', async (e) => {
      const enabled = Boolean(e.target.checked);
      try {
        const res = await api('/api/debug/config', {
          method: 'POST',
          body: JSON.stringify({ enabled }),
        });
        applyDebugConfigState(res);
        setStatus(res.enabled ? t('ui.debugOn', { dir: res.logDir }) : t('ui.debugOff'));
      } catch (err) {
        e.target.checked = state.debugEnabled;
        await showNotice(err.message);
      }
    });
    $('setting-open-log-dir')?.addEventListener('click', async () => {
      if (!await window.hoshinoDesktop?.openPath?.(state.debugLogDir)) showNotice(t('runtime.logs'));
    });
    $('setting-clear-logs')?.addEventListener('click', async () => {
      await confirmTask(t('confirm.clear'), t('dialog.confirmClearLogs'), t('settings.clearLogs'), async () => {
        const res = await api('/api/debug/logs', { method: 'DELETE' });
        applyDebugConfigState(res);
      });
    });
  }

  let runtimeTools = null;
  let runtimeBusy = false;
  const runtimeNames = { node: 'Node.js', npm: 'npm', git: 'Git' };

  let depsInstalling = false;
  let depsInfoCache = null;
  let depsEventSource = null;
  let depsSelectedManager = 'npm';
  let depsAfterSuccess = '';

  function maybeShowPreviewJumpHint() {
    window.maybeShowPreviewJumpHint?.();
  }

  function closeDepsStream() {
    if (depsEventSource) {
      depsEventSource.close();
      depsEventSource = null;
    }
  }

  async function confirmStopInstallIfBusy() {
    if (!depsInstalling) return true;
    const ok = await askConfirm(t('deps.confirmAbort'), {
      title: t('deps.title'),
      okText: t('deps.stop'),
      danger: true,
    });
    if (!ok) return false;
    try { await api('/api/deps/install/stop', { method: 'POST' }); } catch {}
    depsInstalling = false;
    closeDepsStream();
    return true;
  }

  function syncDepsRegistryUi() {
    const active = prefs.installRegistry === 'npmmirror' ? 'npmmirror' : 'official';
    document.querySelectorAll('[data-install-registry]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.installRegistry === active);
      btn.setAttribute('aria-pressed', String(btn.dataset.installRegistry === active));
    });
  }

  function appendDepsLogLine(line) {
    const el = $('deps-log-output');
    if (!el) return;
    el.textContent += (el.textContent ? '\n' : '') + line;
    el.scrollTop = el.scrollHeight;
  }

  function renderDepsState(job) {
    const running = job?.status === 'running';
    depsInstalling = running;
    $('deps-progress-wrap').classList.toggle('hidden', !running);
    $('deps-stop-btn').classList.toggle('hidden', !running);
    $('deps-start-btn').disabled = running;
    if (running) {
      if (job.stage === 'verifying') $('deps-stage-text').textContent = t('deps.stageVerifying');
      else if (job.stage === 'stopping') $('deps-stage-text').textContent = t('deps.stageStopping');
      else $('deps-stage-text').textContent = t('deps.stageInstalling', { command: job.command || `${depsSelectedManager} install` });
      return;
    }
    if (job?.status === 'stopped') {
      $('deps-stage-text').textContent = t('deps.stageStopped');
      $('deps-start-btn').classList.remove('hidden');
      $('deps-preview-btn').classList.add('hidden');
    } else if (job?.status === 'done') {
      $('deps-stage-text').textContent = t(job.hasAstro ? 'deps.stageDone' : 'deps.stageDoneNoAstro');
      if (job.hasAstro) {
        $('deps-start-btn').classList.add('hidden');
        $('deps-preview-btn').classList.remove('hidden');
      } else {
        $('deps-start-btn').classList.remove('hidden');
        $('deps-preview-btn').classList.add('hidden');
      }
    } else if (job?.status === 'failed') {
      $('deps-stage-text').textContent = t('deps.stageFailed', { code: job.exitCode ?? -1 });
      $('deps-start-btn').classList.remove('hidden');
      $('deps-preview-btn').classList.add('hidden');
    }
  }

  function connectDepsStream() {
    closeDepsStream();
    const es = new EventSource('/api/deps/install/stream');
    depsEventSource = es;
    es.addEventListener('state', (e) => {
      try { renderDepsState(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('log', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data?.line) appendDepsLogLine(data.line);
      } catch {}
    });
    es.addEventListener('done', async (e) => {
      closeDepsStream();
      let payload = null;
      try { payload = JSON.parse(e.data); } catch {}
      renderDepsState(payload);
      await Promise.all([loadRuntime(true), intro?.recheck?.(true)]);
    });
    es.onerror = () => {
      if (depsEventSource === es && !depsInstalling) closeDepsStream();
    };
  }

  async function openDepsInstallDialog({ afterSuccess = '' } = {}) {
    const dialog = $('deps-install-dialog');
    if (!dialog) return;
    depsAfterSuccess = afterSuccess;
    syncDepsRegistryUi();
    $('deps-log-output').textContent = '';
    $('deps-log-details').open = false;
    $('deps-stage-text').textContent = t('deps.stageIdle');
    $('deps-missing-manager').classList.add('hidden');
    $('deps-start-btn').classList.remove('hidden');
    $('deps-preview-btn').classList.add('hidden');
    $('deps-stop-btn').classList.add('hidden');
    $('deps-progress-wrap').classList.add('hidden');

    let info;
    try {
      info = await api('/api/deps/info');
      depsInfoCache = info;
    } catch (err) {
      reportFailure(err);
      return;
    }
    $('deps-ws-badge').textContent = info.workspaceName || '';
    depsSelectedManager = info.detected?.manager || 'npm';
    const updateManagerText = () => {
      const lockfile = info.detected?.lockfile || '';
      $('deps-manager-info').textContent = lockfile && depsSelectedManager === info.detected?.manager
        ? t('deps.detected', { manager: depsSelectedManager, lockfile })
        : t('deps.detectedNoLock', { manager: depsSelectedManager });
      const missingNode = !info.hasNode;
      const missingMgr = !missingNode && !info.available?.[depsSelectedManager];
      $('deps-missing-manager').classList.toggle('hidden', !missingNode && !missingMgr);
      if (missingNode) {
        $('deps-missing-text').textContent = t('deps.missingNode');
        $('deps-use-npm-btn').classList.add('hidden');
        $('deps-start-btn').disabled = true;
      } else if (missingMgr) {
        $('deps-missing-text').textContent = t('deps.missingManager', { manager: depsSelectedManager });
        $('deps-use-npm-btn').classList.toggle('hidden', depsSelectedManager === 'npm' || !info.available?.npm);
        $('deps-start-btn').disabled = true;
      } else {
        $('deps-start-btn').disabled = Boolean(info.activeJob?.status === 'running');
      }
    };
    updateManagerText();

    document.querySelectorAll('[data-install-registry]').forEach(btn => {
      btn.onclick = () => {
        if (depsInstalling) return;
        prefs.installRegistry = btn.dataset.installRegistry === 'npmmirror' ? 'npmmirror' : 'official';
        syncDepsRegistryUi();
        persistPreferences();
      };
    });
    $('deps-use-npm-btn').onclick = () => {
      depsSelectedManager = 'npm';
      updateManagerText();
    };
    $('deps-guide-btn').onclick = () => {
      dialog.close();
      intro?.openGuide?.();
    };
    $('deps-copy-log').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('deps-log-output').textContent || '');
        setStatus(t('ai.copied'));
      } catch (err) { reportFailure(err); }
    };
    $('deps-start-btn').onclick = async () => {
      if (depsInstalling) return;
      $('deps-log-output').textContent = '';
      try {
        const job = await api('/api/deps/install', {
          method: 'POST',
          body: JSON.stringify({
            manager: depsSelectedManager,
            registry: prefs.installRegistry === 'npmmirror' ? 'npmmirror' : 'official',
          }),
        });
        renderDepsState(job);
        connectDepsStream();
      } catch (err) {
        if (err.code === 'INSTALL_IN_PROGRESS') reportFailure(new Error(t('deps.inProgress')));
        else if (err.code === 'MANAGER_MISSING') reportFailure(new Error(t('deps.missingBoth', { manager: depsSelectedManager })));
        else reportFailure(err);
      }
    };
    $('deps-stop-btn').onclick = async () => {
      try { await api('/api/deps/install/stop', { method: 'POST' }); } catch (err) { reportFailure(err); }
    };
    $('deps-preview-btn').onclick = () => {
      dialog.close();
      startBlogPreview({ autoPort: false });
    };
    $('deps-close-btn').onclick = async () => {
      if (depsInstalling && !await confirmStopInstallIfBusy()) return;
      dialog.close();
    };
    dialog.oncancel = async (e) => {
      if (!depsInstalling) return;
      e.preventDefault();
      if (await confirmStopInstallIfBusy()) dialog.close();
    };
    if (info.activeJob?.status === 'running') {
      renderDepsState(info.activeJob);
      connectDepsStream();
    }
    if (!dialog.open) dialog.showModal();
  }

  function openPreviewDiagDialog(diagnosis) {
    const dialog = $('preview-diag-dialog');
    if (!dialog || !diagnosis) return;
    const code = diagnosis.code || 'UNKNOWN_PREVIEW_ERROR';
    const titleKey = `diag.${code}.title`;
    const summaryKey = `diag.${code}.summary`;
    $('diag-title').textContent = t(titleKey);
    $('diag-summary').textContent = code === 'PORT_IN_USE'
      ? t(summaryKey, { port: diagnosis.port || 4321 })
      : t(summaryKey);

    const metaBox = $('diag-meta');
    if (code === 'NODE_VERSION_LOW') {
      metaBox.textContent = t('diag.NODE_VERSION_LOW.meta', {
        current: diagnosis.currentVersion || '?',
        required: diagnosis.requiredVersion || '?',
      });
      metaBox.classList.remove('hidden');
    } else if (code === 'CONFIG_OR_CONTENT_ERROR' && diagnosis.filePath) {
      metaBox.textContent = `${diagnosis.filePath}${diagnosis.line ? `:${diagnosis.line}` : ''}`;
      metaBox.classList.remove('hidden');
    } else if (code === 'PORT_IN_USE') {
      metaBox.textContent = `127.0.0.1:${diagnosis.port || 4321}`;
      metaBox.classList.remove('hidden');
    } else {
      metaBox.classList.add('hidden');
    }

    $('diag-log-output').textContent = diagnosis.logs || diagnosis.summary || '';
    $('diag-log-details').open = code === 'UNKNOWN_PREVIEW_ERROR';
    $('diag-copy-log').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('diag-log-output').textContent || '');
        setStatus(t('ai.copied'));
      } catch (err) { reportFailure(err); }
    };
    $('diag-close-btn').onclick = () => dialog.close();

    const secondary = $('diag-secondary-btn');
    const primary = $('diag-primary-btn');
    secondary.classList.add('hidden');
    secondary.onclick = null;
    primary.onclick = null;

    if (code === 'MISSING_RUNTIME' || code === 'NODE_VERSION_LOW') {
      secondary.textContent = t('diag.recheck');
      secondary.classList.remove('hidden');
      secondary.onclick = async () => {
        await loadRuntime(true);
        dialog.close();
        runPreviewDiagnose();
      };
      primary.textContent = t('diag.openGuide');
      primary.onclick = () => {
        dialog.close();
        intro?.openGuide?.();
      };
    } else if (code === 'MISSING_DEPS') {
      primary.textContent = t('diag.installDeps');
      primary.onclick = () => {
        dialog.close();
        openDepsInstallDialog({ afterSuccess: 'preview' });
      };
    } else if (code === 'PORT_IN_USE') {
      primary.textContent = t('diag.autoPort');
      primary.onclick = () => {
        dialog.close();
        startBlogPreview({ autoPort: true });
      };
    } else if (code === 'CONFIG_OR_CONTENT_ERROR') {
      secondary.textContent = t('diag.copySummary');
      secondary.classList.remove('hidden');
      secondary.onclick = async () => {
        try {
          await navigator.clipboard.writeText(`${diagnosis.summary}\n\n${diagnosis.logs || ''}`.trim());
          setStatus(t('ai.copied'));
        } catch (err) { reportFailure(err); }
      };
      if (diagnosis.isPost && diagnosis.filePath) {
        primary.textContent = t('diag.openPost');
        primary.onclick = async () => {
          dialog.close();
          const rel = diagnosis.filePath.replace(/^src\/content\/posts\//i, '');
          const match = state.posts.find(p => p.filename === rel || p.filename.endsWith('/' + rel));
          if (!match) {
            pushNotification({ type: 'warning', title: t('notify.actionFailTitle'), body: t('diag.fileMissing', { file: diagnosis.filePath }) });
            return;
          }
          switchView('editor');
          await openPost(match.filename);
          if (diagnosis.line) {
            setTimeout(() => {
              const target = { line: diagnosis.line };
              const split = $('editor-split');
              if (split?.classList.contains('mode-preview')) setEditorMode('split');
              if (cmEditor) {
                const maxLine = Math.max(0, cmEditor.lineCount() - 1);
                const idx = Math.max(0, Math.min(maxLine, target.line - 1));
                cmEditor.setCursor({ line: idx, ch: 0 });
                cmEditor.focus();
                cmEditor.addLineClass(idx, 'background', 'cm-source-flash');
                setTimeout(() => cmEditor.removeLineClass(idx, 'background', 'cm-source-flash'), 1300);
              }
            }, 80);
          }
        };
      } else if (diagnosis.filePath) {
        primary.textContent = t('diag.revealConfig');
        primary.onclick = async () => {
          await window.hoshinoDesktop?.showInFolder?.(diagnosis.filePath);
        };
      } else {
        primary.textContent = t('diag.retry');
        primary.onclick = () => {
          dialog.close();
          startBlogPreview({ autoPort: false });
        };
      }
    } else {
      secondary.textContent = t('diag.copyLog');
      secondary.classList.remove('hidden');
      secondary.onclick = async () => {
        try {
          await navigator.clipboard.writeText(diagnosis.logs || diagnosis.summary || '');
          setStatus(t('ai.copied'));
        } catch (err) { reportFailure(err); }
      };
      primary.textContent = t('diag.retry');
      primary.onclick = () => {
        dialog.close();
        startBlogPreview({ autoPort: false });
      };
    }

    if (!dialog.open) dialog.showModal();
  }

  async function runPreviewDiagnose() {
    if (!state.workspaceValid) return;
    try {
      const res = await api('/api/preview/diagnose', { method: 'POST' });
      if (res.ok || !res.diagnosis) {
        pushNotification({ type: 'success', title: t('runtime.diagnose'), body: t('diag.healthy') });
      } else {
        openPreviewDiagDialog(res.diagnosis);
      }
    } catch (err) {
      reportFailure(err);
    }
  }

  async function startBlogPreview({ autoPort = false } = {}) {
    const btn = $('start-preview-btn');
    const labelSpan = btn?.querySelector('span');
    const oldText = labelSpan ? labelSpan.textContent : btn?.textContent || '';
    if (btn) btn.disabled = true;
    if (labelSpan) labelSpan.textContent = '…';
    try {
      const res = await api('/api/preview/start', {
        method: 'POST',
        body: JSON.stringify({ autoPort }),
      });
      if (res.ready && res.url) {
        setStatus(res.url);
        if (window.hoshinoDesktop?.openExternal) {
          await window.hoshinoDesktop.openExternal(res.url);
        } else {
          window.open(res.url, '_blank');
        }
      }
    } catch (err) {
      if (err?.code === 'PREVIEW_FAILED' && err.data?.diagnosis) {
        openPreviewDiagDialog(err.data.diagnosis);
      } else {
        pushNotification({ type: 'error', title: t('notify.actionFailTitle'), body: err.message, detail: err.message });
      }
    } finally {
      if (btn) btn.disabled = false;
      if (labelSpan) labelSpan.textContent = oldText;
    }
  }

  async function loadRuntime(refresh = false) {
    if (runtimeBusy) return;
    runtimeBusy = true;
    renderRuntime();
    try {
      const desktop = window.hoshinoDesktop;
      const [rt, deps] = await Promise.all([
        refresh ? desktop.refreshRuntime() : desktop.checkRuntime(),
        state.workspaceValid ? api('/api/deps/info').catch(() => null) : Promise.resolve(null),
      ]);
      runtimeTools = rt?.tools || {};
      depsInfoCache = deps;
    } catch { runtimeTools = {}; }
    finally { runtimeBusy = false; renderRuntime(); }
  }

  function renderRuntime() {
    const results = $('runtime-results');
    const links = $('runtime-links');
    results.replaceChildren();
    links.replaceChildren();
    $('runtime-refresh').disabled = runtimeBusy;
    const packages = new Set();
    for (const [key, label] of Object.entries(runtimeNames)) {
      const item = runtimeTools?.[key];
      const status = runtimeBusy || !runtimeTools ? 'checking' : item?.status || 'error';
      const row = document.createElement('div');
      row.className = 'settings-row';
      const info = document.createElement('div');
      info.className = 'settings-row-info';
      const name = document.createElement('strong');
      name.textContent = label + (item?.version ? '   v' + item.version : '');
      const location = document.createElement('span');
      location.className = 'muted';
      location.title = location.textContent = item?.path || '';
      info.append(name, location);
      const badge = document.createElement('span');
      badge.dataset.status = status;
      badge.textContent = t('runtime.' + status);
      if (status === 'outdated') badge.textContent += ' · ' + t('runtime.minimum', { v: item.minimum });
      row.append(info, badge);
      results.append(row);
      if (status !== 'ok' && status !== 'checking') packages.add(key === 'git' ? 'Git.Git' : 'OpenJS.NodeJS.LTS');
    }
    if (state.workspaceValid) {
      const row = document.createElement('div');
      row.className = 'settings-row';
      const info = document.createElement('div');
      info.className = 'settings-row-info';
      const name = document.createElement('strong');
      name.textContent = t('runtime.workspaceDeps');
      const desc = document.createElement('span');
      desc.className = 'muted';
      if (depsInfoCache?.detected?.lockfile) {
        desc.textContent = t('deps.detected', { manager: depsInfoCache.detected.manager, lockfile: depsInfoCache.detected.lockfile });
      }
      info.append(name, desc);
      const right = document.createElement('div');
      right.className = 'runtime-badge-wrap';
      const badge = document.createElement('span');
      const ready = Boolean(depsInfoCache?.hasAstro);
      badge.dataset.status = runtimeBusy ? 'checking' : ready ? 'ok' : 'missing';
      badge.textContent = runtimeBusy ? t('runtime.checking') : t(ready ? 'runtime.depsReady' : 'runtime.depsMissing');
      right.append(badge);
      if (!runtimeBusy && !ready) {
        const installBtn = document.createElement('button');
        installBtn.type = 'button';
        installBtn.className = 'btn btn-primary btn-sm';
        installBtn.textContent = t('runtime.installDeps');
        installBtn.onclick = () => openDepsInstallDialog({ afterSuccess: '' });
        right.append(installBtn);
      }
      row.append(info, right);
      results.append(row);
    }
    $('runtime-help').hidden = !packages.size;
    $('runtime-command').textContent = ['winget', 'install', ...packages].join(' ');
    for (const pkg of packages) {
      const git = pkg === 'Git.Git';
      const row = document.createElement('div');
      row.className = 'settings-row';
      const name = document.createElement('strong');
      name.textContent = git ? 'Git' : 'Node.js / npm';
      row.append(name);
      const buttons = document.createElement('div');
      buttons.className = 'pref-buttons';
      for (const [key, url] of [
        ['official', git ? 'https://git-scm.com/install/windows' : 'https://nodejs.org/en/download'],
        ['mirror', 'https://npmmirror.com/mirrors/' + (git ? 'git-for-windows/' : 'node/')],
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-soft';
        button.textContent = t('runtime.' + key);
        button.onclick = () => window.hoshinoDesktop.openExternal(url);
        buttons.append(button);
      }
      row.append(buttons);
      links.append(row);
    }
  }

  function applyDebugConfigState(cfg) {
    if (!cfg) return;
    state.debugEnabled = Boolean(cfg.enabled);
    state.debugLogDir = cfg.logDir || '';
    if ($('setting-debug-logging')) $('setting-debug-logging').checked = state.debugEnabled;
    if ($('debug-log-path')) {
      const count = Array.isArray(cfg.files) ? cfg.files.length : 0;
      $('debug-log-path').title = state.debugLogDir;
      $('debug-log-path').textContent = state.debugLogDir
        ? `${state.debugLogDir}${count ? t('settings.debugFilesCount', { n: count }) : ''}`
        : 'debug/logs';
    }
  }

  async function loadDebugConfig() {
    try {
      const cfg = await api('/api/debug/config');
      applyDebugConfigState(cfg);
    } catch {}
  }

  async function loadWorkbenchData() {
    // 并行拉取元信息与文章列表，消除串行等待，加速首屏显示
    const [meta, postsRes] = await Promise.all([
      api('/api/meta'),
      api('/api/posts').catch(() => null),
    ]);
    if (state.workspaceDir !== meta.workspaceDir) {
      edits.bind(meta.workspaceDir);
      clearArticle();
      state.posts = [];
      state.images = [];
      state.imageDetails = [];
      state.selectedDiffFile = '';
      state.postScroll = 0;
      $('search-posts').value = $('dash-search').value = '';
      setSelectValue('dash-section', 'all');
      setSelectValue('dash-status', 'all');
      $('meta-cover').replaceChildren(new Option('—', ''));
      historyRequest++;
      selectionContext = '';
      historyCache.clear();
      publishSnapshot = { workspace: '', gitData: null, deployData: null, headHash: '' };
      clearTimeout(publishWarmTimer);
      closeDeploy();
      $('history-search').value = '';
      state.historyScope = 'local';
      $('commit-msg-input').value = $('commit-tag-input').value = '';
      $('friends-grid').replaceChildren();
      $('media-grid').replaceChildren();
      $('view-publish').classList.add('no-git');
      $('git-empty').classList.add('hidden');
      $('view-publish').querySelector('.deploy-grid').classList.add('hidden');
      $('git-branch-info').textContent = '';
      $('view-posts').scrollTop = 0;
      $('git-badge').classList.add('hidden');
      commitDetailCache.clear();
      const link = document.querySelector('link[href^="/api/blog-styles.css"]');
      if (link) link.href = `/api/blog-styles.css?t=${Date.now()}`;
    }
    state.workspaceDir = meta.workspaceDir;
    state.workspaceValid = meta.workspaceValid;
    state.appVersion = meta.version;
    $('data-dir').title = $('data-dir').textContent = meta.appEnvDir;
    if ($('settings-about-ver')) $('settings-about-ver').textContent = `v${meta.version} · ${t('settings.aboutDesc')}`;
    state.workspaces = meta.workspaces || [];
    state.activeWorkspaceId = meta.activeWorkspaceId || '';
    syncWorkspaceDot();
    if (meta.hasCustomBg && !$('custom-bg-layer').classList.contains('has-bg')) applyCustomBackground('/api/custom-bg');
    if ($('workspace-name')) {
      $('workspace-name').textContent = meta.workspaceName || t('top.workspace');
    }

    // 管理器级 .env.local 与 DeepSeek 模型列表后台并行拉取（即使未选工作区也可用）
    loadAiEnvStatus().then(() => fetchAvailableModels(false)).catch(() => {});
    loadDebugConfig();

    if (!meta.workspaceValid) {
      renderStartPage();
      await intro?.loaded(false);
      if (!['settings', 'ai', 'editor'].includes(state.activeView)) switchView('editor');
      return;
    }
    if (postsRes) {
      state.posts = postsRes.posts || [];
      state.stats = postsRes.stats || null;
      renderEditorPostList();
      if (!state.current && state.posts.length > 0) await openPost(state.posts[0].filename);
    } else {
      await loadPosts(true);
    }
    renderStartPage();
    if (state.activeView === 'posts') renderPostsDashboard();
    if (state.activeView === 'publish') await loadPublishCenter();
    if (state.activeView === 'friends') await loadFriends();
    if (state.activeView === 'ai') syncAiPreviewPane();
    if (state.activeView !== 'publish') {
      refreshGitBadge();
      schedulePublishWarmup(state.workspaceDir);
    }
    if (state.activeView === 'media') await loadImages();
    else loadImages().catch(() => {});
    await intro?.loaded(true);
  }

  let intro, initialized = false;
  function appearance(key, value) {
    if (key === 'theme') toggleThemeWithDarkTide(value === 'dark');
    if (key === 'mat') document.querySelector('[data-set-material="' + value + '"]').click();
    if (key === 'accent') applyAccentColor(value);
    if (key === 'lang') {
      window.hoshinoI18n.setLang(value);
      $('setting-lang').value = value;
      persistPreferences();
      syncAllCustomSelects();
      if (initialized) $('setting-lang').dispatchEvent(new Event('change'));
    }
    if (key === 'reopen') {
      prefs.reopen = value;
      syncPrefs();
      persistPreferences();
    }
  }

  async function enterWorkbench() {
    if (!initialized) {
      initCodeMirror();
      initSplitResizer();
      initPublishing();
      setEditorMode(localStorage.getItem('hoshino-studio-editor-mode') || 'split');
      bindEvents();
      loadAiConfig();
      renderAiChatStream();
      initialized = true;
    }
    await loadWorkbenchData();
    syncAllCustomSelects();
    requestAnimationFrame(updateRailIndicator);
    setTimeout(warmUpViewTransition, 1000);
  }

  async function init() {
    const startup = await window.hoshinoDesktop?.getWindowState?.();
    if (startup?.nativeTitleBar) document.documentElement.classList.add('native-titlebar');
    if (startup?.maximized) document.documentElement.classList.add('is-maximized');
    if (startup?.fullScreen) document.documentElement.classList.add('is-fullscreen');
    if (startup?.preferences) restorePrefs(startup.preferences);
    // 清理旧版本可能残留在 localStorage 的大尺寸 Base64 背景图，释放启动解析开销
    if (localStorage.getItem('hoshino-studio-custom-bg')) {
      localStorage.removeItem('hoshino-studio-custom-bg');
    }
    syncLayout();
    applyBgOpacity(localStorage.getItem('hoshino-studio-bg-opacity') || 75);
    applyFlClashColorScheme();
    applyFontScale(localStorage.getItem('hoshino-studio-font-scale') || 100);
    applyFontPreferences();
    window.hoshinoI18n?.applyI18n();

    if ($('editor-post-sort')) $('editor-post-sort').value = state.sortBy;
    if ($('dash-post-sort')) $('dash-post-sort').value = state.sortBy;
    if ($('editor-sort-dir')) $('editor-sort-dir').textContent = state.sortDesc ? '↓' : '↑';
    if ($('dash-sort-dir')) $('dash-sort-dir').textContent = state.sortDesc ? '↓' : '↑';

    syncThemeIcons();
    syncPinButton(false);
    initMaterials();

    bindWindowEvents();
    initCustomTooltips();
    enhanceAllSelects();
    initSettings();
    syncAllCustomSelects();
    if (!window.hoshinoDesktop?.inspectWorkspace) {
      document.body.classList.remove('startup');
      return enterWorkbench();
    }
    intro = createOnboarding({ startup, api, enter: enterWorkbench, appearance,
      view: switchView, canLeave: () => !publishing && !state.switching && canLeave(),
      openInstallDeps: (opts) => openDepsInstallDialog(opts) });
    await intro.start();
  }

  init().catch((err) => setStatus(t('ui.initFailed', { err: err.message })));
})();
