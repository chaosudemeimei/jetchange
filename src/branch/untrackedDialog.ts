import * as vscode from 'vscode';
import { lstat } from 'node:fs/promises';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { moveAside } from './operations';
import { showFileDiff } from '../diff/viewer';
import { isFromView, type FileRef, type ToView, type UntrackedModel, type UntrackedOperation } from './untrackedProtocol';
import { say } from '../i18n';

/** Untracked files that block one repository, as reported by {@link UntrackedInTheWay}. */
export interface Blocked { readonly repo: Repo; readonly branch: string; readonly paths: readonly string[]; readonly incoming: string }
export type UntrackedChoice = 'continue' | 'closed';
const markers = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'package.json', 'Cargo.toml', 'go.mod', 'pyproject.toml', 'setup.py', '.project'];
const exists = (file: string) => lstat(file).then(() => true, () => false);
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
const zh = () => uiLocale() === 'zh-cn';

/** Repository-relative folders above the given files that contain a build file, like IDEA's modules. */
export async function moduleFolders(repo: Repo, files: readonly string[]): Promise<string[]> {
  const folders = new Set<string>();
  for (const f of files) { const parts = f.replace(/\/$/, '').split('/'); for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/')); }
  const found = await Promise.all([...folders].map(async dir => (await Promise.all(markers.map(m => exists(path.join(repo.root, ...dir.split('/'), m))))).some(Boolean) ? dir : ''));
  return found.filter(Boolean);
}
/** The files that are still on disk and still untracked. */
async function stillBlocking(repo: Repo, files: readonly string[]): Promise<string[]> {
  const present = (await Promise.all(files.map(async f => await exists(repo.workPath(f.replace(/\/$/, ''))) ? f : ''))).filter(Boolean);
  if (!present.length) return [];
  const tracked = new Set((await repo.run(['ls-files', '--cached', '-z', '--', ...present.map(f => f.replace(/\/$/, ''))], { maxBytes: 1 << 20 })).split('\0').filter(Boolean));
  return present.filter(f => !tracked.has(f.replace(/\/$/, '')));
}

/**
 * IntelliJ IDEA's "Untracked Files Preventing Merge" dialog: a tree of the files in the way (repository → module →
 * folder → file), Delete (to the Recycle Bin / Trash), Group By, Expand / Collapse All, double-click to compare with
 * the incoming version, and OK. In addition, "Move Aside and Continue" keeps a copy inside the Git folder.
 * Resolves with 'continue' when the user wants the operation to run again with the files out of the way.
 */
export async function showUntracked(host: Host, operation: UntrackedOperation, blocked: readonly Blocked[]): Promise<UntrackedChoice> {
  const state = await Promise.all(blocked.map(async b => ({ ...b, files: [...b.paths], modules: await moduleFolders(b.repo, b.paths) })));
  const panel = vscode.window.createWebviewPanel('branchwork.untracked', title(operation), vscode.ViewColumn.Active, {});
  let revision = 0, busy = false, notice = '', closed = false, finish!: (c: UntrackedChoice) => void;
  const done = new Promise<UntrackedChoice>(resolve => { finish = resolve; });
  const model = (): UntrackedModel => ({ revision, locale: uiLocale(), operation, sep: process.platform === 'win32' ? '\\' : '/', notice, busy,
    groups: state.map(g => ({ repo: path.basename(g.repo.root) || g.repo.root, branch: g.branch.replace(/^refs\/heads\//, ''), files: g.files, modules: g.modules })) });
  const send = () => { if (!closed) void panel.webview.postMessage({ type: 'model', model: model() } satisfies ToView); };
  const update = async () => { for (const g of state) g.files = await stillBlocking(g.repo, g.files); revision++; send(); };
  const close = (choice: UntrackedChoice) => { if (closed) return; closed = true; finish(choice); panel.dispose(); };
  const resolve = (refs: readonly FileRef[]) => refs.map(([gi, fi]) => ({ g: state[gi], file: state[gi]?.files[fi] })).filter((x): x is { g: typeof state[number]; file: string } => !!x.g && !!x.file);
  const run = async (job: () => Promise<void>) => {
    if (busy) return; busy = true; notice = ''; send();
    try { await job(); } catch (e) { notice = errorText(e); }
    finally { busy = false; if (!closed) await update().catch(e => { notice = errorText(e); send(); }); }
  };
  const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
    if (closed || !isFromView(raw)) return;
    if (raw.type === 'ready') { send(); return; }
    if (raw.revision !== revision) { send(); return; } // the list changed: show it again rather than act on old indexes
    if (raw.type === 'ok') { close(state.some(g => g.files.length) ? 'closed' : 'continue'); return; }
    if (raw.type === 'diff') {
      const [x] = resolve([raw.file]); if (!x) return;
      await run(async () => {
        const name = x.file.split('/').pop() || x.file;
        const theirs = await x.g.repo.run(['show', `${x.g.incoming}:${x.file.replace(/\/$/, '')}`], { maxBytes: 8 << 20 }).catch(() => undefined);
        if (theirs === undefined) throw new Error(zh() ? `无法读取将要合并进来的 ${name}。` : `The incoming version of ${name} is not available.`);
        const repoName = path.basename(x.g.repo.root), short = x.g.incoming.slice(0, 10);
        const shown = await showFileDiff(host, { repo: x.g.repo, file: x.file.replace(/\/$/, ''), otherText: theirs, fileSide: 'left',
          fileTitle: zh() ? `你的未跟踪文件 · ${repoName}/${x.file}` : `Your untracked file · ${repoName}/${x.file}`,
          otherTitle: zh() ? `将要合并进来的版本 · ${short}` : `Incoming version · ${short}` });
        if (shown) return;
        await vscode.commands.executeCommand('vscode.diff', vscode.Uri.file(x.g.repo.workPath(x.file.replace(/\/$/, ''))), host.textUri(name, theirs),
          zh() ? `${name}（你的未跟踪文件 ↔ 将要合并进来的版本）` : `${name} (your untracked file ↔ incoming version)`, { preview: true, viewColumn: vscode.ViewColumn.Beside });
      });
      return;
    }
    if (raw.type === 'delete') {
      const files = resolve(raw.files); if (!files.length) return;
      const names = files.slice(0, 12).map(x => `• ${path.basename(x.g.repo.root)}/${x.file}`).join('\n') + (files.length > 12 ? `\n…` : '');
      const yes = zh() ? '删除' : 'Delete';
      const ask = zh() ? `删除 ${files.length} 个未跟踪文件？` : `Delete ${files.length} untracked file(s)?`;
      const detail = `${names}\n\n${zh() ? '文件会被移到回收站，可以从回收站恢复。' : 'The files are moved to the Recycle Bin / Trash and can be restored from there.'}`;
      if (await say.warn(ask, { modal: true, detail }, yes) !== yes) return;
      await run(async () => {
        for (const x of files) {
          if (!(await stillBlocking(x.g.repo, [x.file])).length) continue; // already gone or now tracked: leave it
          await host.runWrite(x.g.repo, () => Promise.resolve(vscode.workspace.fs.delete(vscode.Uri.file(x.g.repo.workPath(x.file.replace(/\/$/, ''))), { recursive: true, useTrash: true })), { anyOpenRepo: true });
          host.log(`[${new Date().toLocaleString()}] Deleted untracked file (to the Recycle Bin / Trash) that blocked a ${operation}: ${x.g.repo.root}/${x.file}`);
        }
        host.refresh();
      });
      return;
    }
    if (raw.type === 'moveAside') {
      await run(async () => {
        const where: string[] = [];
        for (const g of state) {
          const files = await stillBlocking(g.repo, g.files); if (!files.length) continue;
          const dir = await host.runWrite(g.repo, () => moveAside(g.repo, files), { anyOpenRepo: true });
          host.log(`[${new Date().toLocaleString()}] Moved untracked file(s) that blocked a ${operation} in ${g.repo.root}: ${files.join(', ')} → ${dir}`);
          where.push(dir);
        }
        host.refresh();
        if (where.length) {
          const reveal = zh() ? '打开备份文件夹' : 'Reveal Backup';
          void say.info(zh() ? `文件已移到 ${where.join('、')}` : `Moved to ${where.join(', ')}`, reveal)
            .then(a => { if (a) void vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(where[0])); });
        }
        close('continue');
      });
    }
  });
  panel.onDidDispose(() => { listener.dispose(); if (!closed) { closed = true; finish('closed'); } });
  mountView(panel.webview, host.context.extensionUri, 'untracked', 'Untracked Files');
  return done;
}
function title(op: UntrackedOperation): string {
  const name = zh() ? { merge: '合并', rebase: '变基', checkout: '签出', update: '更新' }[op] : { merge: 'Merge', rebase: 'Rebase', checkout: 'Checkout', update: 'Update' }[op];
  return zh() ? `阻止${name}的未跟踪文件` : `Untracked Files Preventing ${name}`;
}
