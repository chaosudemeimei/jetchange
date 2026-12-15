import * as vscode from 'vscode';
import { realpathSync } from 'node:fs';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { applyConfirmed, resultBytes } from './apply';
import { isFromView, type ToView } from './protocol';
import { conflicts, openConflict, unsupportedStages } from './session';
import { openConflicts } from './conflicts';
import { inProgress } from '../branch/refs';
import { say } from '../i18n';

const commandId = 'branchwork.resolveConflicts';
const describe = (error: unknown) => error instanceof Error ? error.message : String(error);
function pathKey(file: string): string {
  let resolved = path.resolve(file);
  try { resolved = realpathSync.native(resolved); } catch { /* A file can briefly be absent during a safe handoff. */ }
  return process.platform === 'linux' ? resolved : resolved.toLowerCase();
}
function editorGuard(target: string) {
  const key = pathKey(target);
  const matches = (uri: vscode.Uri) => (uri.scheme === 'file' || uri.scheme === 'vscode-remote') && pathKey(uri.fsPath) === key;
  let edited = false;
  const changes = vscode.workspace.onDidChangeTextDocument(e => { if (e.contentChanges.length && matches(e.document.uri)) edited = true; });
  return {
    dispose: () => changes.dispose(),
    check: () => {
      if (edited) throw new Error('An editor modified this file after the merge preview opened. Your draft is retained. Reopen the conflict to use the new snapshot.');
      const doc = vscode.workspace.textDocuments.find(d => !d.isClosed && matches(d.uri));
      const tab = vscode.window.tabGroups.all.some(group => group.tabs.some(t => {
        const input = t.input;
        return !!input && typeof input === 'object' && ['uri', 'original', 'modified', 'base', 'input1', 'input2', 'result'].some(k => {
          const value: unknown = (input as Record<string, unknown>)[k]; return value instanceof vscode.Uri && matches(value);
        });
      }));
      if (doc || tab) throw new Error(`The working file is open${doc?.isDirty ? ' with unsaved edits' : ''}. Save or discard edits yourself, close its editors, then reopen the conflict.`);
    }
  };
}

export function registerMerge(host: Host): void {
  const panels = new Map<string, vscode.WebviewPanel>(), opening = new Set<string>();
  const status = vscode.window.createStatusBarItem('branchwork.merge', vscode.StatusBarAlignment.Left, 49);
  status.name = 'Branchwork Merge Conflicts'; status.command = commandId;
  let generation = 0, timer: ReturnType<typeof setTimeout> | undefined, previous: Repo | undefined;
  const refresh = () => {
    const id = ++generation, repo = host.repo;
    if (timer) clearTimeout(timer);
    if (!repo || previous !== repo) status.hide(); previous = repo;
    if (!repo) return;
    timer = setTimeout(() => { void conflicts(repo).then(paths => {
      if (id !== generation || host.repo !== repo) return;
      if (!paths.length) { status.hide(); return; }
      status.text = `$(git-merge) ${paths.length} conflict${paths.length === 1 ? '' : 's'}`;
      status.tooltip = 'Open the three-pane conflict editor'; status.show();
    }, () => { if (id === generation) status.hide(); }); }, 180);
  };
  /** IDEA: Resolve Conflicts opens the Conflicts dialog (all files, Accept Yours / Theirs / Merge…, Continue / Abort). */
  const show = async () => {
    const repo = host.repo ?? await host.selectRepo(); if (!repo) return;
    const [entries, op] = await Promise.all([conflicts(repo), inProgress(repo).catch(() => undefined)]);
    if (!entries.length && !op) { void say.info(uiLocale() === 'zh-cn' ? '这个仓库没有冲突，也没有进行中的合并或变基。' : 'No conflicts and no merge or rebase in progress in this repository.'); return; }
    await openConflicts(host, repo, file => openFile(repo, file));
  };
  /** The three-pane Merge Revisions window for one conflicted file. */
  const openFile = async (repo: Repo, file: string) => {
    const [selected] = await conflicts(repo, file);
    if (!selected) throw new Error(uiLocale() === 'zh-cn' ? `${file} 已经没有冲突了。` : `${file} is no longer conflicted.`);
    const reason = unsupportedStages(selected);
    if (reason) throw new Error(uiLocale() === 'zh-cn' ? `${file} 不能用文本合并窗口处理（${reason}），请用“接受你的 / 接受他们的”。` : `${reason}: use Accept Yours or Accept Theirs for ${file}.`);
    const key = repo.root + '\0' + file;
    const existing = panels.get(key); if (existing) { existing.reveal(); return; }
    if (opening.has(key)) return; opening.add(key);
    const guard = editorGuard(repo.workPath(file)); let transferred = false;
    try {
      const session = await openConflict(repo, file);
      // An open editor may still inspect/copy a disk-based preview. Never save or close that editor for the user.
      try { guard.check(); } catch (e) { session.model.note += ` Preview uses the saved file only. ${describe(e)}`; }
      const panel = vscode.window.createWebviewPanel('branchwork.merge', `Merge: ${file}`, vscode.ViewColumn.Active, { retainContextWhenHidden: true });
      panels.set(key, panel); let closed = false, busy = false;
      const check = () => { if (closed) throw new Error('The merge preview was closed.'); guard.check(); };
      const send = (m: ToView) => { if (!closed) void panel.webview.postMessage(m); };
      const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
        if (closed) return;
        if (!isFromView(raw)) { send({ type: 'notice', message: 'Invalid or oversized draft. Nothing was written.' }); return; }
        if (raw.type === 'ready') { send({ type: 'model', model: { ...session.model, locale: uiLocale() } }); return; }
        if (busy) return; busy = true;
        try {
          check(); resultBytes(session, raw.parts);
          const zh = uiLocale() === 'zh-cn', yes = zh ? '标记为已解决' : 'Mark Resolved';
          const answer = await say.warn(zh ? `把 ${file} 标记为已解决？` : `Mark ${file} as resolved?`, { modal: true,
            detail: zh ? '把显示的结果写入工作区文件，并只暂存这一个文件。不会继续合并、提交或结束 Git 操作。' : 'Write the displayed result to the working file and stage only this path. This does not continue, commit, or finish the Git operation.' }, yes);
          if (answer !== yes || closed) { send({ type: 'notice', message: 'Cancelled. The draft is unchanged.' }); return; }
          const applied = await host.runWrite(repo, () => applyConfirmed(session, raw.parts, check));
          if (applied.backup) host.log(`Merge recovery copy for ${file}: ${applied.backup}`);
          host.refresh(); panel.dispose(); void say.info(`Marked ${file} resolved. No commit or continue was run.`);
        } catch (e) { host.refresh(); send({ type: 'notice', message: describe(e) }); }
        finally { busy = false; }
      });
      panel.onDidDispose(() => { closed = true; panels.delete(key); listener.dispose(); guard.dispose(); });
      transferred = true; mountView(panel.webview, host.context.extensionUri, 'merge', 'Resolve Conflicts');
    } finally { opening.delete(key); if (!transferred) guard.dispose(); }
  };
  host.context.subscriptions.push(status, host.onDidChange(refresh), vscode.commands.registerCommand(commandId, () => show().catch(e => say.error(describe(e)))),
    { dispose: () => { ++generation; if (timer) clearTimeout(timer); for (const panel of panels.values()) panel.dispose(); } });
  refresh();
}
