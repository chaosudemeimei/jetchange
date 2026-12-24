/**
 * IDEA's "Before Commit" options that need the editor: reformat the checked files, optimize their imports, stop on
 * editor errors or warnings, and run a command (tests, a compile). Each is off by default and changes nothing about a
 * commit unless the user turned it on.
 */
import * as vscode from 'vscode';
import type { Host } from '../host';
import type { Repo } from '../git';
import { say, uiLocale } from '../i18n';
import type { Change } from './repository';
import { runCheckCommand, tail } from './beforeCommitCommand';
import { describeProblem, pickProblems, problemCounts, problemLevel, type Problem } from './beforeCommitProblems';
const MAX_FILES = 50, MAX_BYTES = 1 << 20, STEP_TIMEOUT = 15000;
function settings(repo: Repo) { return vscode.workspace.getConfiguration('jetchange.commit', vscode.Uri.file(repo.root)); }
const withTimeout = <T>(work: Thenable<T>, ms: number): Promise<T> => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timed out')), ms);
  Promise.resolve(work).then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
});
/** Files a commit will take whole and that still exist: not deleted, not folders. */
function livePaths(rows: readonly Change[]): string[] {
  return [...new Set(rows.filter(r => r.xy[0] !== 'D' && r.xy[1] !== 'D' && !r.path.endsWith('/')).map(r => r.path))];
}
/** Format and organize imports with the editor's own providers, then save. Problems with one file never stop the commit. */
export async function prepareFiles(host: Host, repo: Repo, rows: readonly Change[]): Promise<void> {
  const cfg = settings(repo), format = cfg.get<boolean>('reformat', false), imports = cfg.get<boolean>('optimizeImports', false);
  if (!format && !imports) return;
  const zh = uiLocale() === 'zh-cn', files = livePaths(rows).slice(0, MAX_FILES);
  const changed: string[] = [], failed: string[] = [];
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: zh ? '提交前：整理勾选的文件…' : 'Before commit: tidying the checked files…' }, async () => {
    for (const file of files) {
      const uri = vscode.Uri.file(repo.workPath(file));
      try {
        const doc = await withTimeout(vscode.workspace.openTextDocument(uri), STEP_TIMEOUT);
        if (doc.isUntitled || doc.getText().length > MAX_BYTES) continue;
        const before = doc.getText();
        if (imports) {
          const actions = await withTimeout(vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', uri, new vscode.Range(0, 0, 0, 0), vscode.CodeActionKind.SourceOrganizeImports.value), STEP_TIMEOUT).catch(() => undefined);
          const action = actions?.find(a => a.kind && vscode.CodeActionKind.SourceOrganizeImports.contains(a.kind));
          if (action?.edit) await vscode.workspace.applyEdit(action.edit);
          else if (action?.command) await withTimeout(vscode.commands.executeCommand(action.command.command, ...(action.command.arguments ?? [])), STEP_TIMEOUT).catch(() => undefined);
        }
        if (format) {
          const editor = vscode.workspace.getConfiguration('editor', uri);
          const edits = await withTimeout(vscode.commands.executeCommand<vscode.TextEdit[]>('vscode.executeFormatDocumentProvider', uri, { tabSize: editor.get<number>('tabSize', 4), insertSpaces: editor.get<boolean>('insertSpaces', true) }), STEP_TIMEOUT).catch(() => undefined);
          if (edits?.length) { const edit = new vscode.WorkspaceEdit(); edit.set(uri, edits); await vscode.workspace.applyEdit(edit); }
        }
        if (doc.isDirty) { if (!await doc.save()) throw new Error('not saved'); }
        if (doc.getText() !== before) changed.push(file);
      } catch (e) { failed.push(file); host.log(`Before commit: could not tidy ${file}: ${e instanceof Error ? e.message : String(e)}`); }
    }
  });
  host.log(`Before commit: reformat/optimize imports changed ${changed.length} of ${files.length} file(s)${failed.length ? `, skipped ${failed.length}` : ''}.`);
  if (changed.length) void say.info(zh ? `提交前已整理 ${changed.length} 个文件，整理后的内容会被提交。` : `Tidied ${changed.length} checked file(s) before committing; the tidied text is what gets committed.`);
}
function collectProblems(repo: Repo, rows: readonly Change[]): Problem[] {
  const out: Problem[] = [];
  for (const file of livePaths(rows)) {
    for (const d of vscode.languages.getDiagnostics(vscode.Uri.file(repo.workPath(file)))) {
      if (d.severity === vscode.DiagnosticSeverity.Error || d.severity === vscode.DiagnosticSeverity.Warning)
        out.push({ file, line: d.range.start.line + 1, severity: d.severity === vscode.DiagnosticSeverity.Error ? 'error' : 'warning', message: d.message, source: typeof d.source === 'string' ? d.source : undefined });
    }
  }
  return out;
}
/** Stop on editor problems and on a failing command. Returns false when the commit should not go on. */
export async function verifyCommit(host: Host, repo: Repo, rows: readonly Change[]): Promise<boolean> {
  const cfg = settings(repo), zh = uiLocale() === 'zh-cn', go = zh ? '仍然提交' : 'Commit Anyway';
  const level = problemLevel(cfg.get<string>('checkProblems', 'off'));
  if (level !== 'off') {
    const found = pickProblems(collectProblems(repo, rows), level);
    if (found.length) {
      const { errors, warnings } = problemCounts(found);
      const what = [errors ? (zh ? `${errors} 个错误` : `${errors} error(s)`) : '', warnings ? (zh ? `${warnings} 个警告` : `${warnings} warning(s)`) : ''].filter(Boolean).join(zh ? '、' : ', ');
      const sample = found.slice(0, 12).map(describeProblem).join('\n') + (found.length > 12 ? (zh ? `\n…还有 ${found.length - 12} 处` : `\n…and ${found.length - 12} more`) : '');
      const note = zh ? '\n\n只列出编辑器已经知道的问题（打开过的文件）。可以在设置 jetchange.commit.checkProblems 里关掉。' : '\n\nOnly problems the editor already knows are listed (files you opened). Turn this off with the setting jetchange.commit.checkProblems.';
      if (await say.warn(zh ? `提交前检查：勾选的文件里有 ${what}` : `Before commit: the checked files have ${what}`, { modal: true, detail: sample + note }, go) !== go) return false;
    }
  }
  const command = cfg.get<string>('beforeCommitCommand', '').trim();
  if (!command) return true;
  const seconds = Math.min(3600, Math.max(5, Math.round(cfg.get<number>('beforeCommitCommandTimeout', 300))));
  const abort = new AbortController();
  host.log(`Before commit: running "${command}" in ${repo.root}`);
  const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, cancellable: true, title: zh ? `提交前：正在运行 ${command}` : `Before commit: running ${command}` },
    (_progress, token) => { token.onCancellationRequested(() => abort.abort()); return runCheckCommand(repo.root, command, seconds * 1000, abort.signal); });
  host.log(`Before commit: "${command}" ${result.timedOut ? 'timed out' : result.cancelled ? 'was cancelled' : `exited with ${result.code}`} after ${result.seconds}s\n${result.output}`);
  if (result.cancelled) return false;
  if (!result.timedOut && result.code === 0) return true;
  const why = result.timedOut ? (zh ? `超过 ${seconds} 秒没有结束` : `did not finish in ${seconds} s`) : result.code === null ? (zh ? '无法运行' : 'could not run') : (zh ? `失败（退出码 ${result.code}）` : `failed (exit code ${result.code})`);
  const note = zh ? '\n\n完整输出在“JetChange”输出通道里。命令在设置 jetchange.commit.beforeCommitCommand 里。' : '\n\nThe full output is in the "JetChange" output channel. The command is the setting jetchange.commit.beforeCommitCommand.';
  return await say.warn(zh ? `提交前命令 ${why}` : `The before-commit command ${why}`, { modal: true, detail: `${command}\n\n${tail(result.output)}${note}` }, go) === go;
}
