import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { isUntracked, sameChange, statusAppearance } from './changesTree';
import { fullLabel } from './layout';
import { printable, type Change, type CommitOptions } from './repository';
import { isRequest, type ComposerFile, type ComposerReply, type ComposerRequest, type ComposerState } from './composerProtocol';

const id = 'branchwork.composer';
export interface ComposerScope {
  repo: Repo; list: string; rows: readonly Change[]; checked: readonly string[];
  branch?: string; slot?: number; // Stable zero-based worktree slot shared with Changes.
  /** Extra text per path, e.g. a partial-commit selection "partial 2/3". */
  notes?: ReadonlyMap<string, string>;
  /** HEAD's full message ('' when there is no commit) and recent messages, for Amend and the message history. */
  headMessage?: string; recent?: readonly string[]; authors?: readonly string[];
  /** The commit message template (setting, git commit.template, or the built-in one). */
  template?: string;
  /** All repositories at once (IDEA): one sub-scope per repository; `owners[i]` is the part of `rows[i]`. */
  parts?: readonly ComposerScope[]; owners?: readonly number[];
}
/** The identity of a row in a scope: its path, or part + path when several repositories share one form. */
export const rowKey = (scope: ComposerScope, i: number) => scope.owners ? `${scope.owners[i]}\0${scope.rows[i].path}` : scope.rows[i].path;
export interface ComposerActions {
  /** `all`: every repository's changes in one scope (with `parts`). */
  read(all?: boolean): Promise<ComposerScope | undefined>;
  toggle(scope: ComposerScope, row: Change, checked: boolean): void;
  submit(scope: ComposerScope, rows: Change[], message: string, push: boolean, amend?: boolean, options?: CommitOptions): Promise<boolean>;
  /** Open the working-tree diff of one row from the reviewed scope (double-click in the form). */
  diff?(scope: ComposerScope, row: Change): Promise<void>;
}
import { localize, uiLocale } from '../i18n';
import { cleanMessage } from './template';
export { uiLocale };
const key = (s?: ComposerScope) => s ? JSON.stringify([s.repo.root, s.list]) : '';
const stale = () => new Error('The worktree, changelist or selection changed. Review the current files and try again.');
const errorText = (e: unknown) => localize(e instanceof Error ? e.message : String(e));
const visiblePath = (s: string) => s.split(path.sep).map(printable).join(path.sep);
function sameInventory(a?: ComposerScope, b?: ComposerScope) {
  if (!a || !b) return a === b;
  return a.repo === b.repo && a.list === b.list && a.branch === b.branch && (a.owners ?? []).join() === (b.owners ?? []).join() && (a.rows === b.rows ||
    (a.rows.length === b.rows.length && a.rows.every((r, i) => sameChange(r, b.rows[i])))) &&
    JSON.stringify([...(a.notes ?? [])]) === JSON.stringify([...(b.notes ?? [])]);
}
function inventory(scope?: ComposerScope) {
  const ids = new Map<string, number>(), files: ComposerFile[] = [];
  // Repository headings use the folder name, or the full path when two repositories share a folder name.
  const base = (r: Repo) => path.basename(r.root) || r.root;
  const names = scope?.parts?.map(p => visiblePath(scope.parts!.filter(q => base(q.repo) === base(p.repo)).length > 1 ? p.repo.root : base(p.repo)));
  scope?.rows.forEach((row, i) => {
    if (row.path.endsWith('/')) return; // An embedded repository isn't a checkable file.
    const k = rowKey(scope, i), handle = ids.get(k) ?? i, look = statusAppearance(row.xy);
    ids.set(k, handle); // Git can report a tracked and an untracked entry at the same path. Both share one check.
    const note = scope?.notes?.get(k);
    const group = scope.owners ? names?.[scope.owners[i]] : undefined;
    files.push({ id: handle, name: fullLabel(row), status: `[${look.badge}] ${look.text}${note ? ` · ${note}` : ''}`, color: look.color, untracked: isUntracked(row), ...(group !== undefined ? { group } : {}) });
  });
  return { ids, files, scope };
}
type Frame = ReturnType<typeof inventory> & { id: number };
interface Snapshot { revision: number; active?: Repo; repos: readonly Repo[]; scope?: ComposerScope; frame: Frame }
interface Surface {
  kind: ComposerState['surface']; target: vscode.WebviewView | vscode.WebviewPanel; ready: boolean; focus: boolean;
  last?: Snapshot; previousScope?: string; needsFiles: boolean; session: number; received: number; ack: number; editAck: number; notice: string;
}
type Operation = Extract<ComposerRequest, { op: number }>;
const documentScope = (s: Surface, k: string) => k ? `${s.session}:${k}` : '';

/** Both documents are projections of the Changes tree, never a second set of checked paths. */
export function registerComposer(host: Host, actions: ComposerActions) {
  let panel: vscode.WebviewPanel | undefined, sidebarFocus = false, disposed = false, busy = false, toggling = 0;
  let revision = 0, nextFrame = 0, nextDocument = 0, painting = false, queued = false, frame: Frame | undefined, allMode = false;
  let checkQueue = Promise.resolve();
  const surfaces = new Set<Surface>();
  const version: unknown = host.context.extension?.packageJSON?.version;
  const drafts = new Map<string, { draft: string; draftVersion: number; writer: number; base: number }>();
  let draftVersion = 0;
  const draft = (k: string) => drafts.get(k) ?? { draft: '', draftVersion: 0, writer: 0, base: 0 };
  const visible = (s: Surface) => !disposed && surfaces.has(s) && s.ready && s.target.visible;
  function post(s: Surface, reply: ComposerReply) {
    if (visible(s)) void Promise.resolve(s.target.webview.postMessage(reply)).catch(e => host.log(errorText(e)));
  }
  function save(k: string, text: string, writer = 0) {
    if (disposed) return;
    const old = draft(k);
    if (old.draft !== text) drafts.set(k, { draft: text, draftVersion: ++draftVersion, writer, base: old.writer === writer ? old.base : old.draftVersion });
    const d = draft(k);
    for (const s of surfaces) if (s.last && key(s.last.scope) === k) post(s, { type: 'draft', scope: documentScope(s, k), draft: d.draft, draftVersion: d.draftVersion, editAck: s.editAck });
  }
  function refresh() { revision++; schedule(); }
  function schedule() {
    if (queued || painting || ![...surfaces].some(visible)) return;
    queued = true; queueMicrotask(() => { queued = false; void paint(); });
  }
  async function paint() {
    if (![...surfaces].some(visible)) return;
    painting = true; const rev = revision, active = host.repo;
    try {
      let scope: ComposerScope | undefined, notice = '';
      try { scope = await actions.read(allMode); } catch (e) { notice = errorText(e); }
      if (disposed || rev !== revision) return;
      if (host.repo !== active) { refresh(); return; }
      const repos = [...host.repos], index = active ? repos.indexOf(active) : -1;
      if (scope && (index < 0 || scope.repo !== active)) { scope = undefined; notice = localize(stale().message); }
      if (!frame || !sameInventory(frame.scope, scope)) frame = { ...inventory(scope), id: ++nextFrame };
      const snapshot: Snapshot = { revision: rev, active, repos, scope, frame }, checked: number[] = [];
      for (const p of scope?.checked ?? []) { const file = frame.ids.get(p); if (file !== undefined) checked.push(file); }
      const k = key(scope), d = draft(k);
      const shared = { revision: rev, frame: frame.id, root: active ? visiblePath(active.root) : '',
        list: scope ? printable(scope.list) : '', branch: scope?.branch ? printable(scope.branch) : '', slot: scope?.slot,
        version: typeof version === 'string' ? version : '', repos: repos.map(r => visiblePath(r.root)), activeRepo: index < 0 ? null : index,
        checked, busy, all: !!scope?.parts, draft: d.draft, draftVersion: d.draftVersion, locale: uiLocale(), headMessage: scope?.headMessage, recent: scope?.recent, authors: scope?.authors, template: scope?.template };
      for (const s of surfaces) if (visible(s)) {
        const files = !s.needsFiles && s.last?.frame === frame ? undefined : frame.files;
        if (s.last && key(s.last.scope) !== k) { s.previousScope = key(s.last.scope); s.notice = ''; }
        s.last = snapshot; s.needsFiles = false;
        post(s, { type: 'state', ...shared, scope: documentScope(s, k), surface: s.kind, files, ack: s.ack, editAck: s.editAck, notice: notice || s.notice });
        if (s.focus && !busy) { s.focus = false; post(s, { type: 'focus' }); }
      }
    } catch (e) { host.log(errorText(e)); }
    finally { painting = false; if (rev !== revision) schedule(); }
  }
  function reviewed(s: Surface, snapshot: Snapshot, session: number, next?: ComposerScope): ComposerScope {
    if (!visible(s) || s.session !== session || !next || next.repo !== host.repo || !host.repos.includes(next.repo) ||
        s.last?.frame !== snapshot.frame || !sameInventory(snapshot.scope, next)) throw stale();
    return next;
  }
  async function operate(s: Surface, input: Operation) {
    if (input.op !== s.received + 1 || s.received !== s.ack) return; // At most one outstanding operation per document.
    s.received = input.op; const snapshot = s.last, session = s.session;
    let ownsBusy = false, ownsToggle = false;
    try {
      if (!visible(s) || !snapshot || busy || snapshot.active !== host.repo) throw stale();
      s.notice = '';
      if (input.type === 'toggle') {
        if (input.frame !== snapshot.frame.id) throw stale();
        const handles = input.files ?? [input.file];
        for (const h of handles) { const row = snapshot.scope?.rows[h]; if (!row || snapshot.frame.ids.get(rowKey(snapshot.scope!, h)) !== h) throw stale(); }
        // Order clicks from both documents; resolve the handle against the freshly reviewed rows.
        toggling++; ownsToggle = true;
        const apply = checkQueue.then(async () => {
          // One status read for the whole group, however many files it has.
          const next = reviewed(s, snapshot, session, await actions.read(allMode));
          for (const h of handles) actions.toggle(next, next.rows[h], input.checked);
        });
        checkQueue = apply.catch(() => {}); await apply; return;
      }
      // A submit/repo choice describes the *whole* last-reviewed state, not just a file handle.
      if (toggling || input.revision !== snapshot.revision || input.revision !== revision) throw stale();
      busy = ownsBusy = true; refresh();
      if (input.type === 'repo') {
        // One past the last worktree: IDEA's view of every repository's changes in one form.
        if (input.repo === snapshot.repos.length && snapshot.repos.length > 1) { allMode = true; return; }
        const repo = snapshot.repos[input.repo]; if (!repo || !host.repos.includes(repo)) throw stale();
        allMode = false; if (repo !== host.repo) await host.selectRepo(repo); return;
      }
      const lockedAt = revision, next = reviewed(s, snapshot, session, await actions.read(allMode));
      const selected = new Set(next.checked), before = snapshot.scope!.checked;
      if (revision !== lockedAt || selected.size !== before.length || !before.every(p => selected.has(p))) throw stale();
      const rows = next.rows.filter((_, i) => selected.has(rowKey(next, i)) && snapshot.frame.ids.has(rowKey(next, i)));
      if (!rows.length && !input.amend) throw new Error('Check at least one file in this changelist.');
      const k = key(next), d = draft(k);
      if (d.draft !== input.text) throw new Error('The commit message changed. Review it before committing.');
      // A message from the commit template: what git would record (no # lines, no untouched placeholders).
      let text = input.text;
      if (input.template && next.template) {
        const c = cleanMessage(input.text, next.template);
        if ('error' in c) throw new Error(c.error === 'empty' ? 'The commit message is only the template. Write the message first.' : `Replace ${c.token} in the first line of the template first.`);
        text = c.text;
      }
      // The parent owns dirty-buffer checks, the native confirmation, the Git transaction and any push review.
      if (await actions.submit(next, rows, text, input.push, input.amend === true, { author: input.author, signoff: input.signoff === true }) && draft(k).draftVersion === d.draftVersion) save(k, '');
    } catch (e) { const text = errorText(e); if (s.session === session) s.notice = text; host.log(text); }
    finally {
      if (ownsBusy) busy = false;
      if (ownsToggle) toggling--;
      if (s.session === session) s.ack = Math.max(s.ack, input.op);
      refresh();
    }
  }
  function attach(kind: Surface['kind'], target: Surface['target'], visibility: (fn: () => void) => vscode.Disposable) {
    const s: Surface = { kind, target, ready: false, focus: kind === 'dialog' || sidebarFocus, needsFiles: true, session: 0, received: 0, ack: 0, editAck: 0, notice: '' };
    if (kind === 'sidebar') sidebarFocus = false;
    surfaces.add(s); let wasVisible = target.visible;
    const listeners = [visibility(() => {
      if (target.visible === wasVisible) return; // A panel changing focus need not recreate checkboxes.
      wasVisible = target.visible; s.needsFiles = true; if (wasVisible) refresh();
    }), target.webview.onDidReceiveMessage((input: unknown) => {
      if (disposed || !surfaces.has(s) || !isRequest(input)) return;
      if (input.type === 'ready') {
        // Retire even an as-yet undelivered operation from the previous document before issuing new handles.
        if (s.ready) s.ack = ++s.received;
        s.session = ++nextDocument; s.ready = s.needsFiles = true; s.last = undefined; s.previousScope = undefined;
        s.editAck = 0; refresh(); return;
      }
      if (!s.ready) return;
      if (input.type === 'dialog') { if (visible(s) && kind === 'sidebar') return open(true); return; }
      if (input.type === 'diff') {
        // Resolve the handle against the snapshot this document rendered; never a path from the webview.
        const snapshot = s.last, row = snapshot?.scope?.rows[input.file];
        if (!visible(s) || !snapshot?.scope || !row || snapshot.frame.id !== input.frame || snapshot.frame.ids.get(rowKey(snapshot.scope, input.file)) !== input.file || snapshot.active !== host.repo) return;
        const scope = snapshot.scope;
        if (input.rollback) return void Promise.resolve(vscode.commands.executeCommand('branchwork.rollback', { bwFrame: input.frame, bwFile: input.file })).catch(e => { s.notice = errorText(e); host.log(s.notice); refresh(); });
        return void Promise.resolve(actions.diff?.(scope, row)).catch(e => { s.notice = errorText(e); host.log(s.notice); refresh(); });
      }
      if (input.type === 'draft') {
        // Accept typing ahead of our own echo, but never overwrite another form's intervening edit or a completed commit.
        const k = [key(s.last?.scope), s.previousScope].find(k => k && input.scope === documentScope(s, k));
        if (!k || input.edit <= s.editAck) return;
        const d = draft(k), base = input.draftVersion;
        s.editAck = input.edit;
        if (base > d.draftVersion || base < (d.writer === s.session ? d.base : d.draftVersion)) {
          s.notice = localize('The draft changed in another commit form. Its newer message was kept.'); refresh(); return;
        }
        save(k, input.text, s.session); return;
      }
      return operate(s, input); // Acknowledge a hidden document's rejected request too, in case VS Code retains it.
    })];
    target.onDidDispose(() => {
      surfaces.delete(s); s.session++; s.last = undefined; for (const l of listeners) l.dispose();
      if (target === panel) panel = undefined;
    });
    mountView(target.webview, host.context.extensionUri, 'commit', 'Commit');
  }
  async function open(separate?: boolean) {
    if (disposed) return;
    if (separate || vscode.workspace.getConfiguration('branchwork.commit').get<string>('presentation', 'sidebar') === 'dialog') {
      if (panel) { for (const s of surfaces) if (s.target === panel) s.focus = true; panel.reveal(); }
      else {
        const target = panel = vscode.window.createWebviewPanel('branchwork.commitDialog', 'Commit', vscode.ViewColumn.Active, {});
        attach('dialog', target, fn => target.onDidChangeViewState(fn));
      }
    } else {
      const s = [...surfaces].find(p => p.kind === 'sidebar'); if (s) s.focus = true; else sidebarFocus = true;
      await vscode.commands.executeCommand(`${id}.focus`);
    }
    refresh();
  }
  host.context.subscriptions.push(vscode.window.registerWebviewViewProvider(id, { resolveWebviewView(target) {
    attach('sidebar', target, fn => target.onDidChangeVisibility(fn));
  } }), { dispose() { disposed = true; panel?.dispose(); surfaces.clear(); drafts.clear(); frame = undefined; } });
  const config = vscode.workspace.onDidChangeConfiguration?.(e => { if (e.affectsConfiguration('branchwork.language')) refresh(); });
  if (config) host.context.subscriptions.push(config);
  /** Resolve a file handle from the form's native context menu against the inventory both documents render. */
  function resolve(frameId: number, fileId: number): { repo: Repo; row: Change } | undefined {
    const scope = frame?.scope, row = scope?.rows[fileId];
    if (!frame || frame.id !== frameId || !scope || !row || frame.ids.get(rowKey(scope, fileId)) !== fileId || scope.repo !== host.repo) return;
    const part = scope.owners ? scope.parts?.[scope.owners[fileId]] : undefined;
    return { repo: part?.repo ?? scope.repo, row };
  }
  return { open, refresh, resolve };
}
