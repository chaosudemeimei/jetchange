import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Repo } from '../git';
import type { Host } from '../host';
import { Changelists, defaultList } from './changelists';
import { boundedStatus, canRevert, ChangesTree, type ChangesNode, GroupNode, isUntracked, sameChange, statusAppearance, WorktreeNode } from './changesTree';
import { registerComposer, type ComposerScope } from './composer';
import { validAuthor } from './composerProtocol';
import type { FileDiff } from '../diff/viewer';
import { say, uiLocale } from '../i18n';
/** Loaded on first use, like the other webview panels. */
const showFileDiff = async (host: Host, d: FileDiff) => (await import('../diff/viewer')).showFileDiff(host, d);
import { ChangesDecorations } from './decorations';
import { applyFileAction, prepareFileAction } from './fileActions';
import { CheckedPaths, DirectoryNode, FileNode, fullLabel, LayoutPreference, type LayoutScope } from './layout';
import { type Change, type CommitOptions, commitFiles, parts, printable, selectedPaths, validatePath } from './repository';
import { type Shelf, dropShelf, restoreShelf, shelfFileTexts, shelveFiles, shelfPaths, shelves } from './shelves';
import { headText } from './workingDiff';
import { scanChanges } from './beforeCommit';
import { prepareFiles, verifyCommit } from './beforeCommitSteps';
import { readFile } from 'node:fs/promises';
import { changedLineIds, partialLines } from '../diff/lineDiff';
import { applyRollback, describeRollback, planRollback } from './rollback';

const changesId = 'jetchange.changes', shelvesId = 'jetchange.shelves';
const stale = () => new Error('The view changed. Select the file, worktree or shelf again.');
const docName = (file: string) => (file.split('/').pop() || 'file').replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120);
const preview = (paths: string[]) => paths.slice(0, 10).map(printable).join('\n') + (paths.length > 10 ? `\n…and ${paths.length - 10} more` : '');
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
// Preserve native separators in visible and confirmed worktree paths (including Windows drive and UNC roots).
const visiblePath = (p: string) => p.split(path.sep).map(printable).join(path.sep);
const rootPath = (repo: Repo) => visiblePath(repo.root);

function treeItem(node: Exclude<ChangesNode, WorktreeNode>, checks: CheckedPaths, decorations: ChangesDecorations): vscode.TreeItem {
  const state = vscode.TreeItemCollapsibleState;
  if (node instanceof GroupNode) {
    const item = new vscode.TreeItem(node.label, !node.children.length ? state.None : node.unversioned ? state.Collapsed : state.Expanded);
    item.id = node.id; item.description = String(node.count); item.contextValue = 'jetchangeChangeGroup';
    item.iconPath = new vscode.ThemeIcon(node.unversioned ? 'files' : 'source-control');
    item.accessibilityInformation = { label: `${node.label}, ${node.count} changes in ${rootPath(node.view.repo)}` }; return item;
  }
  if (node instanceof DirectoryNode) {
    const item = new vscode.TreeItem(node.label, node.children.length ? state.Collapsed : state.None);
    item.id = node.id; item.contextValue = 'jetchangeChangeDirectory'; item.iconPath = vscode.ThemeIcon.Folder;
    item.tooltip = printable(node.path); item.accessibilityInformation = { label: `Directory ${item.tooltip}` }; return item;
  }
  const item = new vscode.TreeItem(node.label, state.None), row = node.change, label = fullLabel(row), look = statusAppearance(row.xy);
  item.id = node.id; item.description = `[${look.badge}] ${look.text}`;
  item.contextValue = isUntracked(row) ? 'jetchangeFileUntracked' : canRevert(row) ? 'jetchangeFileRevertible' : 'jetchangeFileTracked';
  decorations.file(item, look);
  item.checkboxState = checks.has(node.view.repo.root, row.path) ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked;
  item.tooltip = `${label}\n${look.text}\n${rootPath(node.view.repo)}\nOpen Working Diff (HEAD ↔ disk). Check to include the full working version.`;
  item.accessibilityInformation = { label: `${label}, ${look.text}, worktree ${rootPath(node.view.repo)}` };
  item.command = { command: 'jetchange.openWorkingDiff', title: 'Open Working Diff', arguments: [node] }; return item;
}
class ShelfItem extends vscode.TreeItem {
  constructor(readonly repo: Repo, readonly shelf: Shelf, readonly version: number) {
    super(printable(shelf.label)); this.id = JSON.stringify([repo.root, shelf.ref]); this.contextValue = 'jetchangeShelf';
    this.iconPath = new vscode.ThemeIcon('archive'); this.description = `${shelf.count} paths · ${new Date(shelf.created).toLocaleString()}`;
    this.tooltip = `${printable(shelf.label)}\n${this.description}\n${shelf.ref}`;
    this.accessibilityInformation = { label: `${printable(shelf.label)}, ${this.description}` };
    this.collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;
  }
}
/** One file of a shelf (IDEA: expand a shelf to see and preview its files). */
class ShelfFileItem extends ShelfItem {
  constructor(repo: Repo, shelf: Shelf, version: number, readonly file: string) {
    super(repo, shelf, version);
    const dir = path.posix.dirname(file);
    this.label = path.posix.basename(file); this.description = dir === '.' ? '' : dir;
    this.id = JSON.stringify([repo.root, shelf.ref, file]); this.contextValue = 'jetchangeShelfFile';
    this.iconPath = vscode.ThemeIcon.File; this.resourceUri = vscode.Uri.file(repo.workPath(file)); this.tooltip = `${file}\n${printable(shelf.label)}`;
    this.accessibilityInformation = { label: file }; this.collapsibleState = vscode.TreeItemCollapsibleState.None;
    this.command = { command: 'jetchange.showShelfDiff', title: 'Show Diff', arguments: [this] };
  }
}
/** Only resolve dirty editor paths. Discovered roots are canonical; supported Git targets cannot traverse symlinks. */
function editorPath(p: string, budget = 64): string {
  if (!budget) throw new Error('Cannot safely resolve a dirty editor path. Save or close that editor first.');
  try { return realpathSync.native(p); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT' || path.dirname(p) === p) throw e;
    // A deleted file may still have a dirty model under a junction or a dangling symlink.
    const dir = path.dirname(p);
    if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) return editorPath(path.resolve(dir, readlinkSync(p)), budget - 1);
    return path.join(editorPath(dir, budget - 1), path.basename(p));
  }
}
/** Unsaved text editors for these files (the ones Save and Commit can save; other dirty tabs still block). */
function dirtyEditors(repo: Repo, files: string[]): vscode.TextDocument[] {
  const norm = (p: string) => process.platform === 'win32' || process.platform === 'darwin' ? p.normalize('NFC').toLowerCase() : p;
  const targets = new Set(files.map(p => norm(repo.workPath(p))));
  return vscode.workspace.textDocuments.filter(d => d.isDirty && !d.isClosed && d.uri.scheme === 'file' && targets.has(norm(path.resolve(d.uri.fsPath))));
}
function guardSaved(repo: Repo, files: string[]): void {
  const norm = (p: string) => process.platform === 'win32' || process.platform === 'darwin' ? p.normalize('NFC').toLowerCase() : p;
  const targets = new Set(files.map(p => norm(repo.workPath(p)))), seen = new Set<string>();
  function check(uri?: vscode.Uri) {
    if (!uri || !['file', 'vscode-remote', 'vscode-notebook-cell'].includes(uri.scheme)) return;
    const p = path.resolve(uri.fsPath); if (seen.has(p)) return; seen.add(p);
    if (targets.has(norm(p)) || targets.has(norm(editorPath(p)))) throw new Error('Save the selected dirty editor buffers before changing these files.');
  }
  for (const d of [...vscode.workspace.textDocuments, ...vscode.workspace.notebookDocuments]) if (d.isDirty) check(d.uri);
  for (const group of vscode.window.tabGroups.all) for (const tab of group.tabs) {
    if (!tab.isDirty || !tab.input || typeof tab.input !== 'object') continue;
    for (const key of ['uri', 'modified', 'result']) {
      const uri: unknown = (tab.input as Record<string, unknown>)[key]; if (uri instanceof vscode.Uri) check(uri);
    }
  }
}
async function confirm(repo: Repo, action: string, detail: string): Promise<boolean> {
  return await say.warn(`${action}?`, { modal: true, detail: `Worktree: ${rootPath(repo)}\n\n${detail}` }, action) === action;
}
const sameStrings = (a: readonly string[], b: readonly string[]) => {
  if (a.length !== b.length) return false;
  const right = [...b].sort(); return [...a].sort().every((s, i) => s === right[i]);
};
const sameRows = (a: readonly Change[], b: readonly Change[]) => {
  const key = (c: Change) => JSON.stringify([c.path, c.from, c.xy]); return sameStrings(a.map(key), b.map(key));
};

export function registerCommit(host: Host): void {
  const subs = host.context.subscriptions, lists = new Changelists(host.context.globalState);
  const checks = new CheckedPaths(), preference = new LayoutPreference(host.context.workspaceState);
  const tree = new ChangesTree(host, lists, checks, preference), updates = new vscode.EventEmitter<ChangesNode | undefined>();
  const decorations = new ChangesDecorations(vscode);
  subs.push(decorations, vscode.window.registerFileDecorationProvider(decorations));
  let shelfVersion = 0, previous = host.repo, inventory = host.repos;
  function describe() {
    const repo = host.repo;
    changesView.description = repo && `Active: ${printable(path.basename(repo.root) || repo.root)} · ${printable(lists.state(repo.root).active)} · ${preference.mode === 'flat' ? 'Flat List' : 'Directory Tree'}`;
  }
  async function rootItem(node: WorktreeNode) {
    const branch = printable(await tree.branch(node)), active = node.repo === host.repo;
    const item = new vscode.TreeItem(`${printable(node.name)} · ${branch}`, active ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
    item.id = node.id; item.contextValue = active ? 'jetchangeActiveWorktree' : 'jetchangeWorktree';
    item.description = `${active ? 'Active · ' : ''}#${node.slot + 1} · ${rootPath(node.repo)}`;
    decorations.worktree(item, node.accent);
    item.tooltip = `${item.label}\n${item.description}\nChangelist: ${printable(lists.state(node.repo.root).active)}`;
    item.accessibilityInformation = { label: `Worktree ${node.slot + 1}, ${item.label}, ${rootPath(node.repo)}${active ? ', active for commit' : ''}` }; return item;
  }
  const changesView: vscode.TreeView<ChangesNode> = vscode.window.createTreeView<ChangesNode>(changesId, {
    canSelectMany: true, manageCheckboxStateManually: true, treeDataProvider: {
      onDidChangeTreeData: updates.event,
      getTreeItem: node => node instanceof WorktreeNode ? rootItem(node) : treeItem(node, checks, decorations),
      async getChildren(node) {
        if (!node) { describe(); return tree.roots(); }
        if (node instanceof WorktreeNode) {
          // A collapsed inactive checkout isn't watched. Re-read its branch alongside its first fresh inventory.
          const relabel = node.repo !== host.repo && !node.frame;
          if (relabel) node.branch = undefined;
          const [snapshot] = await Promise.all([tree.snapshot(node), relabel ? tree.branch(node) : undefined]);
          if (relabel && snapshot && tree.current(snapshot.view)) updates.fire(node);
          return snapshot?.groups ?? [];
        }
        return (node instanceof GroupNode || node instanceof DirectoryNode) && tree.current(node.view) ? node.children : [];
      }
    }
  });
  const shelfView = vscode.window.createTreeView<ShelfItem>(shelvesId, {
    treeDataProvider: { onDidChangeTreeData: host.onDidChange, getTreeItem: item => item, async getChildren(item) {
      const repo = host.repo; if (!repo || item instanceof ShelfFileItem) return [];
      if (item) return (await shelfPaths(item.repo, item.shelf).catch(() => [] as string[])).map(p => new ShelfFileItem(item.repo, item.shelf, item.version, p));
      const version = ++shelfVersion, found = await shelves(repo);
      return version === shelfVersion && host.repo === repo ? found.map(s => new ShelfItem(repo, s, version)) : [];
    } }
  });
  function active(repo: Repo) {
    if (host.repo !== repo || !host.repos.includes(repo)) throw new Error(`Select ${rootPath(repo)} as the active worktree first.`);
  }
  function setCheck(view: LayoutScope, row: Change, checked: boolean, fromTree: boolean): boolean {
    const peers = tree.published(view)?.files.get(row.path);
    if (!peers?.some(n => sameChange(n.change, row)) || checks.has(view.repo.root, row.path) === checked) return false;
    checks.set(view.repo.root, row.path, checked);
    if (!fromTree || peers.length > 1) for (const node of peers) updates.fire(node);
    return true;
  }
  function clear(repo: Repo, rows: Change[]) { for (const c of rows) checks.set(repo.root, c.path, false); }
  /** IDEA "Show Diff": HEAD on the left (read-only), the real working file on the right, editable and saved to disk. */
  /** IDEA partial commit: per file, the changes (HEAD → working file) checked in the compare window. */
  const partials = new Map<string, { selected: readonly number[]; total: number; head: string; work: string }>();
  const partialKey = (repo: Repo, file: string) => `${repo.root}\0${file}`;
  /** IDEA Amend and message history (Ctrl+M): HEAD's message and recent messages, read once per HEAD. */
  const messages = new Map<string, { head: string; text: string; recent: string[]; authors: string[] }>();
  const historyKey = 'jetchange.commit.messages';
  async function messageInfo(repo: Repo): Promise<{ text: string; recent: string[]; authors: string[] }> {
    const head = (await repo.result(['rev-parse', '--verify', '--quiet', 'HEAD'], { accept: [1] }).catch(() => undefined))?.stdout.toString().trim() ?? '';
    const cached = messages.get(repo.root); if (cached && cached.head === head) return cached;
    const raw = head ? await repo.run(['log', '-20', '--format=%B%x00', head], { maxBytes: 1 << 20 }).catch(() => '') : '';
    const logged = raw.split('\0').map(s => s.replace(/^\n+|\s+$/g, '')).filter(Boolean);
    const saved = host.context.workspaceState?.get<string[]>(historyKey, []) ?? [];
    const recent = [...new Set([...saved, ...logged])].filter(m => m.length <= 32768).slice(0, 30);
    // IDEA's Author field suggests people who committed here recently.
    const people = head ? await repo.run(['log', '-300', '--format=%an <%ae>', head], { maxBytes: 1 << 20 }).catch(() => '') : '';
    const authors = [...new Set(people.split(/\r?\n/).map(s => s.trim()).filter(validAuthor))].slice(0, 30);
    const info = { head, text: logged[0] ?? '', recent, authors }; messages.set(repo.root, info); return info;
  }
  const remember = async (text: string) => { const s = host.context.workspaceState; if (!s) return; await s.update(historyKey, [text, ...(s.get<string[]>(historyKey, []) ?? []).filter(m => m !== text)].slice(0, 30)); messages.clear(); };
  const partialCapable = (row: Change) => !row.from && row.xy !== '??' && !/[AD]/.test(row.xy);
  async function showDiff(repo: Repo, row: Change) {
    for (const p of parts(row)) validatePath(p);
    const previous = row.from ?? row.path, file = repo.workPath(row.path), head = await headText(repo, previous);
    // IDEA's compare window: blue/green/grey, changed words, » to revert a change to HEAD, Save. Text files only.
    if (lstatSync(file, { throwIfNoEntry: false })?.isFile() && vscode.workspace.getConfiguration('jetchange.diff').get<string>('viewer', 'idea') === 'idea') {
      const zh = uiLocale() === 'zh-cn';
      if (await showFileDiff(host, { repo, file: row.path, otherText: head, fileSide: 'right', panelTitle: `${docName(row.path)} (HEAD ↔ ${zh ? '工作区' : 'Working Tree'})`,
        otherTitle: `HEAD · ${previous}`, fileTitle: `${zh ? '你的版本' : 'Your version'} · ${row.path}`,
        selection: partialCapable(row) ? { initial: partials.get(partialKey(repo, row.path))?.selected, onChange: (selected, other, work) => {
          const k = partialKey(repo, row.path);
          if (selected) partials.set(k, { selected, total: changedLineIds(other, work).length, head: other, work }); else partials.delete(k);
          composer.refresh();
        } } : undefined }).catch(() => false)) return;
    }
    const before = host.textUri(`HEAD-${docName(previous)}`, head);
    const after = lstatSync(file, { throwIfNoEntry: false })?.isFile() ? vscode.Uri.file(file) : host.textUri(`deleted-${docName(row.path)}`, '');
    await vscode.commands.executeCommand('vscode.diff', before, after, `${fullLabel(row)} (HEAD ↔ Working Tree)`, { preview: true });
  }
  /** Open a file, or reveal it (a deleted file: its folder) in the Explorer view or the OS file manager. '' = worktree root. */
  async function locate(repo: Repo, rel: string, how: 'open' | 'reveal' | 'revealOS') {
    if (rel) validatePath(rel);
    let place = rel ? repo.workPath(rel) : repo.root;
    while (place !== repo.root && !lstatSync(place, { throwIfNoEntry: false })) place = path.dirname(place);
    const uri = vscode.Uri.file(place);
    if (how === 'open') {
      if (place !== repo.workPath(rel) || !lstatSync(place)?.isFile()) throw new Error(`${printable(rel)} does not exist on disk (deleted). Use Show Diff to see its last committed version.`);
      await vscode.window.showTextDocument(uri, { preview: false });
    } else await vscode.commands.executeCommand(how === 'reveal' ? 'revealInExplorer' : 'revealFileInOS', uri);
  }
  /** IDEA "Rollback": restore the selected files to HEAD after confirmation, keeping a copy of the current versions. */
  async function rollback(repo: Repo, rows: Change[]) {
    active(repo); const files = rows.flatMap(parts); guardSaved(repo, files);
    const plan = await planRollback(repo, rows);
    if (!await confirm(repo, 'Rollback', describeRollback(plan))) return;
    let saved: string | undefined;
    try { saved = await host.runWrite(repo, () => applyRollback(plan, () => { active(repo); guardSaved(repo, files); })); } finally { host.refresh(); }
    clear(repo, rows); composer.refresh();
    void say.info(`Rolled back ${rows.length} change(s) in ${rootPath(repo)}.${saved ? ` Previous versions: ${visiblePath(saved)}` : ''}`);
  }
  const sessions = new WeakMap<ComposerScope, LayoutScope>(), submitting = new Set<Repo>();
  const selected = (repo: Repo, rows: readonly Change[]) => rows.filter(row => checks.has(repo.root, row.path));
  /** `any`: a part of the all-repositories form, which need not be the active worktree. */
  function session(scope: ComposerScope, any = false) {
    if (!any) active(scope.repo); else if (!host.repos.includes(scope.repo)) throw stale();
    const view = sessions.get(scope), snapshot = view && tree.published(view);
    if (!snapshot || snapshot.view.repo !== scope.repo || snapshot.view.list !== scope.list || snapshot.rows !== scope.rows) throw stale();
    return snapshot;
  }
  /** Which repository part of the all-repositories form a row belongs to. */
  function partOf(scope: ComposerScope, row: Change): ComposerScope {
    if (!scope.parts || !scope.owners) return scope;
    const part = scope.parts[scope.owners[scope.rows.indexOf(row)]]; if (!part) throw stale();
    return part;
  }
  async function readOne(repo: Repo, root: WorktreeNode, wanted: () => boolean): Promise<ComposerScope | undefined> {
      const [snapshot, branch] = await Promise.all([tree.snapshot(root, wanted), tree.branch(root)]);
      if (!snapshot || !wanted() || !tree.current(snapshot.view)) return;
      const notes = new Map<string, string>(); let zh: boolean | undefined;
      for (const r of snapshot.rows) { const p = partials.get(partialKey(repo, r.path)); if (p) notes.set(r.path, (zh ??= uiLocale() === 'zh-cn') ? `部分提交 ${p.selected.length}/${p.total} 行` : `partial ${p.selected.length}/${p.total} lines`); }
      const info = await messageInfo(repo).catch(() => ({ text: '', recent: [] as string[], authors: [] as string[] }));
      const scope = { repo, list: snapshot.view.list, branch, slot: root.slot, rows: snapshot.rows, checked: [...new Set(selected(repo, snapshot.rows).map(c => c.path))], notes, headMessage: info.text, recent: info.recent, authors: info.authors };
      sessions.set(scope, snapshot.view); return scope;
  }
  let wantAll = false; // Inactive worktrees are normally cached; the all-repositories form needs them fresh.
  async function commitOne(scope: ComposerScope, rows: Change[], message: string, push: boolean, amend = false, options: CommitOptions = {}, part = false): Promise<boolean> {
      const { repo, list } = scope;
      if (submitting.has(repo)) throw new Error('A commit is already in progress for this worktree.');
      const expected = rows.map(c => ({ ...c }));
      if (!expected.length && !amend) throw new Error('Check files in the active changelist first.');
      if (!message.trim() || message.includes('\0')) throw new Error('Enter a non-empty commit message without NUL.');
      const files = expected.flatMap(parts);
      function guard() {
        const now = selected(repo, session(scope, part).rows);
        if (!sameRows(now, expected) || !sameStrings([...new Set(now.map(c => c.path))], scope.checked)) throw stale();
        guardSaved(repo, files);
      }
      submitting.add(repo);
      try {
        // IDEA: unsaved changes in the checked files are saved first (after asking), instead of refusing the commit.
        const unsaved = dirtyEditors(repo, files);
        if (unsaved.length) {
          const zh = uiLocale() === 'zh-cn', names = unsaved.map(d => path.relative(repo.root, d.uri.fsPath)).slice(0, 8).join('\n');
          const save = zh ? '保存并提交' : 'Save and Commit';
          if (await say.warn(zh ? `${unsaved.length} 个勾选的文件有未保存的修改` : `${unsaved.length} checked file(s) have unsaved changes`,
            { modal: true, detail: (zh ? '先保存这些文件，再把保存后的内容提交：\n' : 'Save them, then commit what was saved:\n') + names }, save) !== save) return false;
          if (!(await Promise.all(unsaved.map(d => d.save()))).every(Boolean)) throw new Error('Save the selected dirty editor buffers before changing these files.');
        }
        guard();
        // Optional (off by default): reformat and organize imports of the checked files. Files with chosen lines (partial commit) are left alone.
        if (expected.length) { await prepareFiles(host, repo, expected.filter(c => !partials.has(partialKey(repo, c.path)))); guard(); }
        // IDEA "Before Commit": leftover conflict markers, debug output and TODO/FIXME in the lines this commit adds.
        if (expected.length && vscode.workspace.getConfiguration('jetchange.commit', vscode.Uri.file(repo.root)).get<boolean>('beforeCommitChecks', true)) {
          const findings = await scanChanges(repo, expected).catch(() => []);
          if (findings.length) {
            const zh = uiLocale() === 'zh-cn', count = (k: string) => findings.filter(x => x.kind === k).length;
            const kinds = ([['conflict', zh ? '冲突标记' : 'conflict markers'], ['debug', zh ? '调试输出' : 'debug output'], ['todo', 'TODO/FIXME']] as const).filter(([k]) => count(k)).map(([k, name]) => `${name} ${count(k)}`).join(zh ? '、' : ', ');
            const sample = findings.slice(0, 12).map(x => `${x.file}:${x.line}  ${x.text}`).join('\n') + (findings.length > 12 ? (zh ? `\n…还有 ${findings.length - 12} 处` : `\n…and ${findings.length - 12} more`) : '');
            const go = zh ? '仍然提交' : 'Commit Anyway';
            if (await say.warn(zh ? `提交前检查：新增的代码里有 ${kinds}` : `Before commit: the added lines contain ${kinds}`,
              { modal: true, detail: sample + (zh ? '\n\n可以在设置 jetchange.commit.beforeCommitChecks 里关掉这项检查。' : '\n\nTurn this check off with the setting jetchange.commit.beforeCommitChecks.') }, go) !== go) return false;
            guard();
          }
        }
        // Optional (off by default): stop on editor errors or warnings, and run the user's before-commit command.
        if (expected.length && !await verifyCommit(host, repo, expected)) return false;
        guard();
        // The explicit Commit button is confirmation for ordinary edits. Do not silently replace a
        // different staged version when both sides of the index/worktree boundary have changes.
        const partial = expected.filter(c => c.xy !== '??' && c.xy[0] !== ' ' && c.xy[1] !== ' ');
        if (partial.length && !await confirm(repo, 'Commit Checked Files', `Changelist: ${printable(list)}\n${partial.length} selected path(s) have both staged and unstaged changes. Commit their full on-disk versions instead of the staged versions? Unchecked files stay as they are.\n\n${preview(partial.flatMap(parts))}`)) return false;
        if (amend) {
          // IDEA warns before rewriting a commit that is already on the remote.
          const pushed = (await repo.result(['branch', '-r', '--contains', 'HEAD'], { accept: [1, 129] }).catch(() => undefined))?.stdout.toString().trim();
          const zh = uiLocale() === 'zh-cn';
          const files = expected.length;
          const detail = (zh ? `替换上一次提交：新的说明${files ? `，并加入勾选的 ${files} 个文件` : ''}。` : `Replace the last commit with the new message${files ? ` and the ${files} checked file(s)` : ''}.`) +
            (pushed ? (zh ? `\n\n这个提交已经推送到 ${pushed.split('\n')[0].trim()}，修改后需要强制推送，会影响其他人。` : `\n\nThis commit is already pushed to ${pushed.split('\n')[0].trim()}. After amending you must force push, which affects everyone else.`) : '');
          if (!await confirm(repo, zh ? '修改上一次提交（Amend）' : 'Amend Last Commit', detail)) return false;
        }
        let oid: string;
        try {
          oid = await host.runWrite(repo, async () => {
            guard(); const live = lists.files(repo.root, await boundedStatus(repo)).filter(row => !row.path.endsWith('/'));
            guard(); if (!sameRows(live, scope.rows) || !sameRows(selected(repo, live), expected)) throw stale();
            // Partial commits: the exact HEAD and file texts the checkboxes were chosen on must still be current.
            const chosen = new Map<string, string>();
            for (const c of expected) {
              const p = partials.get(partialKey(repo, c.path)); if (!p) continue;
              const [head, work] = await Promise.all([headText(repo, c.path), readFile(repo.workPath(c.path), 'utf8')]);
              if (head !== p.head || work !== p.work) throw new Error(`${printable(c.path)} changed after its changes were chosen. Open its diff again; no commit was made.`);
              if (!p.selected.length) throw new Error(`No change of ${printable(c.path)} is checked. Check a change in its diff or uncheck the file; no commit was made.`);
              chosen.set(c.path, partialLines(head, work, new Set(p.selected)));
            }
            const result = await commitFiles(repo, expected, message, chosen, amend, options); clear(repo, expected);
            for (const c of expected) partials.delete(partialKey(repo, c.path));
            return result;
          });
        } finally { host.refresh(); }
        void remember(message);
        const summary = amend ? `Amended the last commit in ${rootPath(repo)}: ${oid.slice(0, 12)}` : `Committed ${expected.length} checked change(s) in ${rootPath(repo)}: ${oid.slice(0, 12)}`;
        if (!push) void say.info(summary);
        else {
          // Never nest the push in runWrite or retry the commit. The push handler checks this exact worktree and HEAD.
          try {
            const pushed = await vscode.commands.executeCommand<boolean>('jetchange.push', repo.root, oid);
            if (pushed === true) void say.info(`${summary}. Push completed.`);
            else void say.warn(`${summary}. The local commit is kept; no successful push was confirmed.`);
          } catch (e) { void say.warn(`${summary}. The local commit is kept. Push did not complete: ${errorText(e)}`); }
        }
        return true; // success is the local commit, including when the separate push was cancelled
      } finally { submitting.delete(repo); }
  }
  const composer = registerComposer(host, {
    async read(all) {
      wantAll = !!all && host.repos.length > 1;
      const repo = host.repo, roots = tree.roots(), root = roots.find(n => n.repo === repo); if (!repo || !root) return;
      if (!wantAll) return readOne(repo, root, () => host.repo === repo);
      // IDEA shows every repository's changes in one commit form, grouped by repository.
      const found = await Promise.all(roots.map(r => readOne(r.repo, r, () => host.repos.includes(r.repo)).catch(() => undefined)));
      if (host.repo !== repo) return;
      const parts = found.filter((p): p is ComposerScope => !!p), main = parts.find(p => p.repo === repo); if (!main) return;
      const rows: Change[] = [], owners: number[] = [], checked: string[] = [], notes = new Map<string, string>();
      parts.forEach((p, i) => {
        for (const r of p.rows) { rows.push(r); owners.push(i); }
        for (const c of p.checked) checked.push(`${i}\0${c}`);
        for (const [k, v] of p.notes ?? []) notes.set(`${i}\0${k}`, v);
      });
      return { repo, list: uiLocale() === 'zh-cn' ? '全部仓库' : 'All repositories', branch: '', slot: main.slot, rows, owners, parts, checked, notes,
        headMessage: main.headMessage, recent: main.recent, authors: main.authors };
    },
    toggle(scope, row, checked) {
      const part = partOf(scope, row), snapshot = session(part, part !== scope);
      if (!snapshot.files.get(row.path)?.some(n => sameChange(row, n.change))) throw stale();
      if (setCheck(snapshot.view, row, checked, false)) composer.refresh();
    },
    async diff(scope, row) {
      const part = partOf(scope, row), snapshot = session(part, part !== scope);
      if (!snapshot.files.get(row.path)?.some(n => sameChange(row, n.change))) throw stale();
      await showDiff(part.repo, row);
    },
    async submit(scope, rows, message, push, amend = false, options = {}) {
      if (!scope.parts) return commitOne(scope, rows, message, push, amend, options);
      const zh = uiLocale() === 'zh-cn';
      if (amend) throw new Error(zh ? '“修改上一次提交”只能对单个仓库使用，请先选中那个仓库。' : 'Amend works on one repository. Select that repository first.');
      // One commit per repository, one after another, each with its own checks and Git transaction.
      const groups = scope.parts.map(p => ({ part: p, rows: rows.filter(r => partOf(scope, r) === p) })).filter(g => g.rows.length);
      if (!groups.length) throw new Error(zh ? '请先勾选要提交的文件。' : 'Check files first.');
      const done: string[] = [];
      for (const g of groups) {
        try { if (!await commitOne(g.part, g.rows, message, push, false, options, true)) break; done.push(rootPath(g.part.repo)); }
        catch (e) {
          if (!done.length) throw e;
          throw new Error(`${zh ? `已提交：${done.join('、')}。没有提交 ${rootPath(g.part.repo)}：` : `Committed: ${done.join(', ')}. Not committed: ${rootPath(g.part.repo)}: `}${errorText(e)}`);
        }
      }
      return done.length === groups.length;
    }
  });
  subs.push(updates, changesView, shelfView, changesView.onDidChangeCheckboxState(({ items }) => {
    let changed = false;
    for (const [node, state] of items) if (node instanceof FileNode && setCheck(node.view, node.change, state === vscode.TreeItemCheckboxState.Checked, true)) changed = true;
    if (changed) composer.refresh();
  }), changesView.onDidCollapseElement(({ element }) => {
    if (element instanceof WorktreeNode && element.repo !== host.repo) tree.collapse(element);
  }), host.onDidChange(() => {
    shelfVersion++; const roots = tree.roots(), rescan = inventory !== host.repos;
    // Runtime save/focus/Git events concern the active checkout. Keep inactive expanded trees cached.
    for (const root of roots) if (rescan || wantAll || root.repo === host.repo || root.repo === previous) {
      tree.invalidate(root, true); if (!rescan) updates.fire(root);
    }
    if (rescan) updates.fire(undefined);
    previous = host.repo; inventory = host.repos; describe(); composer.refresh();
  }));

  if (host.onDidChangeFiles) subs.push(host.onDidChangeFiles(repo => {
    const root = tree.roots().find(n => n.repo === repo);
    if (root) { tree.invalidate(root, false); updates.fire(root); }
  }));
  type Item = FileNode | ShelfItem;
  type Write = (job: () => Promise<unknown>) => Promise<void>;
  function assertCurrent(item: Item | DirectoryNode) {
    if (item instanceof ShelfItem ? item.version !== shelfVersion || host.repo !== item.repo : !tree.current(item.view)) throw stale();
  }
  function register(id: string, fn: (arg?: unknown, multi?: unknown) => Promise<void>) {
    subs.push(vscode.commands.registerCommand(`jetchange.${id}`, async (...args: [unknown?, unknown?]) => {
      try { await fn(...args); } catch (e) { const s = errorText(e); host.log(s); void say.error(s); }
    }));
  }
  register('commit', () => composer.open()); register('openCommitDialog', () => composer.open(true));
  register('activateCommitRepository', async (...args) => {
    if (!args.length) { await host.selectRepo(); return; }
    const node = args[0]; if (!(node instanceof WorktreeNode) || !tree.open(node)) throw stale();
    await host.selectRepo(node.repo);
  });
  register('toggleChangesLayout', async () => {
    await preference.toggle(); for (const root of tree.roots()) tree.invalidate(root, false);
    describe(); updates.fire(undefined); composer.refresh();
  });
  function singleFile(args: [unknown?, unknown?], action: string, singleOnly = false) {
    // An unresolved old context handle is not a palette invocation. Never substitute a highlighted file for it.
    const file = args.length ? args[0] : changesView.selection.length === 1 ? changesView.selection[0] : undefined;
    if (!(file instanceof FileNode)) throw new Error(`Select a changed file to ${action}.`);
    if (singleOnly && Array.isArray(args[1]) && args[1].length && (args[1].length !== 1 || args[1][0] !== file)) throw new Error('Select exactly one file for this action.');
    assertCurrent(file); return file;
  }
  /** A file from a Changes row or from the commit form's native context menu (`data-vscode-context`). */
  function target(args: [unknown?, unknown?], action: string): { repo: Repo; row: Change; node?: FileNode } {
    const arg = args[0];
    if (arg && typeof arg === 'object' && 'bwFrame' in arg && 'bwFile' in arg) {
      const { bwFrame, bwFile } = arg as { bwFrame: unknown; bwFile: unknown };
      const found = typeof bwFrame === 'number' && typeof bwFile === 'number' ? composer.resolve(bwFrame, bwFile) : undefined;
      if (!found) throw stale(); return found;
    }
    const node = singleFile(args, action); return { repo: node.view.repo, row: node.change, node };
  }
  register('openWorkingDiff', async (...args) => { const t = target(args, 'show its diff'); await showDiff(t.repo, t.row); });
  register('openChangedFile', async (...args) => { const t = target(args, 'open it'); await locate(t.repo, t.row.path, 'open'); });
  for (const [id, how] of [['revealInExplorerView', 'reveal'], ['revealInOS', 'revealOS']] as const) register(id, async (...args) => {
    const arg = args[0];
    if (arg instanceof DirectoryNode) { assertCurrent(arg); return locate(arg.view.repo, arg.path, how); }
    if (arg instanceof WorktreeNode) { if (!tree.open(arg)) throw stale(); return locate(arg.repo, '', how); }
    const t = target(args, 'locate it'); await locate(t.repo, t.row.path, how);
  });
  register('rollback', async (...args) => {
    const arg = args[0];
    // IDEA Ctrl+Alt+Z in the editor: roll back the file being edited.
    if (arg && typeof arg === 'object' && (arg as { editor?: unknown }).editor === true) {
      const uri = vscode.window.activeTextEditor?.document.uri, repo = host.repo, root = tree.roots().find(n => n.repo === repo);
      if (!uri || uri.scheme !== 'file' || !repo || !root) throw new Error('Open a changed file of the active worktree in the editor first.');
      const rel = path.relative(repo.root, uri.fsPath);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Open a changed file of the active worktree in the editor first.');
      const want = rel.split(path.sep).join('/'), same = (p: string) => process.platform === 'win32' ? p.toLowerCase() === want.toLowerCase() : p === want;
      const row = (await tree.snapshot(root, () => host.repo === repo))?.rows.find(r => same(r.path));
      if (!row) throw new Error('This file has no local changes to roll back.');
      return rollback(repo, [row]);
    }
    if (arg && typeof arg === 'object' && 'bwFrame' in arg) { const t = target(args, 'roll it back'); return rollback(t.repo, [t.row]); }
    // Changes view: every selected file row of one worktree (a multi-selection is passed as the second argument).
    const picked = (Array.isArray(args[1]) && args[1].length ? args[1] : arg ? [arg] : changesView.selection).filter((n): n is FileNode => n instanceof FileNode);
    if (!picked.length) throw new Error('Select the changed files to roll back.');
    for (const n of picked) { assertCurrent(n); if (n.view !== picked[0].view) throw new Error('Select files from one worktree at a time.'); }
    await rollback(picked[0].view.repo, picked.map(n => n.change));
  });
  for (const [id, kind, action] of [['revertLocalChanges', 'revert', 'Revert Local Changes'], ['addToGitignore', 'ignore', 'Add to .gitignore']] as const) {
    register(id, async (...args) => {
      const file = singleFile(args, action, true), repo = file.view.repo;
      const guard = () => { assertCurrent(file); active(repo); guardSaved(repo, kind === 'ignore' ? [file.change.path, '.gitignore'] : [file.change.path]); };
      guard(); const plan = await prepareFileAction(repo, file.change, kind); guard();
      const name = printable(file.change.path), detail = kind === 'revert'
        ? `Path: ${name}\n\n${file.change.xy[1] === 'D' ? 'Recreate this missing file' : 'Replace the unstaged working version of this file'} using its current staged (index) version, not HEAD. Staged content and other working paths are kept.${plan.original ? '\n\nKeep the displaced file for recovery in this worktree’s Git directory (jetchange-revert-*/original). It is not staged or pushed. Its location will be shown; it stays there until you remove it.' : ''}`
        : `Path: ${name}\n\nAppend the literal rule ${plan.pattern!} to the worktree’s root .gitignore. This does not delete or stage either file.`;
      if (!await confirm(repo, action, detail)) return;
      let recovery: string | undefined;
      try { recovery = await host.runWrite(repo, () => applyFileAction(plan, guard)); } finally { host.refresh(); }
      void say.info(kind === 'revert' ? `Restored ${name} from the index.${recovery ? ` Previous working file: ${visiblePath(recovery)}` : ''}` : `Added ${name} to the root .gitignore.`);
    });
  }
  function command(id: string, fn: (repo: Repo, write: Write, item?: Item, multi?: unknown) => Promise<void>) {
    register(id, async (arg, multi) => {
      if (arg instanceof DirectoryNode || arg instanceof GroupNode || arg instanceof WorktreeNode) throw new Error('Select a file, not a directory, group or worktree.');
      const item = arg instanceof FileNode || arg instanceof ShelfItem ? arg : undefined;
      if (!item && Array.isArray(multi)) throw stale();
      if (item) assertCurrent(item);
      const repo = (item instanceof FileNode ? item.view.repo : item?.repo) ?? host.repo ?? await host.selectRepo(); if (!repo) return;
      active(repo); const list = lists.state(repo.root).active;
      const write: Write = async job => {
        try { await host.runWrite(repo, () => {
          active(repo); if (lists.state(repo.root).active !== list) throw stale();
          if (item) assertCurrent(item); return job();
        }); } finally { host.refresh(); }
      };
      await fn(repo, write, item, multi);
    });
  }
  async function checkedRows(repo: Repo) {
    const list = lists.state(repo.root).active, all = await boundedStatus(repo);
    active(repo); if (lists.state(repo.root).active !== list) throw stale();
    return selected(repo, lists.files(repo.root, all));
  }
  async function focusChecks() {
    await vscode.commands.executeCommand(`${changesId}.focus`);
    void say.info('Check files in the active changelist first. Highlighting a row does not check it.');
  }
  command('createChangelist', async (repo, write) => {
    const name = await vscode.window.showInputBox({ title: 'Create and switch to changelist', prompt: 'Unassigned files stay in Default. Move files to this list explicitly.' });
    if (name !== undefined) await write(() => lists.create(repo.root, name));
  });
  command('switchChangelist', async (repo, write) => {
    const s = lists.state(repo.root), pick = await vscode.window.showQuickPick(s.names.map(n => ({ label: printable(n), description: n === s.active ? 'Active' : undefined, name: n })), { title: 'Switch changelist' });
    if (pick) await write(() => lists.switchTo(repo.root, pick.name));
  });
  const otherLists = (repo: Repo) => lists.state(repo.root).names.filter(n => n !== defaultList);
  command('renameChangelist', async (repo, write) => {
    const names = otherLists(repo); if (!names.length) { void say.info('Only the Default changelist exists. Create another one first.'); return; }
    const pick = await vscode.window.showQuickPick(names.map(n => ({ label: printable(n), name: n })), { title: 'Rename changelist' }); if (!pick) return;
    const next = await vscode.window.showInputBox({ title: `Rename changelist "${pick.name}"`, value: pick.name, prompt: 'The files assigned to it keep their assignment.' });
    if (next !== undefined && next.trim() !== pick.name) await write(() => lists.rename(repo.root, pick.name, next));
  });
  command('deleteChangelist', async (repo, write) => {
    const names = otherLists(repo); if (!names.length) { void say.info('Only the Default changelist exists.'); return; }
    const pick = await vscode.window.showQuickPick(names.map(n => ({ label: printable(n), name: n })), { title: 'Delete changelist' }); if (!pick) return;
    const zh = uiLocale() === 'zh-cn', del = zh ? '删除' : 'Delete';
    if (await say.warn(zh ? `删除更改列表“${pick.name}”？` : `Delete changelist "${pick.name}"?`, { modal: true, detail: zh ? '它里面的文件会回到 Default 列表，文件本身不会改动。' : 'Its files move back to the Default changelist. No file is changed.' }, del) === del) await write(() => lists.remove(repo.root, pick.name));
  });
  command('moveToChangelist', async (repo, write, item, multi) => {
    let rows: Change[];
    if (item instanceof FileNode) {
      const selectedNodes = Array.isArray(multi) ? multi : changesView.selection;
      const context = selectedNodes.includes(item) ? selectedNodes : [item];
      for (const v of context) {
        if (!(v instanceof FileNode || v instanceof DirectoryNode) || v.view !== item.view) throw stale();
        assertCurrent(v);
      }
      rows = context.filter((v): v is FileNode => v instanceof FileNode).map(v => v.change);
    } else rows = await checkedRows(repo);
    if (!rows.length) return focusChecks();
    const s = lists.state(repo.root), dest = s.names.filter(n => n !== s.active);
    if (!dest.length) { void say.info('Create another changelist first.'); return; }
    const pick = await vscode.window.showQuickPick(dest.map(n => ({ label: printable(n), name: n })), { title: `Move ${rows.length} change(s) to changelist` });
    if (pick) await write(async () => {
      await selectedPaths(repo, rows, {});
      if (repo !== host.repo || lists.state(repo.root).active !== s.active) throw stale();
      if (item) assertCurrent(item);
      await lists.move(repo.root, rows, pick.name);
    });
  });
  async function shelve(repo: Repo, write: Write, all: boolean) {
    const rows = all ? await boundedStatus(repo) : await checkedRows(repo);
    if (!rows.length) { if (!all) return focusChecks(); void say.info('No changes to shelve.'); return; }
    const files = rows.flatMap(parts);
    const name = await vscode.window.showInputBox({ title: all ? 'Shelve all changelists' : 'Shelve checked files', prompt: 'Shelf name', validateInput: s => s.trim() && s.length <= 200 ? undefined : 'Enter 1 to 200 characters.' });
    if (!name || !await confirm(repo, all ? 'Shelve All Changes' : 'Shelve Checked Files', `Save the index and working versions to “${printable(name)}”, then return these paths to HEAD. Includes selected untracked files.\n\n${preview(files)}`)) return;
    await write(async () => { guardSaved(repo, files); await shelveFiles(repo, rows, name); clear(repo, rows); });
  }
  command('shelveSelected', (repo, write) => shelve(repo, write, false));
  command('shelveAll', (repo, write) => shelve(repo, write, true));
  async function chooseShelf(repo: Repo, item?: Item): Promise<Shelf | undefined> {
    if (item instanceof ShelfItem) return item.shelf;
    const options = (await shelves(repo)).map(s => ({ label: printable(s.label), description: new Date(s.created).toLocaleString(), shelf: s }));
    if (!options.length) { void say.info('No JetChange shelves in this repository.'); return; }
    return (await vscode.window.showQuickPick(options, { title: 'Choose a JetChange shelf' }))?.shelf;
  }
  register('showShelfDiff', async (arg?: unknown) => {
    if (!(arg instanceof ShelfFileItem)) return;
    const { before, after } = await shelfFileTexts(arg.repo, arg.shelf, arg.file);
    const zh = uiLocale() === 'zh-cn', name = path.posix.basename(arg.file);
    if (!(await import('../diff/viewer')).showTextDiff(host, { title: `${name} (${zh ? '搁置' : 'Shelf'}: ${printable(arg.shelf.label)})`,
      leftTitle: zh ? `搁置时的 HEAD · ${arg.file}` : `HEAD when shelved · ${arg.file}`, leftText: before,
      rightTitle: zh ? `搁置的版本 · ${printable(arg.shelf.label)}` : `Shelved version · ${printable(arg.shelf.label)}`, rightText: after }))
      void say.warn(zh ? `${name} 不是文本文件，无法预览。` : `${name} is not a text file and cannot be previewed.`);
  });
  command('restoreShelf', async (repo, write, item) => {
    const shelf = await chooseShelf(repo, item); if (!shelf) return;
    const all = await shelfPaths(repo, shelf);
    // IDEA's Unshelve lets you choose files: one file from its row, otherwise a checklist (all preselected).
    let files = all;
    if (item instanceof ShelfFileItem) files = [item.file];
    else if (all.length > 1) {
      const chosen = await vscode.window.showQuickPick(all.map(p => ({ label: path.posix.basename(p), description: path.posix.dirname(p) === '.' ? '' : path.posix.dirname(p), picked: true, file: p })),
        { title: `Restore from “${printable(shelf.label)}”`, placeHolder: 'Choose the files to restore (partial unshelve)', canPickMany: true, ignoreFocusOut: true });
      if (!chosen?.length) return; files = chosen.map(c => c.file);
    }
    const partial = files.length < all.length;
    if (await confirm(repo, 'Restore Shelf', `Restore staged and working versions of ${partial ? `${files.length} of ${all.length} files` : 'all files'} from “${printable(shelf.label)}”. Conflicting paths will not be overwritten. The shelf is kept.\n\n${preview(files)}`))
      await write(async () => { guardSaved(repo, files); await restoreShelf(repo, shelf, partial ? files : undefined); });
  });
  command('deleteShelf', async (repo, write, item) => {
    const shelf = await chooseShelf(repo, item); if (!shelf) return;
    if (await confirm(repo, 'Delete Shelf', `Permanently remove the saved copy “${printable(shelf.label)}” (${shelf.count} paths)? This does not change any working files or Git stashes.`)) await write(() => dropShelf(repo, shelf));
  });
}
