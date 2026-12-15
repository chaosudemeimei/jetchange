import type { Details, FileChange } from '../log/protocol';
import { MAX_FILES } from '../log/protocol';
import { el } from './bridge';
import { dirIcon, dirKind, fileIcon, type DirKind } from './fileIcons';

const short = (oid: string) => oid.slice(0, 10);
const zh = () => /^zh/i.test(document.documentElement?.lang ?? '');
const T = (en: string, cn: string) => zh() ? cn : en;
function part<K extends keyof HTMLElementTagNameMap>(tag: K, kind: string, text?: string) {
  const node = el(tag, text); node.className = kind; return node;
}
function button(label: string, kind: string, run: () => void) {
  const node = part('button', kind, label); node.type = 'button'; node.addEventListener('click', run); return node;
}
/** Preserve message content and order. Only distinguish GitLab's single trailing MR reference;
 * repository text is never interpreted as Markdown, HTML, a URL or an editor command. */
export function messageParts(input: string) {
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  let first = 0, last = lines.length;
  while (first < last && !lines[first].trim()) first++;
  const subject = first < last ? lines[first++] : '(no subject)';
  while (last > first && !lines[last - 1].trim()) last--;
  const mr = last > first && /^See merge request ([^\s<>!]+!\d+)\s*$/.exec(lines[last - 1]);
  if (mr) last--;
  while (first < last && !lines[first].trim()) first++;
  while (last > first && !lines[last - 1].trim()) last--;
  return { subject, body: lines.slice(first, last).join('\n'), reference: mr ? mr[1] : '' };
}
const statuses: Record<string, [string, string, string]> = { M: ['Modified', '修改', 'modified'], A: ['Added', '新增', 'added'], D: ['Deleted', '删除', 'deleted'], R: ['Renamed', '重命名', 'renamed'], C: ['Copied', '复制', 'renamed'], T: ['Type changed', '类型改变', 'type'], U: ['Unmerged', '未合并', 'conflict'] };
export interface DetailActions { copy(): void; parent(index: number): void; diff(index: number): void }
export interface DetailContext {
  /** Repository folder name, the root of the file tree. */ readonly repo?: string; readonly sep?: string;
  /** IDEA's ref labels of this commit (HEAD, local branches, remote branches, tags), already drawn by the log. */ readonly refs?: HTMLElement;
}

interface Dir { name: string; path: string; module: boolean; dirs: Map<string, Dir>; files: { f: FileChange; i: number }[]; count: number }
const newDir = (name: string, path: string): Dir => ({ name, path, module: false, dirs: new Map(), files: [], count: 0 });
const buildFiles = /^(pom\.xml|build\.gradle(\.kts)?|package\.json|go\.mod|Cargo\.toml|pyproject\.toml)$/;
/**
 * IDEA's changes tree: modules first (a folder holding src/main or src/test, or a build file), then folders with
 * single-child chains joined ("src\main\java\…"), counts on every folder. A chain never swallows a module.
 */
export function fileTree(files: readonly FileChange[]): Dir {
  const root = newDir('', '');
  files.forEach((f, i) => {
    let d = root; d.count++;
    const parts = f.path.split('/'), name = parts.pop()!;
    parts.forEach((p, k) => {
      let next = d.dirs.get(p); if (!next) { next = newDir(p, parts.slice(0, k + 1).join('/')); d.dirs.set(p, next); }
      d = next; d.count++;
      if (parts[k + 1] === 'src' && /^(main|test)$/.test(parts[k + 2] ?? '')) d.module = true;
    });
    if (d !== root && buildFiles.test(name)) d.module = true;
    d.files.push({ f, i });
  });
  const squash = (d: Dir): Dir => {
    let node = d;
    while (node !== root && !node.module && node.files.length === 0 && node.dirs.size === 1) {
      const [only] = node.dirs.values(); if (only.module) break;
      node = { ...only, name: `${node.name}/${only.name}` };
    }
    node.dirs = new Map([...node.dirs.values()].map(c => squash(c)).map(c => [c.name, c]));
    return node;
  };
  return squash(root);
}export function commitDetail(d: Details, actions: DetailActions, ctx: DetailContext = {}): HTMLElement {
  const card = part('article', 'bw-detail'); card.setAttribute('aria-label', T('Commit details', '提交详情'));
  const sep = ctx.sep ?? '/';
  // ---- Changed files: IDEA's tree on top ----
  const changes = part('section', 'bw-detail-changes');
  const head = part('div', 'bw-detail-changes-head'), fileHeading = part('h3', 'bw-detail-section', T('Changed files', '更改的文件'));
  fileHeading.append(part('span', 'bw-detail-count', String(d.files.length) + (d.truncated ? '+' : ''))); head.append(fileHeading);
  if (d.parents.length > 1) {
    const wrap = part('label', 'bw-detail-compare'), pick = el('select'); pick.setAttribute('aria-label', T('Comparison parent', '比较的父提交'));
    for (const [index, oid] of d.parents.entries()) { const o = el('option', `${T('Parent', '父提交')} ${index + 1}: ${short(oid)}`); o.value = String(index); o.title = oid; pick.append(o); }
    pick.value = String(d.parent); pick.addEventListener('change', () => { const i = Number(pick.value); if (Number.isInteger(i) && i >= 0 && i < d.parents.length) actions.parent(i); });
    wrap.append(part('span', 'bw-detail-key', T('Compare to', '比较对象')), pick); head.append(wrap);
  }
  changes.append(head);
  if (!d.parents.length) changes.append(part('p', 'bw-detail-key', T('Compared to an empty tree', '与空树比较')));
  if (!d.files.length) changes.append(part('p', 'bw-detail-key', T('No files changed relative to this parent.', '相对这个父提交没有文件变化。')));
  const tree = part('ul', 'log-files bw-detail-tree'); tree.setAttribute('role', 'tree');
  const count = (n: number) => zh() ? `${n} 个文件` : `${n} file${n === 1 ? '' : 's'}`;
  const folderRow = (label: string, n: number, depth: number, kind: DirKind, children: HTMLElement, where = '') => {
    const li = el('li'), row = button('', 'bw-detail-folder', () => { const open = children.hidden; children.hidden = !open; row.setAttribute('aria-expanded', String(open)); });
    row.setAttribute('aria-expanded', 'true'); row.dataset.depth = String(Math.min(depth, 12));
    const twisty = part('span', 'bw-detail-twisty'); row.append(twisty, dirIcon(kind), part('span', 'bw-detail-folder-name', label), part('span', 'bw-detail-directory', count(n)));
    if (where) row.append(part('span', 'bw-detail-directory bw-detail-where', where)); // IDEA: a module shows where it lives
    li.append(row, children); return li;
  };
  const fileRow = (f: FileChange, i: number, depth: number) => {
    const [en, cn, style] = statuses[f.status[0]] ?? ['Changed', '更改', 'other'], status = zh() ? cn : en;
    const row = button('', 'bw-detail-file', () => actions.diff(i)), badge = part('span', 'bw-detail-badge', f.status);
    row.dataset.status = style; row.dataset.depth = String(Math.min(depth, 12)); badge.setAttribute('aria-hidden', 'true');
    const caption = f.previous === f.path ? f.path : `${f.previous} → ${f.path}`; row.title = `${status}: ${caption}`; row.setAttribute('aria-label', `${T('Open diff', '打开差异')}: ${row.title}`);
    const file = part('span', 'bw-detail-path'); file.append(part('span', 'bw-detail-name', f.path.slice(f.path.lastIndexOf('/') + 1)));
    if (f.previous !== f.path) file.append(part('span', 'bw-detail-from', `${T('from', '来自')} ${f.previous}`));
    row.append(part('span', 'bw-detail-twisty'), fileIcon(f.path.slice(f.path.lastIndexOf('/') + 1)), file, badge); const li = el('li'); li.append(row); return li;
  };
  const build = (dir: Dir, depth: number): HTMLElement[] => [
    ...[...dir.dirs.values()].sort((a, b) => a.name.localeCompare(b.name)).map(c => {
      const kids = part('ul', 'bw-detail-group'); kids.append(...build(c, depth + 1));
      const where = c.module ? [ctx.repo, ...c.path.split('/')].filter(Boolean).join(sep) : '';
      return folderRow(c.name.split('/').join(sep), c.count, depth, c.module ? 'module' : dirKind(c.path), kids, where);
    }),
    ...dir.files.sort((a, b) => a.f.path.localeCompare(b.f.path)).map(({ f, i }) => fileRow(f, i, depth))
  ];
  const root = fileTree(d.files);
  if (d.files.length) {
    if (ctx.repo) { const kids = part('ul', 'bw-detail-group'); kids.append(...build(root, 1)); tree.append(folderRow(ctx.repo, d.files.length, 0, 'repo', kids)); }
    else tree.append(...build(root, 0));
  }
  changes.append(tree); if (d.truncated) changes.append(part('p', 'bw-detail-key', T(`Showing the first ${MAX_FILES} changed files.`, `只显示前 ${MAX_FILES} 个文件。`)));
  card.append(changes);
  // ---- Commit message and facts: IDEA's bottom part ----
  const info = part('section', 'bw-detail-info');
  const { subject, body, reference } = messageParts(d.message);
  const kind = d.parents.length > 1 ? T('Merge commit', '合并提交') : d.parents.length ? T('Commit', '提交') : T('Root commit', '根提交');
  const header = part('header', 'bw-detail-header');
  header.append(part('span', 'bw-detail-kind', kind), part('h2', 'bw-detail-subject', subject)); info.append(header);
  if (body) {
    const text = part('div', 'bw-detail-body');
    const prefix = /^([a-z][a-z\d-]{0,24}(?:\([^\r\n)]{1,64}\))?!?:)(?=\s)/i.exec(body);
    if (prefix) text.append(part('strong', 'bw-detail-prefix', prefix[1]), el('span', body.slice(prefix[1].length)));
    else text.textContent = body;
    info.append(text);
  }
  if (reference) {
    const mr = part('p', 'bw-detail-mr'); mr.append(part('span', 'bw-detail-key', 'Merge request'), part('code', 'bw-detail-reference', reference)); info.append(mr);
  }
  // IDEA: "0748c18a by Alice Chen <alice@example.com>, 2026/12/14 10:11"
  const facts = part('p', 'bw-detail-facts');
  const copy = button(short(d.oid), 'bw-detail-revision', actions.copy);
  copy.title = `${T('Copy full revision', '复制完整修订号')}: ${d.oid}`; copy.setAttribute('aria-label', copy.title);
  const match = /^(.*) <([^<>\r\n]+)>$/.exec(d.author);
  const time = part('time', 'bw-detail-time'); time.dateTime = d.date; time.title = d.date;
  const local = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)(Z|[+-]\d\d:\d\d)$/.exec(d.date);
  time.textContent = local ? `${local[1]} ${local[2]}` : d.date;
  facts.append(copy, part('span', 'bw-detail-key', T(' by ', ' 作者 ')), part('strong', 'bw-detail-author', match?.[1] || d.author));
  if (match) facts.append(el('span', ' '), part('span', 'bw-detail-email', `<${match[2]}>`));
  facts.append(el('span', ', '), time);
  if (local) facts.append(el('span', ' '), part('small', 'bw-detail-zone', local[3] === 'Z' ? 'UTC' : 'UTC' + local[3]));
  info.append(facts);
  if (ctx.refs) info.append(ctx.refs);
  if (d.branches) {
    const where = part('p', 'bw-detail-branches');
    const n = d.branches.length, names = d.branches.join(', ');
    where.textContent = !n ? T('Not in any branch', '不在任何分支中') : zh() ? `在 ${n} 个分支中: ${names}` : `In ${n} branch${n === 1 ? '' : 'es'}: ${names}`;
    where.title = d.branches.join('\n'); info.append(where);
  }
  card.append(info); return card;
}
