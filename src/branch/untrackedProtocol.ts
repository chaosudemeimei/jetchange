/** Shared with the "Untracked Files Preventing Merge" webview. No Node or VS Code imports in this module. */
export type UntrackedLocale = 'en' | 'zh-cn';
export type UntrackedOperation = 'merge' | 'rebase' | 'checkout' | 'update';
export interface UntrackedGroup {
  /** Repository folder name, e.g. "acme-shop". */
  readonly repo: string;
  /** Current branch, e.g. "feature". Empty for a detached HEAD. */
  readonly branch: string;
  /** Repository-relative, slash-separated paths of the files in the way. */
  readonly files: readonly string[];
  /** Repository-relative folders that are build modules (pom.xml, build.gradle, package.json…), like IDEA's modules. */
  readonly modules: readonly string[];
}
export interface UntrackedModel {
  readonly revision: number;
  readonly locale: UntrackedLocale;
  readonly operation: UntrackedOperation;
  /** Path separator to display: "\\" on Windows, like IDEA. */
  readonly sep: '/' | '\\';
  readonly groups: readonly UntrackedGroup[];
  readonly notice: string;
  readonly busy: boolean;
}
/** A file is addressed by its group and index in the model of the same revision, never by a path from the view. */
export type FileRef = readonly [group: number, file: number];
export type FromView =
  | { type: 'ready' }
  | { type: 'delete'; revision: number; files: FileRef[] }
  | { type: 'diff'; revision: number; file: FileRef }
  | { type: 'moveAside'; revision: number }
  | { type: 'ok'; revision: number };
export type ToView = { type: 'model'; model: UntrackedModel };

const MAX_FILES = 5000, MAX_TEXT = 4096;
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, max = 1 << 30): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_TEXT && !v.includes('\0');
const ref = (v: unknown): v is FileRef => Array.isArray(v) && v.length === 2 && int(v[0], 1000) && int(v[1], MAX_FILES);
export function isFromView(v: unknown): v is FromView {
  if (!record(v)) return false;
  if (v.type === 'ready') return true;
  if (!int(v.revision)) return false;
  if (v.type === 'delete') return Array.isArray(v.files) && v.files.length > 0 && v.files.length <= MAX_FILES && v.files.every(ref);
  if (v.type === 'diff') return ref(v.file);
  return v.type === 'moveAside' || v.type === 'ok';
}
export function isToView(v: unknown): v is ToView {
  if (!record(v) || v.type !== 'model' || !record(v.model)) return false;
  const m = v.model;
  return int(m.revision) && (m.locale === 'en' || m.locale === 'zh-cn') && ['merge', 'rebase', 'checkout', 'update'].includes(m.operation as string) &&
    (m.sep === '/' || m.sep === '\\') && text(m.notice) && typeof m.busy === 'boolean' && Array.isArray(m.groups) && m.groups.length <= 1000 &&
    m.groups.every((g: unknown) => record(g) && text(g.repo) && text(g.branch) && Array.isArray(g.files) && g.files.length <= MAX_FILES && g.files.every(text) &&
      Array.isArray(g.modules) && g.modules.length <= MAX_FILES && g.modules.every(text));
}

export interface Grouping { readonly repo: boolean; readonly module: boolean; readonly dir: boolean }
export interface TreeNode {
  readonly key: string;
  readonly kind: 'repo' | 'module' | 'dir' | 'file';
  readonly label: string;
  /** Grey text after the label: a module's location, or a file's folder when folders are not grouped. */
  readonly hint: string;
  readonly branch?: string;
  readonly count: number;
  readonly children: TreeNode[];
  readonly file?: FileRef;
}
interface Draft { key: string; kind: TreeNode['kind']; label: string; hint: string; branch?: string; children: Draft[]; file?: FileRef }
const finish = (d: Draft): TreeNode => {
  const children = d.children.map(finish).sort((a, b) => Number(a.kind === 'file') - Number(b.kind === 'file') || a.label.localeCompare(b.label));
  return { ...d, children, count: d.file ? 1 : children.reduce((n, c) => n + c.count, 0) };
};
/** IDEA shows a chain of single folders as one row, e.g. "src\main\resources". */
function compress(d: Draft, sep: string): Draft {
  let node = d;
  while (node.kind === 'dir' && node.children.length === 1 && node.children[0].kind === 'dir') {
    const only = node.children[0]; node = { ...only, label: `${node.label}${sep}${only.label}` };
  }
  return { ...node, children: node.children.map(c => compress(c, sep)) };
}
/**
 * The tree the dialog shows: repository → module → folder → file, each level optional (IDEA's "Group By").
 * Module = the deepest listed module folder that contains the file; files at the repository root have none.
 */
export function buildTree(model: Pick<UntrackedModel, 'groups' | 'sep'>, by: Grouping): TreeNode[] {
  const sep = model.sep, top: Draft[] = [];
  const child = (list: Draft[], key: string, make: () => Draft) => { let d = list.find(x => x.key === key); if (!d) { d = make(); list.push(d); } return d; };
  model.groups.forEach((g, gi) => {
    if (!g.files.length) return;
    const repoKey = `r${gi}`;
    const repoNode = by.repo ? child(top, repoKey, () => ({ key: repoKey, kind: 'repo', label: g.repo, hint: '', branch: g.branch, children: [] })) : undefined;
    const modules = [...g.modules].filter(Boolean).sort((a, b) => b.length - a.length);
    g.files.forEach((file, fi) => {
      let list = repoNode ? repoNode.children : top, rest = file, prefix = repoKey;
      if (by.module) {
        const m = modules.find(dir => file.startsWith(dir + '/'));
        if (m) {
          const key = `${repoKey}:m:${m}`, name = m.split('/').pop() || m;
          list = child(list, key, () => ({ key, kind: 'module', label: name, hint: [g.repo, ...m.split('/')].join(sep), children: [] })).children;
          rest = file.slice(m.length + 1); prefix = key;
        }
      }
      const parts = rest.split('/'), base = parts.pop() || rest;
      if (by.dir) {
        let path = '';
        for (const part of parts) {
          path = path ? `${path}/${part}` : part;
          const key = `${prefix}:d:${path}`;
          list = child(list, key, () => ({ key, kind: 'dir', label: part, hint: '', children: [] })).children;
        }
      }
      // Without folder rows, show where the file is (IDEA prints the folder in grey after the name).
      const folder = rest.split('/').slice(0, -1).join(sep);
      const hint = by.dir ? '' : by.repo ? folder : [g.repo, folder].filter(Boolean).join(sep);
      list.push({ key: `${repoKey}:f:${fi}`, kind: 'file', label: base, hint, children: [], file: [gi, fi] });
    });
  });
  const nodes = top.map(d => finish(by.dir ? compress(d, sep) : d));
  // Repositories keep the workspace order; anything else is sorted like a child list (folders first, then by name).
  return by.repo ? nodes : nodes.sort((a, b) => Number(a.kind === 'file') - Number(b.kind === 'file') || a.label.localeCompare(b.label));
}
/** Every file under the given nodes, each once. */
export function filesUnder(nodes: readonly TreeNode[]): FileRef[] {
  const out = new Map<string, FileRef>();
  const walk = (n: TreeNode) => { if (n.file) out.set(n.file.join(':'), n.file); n.children.forEach(walk); };
  nodes.forEach(walk);
  return [...out.values()];
}
