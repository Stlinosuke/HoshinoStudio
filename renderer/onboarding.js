// Use one clock for the pointer, drop target, preview and Markdown rows.
function initReorderDemo(host) {
  const root = host.shadowRoot;
  const dragStage = root.querySelector('.drag-stage');
  const codeBox = root.getElementById('source-sample');
  const codeImg = root.getElementById('source-image');
  const codeMath = root.getElementById('source-formula');
  const imageCard = dragStage.querySelector('.drag-img-card');
  const equation = dragStage.querySelector('.drag-formula-card');
  const pointer = dragStage.querySelector('.ghost-cursor');
  const wave = dragStage.querySelector('.press-wave');
  const line = dragStage.querySelector('.insert-line');
  const page = dragStage.closest('.deck-slide');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let swapped = false, elapsed = 0, frame = 0, last = 0;
  const duration=2600, cycle=4200;
  const clamp=x=>Math.max(0,Math.min(1,x));
  function ease(x){ x=clamp(x); return x*x*(3-2*x); }

  function paint(ms) {
    const rowHeight = codeImg.offsetHeight;
    const formulaHeight = codeMath.offsetHeight;
    const p=(start,end)=>ease((ms-start)/(end-start));
    const sign=swapped?-1:1;
    const start=swapped?56:0;
    const approach=p(80,690), grab=p(670,850)-p(1650,1860);
    const lift=p(800,1040)-p(1620,1930);
    const travel=p(950,1690), yieldSpace=p(1130,1740);
    const arc=Math.sin(Math.PI*travel), release=p(1920,2490);
    const settle=Math.sin(Math.PI*p(1890,2150));
    const y=start+sign*56*travel-5*lift+1.6*settle;
    const x=-8*arc+2*lift;
    const zoom=1+.028*lift-.012*grab-.004*settle;
    imageCard.style.transform='translate3d('+x+'px,'+y+'px,0) rotate('+sign*(1.9*arc-.75*lift)+'deg) scale('+zoom+')';
    imageCard.style.boxShadow='0 '+(14*lift)+'px '+(26*lift)+'px rgba(10,25,55,'+(.24*lift)+')';
    imageCard.style.borderColor=lift>.1?'var(--studio-accent)':'';
    equation.style.transform='translateY('+(-108*(swapped?1-yieldSpace:yieldSpace))+'px) scale('+(1-.045*Math.sin(Math.PI*yieldSpace))+')';
    line.style.top=(swapped?0:153)+'px';
    line.style.opacity=p(920,1210)-p(1600,1740);
    pointer.style.opacity=p(50,330)-p(2150,2530);
    const px=x+62*(1-approach)+34*release;
    const py=y+sign*(34*(1-approach)+15*release)-Math.sin(Math.PI*approach)*14;
    pointer.style.transform='translate('+px+'px,'+py+'px) scale('+(1-.16*grab)+')';
    const ring=p(665,1120);
    wave.style.opacity=Math.sin(Math.PI*ring);
    wave.style.transform='translate('+x+'px,'+y+'px) scale('+(.2+ring)+')';

    // Keep the source readable while the lines cross. Commit DOM order only at rest.
    const move=p(1280,1900), focus=p(730,1040)-p(1990,2440);
    const gap = 6;
    const offset=sign*(formulaHeight+gap)*move;
    const cross=Math.sin(Math.PI*move);
    codeImg.style.transform='translate('+8*cross+'px,'+offset+'px)';
    codeMath.style.transform='translateY('+(-sign*(rowHeight+gap)*move)+'px)';
    codeMath.style.opacity=1-.85*cross;
    for(const el of [codeImg,codeMath]){
      const v=el===codeImg?focus:(p(1080,1350)-p(1820,2260))*.68;
      el.style.setProperty('--pulse',v);
      el.style.backgroundColor = 'color-mix(in srgb, var(--studio-accent) ' + (16*v) + '%, transparent)';
    }
  }
  function finish(){
    swapped=!swapped;
    codeBox.append(...(swapped?[codeMath,codeImg]:[codeImg,codeMath]));
    paint(0);
  }
  function tick(now) {
    if (last) elapsed += now - last;
    last = now;
    if (elapsed >= duration) {
      finish();
      elapsed = duration - cycle;
    } else if (elapsed >= 0) paint(elapsed);
    frame = requestAnimationFrame(tick);
  }

  function schedule() {
    cancelAnimationFrame(frame);
    last = elapsed = 0;
    paint(0);
    if (page.classList.contains('is-active') && !root.querySelector('.stage-wrap').hidden &&
        !document.hidden && !reduced.matches && !host.classList.contains('performance')) {
      frame = requestAnimationFrame(tick);
    }
  }
  const observer = new MutationObserver(schedule);
  observer.observe(page, { attributeFilter: ['class'] });
  observer.observe(host, { attributeFilter: ['class'] });
  observer.observe(root.querySelector('.stage-wrap'), { attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', schedule);
  schedule();
}

const SLIDE_GLOW = [
  ["50%", "22%"], ["22%", "20%"], ["78%", "24%"], ["48%", "18%"], ["68%", "30%"], ["28%", "28%"], ["50%", "26%"]
];

export function createOnboarding({ startup, api, enter, appearance, view, canLeave, openInstallDeps }) {
  const desktop = window.hoshinoDesktop;
  const host = document.getElementById('intro-host');
  const root = host.shadowRoot;
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const t = key => window.hoshinoI18n.t('intro.' + key);
  const state = { slide: 1, dirState: '', env: '', coachDone: startup.coachmarksCompleted };
  const shell = document.querySelector('.shell');
  const error = document.createElement('div');
  error.id = 'intro-error';
  error.hidden = true;
  error.role = 'alert';
  root.append(error);
  let mode, replay, selected, tools, recent = [], checking = 0, busy = false;
  let coach = 0, target, warningDismissed = false, errorTimer;

  async function run(action) {
    try { await action(); }
    catch (err) {
      console.error(err);
      error.textContent = t('failed');
      error.hidden = false;
      clearTimeout(errorTimer);
      errorTimer = setTimeout(() => error.hidden = true, 3500);
    }
  }
  const on = (selector, action) => $(selector).addEventListener('click', () => run(action));
  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  }

  function canAdvanceFromCurrent() {
    if (state.slide === 6 && state.dirState !== "ok") return false;
    return state.slide < 7;
  }

  function goSlide(n) {
    const target = Math.max(1, Math.min(7, n));
    if (target > 6 && state.dirState !== "ok") return;
    state.slide = target;
    $('.appearance-note').hidden = true;
    if (target === 7) {
      renderEnv();
      run(() => check(false));
    }
    else if (mode === 'oobe') checking++;
    updateSlideUI();
  }

  function updateSlideUI() {
    const idx = state.slide - 1;
    $("#deck-track").style.transform = `translate3d(${-idx * 100}%, 0, 0)`;
    $$(".deck-slide").forEach((p) => p.classList.toggle("is-active", Number(p.dataset.slide) === state.slide));
    $$("#oobe-dots .hud-dot").forEach((d) => d.classList.toggle("is-active", Number(d.dataset.goto) === state.slide));

    const [gx, gy] = SLIDE_GLOW[idx] || ["50%", "24%"];
    $("#ambient-bg").style.setProperty("--glow-x", gx);
    $("#ambient-bg").style.setProperty("--glow-y", gy);

    for (const page of $$('.deck-slide')) page.inert = !page.classList.contains('is-active');
    $('[data-goto="7"]').disabled = state.dirState !== 'ok';
    const onCover = state.slide === 1;
    $("#deck-progress-rail").classList.toggle("is-hidden", onCover);
    $("#deck-progress-fill").style.width = `${(state.slide / 7) * 100}%`;
    $("#deck-hud").classList.toggle("is-hidden", onCover);
    $("#hud-counter").textContent = `0${state.slide} / 07`;

    const prevArrow = $("#deck-prev-arrow");
    const nextArrow = $("#deck-next-arrow");
    prevArrow.classList.toggle("is-hidden", onCover);
    nextArrow.classList.toggle("is-hidden", onCover || state.slide === 7);
    nextArrow.disabled = !canAdvanceFromCurrent();

    const pBtn = $("#oobe-primary-btn");
    const sBtn = $("#oobe-secondary-btn");
    if (state.env === "ok") {
      sBtn.hidden = true;
      pBtn.textContent = t("oobe.startUse");
    } else {
      sBtn.hidden = false;
      sBtn.textContent = t("oobe.writeFirst");
      pBtn.textContent = t("oobe.fix");
    }
  }

  function syncAppearance() {
    const html = document.documentElement;
    const dark = html.classList.contains('dark');
    host.classList.toggle('dark', dark);
    host.classList.toggle('performance', document.getElementById('glass-performance').checked);
    host.dataset.material = html.dataset.material;
    const accent = localStorage.getItem('hoshino-studio-accent') || '#3b82f6';
    host.style.setProperty('--studio-accent', accent);
    host.style.setProperty('--studio-accent-soft', accent + '24');
    const options = { theme: dark ? 'dark' : 'light', accent, mat: html.dataset.material,
      lang: window.hoshinoI18n.getLang() };
    for (const [key, value] of Object.entries(options)) {
      for (const btn of $$('button[data-' + key + ']')) btn.classList.toggle('is-active', btn.dataset[key] === value);
    }
  }

  function translate() {
    for (const el of $$('[data-i18n]')) el.textContent = window.hoshinoI18n.t(el.dataset.i18n);
    for (const dot of $$('[data-goto]')) dot.title = dot.dataset.goto === '1' ? 'HoshinoStudio' : t('s' + dot.dataset.goto + '.title');
    $('#deck-prev-arrow').ariaLabel = t('prev');
    $('#deck-next-arrow').ariaLabel = t('next');
    for (const btn of $$('.modal-close')) btn.ariaLabel = t('common.close');
    for (const btn of $$('.accent-dot')) btn.ariaLabel = t('pref.accent') + ' ' + btn.dataset.accent;
    syncAppearance();
    renderGuard();
    renderRecent();
    renderEnv();
    if (coach) positionCoach();
  }
  new MutationObserver(syncAppearance).observe(document.documentElement, {
    attributes: true, attributeFilter: ['class', 'data-material', 'style'],
  });
  for (const key of ['lang', 'mat', 'accent', 'theme']) {
    for (const btn of $$('button[data-' + key + ']')) btn.onclick = () => {
      appearance(key, btn.dataset[key]);
      translate();
    };
  }

  function stage(name) {
    mode = name;
    checking++;
    const main = mode === 'main';
    document.body.classList.toggle('startup', !main);
    shell.inert = !main;
    $('.stage-wrap').hidden = main;
    $('#wb-dep-banner').hidden = true;
    for (const id of ['launcher', 'oobe']) {
      const node = $('#' + id + '-stage');
      node.inert = id !== mode;
      node.classList.toggle('is-hidden', node.inert);
    }
    if (!main) {
      selected = null;
      state.dirState = '';
      $('#fallback-notice').hidden = true;
      $(mode === 'launcher' ? '#launcher-guard' : '#connect').append($('#guard'));
      renderGuard();
      goSlide(1);
    }
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  function tour() {
    step(0);
    replay = mode === 'main';
    stage('oobe');
    $('.reopen-label input').checked = document.querySelector('[data-pref=reopen]').checked;
    translate();
  }

  async function launcher(removed = false) {
    replay = false;
    stage('launcher');
    if (removed) notice('notice.removed');
    const snapshot = await api('/api/workspaces');
    if (mode !== 'launcher') return;
    recent = snapshot.workspaces;
    renderRecent();
    renderEnv();
    await check(false);
  }

  function notice(key) {
    $('#fallback-notice-text').dataset.i18n = 'intro.' + key;
    $('#fallback-notice-text').textContent = t(key);
    $('#fallback-notice').hidden = false;
  }

  function renderGuard() {
    $('#guard').hidden = !selected;
    if (!selected) return;
    const { kind, dir, markers, candidates } = selected;
    $('#picked-path').textContent = dir;
    $('#dir-guard-box').className = 'guard-feedback is-' + (kind === 'ok' ? 'ok' : kind === 'parent' ? 'warn' : 'err');
    $('#dir-guard-text').textContent = kind === 'ok'
      ? t('valid') + ' · ' + selected.name + ' · ' + markers.join(' + ') : t(kind);
    const actions = $('#dir-guard-actions');
    actions.replaceChildren();
    actions.hidden = kind === 'ok';
    if (actions.hidden) return;
    for (const child of candidates || []) {
      const btn = element('button', 'btn btn-primary btn-sm', t('use') + ' · ' + child.name);
      btn.onclick = () => run(() => pick(child.dir));
      actions.append(btn);
    }
    const retry = element('button', 'btn btn-soft btn-sm', t('pick'));
    retry.onclick = () => run(pick);
    actions.append(retry);
  }

  async function pick(dir) {
    const path = dir || await desktop.pickWorkspace();
    if (!path) return;
    const current = mode;
    const result = await desktop.inspectWorkspace(path);
    if (current !== mode || !result || (mode === 'oobe' && state.slide !== 6)) return;
    selected = result;
    state.dirState = result.kind;
    renderGuard();
    updateSlideUI();
    if (mode === 'launcher' && result.kind === 'ok') await openBlog();
  }

  function renderRecent() {
    const list = $('#recent-list');
    list.parentElement.hidden = recent.length === 0;
    list.replaceChildren();
    for (const w of recent.slice(0, 3)) {
      const row = element(w.valid ? 'button' : 'div', 'recent-item' + (w.valid ? '' : ' is-missing'), '');
      const info = element('div', '', '');
      const name = element('strong', '', w.name);
      info.append(name, element('div', 'recent-path', w.dir));
      row.append(info);
      if (w.valid) row.onclick = () => run(() => openBlog(w));
      else {
        name.append(element('span', 'missing-pill', t('missing')));
        const remove = element('button', 'btn btn-soft btn-sm', t('remove'));
        remove.onclick = () => run(async () => {
          await api('/api/workspaces/' + encodeURIComponent(w.id), { method: 'DELETE' });
          await launcher();
        });
        row.append(remove);
      }
      list.append(row);
    }
  }

  function renderEnv() {
    const blog = mode === 'launcher' ? recent.find(w => w.valid) : selected;
    const astro = blog?.astro;
    const rows = [
      [t('structure'), selected?.kind === 'ok', t('ready')],
      ...['node', 'npm', 'git'].map((key, i) => {
        const tool = tools?.[key];
        return [['Node.js', 'npm', 'Git'][i], tool?.status === 'ok',
          !tool ? '…' : tool.status === 'ok' ? tool.version : t(tool.status === 'missing' ? 'pending' : tool.status)];
      }),
    ];
    rows.splice(3, 0, ['Astro', astro, t(!blog ? 'unknown' : astro ? 'ready' : 'pending')]);
    state.env = rows.every(r => r[1]) ? 'ok' : 'warn';
    $('#s7-check-grid').replaceChildren(...rows.map(([label, ok, value]) => {
      const tile = element('div', 'env-tile', '');
      tile.append(element('span', 'env-tile-name', label), element('span', 'check-badge ' + (ok ? 'ok' : 'warn'), value));
      return tile;
    }));
    $('#s7-title').textContent = t(state.env === 'ok' ? 's7.title' : 's7.titleWarn');
    $('#s7-note').textContent = t(state.env === 'ok' ? 'okNote' : 'warnNote');
    $('#s7-ws-label').textContent = selected?.name || '';
    $('#launcher-env-pills').replaceChildren(...[1, 3, 4].map(i => {
      const [label, ok, value] = rows[i];
      const pill = element('span', 'env-pill' + (i === 3 && !blog ? '' : ok ? ' ok' : ' miss'), label + ' · ' + value);
      pill.prepend(element('span', 'env-dot', ''));
      if (i === 3 && blog) pill.title = blog.dir;
      return pill;
    }));
    $('#launcher-guide-btn').hidden = !tools || rows.slice(1).every(([name, ok]) => ok || (name === 'Astro' && !blog));
    $('#wb-dep-banner').hidden = mode !== 'main' || warningDismissed || !tools || !!(tools.node?.status === 'ok' && astro);
    updateSlideUI();
  }

  async function check(force) {
    const token = ++checking;
    if (force && mode === 'launcher') {
      const snapshot = await api('/api/workspaces');
      if (token !== checking) return false;
      recent = snapshot.workspaces;
      renderRecent();
    }
    const recentBlog = recent.find(w => w.valid);
    const dir = mode === 'launcher' ? recentBlog?.dir : mode === 'oobe' ? selected?.dir : undefined;
    const buttons = $$('#s7-recheck-btn,#launcher-recheck-btn,#oobe-primary-btn,#oobe-secondary-btn');
    buttons.forEach(btn => btn.disabled = true);
    $('#s7-recheck-ico').classList.add('spin');
    try {
      const [result, blog] = await Promise.all([
        force ? desktop.refreshRuntime() : desktop.checkRuntime(),
        dir || mode === 'main' ? desktop.inspectWorkspace(dir) : null,
      ]);
      if (token !== checking) return false;
      tools = result.tools;
      if (mode === 'launcher') {
        if (recentBlog) recentBlog.astro = blog?.astro;
      } else {
        selected = blog;
        state.dirState = blog?.kind;
        if (mode === 'oobe' && state.dirState !== 'ok') {
          goSlide(6);
          renderGuard();
        }
      }
      renderEnv();
      return !!(blog?.astro && tools.node.status === 'ok');
    } finally {
      if (token === checking) {
        buttons.forEach(btn => btn.disabled = false);
        $('#s7-recheck-ico').classList.remove('spin');
      }
    }
  }

  async function complete(key) {
    if (!await desktop.completeIntro(key)) throw new Error(key);
  }

  async function openBlog(existing) {
    if (busy) return;
    busy = true;
    $('.stage-wrap').inert = true;
    try {
      const dir = existing?.dir || selected?.dir;
      const blog = await desktop.inspectWorkspace(dir);
      if (blog?.kind !== 'ok') {
        if (mode === 'launcher') return await launcher();
        goSlide(6);
        return await pick(dir);
      }
      if (replay && !await canLeave()) return;
      if (mode === 'oobe') appearance('reopen', $('.reopen-label input').checked);
      await complete('onboardingCompleted');
      await api(existing ? '/api/workspaces/activate' : '/api/workspace', {
        method: 'POST', body: JSON.stringify(existing ? { id: existing.id } : { dir }),
      });
      await enter();
    } finally {
      busy = false;
      $('.stage-wrap').inert = false;
    }
  }

  async function skip() {
    if (busy) return;
    if (replay) {
      stage('main');
      await check(false);
    } else {
      await complete('onboardingCompleted');
      await launcher();
    }
  }

  function modal(id) {
    for (const el of $$('.modal-backdrop')) {
      el.inert = el.id !== id;
      el.classList.toggle('is-open', !el.inert);
      if (!el.inert) el.querySelector('button').focus();
    }
    $('.stage-wrap').inert = !!id;
    shell.inert = !!id || mode !== 'main';
  }
  for (const btn of $$('[data-close-modal]')) btn.onclick = () => modal();
  for (const link of $$('a.link-chip')) link.onclick = e => {
    e.preventDefault();
    desktop.openExternal(link.href);
  };
  document.addEventListener('keydown', event => {
    const open = $('.modal-backdrop.is-open');
    if (open && event.key === 'Escape') modal();
    if ((open || mode !== 'main') && !document.querySelector('dialog[open]')) event.stopImmediatePropagation();
  }, true);
  on('#copy-winget-btn', async () => {
    await navigator.clipboard.writeText($('.cmd-box code').textContent);
    $('#copy-winget-btn').textContent = t('guide.copied');
    setTimeout(() => $('#copy-winget-btn').textContent = t('guide.copy'), 1600);
  });
  on('#splash-start-tour', () => goSlide(2));
  on('#splash-skip-tour', skip);
  on('#oobe-skip-footer', skip);
  on('#deck-prev-arrow', () => goSlide(state.slide - 1));
  on('#deck-next-arrow', () => goSlide(state.slide + 1));
  for (const dot of $$('.hud-dot')) dot.onclick = () => goSlide(Number(dot.dataset.goto));
  on('#oobe-primary-btn', () => state.env === 'ok' ? openBlog() : modal('guide-modal'));
  on('#oobe-secondary-btn', () => openBlog());
  on('#oobe-pick-local', pick);
  on('#launcher-open-btn', pick);
  on('#s7-recheck-btn', () => check(true));
  on('#launcher-recheck-btn', () => check(true));
  on('#launcher-wizard-btn', () => notice('soon'));
  on('#oobe-pick-wizard', () => {
    error.textContent = t('soon');
    error.hidden = false;
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => error.hidden = true, 3200);
  });
  on('#notice-close-btn', () => $('#fallback-notice').hidden = true);
  on('#open-pref-btn', () => modal('pref-modal'));
  on('#replay-oobe-btn', tour);
  document.getElementById('intro-replay').onclick = tour;
  on('#launcher-guide-btn', () => modal('guide-modal'));
  on('#wb-banner-fix', () => {
    if (mode === 'main' && tools?.node?.status === 'ok' && !selected?.astro && openInstallDeps) {
      openInstallDeps({ afterSuccess: 'preview' });
    } else {
      modal('guide-modal');
    }
  });
  on('#wb-banner-close', () => {
    warningDismissed = true;
    $('#wb-dep-banner').hidden = true;
  });

  function positionCoach() {
    if (!coach) return;
    const box = $('#coach-bubble');
    $('#coach-step').textContent = t('coach') + ' ' + coach + ' / 3';
    $('#coach-text').textContent = t('coach.' + coach);
    $('#coach-next').textContent = t(coach === 3 ? 'common.done' : 'oobe.next');
    const rect = target.getBoundingClientRect();
    box.style.left = Math.max(10, Math.min(rect.right + 14, innerWidth - box.offsetWidth - 14)) + 'px';
    box.style.top = Math.max(50, Math.min(rect.bottom + 12, innerHeight - box.offsetHeight - 12)) + 'px';
  }
  function step(n) {
    target?.classList.remove('intro-highlight');
    coach = n;
    $('#coach-bubble').hidden = !n;
    if (!n) return;
    view(['', 'editor', 'posts', 'publish'][n]);
    target = document.querySelector(['', '.rail-btn[data-view="posts"]', '#dash-new-post-btn', '#start-preview-btn'][n]);
    target.classList.add('intro-highlight');
    target.scrollIntoView({ block: 'nearest' });
    positionCoach();
    requestAnimationFrame(positionCoach);
    setTimeout(positionCoach, 350);
  }
  window.addEventListener('resize', positionCoach);
  document.addEventListener('scroll', positionCoach, true);
  document.addEventListener('pointerdown', event => {
    if (coach && !event.composedPath().includes(host)) step(0);
  }, true);
  on('#coach-next', () => step((coach + 1) % 4));
  on('#coach-skip', () => step(0));

  initReorderDemo(host);
  let noteTimer;
  for (const button of $$('.appear-preview-actions button')) {
    button.onclick = () => {
      const note = $('.appearance-note');
      note.hidden = false;
      note.textContent = t('s5.hint');
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => note.hidden = true, 2400);
    };
  }
  modal();
  translate();
  host.style.visibility = '';
  return {
    translate,
    start() {
      if (startup.activeWorkspaceId) {
        stage('main');
        return enter();
      }
      return startup.onboardingCompleted ? launcher() : tour();
    },
    async loaded(valid) {
      step(0);
      if (!valid) return launcher(true);
      stage('main');
      warningDismissed = false;
      replay = false;
      run(() => check(false));
      if (!state.coachDone) {
        await complete('coachmarksCompleted');
        state.coachDone = true;
        if (mode === 'main') step(1);
      }
    },
    openGuide() { modal('guide-modal'); },
    recheck(force = true) { return check(force); },
    async previewReady() {
      const pending = check(tools?.node?.status !== 'ok');
      const token = checking;
      if (await pending) return true;
      if (mode === 'main' && token === checking) modal('guide-modal');
      return false;
    },
  };
}
