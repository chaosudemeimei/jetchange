import { bridge, el } from './bridge';
import { splitter } from './splitter';
import { commitDetail } from './commitDetail';
import { actions, childPath, MAX_COMMITS, MAX_MESSAGE, verbs } from '../log/protocol';
import type { Action, ChoiceReply, ChoiceRequest, ChoiceTarget, Details, PlanItem, Row, State, Step, Verb } from '../log/protocol';
import { MAX_QUERY_TEXT, MAX_QUERY_PATH, calendarDay, filteredHistory, isDatePreset, queryPath, queryText, type DatePreset } from '../log/filters';
import { activeScopes, clearedQuery, panelReply, retainedDraft, scopeGroups, type AppliedQuery, type PanelReply, type PanelRequest, type PanelState, type ScopeKey } from '../log/panel';

const port = bridge<PanelRequest, unknown>();
const root = document.getElementById('app')!; root.classList.add('bw-log');
/** The host renders <html lang="zh-CN"> for the Chinese UI (branchwork.language). Repository text is never translated. */
const zh = /^zh/i.test(document.documentElement?.lang ?? '');
const T = (en: string, cn: string) => zh ? cn : en;
const labels: Record<Action, string> = zh
  ? { 'compare-local': '与本地比较…', undo: '撤销提交…', checkout: '签出修订（分离 HEAD）…', branch: '在此新建分支…', tag: '在此新建标签…', patch: '创建补丁…', 'cherry-pick': '优选（Cherry-Pick）…', revert: '还原提交…', 'reset-soft': '重置：Soft…', 'reset-mixed': '重置：Mixed…', 'reset-hard': '重置：Hard…', rebase: '从这里交互式变基…' }
  : { 'compare-local': 'Compare with Local…', undo: 'Undo Commit…', checkout: 'Checkout (detach HEAD)…', branch: 'New Branch Here…', tag: 'New Tag Here…', patch: 'Create Patch…', 'cherry-pick': 'Cherry-Pick…', revert: 'Revert Commit…', 'reset-soft': 'Reset: Soft…', 'reset-mixed': 'Reset: Mixed…', 'reset-hard': 'Reset: Hard…', rebase: 'Interactive Rebase From Here…' };
const pad = (n: number) => String(n).padStart(2, '0');
/** IDEA's commit time: "8 分钟之前", "今天 12:18", "昨天 09:03", then the full date. The tooltip keeps the exact time. */
function when(iso: string, now = new Date()): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const minutes = Math.floor((now.getTime() - d.getTime()) / 60000), hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (minutes >= 0 && minutes < 1) return T('Just now', '刚刚');
  if (minutes >= 0 && minutes < 60) return zh ? `${minutes} 分钟之前` : `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (d >= today && d <= now) return T(`Today ${hm}`, `今天 ${hm}`);
  if (d >= yesterday && d < today) return T(`Yesterday ${hm}`, `昨天 ${hm}`);
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${hm}`;
}
type RefKind = 'head' | 'local' | 'remote' | 'tag';
const svgNS = 'http://www.w3.org/2000/svg';
/** IDEA's ref label icon: a tag shape per kind; a local branch with its remote twin shows two overlapping tags. */
function tagIcon(kinds: readonly RefKind[]): SVGSVGElement {
  const svg = document.createElementNS(svgNS, 'svg'), two = kinds.length > 1;
  svg.setAttribute('viewBox', two ? '0 0 20 14' : '0 0 15 14'); svg.setAttribute('width', two ? '20' : '15'); svg.setAttribute('height', '14');
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'log-tag-icon');
  [...kinds].reverse().forEach((k, i) => {
    const x = two && i === 0 ? 5 : 0, p = document.createElementNS(svgNS, 'path');
    p.setAttribute('d', `M${x + 1} 2.5h${8}l4.5 4.5l-4.5 4.5h-${8}z M${x + 4} 6a1 1 0 1 0 0.01 0z`);
    p.setAttribute('class', `log-tag log-tag-${k}`); svg.append(p);
  });
  return svg;
}
interface RefLabel { text: string; kinds: RefKind[]; title: string }
/** IDEA groups a local branch with the remote branch of the same name ("origin & feature"); HEAD marks the current branch. */
function refLabels(oid: string, s: State): RefLabel[] {
  const at = s.refs.filter(r => r.oid === oid).map(r => r.name);
  const current = s.branch.startsWith('refs/heads/') ? s.branch.slice('refs/heads/'.length) : '';
  let remotes = at.filter(n => n.startsWith('refs/remotes/')).map(n => n.slice('refs/remotes/'.length)).filter(n => !/\/HEAD$/.test(n));
  const locals = at.filter(n => n.startsWith('refs/heads/')).map(n => n.slice('refs/heads/'.length)).sort((a, b) => a === current ? -1 : b === current ? 1 : a.localeCompare(b));
  const out: RefLabel[] = [];
  if (oid === s.head && !current) out.push({ text: 'HEAD', kinds: ['head'], title: T('Detached HEAD', '分离的 HEAD') });
  for (const local of locals) {
    const twins = remotes.filter(r => r.slice(r.indexOf('/') + 1) === local); remotes = remotes.filter(r => !twins.includes(r));
    const names = twins.map(r => r.slice(0, r.indexOf('/'))), head = local === current && oid === s.head;
    out.push({ text: names.length ? `${names.join(' & ')} & ${local}` : local, kinds: [head ? 'head' : 'local', ...(names.length ? ['remote' as const] : [])],
      title: [head ? `HEAD → ${local}` : local, ...twins].join('\n') });
  }
  for (const r of remotes) out.push({ text: r, kinds: ['remote'], title: r });
  for (const t of at.filter(n => n.startsWith('refs/tags/')).map(n => n.slice('refs/tags/'.length))) out.push({ text: t, kinds: ['tag'], title: `${T('Tag', '标签')} ${t}` });
  return out;
}
const makeButton = (label: string, click: () => void) => { const b = el('button', label); b.type = 'button'; b.addEventListener('click', click); return b; };
const heading = (text: string) => el('h2', text);
const abbrev = (hash: string) => hash.slice(0, 10);
const displayRef = (name: string) => name.replace(/^refs\/heads\//, 'branch: ').replace(/^refs\/remotes\//, 'remote: ').replace(/^refs\/tags\//, 'tag: ');
const option = (text: string, value: string) => { const o = el('option', text); o.value = value; return o; };
let state: PanelState | undefined, selected = '', parent = 0, detail: Details | undefined;
let plan: { repo: string; token: string; branch: string; rows: (PlanItem & { verb: Verb; edited: string })[] } | undefined;
let invoker: HTMLButtonElement | undefined;

const tools = el('form'); tools.className = 'log-tools'; tools.setAttribute('aria-label', 'Filter history');
const repository = makeButton('Repository…', () => port.send({ type: 'repository' }));
repository.title = 'Choose which repository the log shows';
const rail = el('nav'); rail.id = 'log-scopes'; rail.className = 'log-scopes'; rail.setAttribute('aria-label', 'Branches and tags');
const toggle = makeButton(T('Branches', '分支'), () => {
  const collapsed = root.classList.toggle('scopes-collapsed'); toggle.setAttribute('aria-expanded', String(!collapsed));
}); toggle.className = 'log-scope-toggle'; toggle.setAttribute('aria-controls', rail.id); toggle.setAttribute('aria-expanded', 'true');
const scope = el('select'); scope.className = 'log-scope-select'; scope.setAttribute('aria-label', 'Branch or tag scope');
function field(label: string, type: string, hint: string, max = MAX_QUERY_TEXT) {
  const input = el('input'), wrap = el('label'); wrap.className = 'log-field';
  input.type = type; input.title = hint;
  if (type === 'date') { input.min = '0001-01-01'; input.max = '9999-12-31'; }
  else { input.placeholder = hint; input.maxLength = max; }
  input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
  wrap.append(el('span', label), input); return { input, wrap };
}
const messageField = field(T('Message', '信息'), 'search', T('Text or hash', '文本或哈希')), authorField = field('Custom author', 'text', 'Name or email');
const fromField = field('From (local)', 'date', 'First included commit date'), throughField = field('Through (local)', 'date', 'Last included commit date');
const pathField = field('Custom path', 'text', 'Literal repo-relative file or directory', MAX_QUERY_PATH);
// IDEA "Find in history": the same box searches code instead of commit messages (git log -S, added or removed text).
const codeToggle = makeButton('{ }', () => { setCode(!codeMode()); messageField.input.focus(); if (state?.repo && (messageField.input.value || state.search)) applyInputs(); });
codeToggle.className = 'log-icon-button log-code-toggle';
let codeOn = false;
const codeMode = () => codeOn;
function setCode(on: boolean): void {
  codeOn = on; codeToggle.setAttribute('aria-pressed', String(on));
  codeToggle.title = on ? T('Searching code: commits that added or removed this text (git log -S). Click to search commit messages.', '正在按代码搜索：找出新增或删除了这段文字的提交（git log -S）。点击改回按提交说明搜索。')
    : T('Search code instead of commit messages: commits that added or removed this text (git log -S)', '改为按代码内容搜索：找出新增或删除了这段文字的提交（git log -S）');
  codeToggle.setAttribute('aria-label', codeToggle.title);
  messageField.input.placeholder = on ? T('Code, e.g. a method name', '代码，例如方法名') : T('Text or hash', '文本或哈希'); messageField.input.title = messageField.input.placeholder;
}
setCode(false);
const inputs = { search: messageField.input, author: authorField.input, since: fromField.input, until: throughField.input, path: pathField.input };
const dateLabel = el('label'), dateSelect = el('select'); dateLabel.className = 'log-field log-date-choice';
const dates: Record<DatePreset | 'custom', string> = zh ? { all: '日期：全部', today: '今天', yesterday: '昨天', last7: '最近 7 天', last30: '最近 30 天', custom: '选择日期…' }
  : { all: 'All dates', today: 'Today', yesterday: 'Yesterday', last7: 'Last 7 days', last30: 'Last 30 days', custom: 'Custom dates…' };
for (const [value, label] of Object.entries(dates)) dateSelect.append(option(label, value));
dateSelect.setAttribute('aria-label', 'Date filter'); dateLabel.append(el('span', 'Date'), dateSelect);
const filterBar = el('div'); filterBar.className = 'log-filter-bar';
const drop = el('div'); drop.className = 'log-choice-drop'; drop.hidden = true;
const choiceHint = el('div'); choiceHint.id = 'log-choice-hint'; choiceHint.setAttribute('role', 'status');
const choices = el('div'); choices.id = 'log-filter-choices'; choices.setAttribute('role', 'menu'); choices.setAttribute('aria-describedby', choiceHint.id);
drop.append(choiceHint, choices); filterBar.append(tools, drop);
let opened: ChoiceRequest | undefined, requestId = 0;
function trigger(title: string, target: ChoiceTarget) {
  const b = makeButton(title, () => opened?.picker === target.picker ? closeChoices(true) : openChoices(target));
  b.className = 'log-choice-trigger'; b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', choices.id);
  b.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); openChoices(target); } }); return b;
}
const authorPick = trigger('Author: All authors ▾', { picker: 'author' }), pathPick = trigger('Path: All paths ▾', { picker: 'path', directory: '' });
const submit = el('button', 'Apply filters'); submit.type = 'submit';
const clear = makeButton(T('Clear all', '清除'), () => removeScope()); clear.title = T('Clear every filter and show all refs', '清除所有筛选，显示全部');
const refresh = makeButton('⟳', () => { if (state) port.send({ type: 'refresh', rev: state.rev }); }); refresh.title = T('Refresh', '刷新'); refresh.setAttribute('aria-label', refresh.title); refresh.className = 'log-icon-button';
tools.noValidate = true; // Report malformed or half-entered dates even if the browser exposes their value as ''.
tools.append(repository, toggle, scope, messageField.wrap, codeToggle, authorPick, authorField.wrap, dateLabel, fromField.wrap, throughField.wrap, pathPick, pathField.wrap, submit, clear, refresh);
authorField.wrap.hidden = pathField.wrap.hidden = fromField.wrap.hidden = throughField.wrap.hidden = true;
// IDEA's filter bar: one search box (Enter applies), then dropdown chips. Labels stay for screen readers only.
tools.classList.add('log-compact'); messageField.wrap.classList.add('log-search'); dateLabel.classList.add('log-chip-field'); submit.hidden = true;
for (const input of [messageField.input, authorField.input, pathField.input]) input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tools.requestSubmit?.(); } });

type FilterQuery = AppliedQuery & { datePreset?: DatePreset };
let sent: FilterQuery | undefined, next: FilterQuery | undefined, queryId = 0;
// Rapid selections (notably the two custom calendar bounds) compose instead of racing the same revision.
const currentQuery = (): FilterQuery => next ?? sent ?? { ref: state!.ref, search: state!.search, filters: state!.filters, ...(state!.code ? { code: true } : {}) };
function sendQuery(q: FilterQuery): void {
  if (!state?.repo) return;
  if (sent) { next = q; return; }
  sent = q; port.send({ type: 'query', rev: state.rev, repo: state.repo, queryId: ++queryId, ref: q.ref, search: q.search, filters: q.filters, datePreset: q.datePreset, ...(q.code && q.search ? { code: true } : {}) });
}
const applyRef = (ref: string) => { if (state?.repo) sendQuery({ ...currentQuery(), ref }); };
function setDraft(q: AppliedQuery, only?: ScopeKey): void {
  for (const k of Object.keys(inputs) as (keyof typeof inputs)[]) if (!only || k === only) {
    inputs[k].value = k === 'search' ? q.search : q.filters[k]; inputs[k].removeAttribute('aria-invalid');
  }
}
function removeScope(key?: ScopeKey): void {
  if (!state?.repo) return;
  const base = currentQuery(), q = clearedQuery(base, key); setDraft(q, key); closeChoices();
  if (!key) {
    authorField.wrap.hidden = pathField.wrap.hidden = fromField.wrap.hidden = throughField.wrap.hidden = true;
    dateSelect.value = 'all';
  }
  sendQuery({ ...q, datePreset: key && key !== 'since' && key !== 'until' ? base.datePreset : undefined });
}
function invalid(input: HTMLInputElement, text: string): false {
  input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-errormessage', alert.id); input.focus(); announce(text, true); return false;
}
function validDates(): boolean {
  const { since, until } = inputs;
  for (const input of [since, until]) if (!input.validity.valid || !calendarDay(input.value)) return invalid(input, 'Enter a complete, valid calendar date (YYYY-MM-DD), or leave it empty.');
  if (since.value && until.value && since.value > until.value) return invalid(until, 'Through must be on or after From.');
  since.removeAttribute('aria-invalid'); until.removeAttribute('aria-invalid'); return true;
}
function closeChoices(focus = false): void {
  if (!opened) return;
  const b = opened.picker === 'author' ? authorPick : pathPick;
  opened = undefined; drop.hidden = true; choices.replaceChildren(); choiceHint.textContent = ''; b.setAttribute('aria-expanded', 'false');
  if (focus) b.focus();
}
function openChoices(target: ChoiceTarget): void {
  if (!state?.repo) return;
  closeChoices(); opened = { type: 'choices', rev: state.rev, repo: state.repo, requestId: ++requestId, ...target };
  const author = target.picker === 'author'; (author ? authorPick : pathPick).setAttribute('aria-expanded', 'true');
  choices.setAttribute('aria-label', author ? 'Author choices' : 'Path choices'); drop.hidden = false;
  drawChoices(opened); choices.querySelector('button')?.focus(); port.send(opened);
}
function drawChoices(m: ChoiceRequest, result?: ChoiceReply, error?: string): void {
  const author = m.picker === 'author', key = m.picker, field = author ? authorField : pathField;
  const focused = choices.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.choice : undefined;
  const location = m.picker === 'path' ? `Snapshot /${m.directory}${m.directory ? '/' : ''}. ` : '';
  choiceHint.textContent = location + (error ? `${error} Use the custom entry instead.` : !result ? 'Loading choices…' :
    result.limited ? 'Limited list. Use the custom entry for other values.' : !result.items.length ? 'No choices in this snapshot.' : `${result.items.length} ${author ? 'authors' : 'entries'}.`);
  choices.replaceChildren();
  function item(label: string, action: () => void, checked?: boolean) {
    const b = makeButton(label, () => { if (opened === m && state?.rev === m.rev && state.repo === m.repo) action(); });
    b.tabIndex = -1; b.dataset.choice = String(choices.children.length); b.title = label;
    b.setAttribute('role', checked === undefined ? 'menuitem' : 'menuitemradio');
    if (checked !== undefined) b.setAttribute('aria-checked', String(checked));
    choices.append(b); if (focused === b.dataset.choice) b.focus({ preventScroll: true });
  }
  const pick = (value: string) => {
    const q = currentQuery(); closeChoices(true); field.wrap.hidden = true; field.input.value = value; field.input.removeAttribute('aria-invalid');
    sendQuery({ ...q, filters: { ...q.filters, [key]: value } });
  };
  const active = currentQuery().filters[key];
  item(author ? 'All authors' : 'All paths', () => pick(''), !active);
  item(author ? 'Custom name or email…' : 'Enter a literal path…', () => { closeChoices(); field.wrap.hidden = false; field.input.focus(); });
  if (m.picker === 'path' && m.directory) {
    item('Up one directory', () => openChoices({ picker: 'path', directory: m.directory.split('/').slice(0, -1).join('/') }));
    item(`Use directory: ${m.directory}`, () => pick(m.directory), active === m.directory);
  }
  if (result?.picker === 'author') for (const identity of result.items) item(identity, () => pick(identity), active === identity);
  if (result?.picker === 'path') for (const entry of result.items) {
    const full = childPath(result.directory, entry.name);
    item(`${entry.directory ? 'Directory' : 'File'}: ${entry.name}`, () => pick(full), full === active);
    if (entry.directory) item(`Browse ${entry.name}/`, () => openChoices({ picker: 'path', directory: full }));
  }
}
choices.addEventListener('keydown', e => {
  const buttons = [...choices.querySelectorAll('button')], i = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); closeChoices(true); return; }
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : e.key === 'ArrowDown' ? (i + 1) % buttons.length : e.key === 'ArrowUp' ? (i - 1 + buttons.length) % buttons.length : -1;
  if (n >= 0) { e.preventDefault(); buttons[n].focus(); }
});
const outsideChoices = (e: Event) => { if (opened && e.target instanceof Node && !drop.contains(e.target) && !authorPick.contains(e.target) && !pathPick.contains(e.target)) closeChoices(); };
document.addEventListener('pointerdown', outsideChoices); document.addEventListener('focusin', outsideChoices);
document.addEventListener('visibilitychange', () => { if (document.hidden) closeChoices(); });
dateSelect.addEventListener('change', () => {
  if (!state?.repo) return;
  const value = dateSelect.value; fromField.wrap.hidden = throughField.wrap.hidden = value !== 'custom';
  if (value === 'custom') { inputs.since.focus(); return; }
  if (isDatePreset(value)) sendQuery({ ...currentQuery(), datePreset: value });
});
for (const input of [inputs.since, inputs.until]) input.addEventListener('change', () => {
  if (!state?.repo || fromField.wrap.hidden || !validDates()) return;
  const q = currentQuery(); sendQuery({ ...q, datePreset: undefined, filters: { ...q.filters, since: inputs.since.value, until: inputs.until.value } });
});
tools.addEventListener('submit', e => { e.preventDefault(); applyInputs(); });
/** Apply the search box and the custom fields (Enter in a field, the form's submit, the { } code toggle). */
function applyInputs(): unknown {
  if (!state?.repo) return;
  const { search, author, since, until, path } = inputs, base = currentQuery();
  for (const input of [search, author]) if (!queryText(input.value)) return invalid(input, `Enter a single line of up to ${MAX_QUERY_TEXT} characters.`);
  if (!fromField.wrap.hidden && !validDates()) return;
  if (!queryPath(path.value)) return invalid(path, 'Use a literal repository-relative path with forward slashes. Do not use absolute paths, backslashes, empty segments, or components named ".", ".." or ".git".');
  sendQuery({ ref: base.ref, search: search.value, ...(codeMode() ? { code: true } : {}), datePreset: fromField.wrap.hidden ? base.datePreset : undefined,
    filters: { author: author.value, since: fromField.wrap.hidden ? base.filters.since : since.value, until: throughField.wrap.hidden ? base.filters.until : until.value, path: path.value } });
}
scope.addEventListener('change', () => applyRef(scope.value));
rail.addEventListener('keydown', e => {
  if (e.key === 'Escape' && state?.ref) { e.preventDefault(); rail.querySelector<HTMLButtonElement>('button')?.focus(); applyRef(''); }
});
const applied = el('div'); applied.className = 'log-applied'; applied.setAttribute('role', 'group'); applied.setAttribute('aria-label', 'Active history filters');
const status = el('div'); status.className = 'log-status'; status.setAttribute('role', 'status');
const alert = el('div'); alert.id = 'log-error'; alert.className = 'log-alert'; alert.setAttribute('role', 'alert');
const recovery = el('div'); recovery.className = 'log-recovery';
const layout = el('div'); layout.className = 'log-layout';
const listing = el('section'); listing.className = 'log-list'; listing.setAttribute('aria-label', 'Commit history');
const scroll = el('div'); scroll.className = 'log-scroll';
const table = el('table'); table.setAttribute('aria-label', 'Commit history in topological order');
const top = el('thead'), columns = el('tr');
// IDEA shows no column header; it stays for screen readers. Actions live in the right-click menu (Shift+F10).
for (const name of [T('Graph', '图'), T('Commit', '提交'), T('Author', '作者'), T('Date', '时间')]) { const th = el('th', name); th.scope = 'col'; columns.append(th); }
top.className = 'log-sr'; top.append(columns); const body = el('tbody'); table.append(top, body); scroll.append(table);
const footer = el('div'); footer.className = 'log-footer';
const totals = el('span'); totals.setAttribute('role', 'status'); const more = makeButton(T('Load more', '加载更多'), () => { if (state?.more) port.send({ type: 'more', rev: state.rev }); }); footer.append(totals, more); listing.append(scroll, footer);
const aside = el('section'); aside.className = 'log-details'; aside.setAttribute('aria-label', 'Commit details or rebase editor');
// IDEA: drag the dividers to resize Branches and the commit details (double-click restores the default).
const railSplit = splitter({ name: 'log.branches', property: '--log-rail-width', host: layout, pane: rail, side: 'start', min: 96, max: w => w * 0.45, label: 'Resize Branches (drag, or use arrow keys)' });
const detailSplit = splitter({ name: 'log.details', property: '--log-detail-width', host: layout, pane: aside, side: 'end', min: 200, max: w => w * 0.7, label: 'Resize commit details (drag, or use arrow keys)' });
railSplit.classList.add('log-split-rail'); detailSplit.classList.add('log-split-details');
layout.append(rail, railSplit, listing, detailSplit, aside);

const HEAD_LABEL = 'HEAD';
/** Add or remove one branch from the shown set (Ctrl/Cmd+click); the last one removed shows all refs again. */
function toggleRef(value: string): void {
  const now = currentQuery().ref, set = new Set(now && now !== HEAD_LABEL ? now.split('\n') : []);
  if (set.has(value)) set.delete(value); else set.add(value);
  applyRef([...set].slice(0, 64).join('\n'));
}
// IDEA's "Branch or tag" search above the branch tree: narrows the tree as you type.
const railSearch = el('input'); railSearch.type = 'search'; railSearch.className = 'log-rail-search';
railSearch.placeholder = T('Branch or tag', '分支或标签'); railSearch.setAttribute('aria-label', railSearch.placeholder);
function filterRail(): void {
  const q = railSearch.value.trim().toLowerCase();
  for (const b of rail.querySelectorAll('button')) if (b.dataset.filter !== undefined) b.hidden = !!q && !!b.dataset.scope && !b.dataset.filter.includes(q);
  for (const d of [...rail.querySelectorAll('details')].reverse()) {
    const any = [...d.querySelectorAll('button')].some(b => !b.hidden);
    d.hidden = !!q && !any; if (q && any) d.open = true;
  }
}
railSearch.addEventListener('input', filterRail);
railSearch.addEventListener('keydown', e => { if (e.key === 'Escape' && railSearch.value) { e.stopPropagation(); railSearch.value = ''; filterRail(); } });
function renderScopes(s: PanelState, previous?: PanelState): void {
  const repoChanged = s.repo !== previous?.repo;
  // Keep native disclosure, scroll and keyboard focus stable on ordinary log updates.
  const rebuild = !previous || repoChanged || s.ref !== previous.ref || s.head !== previous.head || s.branch !== previous.branch ||
    s.refs.length !== previous.refs.length || s.refs.some((r, i) => r.name !== previous.refs[i].name);
  if (rebuild) {
    const open = new Map([...rail.querySelectorAll('details')].map(d => [d.dataset.group, d.open]));
    const focus = document.hasFocus() && document.activeElement instanceof HTMLElement && rail.contains(document.activeElement) ? document.activeElement.dataset : undefined;
    const scrollTop = rail.scrollTop;
    rail.replaceChildren(heading(T('Branches', '分支')), railSearch); scope.replaceChildren();
    const restore = new Map<string, HTMLElement>();
    const groupNames: Record<string, string> = zh ? { 'Local branches': '本地', 'Remote branches': '远程', Tags: '标签' } : {};
    const kindOf = (value: string): RefKind => value === HEAD_LABEL ? 'head' : value.startsWith('refs/remotes/') ? 'remote' : value.startsWith('refs/tags/') ? 'tag' : 'local';
    const entry = (parent: HTMLElement, c: { value: string; label: string; unavailable?: boolean }, shown = c.label) => {
      const b = makeButton('', () => applyRef(c.value)); b.dataset.scope = c.value; b.dataset.filter = c.label.toLowerCase(); b.title = c.value || 'Clear ref scope';
      b.textContent = shown; if (c.value && typeof b.prepend === 'function') b.prepend(tagIcon([kindOf(c.value)]));
      b.disabled = !s.repo || !!c.unavailable; parent.append(b); restore.set(c.value, b);
      // IDEA: Ctrl/Cmd+click adds or removes a branch, so several branches can be shown together.
      if (c.value.startsWith('refs/')) b.addEventListener('click', e => { if (e.ctrlKey || e.metaKey) { e.stopImmediatePropagation(); toggleRef(c.value); } }, { capture: true });
    };
    for (const group of scopeGroups(s)) {
      let parent: HTMLElement = rail, options: HTMLSelectElement | HTMLOptGroupElement = scope;
      if (group.label) {
        const d = el('details'), summary = el('summary', `${groupNames[group.label] ?? group.label} (${group.choices.length})`);
        d.dataset.group = summary.dataset.group = group.label;
        d.open = (!repoChanged ? open.get(group.label) : undefined) ?? (group.label === 'Local branches' || group.choices.some(c => c.value === s.ref));
        d.append(summary); rail.append(d); parent = d; restore.set(group.label, summary);
        options = el('optgroup'); options.label = group.label; scope.append(options);
      }
      if (group.label === 'Remote branches') {
        // IDEA: Remote ▸ origin ▸ branches.
        const byRemote = new Map<string, typeof group.choices>();
        for (const c of group.choices) { const r = c.label.split('/')[0]; byRemote.set(r, [...byRemote.get(r) ?? [], c]); }
        for (const [remote, list] of byRemote) {
          const d = el('details'), key = `remote:${remote}`, summary = el('summary', `${remote} (${list.length})`);
          d.dataset.group = summary.dataset.group = key; d.className = 'log-subgroup';
          d.open = (!repoChanged ? open.get(key) : undefined) ?? list.some(c => c.value === s.ref);
          d.append(summary); parent.append(d); restore.set(key, summary);
          for (const c of list) entry(d, c, c.label.slice(remote.length + 1) || c.label);
        }
      } else for (const c of group.choices) entry(parent, c, c.value === HEAD_LABEL && zh ? `HEAD（当前分支${s.branch ? ` ${s.branch.replace(/^refs\/heads\//, '')}` : ''}）` : c.value === '' && zh ? '全部' : c.label);
      for (const c of group.choices) { const o = option(c.label, c.value); o.disabled = !!c.unavailable; options.append(o); }
    }
    filterRail();
    if (focus && !repoChanged) (restore.get(focus.scope ?? focus.group ?? '') ?? restore.get(''))?.focus({ preventScroll: true });
    rail.scrollTop = repoChanged ? 0 : scrollTop;
  }
  scope.value = s.ref;
  const picked = new Set(s.ref.split('\n'));
  if (rebuild || s.ref !== previous?.ref) for (const b of rail.querySelectorAll('button')) {
    const active = b.dataset.scope === s.ref || (!!b.dataset.scope && picked.has(b.dataset.scope)); b.setAttribute('aria-pressed', String(active));
    if (active && s.ref !== previous?.ref) { const group = b.closest('details'); if (group) group.open = true; }
  }
}
function renderApplied(s: PanelState, previous?: PanelState): void {
  if (previous && s.repo === previous.repo && s.ref === previous.ref && s.search === previous.search && !!s.code === !!previous.code &&
    (Object.keys(s.filters) as (keyof typeof s.filters)[]).every(key => s.filters[key] === previous.filters[key])) return;
  const focused = document.hasFocus() && document.activeElement instanceof HTMLButtonElement && applied.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
  const scopes = activeScopes(s); applied.hidden = !s.repo;
  applied.replaceChildren(el('span', scopes.length ? 'Active filters:' : 'All refs · No active filters'));
  let restore: HTMLButtonElement | undefined;
  for (const { key, label, value } of scopes) {
    const text = `${label}: ${key === 'ref' ? value.split('\n').map(displayRef).join(', ') : value}`;
    const b = makeButton(`${text} ×`, () => removeScope(key)); b.title = `Remove ${text}`; b.setAttribute('aria-label', b.title); b.dataset.key = key;
    applied.append(b); if (key === focused) restore = b;
  }
  if (focused) (restore ?? clear).focus({ preventScroll: true });
}
const menu = el('div'); menu.hidden = true; menu.className = 'log-menu'; menu.setAttribute('role', 'menu');
root.replaceChildren(filterBar, applied, status, alert, recovery, layout, menu);
function closeMenu(focus = false): void {
  menu.hidden = true; menu.replaceChildren(); invoker?.setAttribute('aria-expanded', 'false'); if (focus && invoker?.isConnected) invoker.focus(); invoker = undefined;
}
function announce(text: string, error = false): void { status.textContent = error ? '' : text; alert.textContent = error ? text : ''; }
function choose(id: string, index = 0): void {
  if (!state) return;
  const changed = selected !== id || parent !== index;
  selected = id; parent = index;
  if (changed || !detail) {
    detail = undefined;
    for (const tr of body.rows) {
      const current = tr.dataset.oid === id; tr.classList.toggle('log-current', current);
      tr.querySelector('.log-subject')?.setAttribute('aria-current', String(current));
    }
    // Show what the row already knows at once (IDEA does not blank the details pane); the files follow in ~0.2 s.
    if (!plan) {
      const row = state.rows.find(r => r.oid === id), wait = el('p'); wait.className = 'log-detail-wait';
      const spin = el('span'); spin.className = 'log-spinner'; spin.setAttribute('aria-hidden', 'true');
      wait.append(spin, el('span', T('Reading the changed files…', '正在读取改动的文件…')));
      const head = heading(row?.subject || T('Commit details', '提交详情'));
      const who = el('p', row ? `${abbrev(row.oid)} · ${row.author} · ${when(row.date)}` : ''); who.className = 'log-detail-who';
      aside.replaceChildren(head, who, wait);
    }
    port.send({ type: 'select', rev: state.rev, oid: id, parent });
  }
}
function openMenu(row: Row, trigger: HTMLButtonElement, x?: number, y?: number): void {
  if (!state) return;
  choose(row.oid); closeMenu(); invoker = trigger; trigger.setAttribute('aria-expanded', 'true');
  menu.setAttribute('aria-label', `Actions for commit ${abbrev(row.oid)}`); menu.append(el('p', `${T('Commit', '提交')} ${abbrev(row.oid)}`));
  const copy = makeButton(T('Copy Revision Number', '复制修订号'), () => { closeMenu(true); if (state) port.send({ type: 'copyRevision', rev: state.rev, oid: row.oid }); });
  copy.setAttribute('role', 'menuitem'); copy.tabIndex = -1; menu.append(copy);
  for (const action of actions) {
    const b = makeButton(labels[action], () => { closeMenu(true); if (state) port.send({ type: 'act', rev: state.rev, oid: row.oid, action }); });
    b.setAttribute('role', 'menuitem'); b.tabIndex = -1; menu.append(b);
  }
  menu.hidden = false;
  // IDEA: the context menu opens where you clicked (keyboard: under the row), kept inside the panel.
  const box = trigger.getBoundingClientRect?.(), px = x ?? box?.left ?? 0, py = y ?? box?.bottom ?? 0;
  const size = menu.getBoundingClientRect?.(), W = globalThis.innerWidth ?? 0, H = globalThis.innerHeight ?? 0;
  menu.style?.setProperty?.('left', `${Math.max(4, Math.min(px, W - (size?.width ?? 0) - 4))}px`);
  menu.style?.setProperty?.('top', `${Math.max(4, Math.min(py, H - (size?.height ?? 0) - 4))}px`);
  menu.querySelector('button')?.focus();
}
menu.addEventListener('keydown', e => {
  const items = [...menu.querySelectorAll('button')], i = items.indexOf(document.activeElement as HTMLButtonElement);
  const n = e.key === 'ArrowDown' ? (i + 1) % items.length : e.key === 'ArrowUp' ? (i + items.length - 1) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1;
  if (n >= 0) { e.preventDefault(); items[n].focus(); } else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); closeMenu(true); }
});
document.addEventListener('pointerdown', e => { if (e.target instanceof Node && !menu.contains(e.target) && !invoker?.contains(e.target)) closeMenu(); });
const ns = 'http://www.w3.org/2000/svg';
const ROW = 24, AHEAD = 30;
function draw(row: Row, width: number): SVGSVGElement {
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('width', String(width * 14 + 2)); svg.setAttribute('height', String(ROW)); svg.setAttribute('aria-hidden', 'true');
  const x = (lane: number) => 8 + 14 * lane, mid = ROW / 2;
  for (const l of row.lines) {
    const a = x(l.from), b = x(l.to), y = l.kind === 'out' ? mid : 0, z = l.kind === 'in' ? mid : ROW;
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', `M${a} ${y} C${a} ${(y + z) / 2} ${b} ${(y + z) / 2} ${b} ${z}`); p.setAttribute('class', `log-line log-c${l.color}`); svg.append(p);
  }
  const dot = document.createElementNS(ns, 'circle'); dot.setAttribute('cx', String(x(row.lane))); dot.setAttribute('cy', String(mid)); dot.setAttribute('r', row.parents.length > 1 ? '4.6' : '3.6'); dot.setAttribute('class', `log-dot log-c${row.color}`); svg.append(dot); return svg;
}
const dateCells = new Map<HTMLElement, string>();
// Relative times ("8 分钟之前") age while the panel is open.
globalThis.setInterval?.(() => { const now = new Date(); for (const [cell, iso] of dateCells) if (cell.isConnected !== false) cell.textContent = when(iso, now); }, 60_000);
/**
 * IDEA draws only the visible part of the log. Rows are a fixed height, so the table holds a spacer above, the rows
 * in view (plus a margin) and a spacer below; scrolling repaints the window. Without a measurable viewport (tests,
 * a hidden panel) every row is drawn.
 */
let view: { s: State; width: number; labels: Map<string, RefLabel[]> } | undefined, painted = '', frame = 0;
function spacer(height: number): HTMLTableRowElement {
  const tr = el('tr'), td = el('td'); tr.className = 'log-spacer'; tr.setAttribute('aria-hidden', 'true'); td.colSpan = 4;
  td.style?.setProperty?.('height', `${height}px`); tr.append(td); return tr;
}
/** Your own commit: same author email as this repository's user.email (case-insensitive), else the same name. */
function mine(row: Row, s: State): boolean {
  const me = s.me; if (!me) return false;
  if (me.email && row.email) return me.email.toLowerCase() === row.email.toLowerCase();
  return !!me.name && me.name === row.author;
}
function rowElement(row: Row, s: State, width: number, labelsAt: RefLabel[], now: Date): { tr: HTMLTableRowElement; select: HTMLButtonElement } {
  const tr = el('tr'); tr.dataset.oid = row.oid; tr.classList.toggle('log-current', row.oid === selected);
  // IDEA greys merge commits so the work itself stands out, and shows your own commits in bold.
  if (row.parents.length > 1) tr.classList.add('log-merge');
  if (mine(row, s)) tr.classList.add('log-mine');
  const lane = el('td'); lane.className = 'log-graph'; lane.append(draw(row, width));
  // IDEA's multi-root log: a colored stripe per repository, its name as tooltip.
  if (s.repos && row.repo !== undefined) { lane.classList.add(`log-rs${row.repo % 8}`); lane.title = s.repos[row.repo] ?? ''; }
  const summary = el('td'); summary.className = 'log-summary';
  const select = makeButton(row.subject || '(no subject)', () => choose(row.oid)); select.className = 'log-subject';
  select.setAttribute('aria-current', String(row.oid === selected));
  select.setAttribute('aria-label', `${row.subject || '(no subject)'}, ${abbrev(row.oid)}, ${row.parents.length} parents`); select.title = `${row.oid}\n${row.subject}`;
  const cellBox = el('div'); cellBox.className = 'log-cell'; cellBox.append(select); summary.append(cellBox);
  if (labelsAt.length) {
    const refs = el('span'); refs.className = 'log-refs'; refs.title = labelsAt.map(l => l.title).join('\n');
    for (const l of labelsAt) { const tag = el('span'); tag.className = `log-ref log-ref-${l.kinds[0]}`; tag.append(tagIcon(l.kinds), el('span', l.text)); refs.append(tag); }
    cellBox.append(refs);
  }
  const author = el('td', row.author), date = el('td', when(row.date, now)); date.title = row.date; author.title = row.author; date.className = 'log-when'; author.className = 'log-author';
  dateCells.set(date, row.date);
  tr.append(lane, summary, author, date);
  tr.addEventListener('click', e => { if (e.target !== select) choose(row.oid); });
  tr.addEventListener('dblclick', () => choose(row.oid));
  tr.addEventListener('contextmenu', e => { e.preventDefault(); openMenu(row, select, e.clientX, e.clientY); });
  tr.addEventListener('keydown', e => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openMenu(row, select); }
    else if (e.target === select && ['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) { e.preventDefault(); step(row.oid, e.key); }
  });
  return { tr, select };
}
/** Keyboard moves by index in the whole log, scrolling the target into the window first. */
function step(oid: string, key: string): void {
  if (!view) return;
  const list = view.s.rows, i = list.findIndex(r => r.oid === oid), page = Math.max(1, Math.floor((scroll.clientHeight || ROW * 10) / ROW) - 1);
  const j = key === 'Home' ? 0 : key === 'End' ? list.length - 1 : key === 'ArrowUp' ? i - 1 : key === 'ArrowDown' ? i + 1 : key === 'PageUp' ? i - page : i + page;
  const target = list[Math.max(0, Math.min(list.length - 1, j))]; if (!target) return;
  const k = list.indexOf(target), height = scroll.clientHeight || 0;
  if (height) { const top = k * ROW; if (top < scroll.scrollTop) scroll.scrollTop = top; else if (top + ROW > scroll.scrollTop + height) scroll.scrollTop = top + ROW - height; }
  paint(true);
  const select = body.querySelector<HTMLButtonElement>(`tr[data-oid="${target.oid}"] .log-subject`);
  select?.focus({ preventScroll: true }); choose(target.oid);
}
function paint(force = false): void {
  if (!view) return;
  const { s, width, labels } = view, n = s.rows.length, height = scroll.clientHeight || 0;
  const first = height ? Math.max(0, Math.floor(scroll.scrollTop / ROW) - AHEAD) : 0;
  const last = height ? Math.min(n, Math.ceil((scroll.scrollTop + height) / ROW) + AHEAD) : n;
  const key = `${first}:${last}`;
  if (!force && key === painted) return;
  const focused = document.hasFocus() && document.activeElement instanceof HTMLButtonElement && body.contains(document.activeElement) ? document.activeElement : null;
  const focusId = focused?.closest('tr')?.dataset.oid;
  const fragment = document.createDocumentFragment(), now = new Date();
  let restore: HTMLButtonElement | undefined;
  dateCells.clear();
  if (first) fragment.append(spacer(first * ROW));
  for (let i = first; i < last; i++) {
    const row = s.rows[i], made = rowElement(row, s, width, labels.get(row.oid) ?? [], now);
    fragment.append(made.tr); if (focusId === row.oid) restore = made.select;
  }
  if (last < n) fragment.append(spacer((n - last) * ROW));
  const top = scroll.scrollTop;
  body.replaceChildren(fragment); painted = key;
  restore?.focus({ preventScroll: true }); scroll.scrollTop = top;
}
scroll.addEventListener('scroll', () => {
  if (frame) return;
  const schedule = globalThis.requestAnimationFrame ?? ((fn: FrameRequestCallback) => setTimeout(() => fn(0), 16));
  frame = schedule(() => { frame = 0; paint(); }) as unknown as number;
});
function rows(s: State): void {
  const width = Math.max(1, ...s.rows.map(r => r.width)), labels = new Map<string, RefLabel[]>();
  // Ref labels are computed once per state, not per repaint.
  for (const r of s.rows) { const l = refLabels(r.oid, s); if (l.length) labels.set(r.oid, l); }
  view = { s, width, labels }; paint(true);
}
/** IDEA's details line under the author: HEAD, then local branches, remote branches and tags, each group with its tag icon. */
function detailRefs(oid: string, s: State): HTMLElement | undefined {
  const at = s.refs.filter(r => r.oid === oid).map(r => r.name);
  const strip = (p: string) => at.filter(n => n.startsWith(p)).map(n => n.slice(p.length));
  const groups: [RefKind, string[]][] = [
    ['head', oid === s.head ? ['HEAD'] : []], ['local', strip('refs/heads/').sort()],
    ['remote', strip('refs/remotes/').filter(n => !/\/HEAD$/.test(n)).sort()], ['tag', strip('refs/tags/').sort()]];
  if (!groups.some(([, names]) => names.length)) return undefined;
  const line = el('p'); line.className = 'bw-detail-refs';
  for (const [kind, names] of groups) if (names.length) {
    const g = el('span'); g.className = `log-ref log-ref-${kind}`; g.append(tagIcon([kind]), el('span', names.join(', '))); line.append(g);
  }
  return line;
}
function showDetail(d: Details): void {
  const rev = state?.rev, keep = aside.scrollTop, at = state?.rows.find(r => r.oid === d.oid)?.repo;
  const repoPath = state?.repos && at !== undefined ? state.repos[at] : state?.repo ?? '';
  const current = () => rev !== undefined && state?.rev === rev && selected === d.oid && parent === d.parent;
  aside.replaceChildren(commitDetail(d, {
    copy: () => { if (rev !== undefined && current()) port.send({ type: 'copyRevision', rev, oid: d.oid }); },
    parent: index => { if (current()) choose(d.oid, index); },
    diff: file => { if (rev !== undefined && current()) port.send({ type: 'diff', rev, oid: d.oid, parent: d.parent, file }); }
  }, { repo: repoPath.split(/[\\/]/).filter(Boolean).pop(), sep: repoPath.includes('\\') ? '\\' : '/', refs: state ? detailRefs(d.oid, state) : undefined }));
  aside.scrollTop = keep;
}
function showPlan(focus?: [number, string]): void {
  const p = plan; if (!p) return;
  const title = heading(`Rebase ${p.branch}`); title.tabIndex = -1;
  aside.replaceChildren(title, el('p', 'Oldest first. Fixup keeps the preceding message; Squash joins both messages. Drop removes the change. Reorder with Up and Down. Nothing runs until you confirm.'));
  const list = el('ol'); list.className = 'log-plan';
  const step = (r: typeof p.rows[number]): Step => r.verb === 'reword' ? { oid: r.oid, verb: r.verb, message: r.edited } : { oid: r.oid, verb: r.verb };
  const apply = makeButton('Review and rebase…', () => { if (state) port.send({ type: 'apply', rev: state.rev, token: p.token, steps: p.rows.map(step) }); });
  const hint = el('p'); hint.setAttribute('role', 'status');
  const validate = () => {
    const first = p.rows.find(r => r.verb !== 'drop');
    hint.textContent = !first ? 'Keep at least one commit.' : ['fixup', 'squash'].includes(first.verb) ? 'Fixup and Squash need a preceding kept commit.' : p.rows.some(r => r.verb === 'reword' && !r.edited.trim()) ? 'Enter a nonempty message for each Reword.' : '';
    apply.disabled = !!hint.textContent;
  };
  for (const [i, r] of p.rows.entries()) {
    const li = el('li'), name = `${abbrev(r.oid)} ${r.message.split('\n')[0]}`; li.append(el('span', name));
    const controls = el('div'); const action = el('select'); action.setAttribute('aria-label', `Rebase action for ${name}`); action.className = 'verb';
    for (const v of verbs) action.append(option(v[0].toUpperCase() + v.slice(1), v)); action.value = r.verb;
    action.addEventListener('change', () => { r.verb = action.value as Verb; showPlan([i, r.verb === 'reword' ? 'message' : 'verb']); }); controls.append(action);
    for (const delta of [-1, 1]) {
      const direction = delta < 0 ? 'Up' : 'Down', next = i + delta;
      const b = makeButton(direction, () => { [p.rows[i], p.rows[next]] = [p.rows[next], p.rows[i]]; showPlan([next, 'verb']); }); b.disabled = next < 0 || next >= p.rows.length; b.setAttribute('aria-label', `Move ${name} ${direction.toLowerCase()}`); controls.append(b);
    }
    li.append(controls);
    if (r.verb === 'reword') { const text = el('textarea'); text.className = 'message'; text.value = r.edited; text.maxLength = MAX_MESSAGE; text.rows = 3; text.setAttribute('aria-label', `New commit message for ${name}`); text.addEventListener('input', () => { r.edited = text.value; validate(); }); li.append(text); }
    list.append(li);
  }
  aside.append(list, hint, apply, makeButton('Cancel plan', () => { if (state) port.send({ type: 'cancelPlan', rev: state.rev, token: p.token }); })); validate();
  if (document.hasFocus()) {
    if (focus) list.children[focus[0]]?.querySelector<HTMLElement>(`.${focus[1]}`)?.focus(); else title.focus();
  }
}
function render(s: PanelState): void {
  const previous = state, changed = s.rev !== previous?.rev, switched = s.repo !== previous?.repo;
  const editing = document.hasFocus() && !!plan && aside.contains(document.activeElement);
  // Only replay the latest composed query after the expected state, never across a ref/worktree refresh.
  const again = changed && !switched && sent && s.queryId === queryId ? next : undefined;
  if (changed || switched) { sent = next = undefined; closeChoices(!switched && drop.contains(document.activeElement)); }
  plan = retainedDraft(plan, s); state = s; closeMenu();
  if (switched) { selected = ''; parent = 0; }
  if (changed) { detail = undefined; if (!plan) announce(''); }
  // Inputs are a local draft. A late Apply acknowledgement, paging, focus/save refresh,
  // or a plan reply must not replace text typed since the last Apply. Chips reflect only s.
  if (!previous || switched) {
    setDraft(s); authorField.wrap.hidden = pathField.wrap.hidden = fromField.wrap.hidden = throughField.wrap.hidden = true;
  }
  const desired = again ?? currentQuery();
  // Follow the applied query, but keep a toggle the user just pressed (nothing searched yet) across refreshes.
  if (!previous || switched || !!s.code !== !!previous.code || s.search !== previous.search) setCode(!!desired.code);
  if (authorField.wrap.hidden) inputs.author.value = desired.filters.author;
  if (pathField.wrap.hidden) inputs.path.value = desired.filters.path;
  if (fromField.wrap.hidden) {
    setDraft(desired, 'since'); setDraft(desired, 'until');
    const { since, until } = desired.filters, sameDays = since === s.filters.since && until === s.filters.until;
    dateSelect.value = desired.datePreset ?? (sameDays ? s.datePreset : undefined) ?? (since || until ? 'custom' : 'all');
    if (dateSelect.value === 'custom') fromField.wrap.hidden = throughField.wrap.hidden = false;
  } else dateSelect.value = 'custom';
  authorPick.textContent = zh ? `用户: ${s.filters.author || '全部'} ▾` : `Author: ${s.filters.author || 'All authors'} ▾`; authorPick.title = authorPick.textContent;
  pathPick.textContent = zh ? `路径: ${s.filters.path || '全部'} ▾` : `Path: ${s.filters.path || 'All paths'} ▾`; pathPick.title = pathPick.textContent;
  renderScopes(s, previous); renderApplied(s, previous);
  // Show WHICH repository this log is for; click to switch (like IDEA's repository filter).
  repository.textContent = s.repos?.length ? (zh ? `仓库: ${s.repos.length} 个 ▾` : `Repositories: ${s.repos.length} ▾`)
    : s.repo ? `${T('Repository', '仓库')}: ${s.repo.split(/[\\/]/).filter(Boolean).pop()} ▾` : T('Repository…', '仓库…');
  repository.title = s.repos?.length ? `${s.repos.join('\n')}\n${T('Click to choose repositories', '点击选择仓库（可多选）')}` : s.repo ? `${s.repo}\n${T('Click to show another repository, or several together', '点击切换仓库，或同时选多个')}` : 'Select repository'; authorPick.disabled = dateSelect.disabled = pathPick.disabled = scope.disabled = submit.disabled = clear.disabled = !s.repo;
  for (const input of Object.values(inputs)) input.disabled = !s.repo;
  recovery.replaceChildren(); if (s.recovery.label) recovery.append(el('span', s.recovery.label));
  if (s.recovery.id) { const id = s.recovery.id; for (const mode of ['continue', 'abort'] as const) recovery.append(makeButton(mode === 'abort' ? 'Abort…' : 'Continue…', () => port.send({ type: 'recover', rev: s.rev, id, mode }))); }
  // IDEA "Show History for Selection": say what this fixed list is; there is no paging in this mode.
  const pin = s.pinned ? `${T('History of selection', '选中行历史')} ${s.pinned.path}:${s.pinned.from}–${s.pinned.to} · ` : '';
  rows(s); more.hidden = !s.more; totals.textContent = pin +`${zh ? `${s.rows.length} 个提交` : `${s.rows.length} commit${s.rows.length === 1 ? '' : 's'}`}${s.capped ? ` · ${MAX_COMMITS} limit; narrow your filter` : ''}${filteredHistory(s.search, s.filters) ? ' · graph connects matching direct parents only' : ''}`;
  if (!s.rows.length) { selected = ''; parent = 0; if (!plan) aside.replaceChildren(el('p', s.repo ? 'No matching commits.' : 'Select a Git repository to browse its history.')); }
  else if (changed) { const keep = s.rows.find(r => r.oid === selected); choose(keep?.oid ?? s.rows[0].oid, keep && parent < keep.parents.length ? parent : 0); }
  if (editing && !plan) (body.querySelector<HTMLButtonElement>('.log-current .log-subject') ?? repository).focus();
  if (again) sendQuery(again);
}
function receive(m: PanelReply): void {
  if (m.type === 'state') {
    if (state && (m.rev < state.rev || (m.rev === state.rev && m.repo !== state.repo))) return;
    if (state && m.repo === state.repo && m.rev > state.rev && m.queryId === queryId && sent?.datePreset && !fromField.wrap.hidden) {
      // Custom was opened before the host resolved the preset. Move untouched bounds (including a
      // queued message-only submission) to that range; never replace a newly edited calendar range.
      const prior = state.filters, unchanged = (since: string, until: string) => since === prior.since && until === prior.until;
      if (unchanged(inputs.since.value, inputs.until.value) && inputs.since.validity.valid && inputs.until.validity.valid) { setDraft(m, 'since'); setDraft(m, 'until'); }
      if (next && !next.datePreset && unchanged(next.filters.since, next.filters.until)) next = { ...next, filters: { ...next.filters, since: m.filters.since, until: m.filters.until } };
    }
    render(m); return;
  }
  // A commit's details never change, so a reply for the selected commit is shown even if a refresh moved the
  // revision meanwhile (it used to be dropped, leaving "Loading…" until the next click).
  if (m.type === 'detail') { if (state && m.detail.oid === selected && m.detail.parent === parent) { detail = m.detail; if (!plan) showDetail(detail); } return; }
  if (!state || state.rev !== m.rev) return;
  if (m.type === 'choices' || m.type === 'choiceError') {
    if (!opened || m.repo !== state.repo || m.repo !== opened.repo || m.rev !== opened.rev || m.requestId !== opened.requestId) return;
    if (m.type === 'choiceError') drawChoices(opened, undefined, m.text);
    else if (m.picker === opened.picker && (m.picker === 'author' || (opened.picker === 'path' && m.directory === opened.directory))) drawChoices(opened, m);
    return;
  }
  if (m.type === 'notice') {
    // Notices (including failed detail reads) are not query acknowledgements. Only release a
    // rejected request here if its ref is demonstrably unavailable in the displayed snapshot.
    const ref = sent?.ref;
    if (m.error && ref?.startsWith('refs/') && !state.refs.some(r => r.name === ref)) {
      const retry = next; sent = next = undefined; if (retry && retry.ref !== ref) sendQuery(retry);
    }
    announce(m.text, m.error);
  }
  if (m.type === 'plan' && plan?.token !== m.token) { plan = { repo: state.repo, token: m.token, branch: m.branch, rows: m.commits.map(c => ({ ...c, verb: 'pick', edited: c.message })) }; showPlan(); }
}
port.listen(m => { if (panelReply(m)) receive(m); else announce('Unsupported response from Git Log.', true); });
port.send({ type: 'ready' });
