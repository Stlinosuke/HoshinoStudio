const types = ['content', 'feat', 'fix', 'style', 'docs', 'chore'];

export function parseMessage(input, fallback = 'content') {
  let summary = input.trim();
  let type = fallback;
  if (summary.startsWith('{') || summary.startsWith('```')) {
    try {
      const json = JSON.parse(summary.replace(/^```(?:json)?\s*|\s*```$/gi, ''));
      if (typeof json.summary === 'string') summary = json.summary.trim();
      if (types.includes(json.type)) type = json.type;
    } catch { /* Accept plain text from older models. */ }
  }
  const prefix = /^(content|feat|fix|style|docs|chore)(?:\([^)]*\))?[:：]\s*/i;
  type = summary.match(prefix)?.[1].toLowerCase() || type;
  while (prefix.test(summary)) summary = summary.replace(prefix, '');
  return { type, summary };
}

export function summarizeDiff(diff, markdown) {
  const fields = new Map();
  const changes = [];
  let added = 0, removed = 0, front = false, start = true;
  for (const line of diff.split(/\r?\n/)) {
    if (/^@@ /.test(line)) { start = /^@@ -[01](?:,| )/.test(line); front = false; continue; }
    if (!/^[ +\-]/.test(line) || /^(--- a\/|\+\+\+ b\/)/.test(line)) continue;
    const content = line.slice(1);
    if (markdown && content.trim() === '---' && (start || front)) {
      front = !front;
      start = false;
      continue;
    }
    start = false;
    if (line[0] === ' ') continue;
    const key = markdown && content.match(/^([\w-]+):(?: |$)/)?.[1];
    if (front || (key && /^(title|tags|category|draft|date|updated|cover|description|author)$/.test(key))) {
      if (key) {
        const field = fields.get(key) || {};
        field[line[0]] = content.slice(key.length + 1).trim().slice(0,120);
        fields.set(key, field);
      }
      continue;
    }
    if (line[0] === '+') added++;
    else removed++;
    if (content.trim() && changes.length < 8) changes.push(line.slice(0, 180));
  }
  const metadata = [...fields].map(([name, values]) =>
    name + ' · ' + (values['-'] || '—') + ' → ' + (values['+'] || '—'));
  return { fields: metadata, added, removed, changes };
}

// Each row spans its own height. CSS stretches the paths during expansion without measuring the DOM.
export function graphRows(history) {
  const visible = new Map(history.map(c => [c.fullHash, c]));
  const spine = new Set();
  let tip = history.find(c => c.refs?.split(', ').some(r => /^(HEAD -> )?(main|master)$/.test(r))) || history[0];
  while (tip && !spine.has(tip.fullHash)) {
    spine.add(tip.fullHash);
    tip = visible.get(tip.parents?.[0]);
  }
  const waiting = [null];
  let width = 1;
  const allocate = hash => {
    let slot = waiting.indexOf(hash);
    if (slot !== -1) return slot;
    slot = spine.has(hash) ? 0 : waiting.indexOf(null, 1);
    if (slot < 0) slot = waiting.length;
    waiting[slot] = hash;
    width = Math.max(width, slot + 1);
    return slot;
  };
  const rows = history.map(c => {
    const lane = allocate(c.fullHash);
    const edges = [];
    waiting.forEach((hash, i) => { if (hash && i !== lane) edges.push([i, i]); });
    waiting[lane] = null;
    for (const [i, parent] of (c.parents || []).entries()) {
      if (!visible.has(parent)) continue;
      if (!i && !spine.has(parent) && !waiting.includes(parent)) waiting[lane] = parent;
      edges.push([lane, allocate(parent)]);
    }
    return { lane, edges };
  });
  return { rows, width };
}

export function graphRail({ lane, edges }, width) {
  const step = Math.min(17, 128 / width);
  const x = n => 10 + n * step;
  const color = n => `var(--lane-${n % 5})`;
  return `<div class="graph-rail" data-lane="${lane}" style="width:${16 + step * width}px">
    <svg viewBox="0 0 ${16 + step * width} 100" preserveAspectRatio="none" aria-hidden="true">${edges.map(([a,b]) =>
    `<path data-track="${Math.max(a,b)}" d="M ${x(a)} 0 V 34 Q ${x(a)} 50 ${(x(a)+x(b))/2} 50 T ${x(b)} 66 V 100" stroke="${color(Math.max(a,b))}" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
    <button type="button" class="git-node-dot" style="left:${x(lane)}px;color:${color(lane)}" aria-label="Commit"></button></div>`;
}

export function validBranch(name) {
  return /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(name) && name !== 'HEAD' &&
    !name.includes('..') && !name.endsWith('.') &&
    name.split('/').every(part => part && !part.startsWith('.') && !part.endsWith('.lock'));
}

export function suggestBranch(input, date = new Date()) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('');
  const raw = input.trim();
  const prefix = raw.match(/^(draft|feat|fix)\//)?.[0] || '';
  const rest = raw.slice(prefix.length);
  const examples = {
    '草稿': 'draft/' + day, '备份': 'backup/' + day, '備份': 'backup/' + day,
    '新主题': 'feat/new-theme', '新主題': 'feat/new-theme', '修复': 'fix/' + day, '修復': 'fix/' + day,
  };
  if (Object.hasOwn(examples, rest)) {
    const example = examples[rest];
    return prefix ? prefix + example.split('/')[1] : example;
  }
  const cleaned = rest.normalize('NFKD').toLowerCase().split('/').map(part =>
    part.replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '')).filter(Boolean).join('/');
  return prefix + (cleaned || (prefix ? day : 'draft/' + day));
}
