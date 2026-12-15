import * as vscode from 'vscode';
import { isUtf8 } from 'node:buffer';
import { readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { isFromView, MAX_DIFF_TEXT, type DiffModel, type ToView } from './protocol';
import { changedLineIds } from './lineDiff';
import { say } from '../i18n';

export interface FileDiff {
  readonly repo: Repo;
  /** Repository-relative path of the working file (editable). */
  readonly file: string;
  readonly fileTitle: string;
  /** The read-only version to compare with, e.g. HEAD or the incoming commit's blob. */
  readonly otherTitle: string;
  readonly otherText: string;
  /** IDEA: left = the other version and right = your file for local changes; the reverse for files in the way of a merge. */
  readonly fileSide: 'left' | 'right';
  /** Panel title, e.g. "cart.ts (HEAD ↔ Working Tree)". */
  readonly panelTitle?: string;
  /** Partial commit (IDEA: a checkbox per change). `initial` = included change indexes, undefined = all. */
  readonly selection?: { readonly initial?: readonly number[]; onChange(selected: readonly number[] | undefined, other: string, file: string): void };
}
const key = (p: string) => process.platform === 'linux' ? path.resolve(p) : path.resolve(p).toLowerCase();
const readable = (bytes: Buffer) => bytes.length <= MAX_DIFF_TEXT && isUtf8(bytes) && !bytes.includes(0);

/** A read-only IDEA-style comparison of two versions, e.g. a file before and after a commit. False if not text. */
export function showTextDiff(host: Host, d: { title: string; leftTitle: string; leftText: string; rightTitle: string; rightText: string }): boolean {
  for (const t of [d.leftText, d.rightText]) if (t.length > MAX_DIFF_TEXT || t.includes('\0')) return false;
  const panel = vscode.window.createWebviewPanel('branchwork.diff', d.title, vscode.ViewColumn.Active, { retainContextWhenHidden: true });
  const model: DiffModel = { revision: 0, locale: uiLocale(), editable: false, notice: '', busy: false, fileSide: 'right',
    left: { title: d.leftTitle, text: d.leftText }, right: { title: d.rightTitle, text: d.rightText } };
  const listener = panel.webview.onDidReceiveMessage((raw: unknown) => { if (isFromView(raw) && raw.type === 'ready') void panel.webview.postMessage({ type: 'model', model } satisfies ToView); });
  panel.onDidDispose(() => listener.dispose());
  mountView(panel.webview, host.context.extensionUri, 'diff', 'Compare Files');
  return true;
}
/**
 * Open the IntelliJ IDEA-style compare window. Returns false (and opens nothing) when a side is not UTF-8 text
 * or is too large; the caller then falls back to the editor's own diff.
 */
export async function showFileDiff(host: Host, d: FileDiff): Promise<boolean> {
  const file = d.repo.workPath(d.file);
  let disk = await readFile(file);
  if (!readable(disk) || d.otherText.length > MAX_DIFF_TEXT || d.otherText.includes('\0')) return false;
  const zh = uiLocale() === 'zh-cn';
  const panel = vscode.window.createWebviewPanel('branchwork.diff', d.panelTitle ?? `${path.basename(file)} ${zh ? '对比' : 'Diff'}`, d.fileSide === 'left' ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active, { retainContextWhenHidden: true });
  let revision = 0, text = disk.toString('utf8'), notice = '', busy = false, closed = false, dirty = false;
  // Changes are numbered from the read-only side to the file, as the commit compares HEAD with the working file.
  // Changed lines from the read-only side (HEAD) to the file, by line id (see lineDiff.workLineId / headLineId).
  const all = () => changedLineIds(d.fileSide === 'right' ? d.otherText : text, d.fileSide === 'right' ? text : d.otherText);
  const known = () => new Set(all());
  let selected: number[] | undefined = d.selection ? (() => { const k = known(); return [...(d.selection.initial ?? k)].filter(i => k.has(i)); })() : undefined;
  /** A new file text renumbers the changes: include them all again, as IDEA does after an edit. */
  const resetSelection = () => { if (d.selection) { selected = all(); d.selection.onChange(undefined, d.otherText, text); } };
  const mine = () => ({ title: d.fileTitle, text }), theirs = { title: d.otherTitle, text: d.otherText };
  const model = (): DiffModel => ({ revision, locale: uiLocale(), editable: true, notice, busy, fileSide: d.fileSide, selected,
    left: d.fileSide === 'left' ? mine() : theirs, right: d.fileSide === 'left' ? theirs : mine() });
  const send = () => { if (!closed) void panel.webview.postMessage({ type: 'model', model: model() } satisfies ToView); };
  const openDirty = () => vscode.workspace.textDocuments.some(doc => doc.isDirty && doc.uri.scheme === 'file' && key(doc.uri.fsPath) === key(file));
  /** Pick up saves from other editors, unless the bytes are unchanged. */
  const reload = async () => {
    if (closed || busy) return;
    const now = await readFile(file).catch(() => undefined);
    if (!now || !readable(now) || now.toString('utf8') === text) return;
    text = now.toString('utf8'); revision++; notice = ''; resetSelection(); send();
  };
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), path.basename(file)));
  const subs = [watcher, watcher.onDidChange(() => void reload()), watcher.onDidCreate(() => void reload()), vscode.workspace.onDidSaveTextDocument(doc => { if (key(doc.uri.fsPath) === key(file)) void reload(); })];
  const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
    if (closed || !isFromView(raw)) return;
    if (raw.type === 'ready') { send(); return; }
    if (raw.type === 'dirty') { dirty = raw.dirty; return; }
    if (raw.type === 'select') {
      if (!d.selection || raw.revision !== revision) { send(); return; }
      const k = known(); selected = [...new Set(raw.selected)].filter(i => k.has(i)).sort((a, b) => a - b);
      d.selection.onChange(selected.length === k.size ? undefined : selected, d.otherText, text); send(); return;
    }
    if (raw.type === 'open') { await vscode.window.showTextDocument(vscode.Uri.file(file), { viewColumn: vscode.ViewColumn.Active, preview: false }); return; }
    if (raw.type !== 'save' || busy) return;
    if (raw.revision !== revision) { notice = zh ? '文件已在别处修改，请重新打开对比。' : 'The file changed elsewhere. Reopen the comparison.'; send(); return; }
    busy = true; notice = ''; send();
    try {
      if (openDirty()) throw new Error(zh ? '这个文件在编辑器里有未保存的修改。先保存或关闭它，再在这里保存。' : 'This file has unsaved changes in an editor. Save or close it first, then save here.');
      await host.runWrite(d.repo, async () => {
        disk = await readFile(file);
        if (disk.toString('utf8') !== text) throw new Error(zh ? '磁盘上的文件已被修改，没有保存。请重新打开对比。' : 'The file changed on disk; nothing was saved. Reopen the comparison.');
        await writeFile(file, raw.text, 'utf8');
      }, { anyOpenRepo: true });
      text = raw.text; revision++; dirty = false; notice = zh ? '已保存。' : 'Saved.'; resetSelection();
      host.log(`[${new Date().toLocaleString()}] Saved ${file} from the compare window.`); host.refresh();
    } catch (e) { notice = e instanceof Error ? e.message : String(e); }
    finally { busy = false; send(); }
  });
  panel.onDidDispose(() => {
    closed = true; listener.dispose(); for (const s of subs) s.dispose();
    if (dirty) void say.warn(zh ? `${path.basename(file)} 的对比窗口已关闭，未保存的修改已丢弃。` : `The comparison of ${path.basename(file)} was closed; its unsaved edits were discarded.`);
  });
  mountView(panel.webview, host.context.extensionUri, 'diff', 'Compare Files');
  return true;
}
