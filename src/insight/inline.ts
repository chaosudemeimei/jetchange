import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { Host } from '../host';
import type { Repo } from '../git';
import { Attribution, BLAME_BYTES, blameFile, CommitInfo, commitDiff, commitInfo } from './blame';
import { fileWithin } from './paths';
import { say, uiLocale } from '../i18n';

export const diffCommand = 'branchwork.insight.showCommitDiff';
const logCommand = 'branchwork.insight.showInLog';
const display = (s: string) => s.replace(/[\p{Cc}\p{Cf}]/gu, c => c === '\n' || c === '\t' ? c : '');
function hover(info: CommitInfo, key: string): vscode.MarkdownString {
  const md = new vscode.MarkdownString();
  md.isTrusted = { enabledCommands: [diffCommand, logCommand] };
  md.appendText(`Commit ${info.oid}\nAuthor: ${display(info.author.name)} <${display(info.author.email)}>\nAuthored: ${info.author.date}\n` +
    `Committer: ${display(info.committer.name)} <${display(info.committer.email)}>\nCommitted: ${info.committer.date}\n` +
    `Parents: ${info.parents.join(', ') || '(root)'}\n\n${display(info.message).trimEnd()}`);
  // Only these fixed commands and an ephemeral local key are linked. Never interpolate commit text or paths into Markdown.
  const zh = uiLocale() === 'zh-cn', k = encodeURIComponent(JSON.stringify([key]));
  md.appendMarkdown(`\n\n[${zh ? '打开提交差异' : 'Open commit diff'}](command:${diffCommand}?${k}) · [${zh ? '在 Git 日志中查看' : 'Show in Git Log'}](command:${logCommand}?${k})`);
  return md;
}

export function registerInline(host: Host): void {
  const subscriptions = host.context.subscriptions;
  const decoration = vscode.window.createTextEditorDecorationType({ after: {
    color: new vscode.ThemeColor('editorCodeLens.foreground'), margin: '0 0 0 2em', fontStyle: 'italic'
  }, rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed });
  let timer: ReturnType<typeof setTimeout> | undefined, generation = 0, busy = false, waiting = false;
  let shown: vscode.TextEditor | undefined, requested: { editor: vscode.TextEditor; version: number; line: number } | undefined;
  let link: { key: string; repo: Repo; blame: Attribution; valid: () => boolean } | undefined;
  // A single visible-line job at a time; cache only immutable commit metadata, scoped to its repo.
  const cache = new Map<string, CommitInfo>();
  // Whole-file blame per document version: moving the cursor within an unchanged document runs no Git process.
  const files = new Map<string, Promise<Map<number, Attribution> | undefined>>();
  function fileBlame(repo: Repo, file: string, doc: vscode.TextDocument) {
    const key = `${repo.root}\0${file}\0${doc.uri.toString()}\0${doc.version}`;
    let found = files.get(key);
    if (found) { files.delete(key); files.set(key, found); return found; }
    // Do not tie the result to the cursor line: the whole-file result stays useful when the cursor moves.
    const version = doc.version;
    found = blameFile(repo, file, doc.getText(), () => !doc.isClosed && doc.version === version).catch(() => undefined);
    files.set(key, found); while (files.size > 8) files.delete(files.keys().next().value!);
    return found;
  }
  function clear() {
    ++generation; clearTimeout(timer); waiting = false; requested = undefined; link = undefined;
    if (shown) { shown.setDecorations(decoration, []); shown = undefined; }
  }
  async function draw(gen: number) {
    if (gen !== generation || !requested) return;
    if (busy) { waiting = true; return; }
    busy = true;
    const { editor, line, version } = requested, doc = editor.document;
    const valid = () => generation === gen && !doc.isClosed && vscode.window.activeTextEditor === editor &&
      editor.document === doc && doc.version === version && editor.selection.active.line === line;
    try {
      const match = host.repos.map(repo => ({ repo, file: fileWithin(repo.root, doc.uri.fsPath) }))
        .filter((v): v is { repo: Repo; file: string } => !!v.file).sort((a, b) => b.repo.root.length - a.repo.root.length)[0];
      if (!match || !valid() || doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end) > BLAME_BYTES) return;
      const blame = (await fileBlame(match.repo, match.file, doc))?.get(line + 1);
      if (!blame || !valid()) return;
      const id = `${match.repo.root}\0${blame.oid}`;
      const info = cache.get(id) ?? await commitInfo(match.repo, blame.oid);
      if (!valid()) return;
      if (cache.size >= 32 && !cache.has(id)) cache.delete(cache.keys().next().value!);
      cache.set(id, info);
      const key = randomUUID(), range = doc.lineAt(line).range;
      link = { key, repo: match.repo, blame, valid }; shown = editor;
      editor.setDecorations(decoration, [{ range, hoverMessage: hover(info, key), renderOptions: {
        after: { contentText: `${display(blame.author).replace(/\s+/g, ' ').slice(0, 96)} · ${new Date(blame.time).toLocaleString()}` }
      } }]);
    } catch { /* Unavailable, binary, untracked, unsupported or racing file: leave the line undecorated. */ }
    finally { busy = false; if (waiting) { waiting = false; void draw(generation); } }
  }
  function schedule(force = true) {
    const editor = vscode.window.activeTextEditor;
    if (!force && editor && requested?.editor === editor && requested.version === editor.document.version && requested.line === editor.selection.active.line) return;
    clear();
    if (!editor || editor.document.uri.scheme !== 'file' || editor.document.uri.authority || !vscode.workspace.isTrusted ||
      !vscode.workspace.getConfiguration('branchwork', editor.document.uri).get('inlineBlame.enabled', true)) return;
    requested = { editor, version: editor.document.version, line: editor.selection.active.line };
    const gen = generation;
    timer = setTimeout(() => void draw(gen), 250);
  }
  subscriptions.push(decoration, vscode.commands.registerCommand(diffCommand, async (key?: unknown) => {
    const target = link;
    if (!target || (key !== undefined && key !== target.key) || !target.valid()) {
      void say.info('No current committed line to compare.'); return;
    }
    try {
      const d = await commitDiff(target.repo, target.blame.oid, target.blame.file);
      if (!target.valid()) return;
      await vscode.commands.executeCommand('vscode.diff', host.textUri(path.basename(d.beforeFile), d.before), host.textUri(path.basename(d.afterFile), d.after),
        `${path.basename(d.afterFile)}: ${d.parent?.slice(0, 8) ?? '(empty)'} ↔ ${target.blame.oid.slice(0, 8)}`);
    } catch { void say.warn('Cannot open this commit diff. Both sides must be available locally as small text blobs.'); }
  }), vscode.commands.registerCommand(logCommand, async (key?: unknown) => {
    const target = link;
    if (!target || (key !== undefined && key !== target.key) || !target.valid()) { void say.info('No current committed line to compare.'); return; }
    await vscode.commands.executeCommand('branchwork.showLog', { search: target.blame.oid });
  }), vscode.window.onDidChangeActiveTextEditor(() => schedule()),
  vscode.window.onDidChangeTextEditorSelection(e => { if (e.textEditor === vscode.window.activeTextEditor) schedule(false); }),
  vscode.workspace.onDidChangeTextDocument(e => { if (e.document === vscode.window.activeTextEditor?.document) schedule(); }),
  vscode.workspace.onDidSaveTextDocument(doc => { if (doc === vscode.window.activeTextEditor?.document) schedule(); }),
  vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('branchwork.inlineBlame')) schedule(); }),
  // Only history changes (new commits, checkout) invalidate blame; a status refresh does not.
  (host.onDidChangeHistory ?? host.onDidChange)(() => { files.clear(); schedule(); }), { dispose: () => { generation++; clearTimeout(timer); waiting = false; cache.clear(); files.clear(); } });
  schedule();
}
