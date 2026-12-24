import * as vscode from 'vscode';
import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { showFileDiff, showTextDiff } from '../diff/viewer';
import { readBranches } from '../branch/refs';
import { fileHistory, filesAt, previousText, resolveCommit, textAt } from './data';
import { isFromView, type HistoryModel, type ToView } from './protocol';
import { say } from '../i18n';

const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
const zh = () => uiLocale() === 'zh-cn';
/** The repository that contains a file (deepest root) and the file's repository-relative path. */
function locate(host: Host, uri?: unknown): { repo: Repo; file: string } {
  const target = uri instanceof vscode.Uri ? uri : vscode.window.activeTextEditor?.document.uri;
  if (!target || target.scheme !== 'file') throw new Error(zh() ? '先打开或选中一个工作区里的文件。' : 'Open or select a file in the workspace first.');
  const abs = path.resolve(target.fsPath), same = (a: string, b: string) => process.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase();
  const repo = [...host.repos].sort((a, b) => b.root.length - a.root.length).find(r => { const rel = path.relative(r.root, abs); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) && same(path.resolve(r.root, rel), abs); });
  if (!repo) throw new Error(zh() ? '这个文件不在已打开的 Git 仓库里。' : 'This file is not inside an open Git repository.');
  return { repo, file: path.relative(repo.root, abs).split(path.sep).join('/') };
}
const dirtyEditor = (abs: string) => vscode.workspace.textDocuments.some(d => d.isDirty && d.uri.scheme === 'file' && path.resolve(d.uri.fsPath).toLowerCase() === abs.toLowerCase());

/** IDEA's file History: commits that changed the file; Show Diff, Compare with Local, Get This Version. */
async function showHistory(host: Host, uri?: unknown): Promise<void> {
  const { repo, file } = locate(host, uri), { entries, more } = await fileHistory(repo, file);
  if (!entries.length) { void say.info(zh() ? `${file} 还没有提交过。` : `${file} has no committed history.`); return; }
  const panel = vscode.window.createWebviewPanel('jetchange.history', `${zh() ? '历史' : 'History'}: ${path.basename(file)}`, vscode.ViewColumn.Active, { retainContextWhenHidden: true });
  let notice = '', busy = false;
  const model = (): HistoryModel => ({ locale: uiLocale(), file, repo: path.basename(repo.root), more, notice, busy, rows: entries.map(e => ({ short: e.short, subject: e.subject, author: e.author, date: e.date, path: e.path })) });
  const send = () => void panel.webview.postMessage({ type: 'model', model: model() } satisfies ToView);
  const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
    if (!isFromView(raw)) return;
    if (raw.type === 'ready') { send(); return; }
    const e = entries[raw.row]; if (!e || busy) return;
    busy = true; notice = ''; send();
    try {
      const at = await textAt(repo, e.oid, e.path) ?? '';
      if (raw.action === 'diff') {
        if (!showTextDiff(host, { title: `${path.basename(e.path)} (${e.short})`, leftTitle: `${e.short}^`, leftText: await previousText(repo, entries, raw.row), rightTitle: `${e.short} · ${e.subject}`, rightText: at }))
          throw new Error(zh() ? '不是文本文件，无法对比。' : 'Not a text file; it cannot be compared.');
      } else if (raw.action === 'local') {
        if (!await showFileDiff(host, { repo, file, fileSide: 'right', otherText: at, otherTitle: `${e.short} · ${e.subject}`, fileTitle: zh() ? `本地 · ${file}` : `Local · ${file}`, panelTitle: `${path.basename(file)} (${e.short} ↔ ${zh() ? '本地' : 'Local'})` }))
          throw new Error(zh() ? '不是文本文件，或本地文件不存在。' : 'Not a text file, or the local file does not exist.');
      } else {
        const abs = repo.workPath(file);
        if (dirtyEditor(abs)) throw new Error(zh() ? '这个文件在编辑器里有未保存的修改，先保存或关闭。' : 'This file has unsaved changes in an editor. Save or close it first.');
        const yes = zh() ? '取此版本' : 'Get This Version';
        if (await say.warn(zh() ? `把 ${file} 换成 ${e.short} 的版本？` : `Replace ${file} with its version from ${e.short}?`, { modal: true,
          detail: zh() ? '只修改工作区文件，之后可以在提交面板里查看或回滚。' : 'Only the working file changes; you can review or roll it back in the Commit panel.' }, yes) === yes) {
          await host.runWrite(repo, () => writeFile(abs, at, 'utf8'), { anyOpenRepo: true }); host.refresh();
          notice = zh() ? `已取出 ${e.short} 的版本。` : `Took the version from ${e.short}.`;
        }
      }
    } catch (err) { notice = errorText(err); }
    finally { busy = false; send(); }
  });
  panel.onDidDispose(() => listener.dispose());
  mountView(panel.webview, host.context.extensionUri, 'history', 'File History');
}
/** IDEA "Compare with Branch…": the file on a chosen branch (left) against the local file (right, editable). */
async function compareWithBranch(host: Host, uri?: unknown): Promise<void> {
  const { repo, file } = locate(host, uri), s = await readBranches(repo);
  const pick = await vscode.window.showQuickPick(s.refs.filter(b => b.ref !== s.branch).map(b => ({ label: b.name, description: b.kind === 'local' ? (zh() ? '本地' : 'Local') : (zh() ? '远程' : 'Remote'), ref: b.ref })),
    { title: zh() ? `与分支比较：${file}` : `Compare with Branch: ${file}`, placeHolder: zh() ? '选择分支' : 'Choose a branch', matchOnDescription: true });
  if (!pick) return;
  const other = await textAt(repo, pick.ref, file);
  if (other === undefined) { void say.info(zh() ? `${file} 在 ${pick.label} 上不存在。` : `${file} does not exist on ${pick.label}.`); return; }
  if (!await showFileDiff(host, { repo, file, fileSide: 'right', otherText: other, otherTitle: pick.label, fileTitle: zh() ? `本地 · ${file}` : `Local · ${file}`, panelTitle: `${path.basename(file)} (${pick.label} ↔ ${zh() ? '本地' : 'Local'})` }))
    void say.warn(zh() ? '不是文本文件，无法对比。' : 'Not a text file; it cannot be compared.');
}
/** IDEA "Show repository at revision": pick a branch, tag or commit, then open any of its files, read-only. */
async function browseRevision(host: Host): Promise<void> {
  const repo = host.repo ?? await host.selectRepo(); if (!repo) return;
  const s = await readBranches(repo), typed = zh() ? '$(git-commit) 输入提交号、标签或引用…' : '$(git-commit) Enter a commit, tag or ref…';
  const items: (vscode.QuickPickItem & { ref?: string })[] = [{ label: typed }, ...s.refs.map(b => ({ label: b.name, description: b.kind === 'local' ? (zh() ? '本地' : 'Local') : (zh() ? '远程' : 'Remote'), ref: b.ref }))];
  const pick = await vscode.window.showQuickPick(items, { title: zh() ? '查看某个修订版的文件' : 'Browse Files at Revision', placeHolder: zh() ? '选择分支，或输入提交号' : 'Choose a branch, or enter a commit', matchOnDescription: true });
  if (!pick) return;
  let name = pick.ref;
  if (!name) {
    name = await vscode.window.showInputBox({ title: zh() ? '提交号、标签或引用' : 'Commit, tag or ref', prompt: zh() ? '例如 a1b2c3d、v1.0.0、origin/main、HEAD~3' : 'For example a1b2c3d, v1.0.0, origin/main, HEAD~3', validateInput: v => v.trim() && /^[^-\s][^\s\0:]*$/.test(v.trim()) ? undefined : (zh() ? '请输入一个提交、标签或引用' : 'Enter a commit, tag or ref') });
    if (!name) return;
  }
  const oid = await resolveCommit(repo, name);
  if (!oid) { void say.warn(zh() ? `找不到“${name}”。` : `"${name}" is not a commit, tag or ref of this repository.`); return; }
  const { files, more } = await filesAt(repo, oid), label = pick.ref ? pick.label : name.trim();
  const file = await vscode.window.showQuickPick(files.map(f => ({ label: path.posix.basename(f), description: path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f), file: f })),
    { title: (zh() ? `${label} 上的文件` : `Files at ${label}`) + (more ? (zh() ? '（只显示前 50000 个）' : ' (first 50000 shown)') : ''), placeHolder: zh() ? '输入文件名筛选' : 'Type to filter files', matchOnDescription: true });
  if (!file) return;
  const text = await textAt(repo, oid, file.file);
  if (text === undefined) { void say.info(zh() ? '这个文件不是文本文件，或在这个修订版里太大，无法在编辑器中打开。' : 'This file is binary, or too large to open as text at this revision.'); return; }
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(host.textUri(path.posix.basename(file.file), text)), { preview: true });
}
export function registerHistory(host: Host): void {
  const run = (job: (uri?: unknown) => Promise<void>) => (uri?: unknown) => job(uri).catch(e => void say.error(errorText(e)));
  host.context.subscriptions.push(
    vscode.commands.registerCommand('jetchange.fileHistory', run(uri => showHistory(host, uri))),
    vscode.commands.registerCommand('jetchange.compareWithRevision', run(uri => showHistory(host, uri))),
    vscode.commands.registerCommand('jetchange.compareWithBranch', run(uri => compareWithBranch(host, uri))),
    vscode.commands.registerCommand('jetchange.browseRevision', run(() => browseRevision(host))));
}
