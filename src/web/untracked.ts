import { bridge, el } from './bridge';
import { buildTree, filesUnder, isToView, type FileRef, type FromView, type Grouping, type ToView, type TreeNode, type UntrackedModel, type UntrackedOperation } from '../branch/untrackedProtocol';

const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-ut');

const strings = {
  en: {
    op: { merge: 'Merge', rebase: 'Rebase', checkout: 'Checkout', update: 'Update' } as Record<UntrackedOperation, string>,
    title: (op: string) => `Untracked Files Preventing ${op}`,
    desc: (op: string) => `These untracked files would be overwritten by ${op.toLowerCase()}`,
    files: (n: number) => `${n} file${n === 1 ? '' : 's'}`,
    delete: 'Delete (Delete)', groupBy: 'Group By', repo: 'Repository', module: 'Module', dir: 'Directory',
    expand: 'Expand All', collapse: 'Collapse All', ok: 'OK', go: (op: string) => `Continue ${op}`,
    move: 'Move Aside and Continue', moveTip: 'Move these files into .git/branchwork-untracked/<time>/ (nothing is deleted), then continue',
    tip: 'Double-click a file to compare it with the incoming version. Delete moves files to the Recycle Bin.',
    done: 'All files in the way are handled. Click Continue to run the operation again.'
  },
  'zh-cn': {
    op: { merge: '合并', rebase: '变基', checkout: '签出', update: '更新' } as Record<UntrackedOperation, string>,
    title: (op: string) => `阻止${op}的未跟踪文件`,
    desc: (op: string) => `这些未跟踪的文件将被${op}覆盖`,
    files: (n: number) => `${n} 个文件`,
    delete: '删除 (Delete)', groupBy: '分组依据', repo: '仓库', module: '模块', dir: '目录',
    expand: '全部展开', collapse: '全部折叠', ok: '确定', go: (op: string) => `继续${op}`,
    move: '移到备份并继续', moveTip: '把这些文件移到 .git/branchwork-untracked/<时间>/（不删除任何东西），然后继续',
    tip: '双击文件可对比你的文件和将要合并进来的版本。删除会把文件移到回收站。',
    done: '挡路的文件都已处理，点“继续”重新执行。'
  }
};

// ---- small inline icons (no fonts or remote assets under the webview CSP) ----
const NS = 'http://www.w3.org/2000/svg';
const shapes: Record<string, string> = {
  chevronRight: 'M6 4l4 4-4 4', chevronDown: 'M4 6l4 4 4-4',
  folder: 'M1.5 3.5h4.5l1.5 1.5h7v8h-13z', file: 'M3.5 1.5h6l3 3v10h-9z M9.5 1.5v3h3',
  repo: 'M3 2.5h10v11h-10z M3 11h10 M5.5 2.5v8.5', minus: 'M3.5 8h9',
  group: 'M2.5 2.5h4v4h-4z M9.5 2.5h4v4h-4z M2.5 9.5h4v4h-4z M9.5 9.5h4v4h-4z',
  expand: 'M4 6l4-3.5 4 3.5 M4 10l4 3.5 4-3.5 M3 8h10', collapse: 'M4 3l4 3.5 4-3.5 M4 13l4-3.5 4 3.5 M3 8h10',
  check: 'M3.5 8.5l3 3 6-7'
};
function icon(name: string, extra = ''): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `bw-ut-icon ${extra}`.trim());
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', shapes[name]); svg.append(p);
  return svg;
}
function tool(name: string, title: string, action: () => void): HTMLButtonElement {
  const b = el('button'); b.type = 'button'; b.className = 'bw-ut-tool'; b.title = title; b.setAttribute('aria-label', title);
  b.append(icon(name)); b.addEventListener('click', action); return b;
}

let model: UntrackedModel | undefined;
const grouping: { -readonly [K in keyof Grouping]: boolean } = { repo: true, module: true, dir: true };
const collapsed = new Set<string>(), selected = new Set<string>();
let anchor = '', focusKey = '', rows: { node: TreeNode; depth: number }[] = [];
const elements = new Map<string, HTMLElement>();
const t = () => strings[model?.locale ?? 'en'];

const description = el('p'); description.className = 'bw-ut-desc';
const bar = el('div'); bar.className = 'bw-ut-bar'; bar.setAttribute('role', 'toolbar');
const tree = el('div'); tree.className = 'bw-ut-tree'; tree.setAttribute('role', 'tree'); tree.tabIndex = 0;
const tip = el('p'); tip.className = 'bw-ut-tip';
const notice = el('p'); notice.className = 'bw-ut-notice'; notice.setAttribute('role', 'status');
const footer = el('div'); footer.className = 'bw-ut-footer';
const moveButton = el('button'); moveButton.type = 'button'; moveButton.className = 'bw-ut-secondary';
const okButton = el('button'); okButton.type = 'button'; okButton.className = 'bw-ut-primary';
footer.append(moveButton, okButton);
const menu = el('div'); menu.className = 'bw-ut-menu'; menu.setAttribute('role', 'menu'); menu.hidden = true;

const remaining = () => model?.groups.reduce((n, g) => n + g.files.length, 0) ?? 0;
const send = (m: FromView) => { if (model && !model.busy) api.send(m); };
function selectedFiles(): FileRef[] {
  const nodes = rows.map(r => r.node).filter(n => selected.has(n.key));
  return filesUnder(nodes);
}
function remove() { const files = selectedFiles(); if (files.length && model) send({ type: 'delete', revision: model.revision, files }); }
function diff(node: TreeNode) { if (node.file && model) send({ type: 'diff', revision: model.revision, file: node.file }); }

const delButton = tool('minus', '', remove);
const groupButton = tool('group', '', () => { menu.hidden = !menu.hidden; if (!menu.hidden) (menu.querySelector('[role=menuitemcheckbox]') as HTMLElement | null)?.focus(); });
groupButton.classList.add('bw-ut-dropdown'); groupButton.setAttribute('aria-haspopup', 'menu');
const expandButton = tool('expand', '', () => { collapsed.clear(); render(); });
const collapseButton = tool('collapse', '', () => { const walk = (n: TreeNode) => { if (n.children.length) { collapsed.add(n.key); n.children.forEach(walk); } }; buildTree(model!, grouping).forEach(walk); render(); });
const spacer = el('span'); spacer.className = 'bw-ut-spacer';
const sepEl = el('span'); sepEl.className = 'bw-ut-sep';
const groupWrap = el('span'); groupWrap.className = 'bw-ut-groupwrap'; groupWrap.append(groupButton, menu);
bar.append(delButton, sepEl, groupWrap, spacer, expandButton, collapseButton);
moveButton.addEventListener('click', () => { if (model) send({ type: 'moveAside', revision: model.revision }); });
okButton.addEventListener('click', () => { if (model) send({ type: 'ok', revision: model.revision }); });
document.addEventListener('click', e => { if (!groupWrap.contains(e.target as Node)) menu.hidden = true; });

function renderMenu() {
  menu.replaceChildren();
  for (const k of ['repo', 'module', 'dir'] as const) {
    const item = el('button'); item.type = 'button'; item.className = 'bw-ut-menuitem'; item.setAttribute('role', 'menuitemcheckbox');
    item.setAttribute('aria-checked', String(grouping[k]));
    const mark = icon('check', grouping[k] ? '' : 'bw-ut-off'); item.append(mark, el('span', t()[k]));
    item.addEventListener('click', () => { grouping[k] = !grouping[k]; renderMenu(); render(); });
    item.addEventListener('keydown', e => { if (e.key === 'Escape') { menu.hidden = true; groupButton.focus(); } });
    menu.append(item);
  }
}
function flatten(nodes: TreeNode[], depth = 0, out: { node: TreeNode; depth: number }[] = []) {
  for (const n of nodes) { out.push({ node: n, depth }); if (n.children.length && !collapsed.has(n.key)) flatten(n.children, depth + 1, out); }
  return out;
}
function select(key: string, how: 'only' | 'toggle' | 'range') {
  if (how === 'only') { selected.clear(); selected.add(key); anchor = key; }
  else if (how === 'toggle') { if (selected.has(key)) selected.delete(key); else selected.add(key); anchor = key; }
  else {
    const a = rows.findIndex(r => r.node.key === anchor), b = rows.findIndex(r => r.node.key === key);
    selected.clear(); if (a < 0) selected.add(key); else for (let i = Math.min(a, b); i <= Math.max(a, b); i++) selected.add(rows[i].node.key);
  }
  focusKey = key; paint();
}
/** Update selection and focus marks on the existing rows, so a double-click hits the same element twice. */
function paint() {
  for (const [key, row] of elements) {
    row.classList.toggle('bw-ut-selected', selected.has(key)); row.setAttribute('aria-selected', String(selected.has(key)));
    row.classList.toggle('bw-ut-focus', key === focusKey);
    if (key === focusKey) row.scrollIntoView?.({ block: 'nearest' });
  }
  if (model) delButton.disabled = model.busy || !selectedFiles().length;
}
function render() {
  if (!model) return;
  const s = t(), op = s.op[model.operation];
  document.title = s.title(op);
  description.textContent = s.desc(op);
  delButton.title = s.delete; delButton.setAttribute('aria-label', s.delete);
  groupButton.title = s.groupBy; groupButton.setAttribute('aria-label', s.groupBy);
  expandButton.title = s.expand; expandButton.setAttribute('aria-label', s.expand);
  collapseButton.title = s.collapse; collapseButton.setAttribute('aria-label', s.collapse);
  rows = flatten(buildTree(model, grouping));
  const keys = new Set(rows.map(r => r.node.key));
  for (const k of [...selected]) if (!keys.has(k)) selected.delete(k);
  if (!keys.has(focusKey)) focusKey = (rows.find(r => r.node.file) ?? rows[0])?.node.key ?? ''; // IDEA selects the first file
  if (!selected.size && focusKey) selected.add(focusKey);
  elements.clear();
  tree.replaceChildren(...rows.map(({ node, depth }) => {
    const row = el('div'); row.className = `bw-ut-row bw-ut-d${Math.min(depth, 12)}`; row.setAttribute('role', 'treeitem');
    row.setAttribute('aria-level', String(depth + 1)); row.dataset.kind = node.kind; row.setAttribute('aria-selected', String(selected.has(node.key)));
    if (node.children.length) row.setAttribute('aria-expanded', String(!collapsed.has(node.key)));
    if (selected.has(node.key)) row.classList.add('bw-ut-selected');
    if (node.key === focusKey) row.classList.add('bw-ut-focus');
    const twisty = el('span'); twisty.className = 'bw-ut-twisty';
    if (node.children.length) twisty.append(icon(collapsed.has(node.key) ? 'chevronRight' : 'chevronDown'));
    twisty.addEventListener('click', e => { e.stopPropagation(); toggle(node); });
    const kindIcon = node.kind === 'repo' ? icon('repo', 'bw-ut-repo') : node.kind === 'module' ? icon('folder', 'bw-ut-module') : node.kind === 'dir' ? icon('folder', 'bw-ut-folder') : icon('file', 'bw-ut-file');
    const label = el('span', node.label); label.className = 'bw-ut-label';
    row.append(twisty, kindIcon, label);
    if (node.kind !== 'file') { const c = el('span', s.files(node.count)); c.className = 'bw-ut-hint'; row.append(c); }
    if (node.hint) { const h = el('span', node.hint); h.className = 'bw-ut-hint'; row.append(h); }
    if (node.branch) { const b = el('span', node.branch); b.className = 'bw-ut-branch'; row.append(b); }
    row.title = node.kind === 'file' ? s.tip : '';
    row.addEventListener('click', e => select(node.key, e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'only'));
    row.addEventListener('dblclick', () => { if (node.file) diff(node); else toggle(node); });
    elements.set(node.key, row);
    return row;
  }));
  tree.setAttribute('aria-label', s.desc(op));
  tip.textContent = s.tip;
  const left = remaining();
  notice.textContent = left ? model.notice : [model.notice, s.done].filter(Boolean).join(' ');
  moveButton.textContent = s.move; moveButton.title = s.moveTip; moveButton.hidden = !left;
  okButton.textContent = left ? s.ok : s.go(op);
  for (const b of [delButton, moveButton, okButton]) b.disabled = model.busy;
  delButton.disabled = model.busy || !selectedFiles().length;
  if (!menu.children.length) renderMenu();
}
function toggle(node: TreeNode) { if (!node.children.length) return; if (collapsed.has(node.key)) collapsed.delete(node.key); else collapsed.add(node.key); render(); }
tree.addEventListener('keydown', e => {
  const i = rows.findIndex(r => r.node.key === focusKey), row = rows[i];
  const move = (j: number) => { const r = rows[Math.max(0, Math.min(rows.length - 1, j))]; if (r) select(r.node.key, e.shiftKey ? 'range' : 'only'); };
  if (e.key === 'ArrowDown') move(i + 1);
  else if (e.key === 'ArrowUp') move(i - 1);
  else if (e.key === 'Home') move(0);
  else if (e.key === 'End') move(rows.length - 1);
  else if (e.key === 'ArrowRight' && row) { if (row.node.children.length && collapsed.has(row.node.key)) toggle(row.node); else move(i + 1); }
  else if (e.key === 'ArrowLeft' && row) {
    if (row.node.children.length && !collapsed.has(row.node.key)) toggle(row.node);
    else { for (let j = i - 1; j >= 0; j--) if (rows[j].depth < row.depth) { move(j); break; } }
  }
  else if (e.key === 'Enter' && row) { if (row.node.file) diff(row.node); else toggle(row.node); }
  else if (e.key === 'Delete' || e.key === 'Backspace') remove();
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { for (const r of rows) selected.add(r.node.key); paint(); }
  else return;
  e.preventDefault();
});

api.listen(raw => {
  if (!isToView(raw)) return;
  model = raw.model;
  document.documentElement?.setAttribute?.('lang', model.locale === 'zh-cn' ? 'zh-CN' : 'en');
  if (!root.children.length) { root.append(description, bar, tree, tip, notice, footer); }
  render();
  if (document.activeElement === document.body) tree.focus();
});
api.send({ type: 'ready' });
