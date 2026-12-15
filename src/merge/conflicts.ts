import * as vscode from 'vscode';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { inProgress } from '../branch/refs';
import { conflicts, type Conflict } from './session';
import { acceptSide, runOperation } from './resolve';
import { isFromView, sideStates, type ConflictOperation, type ConflictsModel, type ToView } from './conflictsProtocol';
import { say } from '../i18n';

const open = new Map<string, vscode.WebviewPanel>();
const key = (p: string) => process.platform === 'linux' ? path.resolve(p) : path.resolve(p).toLowerCase();
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
const asOperation = (op: string | undefined): ConflictOperation | undefined => op === 'merge' || op === 'rebase' || op === 'cherry-pick' || op === 'revert' ? op : undefined;

/** Throw if one of these working files has unsaved edits in an editor: Accept would overwrite or delete them. */
function guardEditors(repo: Repo, files: readonly string[]): void {
  const wanted = new Set(files.map(f => key(repo.workPath(f))));
  const dirty = vscode.workspace.textDocuments.filter(d => d.isDirty && d.uri.scheme === 'file' && wanted.has(key(d.uri.fsPath)));
  if (dirty.length) throw new Error(uiLocale() === 'zh-cn' ? `先保存或关闭这些文件的编辑器：${dirty.map(d => path.basename(d.uri.fsPath)).join('、')}` : `Save or close the editors of ${dirty.map(d => path.basename(d.uri.fsPath)).join(', ')} first.`);
}
/**
 * IntelliJ IDEA's "Conflicts" dialog for one repository: every conflicted file with what each side did,
 * Accept Yours / Accept Theirs / Merge… for the selected files, and Continue / Skip / Abort for the operation.
 */
export async function openConflicts(host: Host, repo: Repo, mergeFile: (file: string) => Promise<void>): Promise<void> {
  const existing = open.get(repo.root); if (existing) { existing.reveal(); return; }
  const zh = () => uiLocale() === 'zh-cn';
  const panel = vscode.window.createWebviewPanel('branchwork.conflicts', zh() ? `冲突 · ${path.basename(repo.root)}` : `Conflicts · ${path.basename(repo.root)}`, vscode.ViewColumn.Active, { retainContextWhenHidden: true });
  open.set(repo.root, panel);
  let revision = 0, busy = false, notice = '', closed = false, list: Conflict[] = [], operation: ConflictOperation | undefined, branch = '';
  const model = (): ConflictsModel => ({ revision, locale: uiLocale(), repo: path.basename(repo.root), branch, operation, busy, notice,
    files: list.map(c => ({ path: c.file, ...sideStates(c.stages) })) });
  const send = () => { if (!closed) void panel.webview.postMessage({ type: 'model', model: model() } satisfies ToView); };
  const reload = async () => {
    if (closed) return;
    [list, operation, branch] = await Promise.all([conflicts(repo), inProgress(repo).then(asOperation, () => undefined), repo.run(['branch', '--show-current']).then(s => s.trim(), () => '')]);
    revision++; send();
  };
  const run = async (job: () => Promise<void>) => {
    if (busy) return; busy = true; notice = ''; send();
    try { await host.runWrite(repo, job, { anyOpenRepo: true }); }
    catch (e) { notice = errorText(e); }
    finally { busy = false; host.refresh(); await reload().catch(e => { notice = errorText(e); send(); }); }
  };
  const sub = host.onDidChange(() => { if (!busy) void reload().catch(() => undefined); });
  const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
    if (closed || !isFromView(raw)) return;
    if (raw.type === 'ready') { await reload(); return; }
    if (raw.type === 'close') { panel.dispose(); return; }
    if (raw.revision !== revision) { send(); return; }
    if (raw.type === 'merge') { const c = list[raw.file]; if (c) await mergeFile(c.file).catch(e => { notice = errorText(e); send(); }); return; }
    if (raw.type === 'accept') {
      const chosen = raw.files.map(i => list[i]).filter((c): c is Conflict => !!c); if (!chosen.length) return;
      await run(async () => { guardEditors(repo, chosen.map(c => c.file)); await acceptSide(repo, chosen, raw.side); });
      return;
    }
    if (raw.type === 'operation' && operation) {
      const op = operation;
      if (raw.action === 'abort') {
        const yes = zh() ? '中止' : 'Abort';
        const ask = zh() ? `中止 ${op}？` : `Abort the ${op}?`;
        const detail = zh() ? '回到开始之前的状态。已经解决的冲突会丢失。' : 'Return to the state before it started. Conflict resolutions made so far are lost.';
        if (await say.warn(ask, { modal: true, detail }, yes) !== yes) return;
      }
      await run(() => runOperation(repo, op, raw.action));
      if (!closed && !notice && !operation && !list.length) {
        void say.info(zh() ? `${path.basename(repo.root)}：${op} ${raw.action === 'abort' ? '已中止' : '已完成'}。` : `${path.basename(repo.root)}: the ${op} was ${raw.action === 'abort' ? 'aborted' : 'completed'}.`);
        panel.dispose();
      }
    }
  });
  panel.onDidDispose(() => { closed = true; open.delete(repo.root); listener.dispose(); sub.dispose(); });
  mountView(panel.webview, host.context.extensionUri, 'conflicts', 'Conflicts');
}
