import * as vscode from 'vscode';
import * as path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { guardBuffers } from '../branch/buffers';
import type { Controls } from '../branch/operations';
import { pinRepository, short } from '../branch/refs';
import { printable } from '../commit/repository';
import type { Repo } from '../git';
import type { Host } from '../host';
import { anchor } from '../log/history';
import { identity } from '../workbench/roots';
import { createTag } from './actions';
import { applyStash, clearStashes, createStash, dropStash, inspectStash, listStashes, unstashAsBranch, type Stash } from './stashes';
import { listWorktrees, openableRoot, verifyWorktree } from './worktrees';
import { removeWorktree } from '../repo/git';
import { say, localize } from '../i18n';

interface Session { host: Host; repo: Repo; check(): void }
type Row<T> = vscode.QuickPickItem & { value: T };
const label = (value: string) => printable(value).replace(/\$\(/g, '\\$(');
function pick<T>(rows: Row<T>[], title: string, placeHolder: string) {
  return vscode.window.showQuickPick(rows, { title: localize(title), placeHolder: localize(placeHolder), ignoreFocusOut: true, matchOnDescription: true, matchOnDetail: true });
}
function trusted(): void { if (!vscode.workspace.isTrusted) throw new Error('Open this workspace in trusted mode first.'); }
async function scoped(host: Host, handler: (s: Session) => Promise<void>, title?: string): Promise<void> {
  trusted();
  let repo = host.repo;
  if (title && host.repos.length > 1 && repo) {
    const pin = pinRepository(host, host.repo ?? host.repos[0]);
    try {
      const items = await Promise.all(host.repos.map(async candidate => ({
        label: label(path.basename(candidate.root)), detail: label(candidate.root), value: candidate,
        description: await anchor(candidate).then(a => `${a.branch ? a.branch.replace(/^refs\/heads\//, '') : 'detached HEAD'}`, () => 'unknown')
      })));
      pin.check();
      const choice = await pick(items, title, 'Choose the repository path');
      pin.check();
      if (!choice) return;
      repo = choice.value;
      pin.check();
      if (!host.repos.includes(repo)) throw new Error('The selected repository is no longer open.');
      if (repo !== host.repo) throw new Error('The active repository changed. Reopen the command in the intended repository.');
      if (await host.selectRepo(repo) !== repo) return;
    } finally { pin.dispose(); }
  }
  repo = repo ?? await host.selectRepo(); if (!repo) return;
  const pin = pinRepository(host, repo);
  const check = () => { trusted(); pin.check(); if (!host.repos.includes(repo)) throw new Error('This repository is no longer open.'); };
  try { check(); await handler({ host, repo, check }); } finally { pin.dispose(); }
}
function savedEditors(repo: Repo): void {
  const dirty = new Set<vscode.Uri>();
  for (const doc of [...vscode.workspace.textDocuments, ...vscode.workspace.notebookDocuments]) if (!doc.isClosed && doc.isDirty) dirty.add(doc.uri);
  for (const group of vscode.window.tabGroups.all) for (const tab of group.tabs) {
    if (!tab.isDirty) continue;
    const input = tab.input as Record<string, unknown> | undefined;
    const uris = ['uri', 'modified', 'result'].map(k => input?.[k]).filter((u): u is vscode.Uri => u instanceof vscode.Uri);
    if (!uris.length) throw new Error('Save or close the unidentified dirty editor before changing a stash.');
    for (const uri of uris) dirty.add(uri);
  }
  const paths: string[] = [];
  for (const u of dirty) {
    if (u.scheme === 'untitled') throw new Error('Save or close untitled editors first; their repository cannot be determined.');
    if (['file', 'vscode-remote', 'vscode-notebook-cell'].includes(u.scheme)) paths.push(u.fsPath);
  }
  try { guardBuffers(repo.root, paths); }
  catch { throw new Error('Save or close unsaved editors in this worktree before changing a stash.'); }
}
function controls(s: Session, checkBuffers: boolean): Controls {
  return {
    guard: () => { s.check(); if (checkBuffers) savedEditors(s.repo); },
    confirm: async p => await say.warn(p.title, { modal: true, detail: p.detail }, p.button) === p.button,
    write: (repo, job) => s.host.runWrite(repo, job), refresh: () => s.host.refresh()
  };
}
async function stashPicker(s: Session): Promise<void> {
  const stack = await listStashes(s.repo); s.check();
  const rows: Row<'create' | 'clear' | Stash>[] = [{ label: 'Create Git Stash…', description: 'Tracked changes; opt in separately to untracked files', value: 'create' }];
  if (stack.entries.length > 1) rows.push({ label: 'Clear All Stashes…', description: `Remove all ${stack.entries.length} entries`, value: 'clear' });
  for (const entry of stack.entries) rows.push({ label: `stash@{${entry.index}} · ${label(entry.subject)}`, description: short(entry.oid), value: entry });
  const picked = await pick(rows, `Git Stashes · ${label(s.repo.root)}`, `${stack.entries.length} native Git stash entries · JetChange Shelves are separate`);
  if (!picked) return; s.check();
  const entry = picked.value, ui = controls(s, true);
  if (entry === 'clear') { if (await clearStashes(stack, ui)) void say.info('Cleared all Git stashes.'); return; }
  if (entry === 'create') {
    ui.guard();
    const scope = await pick([{ label: 'Tracked Changes Only', description: 'Leave untracked files on disk', value: false },
      { label: 'Also Include Untracked Files', description: 'Save and remove non-ignored untracked files too', value: true }], 'Create Git Stash · Scope', 'Choose what Git saves and clears');
    if (!scope) return; ui.guard();
    const message = await vscode.window.showInputBox({ title: 'Create Git Stash · Message', prompt: 'Optional single-line message. Leave blank for Git’s default.', ignoreFocusOut: true });
    if (message === undefined) return;
    if (await createStash(stack, scope.value, message, ui)) void say.info('Created a native Git stash.');
    return;
  }
  const action = await pick([
    { label: 'Inspect Stash', description: 'Read-only patch and stashed index', value: 'inspect' },
    { label: 'Apply and Keep…', description: 'Apply to this worktree without dropping the stash', value: 'apply' },
    { label: 'Unstash as New Branch…', description: 'git stash branch: new branch where the stash was made, restore it, then drop it', value: 'branch' },
    { label: 'Drop This Stash…', description: 'Remove this exact reflog entry without applying it', value: 'drop' }
  ], `stash@{${entry.index}} · ${short(entry.oid)}`, label(entry.subject));
  if (!action) return; s.check();
  if (action.value === 'inspect') {
    const text = await inspectStash(stack, entry.index); s.check();
    const doc = await vscode.workspace.openTextDocument(s.host.textUri(`stash-${short(entry.oid)}.diff`, text)); s.check();
    await vscode.window.showTextDocument(doc, { preview: true });
  } else if (action.value === 'apply') {
    if (await applyStash(stack, entry.index, ui)) void say.info('Applied the changes. The Git stash was kept.');
  } else if (action.value === 'branch') {
    const name = await vscode.window.showInputBox({ title: 'Unstash as New Branch', prompt: 'New branch name', ignoreFocusOut: true }); if (!name) return; s.check();
    if (await unstashAsBranch(stack, entry.index, name.trim(), ui)) void say.info(`Switched to ${name.trim()} with the stashed changes. The stash was dropped.`);
  } else if (action.value === 'drop' && await dropStash(stack, entry.index, ui)) void say.info('Dropped the selected Git stash.');
}
function folders() { return (vscode.workspace.workspaceFolders ?? []).filter(f => f.uri.scheme === 'file' && !f.uri.authority).map(f => f.uri.fsPath); }
async function worktreePicker(s: Session): Promise<void> {
  const trees = await listWorktrees(s.repo); s.check();
  const picked = await pick(trees.map(w => ({
    label: w.bare ? '(bare repository)' : w.branch ? label(w.branch.slice('refs/heads/'.length)) : '(detached HEAD)',
    description: [w.head && (/^0+$/.test(w.head) ? 'unborn HEAD' : short(w.head)), w.locked && 'locked', w.prunable && 'prunable'].filter(Boolean).join(' · '),
    detail: label(w.path), value: w
  })), `Git Worktrees · ${label(s.repo.root)}`, 'Select a worktree to see available actions. Listing never opens a folder.');
  if (!picked) return; s.check(); const w = picked.value;
  const eligible = await openableRoot(w, s.host.repos, folders()); s.check();
  const rows: Row<'open' | 'copy' | 'remove' | 'prune'>[] = [];
  // IDEA never removes the main worktree or the one you are in.
  const main = trees[0] === w, here = identity(w.path) === identity(s.repo.root);
  if (eligible) rows.push({ label: 'Open in New Window', description: 'Already discovered in this trusted workspace', value: 'open' });
  rows.push({ label: 'Copy Worktree Path', description: eligible ? undefined : 'Path only; this entry will not be opened', value: 'copy' });
  if (w.prunable) rows.push({ label: 'Prune Stale Entry…', description: 'Its folder is gone; git worktree prune', value: 'prune' });
  else if (!main && !here && !w.bare) rows.push({ label: 'Remove Worktree…', description: w.locked ? 'Locked: unlock it with Git first' : 'Delete the folder and its worktree entry; the branch is kept', value: 'remove' });
  const action = await pick(rows, label(w.path), eligible ? 'Choose an action' : 'Not an openable, known workspace worktree');
  if (!action) return; s.check(); await verifyWorktree(s.repo, w); s.check();
  if (action.value === 'copy') { await vscode.env.clipboard.writeText(w.path); return; }
  if (action.value === 'prune' || action.value === 'remove') {
    const prune = action.value === 'prune', yes = prune ? 'Prune' : 'Remove Worktree';
    if (!prune && w.locked) throw new Error('This worktree is locked. Unlock it with git worktree unlock first.');
    const branch = w.branch ? ` ${label(w.branch.slice('refs/heads/'.length))}` : '';
    const detail = prune ? `${label(w.path)}\nThe folder no longer exists. Remove its stale entry from Git.`
      : `${label(w.path)}\nDeletes this folder and its worktree entry. The branch${branch} and its commits are kept.`;
    if (await say.warn(`${yes}?`, { modal: true, detail }, yes) !== yes) return; s.check();
    let removed = true;
    await s.host.runWrite(s.repo, async () => {
      if (prune) { await s.repo.run(['worktree', 'prune']); return; }
      try { await removeWorktree(s.repo, w.path, false); }
      catch (e) {
        // Git refuses when the worktree has modified or untracked files: ask again before forcing.
        const force = 'Remove Anyway', why = e instanceof Error ? e.message.split('\n')[0] : '';
        if (await say.warn('This worktree has uncommitted changes or untracked files.', { modal: true, detail: `${label(w.path)}\nRemoving it anyway deletes those changes. ${why}` }, force) !== force) { removed = false; return; }
        await removeWorktree(s.repo, w.path, true);
      }
    });
    s.host.refresh();
    if (removed) void say.info(prune ? 'Pruned the stale worktree entry.' : `Removed the worktree ${label(w.path)}.`);
    return;
  }
  const scope = folders(), root = eligible && await openableRoot(w, s.host.repos, scope); s.check();
  if (!root || root !== eligible || !s.host.repos.some(r => identity(r.root) === identity(root)) || JSON.stringify(scope) !== JSON.stringify(folders())) throw new Error('Worktree trust or location changed. Reopen Worktrees.');
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(root), { forceNewWindow: true });
}
async function tagPicker(s: Session): Promise<void> {
  const at = await anchor(s.repo); s.check();
  if (!at.head) throw new Error('Create an initial commit before tagging HEAD.');
  const name = await vscode.window.showInputBox({ title: `Lightweight Tag · ${label(s.repo.root)}`, prompt: `Local tag name at ${at.head}`, ignoreFocusOut: true });
  if (name === undefined) return;
  if (await createTag(s.repo, at, name, controls(s, false))) void say.info(`Created local lightweight tag ${printable(name)}. Nothing was pushed.`);
}
async function clone(): Promise<void> {
  trusted(); const available = await vscode.commands.getCommands(true); trusted();
  if (available.includes('git.clone')) { await vscode.commands.executeCommand('git.clone'); return; }
  const action = 'Show Built-in Git Extension';
  if (await say.info('Git: Clone is unavailable. Enable the built-in Git extension and install Git, then retry. Alternatively, clone with your own Git client and use File → Open Folder. No clone was started.', action) === action) {
    trusted(); await vscode.commands.executeCommand('workbench.extensions.search', '@builtin git');
  }
}

/** Registers handlers only: no Git, clipboard, network, openFolder or clone on activation. */
export function registerTools(host: Host): void {
  const handlers: Record<string, () => Promise<void>> = {
    'jetchange.stashes': () => scoped(host, stashPicker, 'Git Stashes: Choose Repository'), 'jetchange.worktrees': () => scoped(host, worktreePicker),
    'jetchange.createTag': () => scoped(host, tagPicker), 'jetchange.clone': clone
  };
  for (const [id, handler] of Object.entries(handlers)) host.context.subscriptions.push(vscode.commands.registerCommand(id, async () => {
    try { await handler(); } catch (error) { void say.error(stripVTControlCharacters(error instanceof Error ? error.message : String(error)).slice(0, 4000)); }
  }));
}
