import * as vscode from 'vscode';
import { readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { uiLocale } from '../commit/composer';
import { blameFile, commitDiff } from '../insight/blame';
import { fileWithin } from '../insight/paths';
import { addRemote, addWorktree, applyPatch, branchAt, createTag, deleteTag, localPatch, pushTag, readReflog, remotes, removeRemote, renameRemote, resetKeep, setRemoteUrl, tags } from './git';
import { say } from '../i18n';

type Item<T> = vscode.QuickPickItem & { value: T };
const zh = () => uiLocale() === 'zh-cn';
const t = (cn: string, en: string) => zh() ? cn : en;
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
const pick = <T>(items: Item<T>[], title: string, placeHolder?: string) => vscode.window.showQuickPick(items, { title, placeHolder, ignoreFocusOut: true, matchOnDescription: true });
const ask = (title: string, prompt: string, value = '') => vscode.window.showInputBox({ title, prompt, value, ignoreFocusOut: true });
const confirm = async (title: string, detail: string, button: string) => await say.warn(title, { modal: true, detail }, button) === button;
async function repoOf(host: Host): Promise<Repo | undefined> { return host.repo ?? await host.selectRepo(); }
async function chooseRemote(repo: Repo, title: string): Promise<string | undefined> {
  const list = await remotes(repo);
  if (!list.length) throw new Error(t('这个仓库没有配置远程。', 'This repository has no remote.'));
  if (list.length === 1) return list[0].name;
  return (await pick(list.map(r => ({ label: r.name, description: r.url, value: r.name })), title))?.value;
}

// ---- Annotate with Git Blame (IDEA: the whole-file gutter) ----
const shades = ['rgba(53,146,196,.30)', 'rgba(53,146,196,.22)', 'rgba(53,146,196,.15)', 'rgba(53,146,196,.09)', 'rgba(128,128,128,.07)'];
function registerAnnotate(host: Host) {
  const kinds = shades.map(bg => vscode.window.createTextEditorDecorationType({ before: { width: '26ch', margin: '0 1ch 0 0', backgroundColor: bg, color: new vscode.ThemeColor('descriptionForeground') } }));
  const shown = new Set<vscode.TextEditor>(), openId = 'branchwork.annotate.openCommit';
  // Hover links carry only an ephemeral key; the target (repository, commit, path at that commit) stays here.
  let links = new Map<string, { repo: Repo; oid: string; file: string }>(), run = 0;
  const clear = (e: vscode.TextEditor) => { for (const k of kinds) e.setDecorations(k, []); shown.delete(e); };
  async function toggle() {
    const editor = vscode.window.activeTextEditor; if (!editor) return;
    if (shown.has(editor)) { clear(editor); return; }
    const doc = editor.document, match = host.repos.map(repo => ({ repo, file: fileWithin(repo.root, doc.uri.fsPath) }))
      .filter((v): v is { repo: Repo; file: string } => !!v.file).sort((a, b) => b.repo.root.length - a.repo.root.length)[0];
    if (!match) throw new Error(t('这个文件不在已打开的 Git 仓库里。', 'This file is not inside an open Git repository.'));
    const version = doc.version, blame = await blameFile(match.repo, match.file, doc.getText(), () => doc.version === version);
    if (!blame) throw new Error(t('这个文件没有可用的 Blame（未跟踪、二进制或太大）。', 'No blame is available for this file (untracked, binary or too large).'));
    const times = [...blame.values()].map(a => a.time).filter(Boolean).sort((a, b) => b - a), newest = times[0] ?? 0, oldest = times[times.length - 1] ?? 0;
    const buckets: vscode.DecorationOptions[][] = shades.map(() => []);
    links = new Map(); run++;
    for (let line = 0; line < doc.lineCount; line++) {
      const a = blame.get(line + 1), committed = a && !/^0+$/.test(a.oid);
      const text = committed ? `${a.author.replace(/\s+/g, ' ').slice(0, 14).padEnd(14, '\u00a0')} ${new Date(a.time).toISOString().slice(0, 10)}` : t('未提交', 'Not committed');
      const age = committed && newest > oldest ? Math.min(shades.length - 1, Math.floor(((newest - a.time) / (newest - oldest)) * shades.length)) : shades.length - 1;
      let hover: vscode.MarkdownString | undefined;
      if (committed) {
        const key = `${run}:${line}`; links.set(key, { repo: match.repo, oid: a.oid, file: a.file || match.file });
        hover = new vscode.MarkdownString(); hover.isTrusted = { enabledCommands: [openId] };
        hover.appendText(`${a.oid.slice(0, 10)} · ${a.author} · ${new Date(a.time).toLocaleString()}`);
        hover.appendMarkdown(`\n\n[${t('显示提交差异', 'Show commit diff')}](command:${openId}?${encodeURIComponent(JSON.stringify([key]))})`);
      }
      buckets[age].push({ range: new vscode.Range(line, 0, line, 0), hoverMessage: hover, renderOptions: { before: { contentText: text } } });
    }
    kinds.forEach((k, i) => editor.setDecorations(k, buckets[i]));
    shown.add(editor);
  }
  host.context.subscriptions.push(...kinds,
    // An edit makes the blame stale; closed editors are dropped at the same time.
    vscode.workspace.onDidChangeTextDocument(e => { for (const ed of [...shown]) if (ed.document === e.document) clear(ed); else if (ed.document.isClosed) shown.delete(ed); }),
    vscode.commands.registerCommand('branchwork.annotate', () => toggle().catch(e => void say.error(errorText(e)))),
    vscode.commands.registerCommand(openId, async (key?: unknown) => {
      const target = typeof key === 'string' ? links.get(key) : undefined;
      if (!target) { void say.info(t('注释已过期，请重新打开 Blame。', 'The annotation is out of date. Annotate again.')); return; }
      try {
        const d = await commitDiff(target.repo, target.oid, target.file);
        await vscode.commands.executeCommand('vscode.diff', host.textUri(path.basename(d.beforeFile), d.before), host.textUri(path.basename(d.afterFile), d.after),
          `${path.basename(d.afterFile)}: ${d.parent?.slice(0, 8) ?? '(empty)'} ↔ ${target.oid.slice(0, 8)}`, { preview: true });
      } catch (e) { void say.error(errorText(e)); }
    }));
}

// ---- Tags ----
async function tagsCommand(host: Host) {
  const repo = await repoOf(host); if (!repo) return;
  const list = await tags(repo);
  const choice = await pick<string | undefined>([{ label: `$(add) ${t('新建标签…', 'New Tag…')}`, description: t('在 HEAD 上', 'at HEAD'), value: undefined },
    ...list.map(x => ({ label: `$(tag) ${x.name}`, description: `${x.oid.slice(0, 10)}${x.annotated ? ` · ${x.subject}` : t(' · 轻量标签', ' · lightweight')}`, value: x.name }))],
    t(`标签 · ${path.basename(repo.root)}`, `Tags · ${path.basename(repo.root)}`));
  if (!choice) return;
  if (choice.value === undefined) {
    const name = await ask(t('新建标签', 'New Tag'), t('标签名', 'Tag name')); if (!name) return;
    const message = await ask(t('新建标签', 'New Tag'), t('说明（留空 = 轻量标签）', 'Message (empty = lightweight tag)')); if (message === undefined) return;
    const head = (await repo.run(['rev-parse', '--verify', 'HEAD'])).trim();
    const created = await host.runWrite(repo, () => createTag(repo, name, head, message));
    void say.info(t(`已在 HEAD 创建标签 ${created}。要推送，用“推送”里的“推送标签”或这里的“推送到远程”。`, `Created tag ${created} at HEAD. Push it with Push Tags or Push to Remote here.`));
    host.refresh(); return;
  }
  const name = choice.value;
  const act = await pick([{ label: t('推送到远程…', 'Push to Remote…'), value: 'push' }, { label: `$(trash) ${t('删除本地标签', 'Delete Local Tag')}`, value: 'delete' }, { label: `$(trash) ${t('删除远程标签…', 'Delete on Remote…')}`, value: 'remote' }], name);
  if (!act) return;
  if (act.value === 'delete') {
    if (!await confirm(t(`删除标签 ${name}？`, `Delete tag ${name}?`), t('只删除本地标签，远程不变。', 'Only the local tag is deleted; the remote is unchanged.'), t('删除', 'Delete'))) return;
    await host.runWrite(repo, () => deleteTag(repo, name)); host.refresh(); return;
  }
  const remote = await chooseRemote(repo, t('选择远程', 'Choose a remote')); if (!remote) return;
  if (act.value === 'remote' && !await confirm(t(`在 ${remote} 上删除标签 ${name}？`, `Delete tag ${name} on ${remote}?`), t('所有人都会看不到这个标签。', 'The tag is removed for everyone.'), t('删除', 'Delete'))) return;
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: name }, () => pushTag(repo, remote, name, act.value === 'remote'));
  void say.info(act.value === 'remote' ? t(`已在 ${remote} 上删除 ${name}。`, `Deleted ${name} on ${remote}.`) : t(`已把 ${name} 推送到 ${remote}。`, `Pushed ${name} to ${remote}.`));
}

// ---- Manage Remotes ----
async function remotesCommand(host: Host) {
  const repo = await repoOf(host); if (!repo) return;
  const list = await remotes(repo);
  const choice = await pick<string | undefined>([{ label: `$(add) ${t('添加远程…', 'Add Remote…')}`, value: undefined }, ...list.map(r => ({ label: `$(cloud) ${r.name}`, description: r.url, value: r.name }))],
    t(`管理远程 · ${path.basename(repo.root)}`, `Manage Remotes · ${path.basename(repo.root)}`));
  if (!choice) return;
  const write = (job: () => Promise<void>) => host.runWrite(repo, job).then(() => host.refresh());
  if (choice.value === undefined) {
    const name = await ask(t('添加远程', 'Add Remote'), t('名称', 'Name'), list.length ? '' : 'origin'); if (!name) return;
    const url = await ask(t('添加远程', 'Add Remote'), t('URL 或路径', 'URL or path')); if (!url) return;
    await write(() => addRemote(repo, name, url)); return;
  }
  const name = choice.value;
  const act = await pick([{ label: t('修改 URL…', 'Change URL…'), value: 'url' }, { label: t('重命名…', 'Rename…'), value: 'rename' }, { label: `$(trash) ${t('移除', 'Remove')}`, value: 'remove' }], name);
  if (!act) return;
  if (act.value === 'url') { const url = await ask(t(`${name} 的 URL`, `URL of ${name}`), t('新的 URL 或路径', 'New URL or path')); if (url) await write(() => setRemoteUrl(repo, name, url)); }
  else if (act.value === 'rename') { const to = await ask(t(`重命名 ${name}`, `Rename ${name}`), t('新名称', 'New name'), name); if (to && to !== name) await write(() => renameRemote(repo, name, to)); }
  else if (await confirm(t(`移除远程 ${name}？`, `Remove remote ${name}?`), t('它的远程跟踪分支和相关配置会一起删除。服务器上的内容不变。', 'Its remote-tracking branches and settings are removed. Nothing on the server changes.'), t('移除', 'Remove'))) await write(() => removeRemote(repo, name));
}

// ---- Patches ----
async function createPatchCommand(host: Host) {
  const repo = await repoOf(host); if (!repo) return;
  const patch = await localPatch(repo);
  if (!patch.trim()) { void say.info(t('没有已跟踪文件的本地修改。', 'No local changes in tracked files.')); return; }
  const target = await vscode.window.showSaveDialog({ title: t('保存补丁', 'Save Patch'), defaultUri: vscode.Uri.file(path.join(repo.root, 'changes.patch')), filters: { Patch: ['patch', 'diff'] } });
  if (!target) return;
  await writeFile(target.fsPath, patch, 'utf8');
  void say.info(t(`已把本地修改保存为补丁：${target.fsPath}（未跟踪的新文件不包含在内）`, `Saved the local changes as a patch: ${target.fsPath} (new untracked files are not included).`));
}
async function applyPatchCommand(host: Host) {
  const repo = await repoOf(host); if (!repo) return;
  const [file] = await vscode.window.showOpenDialog({ title: t('应用补丁', 'Apply Patch'), canSelectMany: false, filters: { Patch: ['patch', 'diff'], All: ['*'] } }) ?? [];
  if (!file) return;
  const text = await readFile(file.fsPath, 'utf8');
  await host.runWrite(repo, () => applyPatch(repo, text)); host.refresh();
  void say.info(t(`已应用补丁 ${path.basename(file.fsPath)}，修改在提交面板里。`, `Applied ${path.basename(file.fsPath)}; the changes are in the Commit panel.`));
}

// ---- New worktree ----
async function newWorktreeCommand(host: Host) {
  const repo = await repoOf(host); if (!repo) return;
  const [folder] = await vscode.window.showOpenDialog({ title: t('选择新工作树所在的上级文件夹', 'Choose the parent folder of the new worktree'), canSelectFiles: false, canSelectFolders: true, defaultUri: vscode.Uri.file(path.dirname(repo.root)) }) ?? [];
  if (!folder) return;
  const kind = await pick([{ label: t('新分支（从 HEAD 开始）', 'New branch (from HEAD)'), value: true }, { label: t('已有的本地分支', 'Existing local branch'), value: false }], t('新建工作树', 'New Worktree'));
  if (!kind) return;
  const branch = await ask(t('新建工作树', 'New Worktree'), t('分支名', 'Branch name')); if (!branch) return;
  const dir = path.join(folder.fsPath, `${path.basename(repo.root)}-${branch.replace(/[\\/]/g, '-')}`);
  await host.runWrite(repo, () => addWorktree(repo, dir, branch, kind.value));
  const open = t('在新窗口打开', 'Open in New Window');
  if (await say.info(t(`已创建工作树 ${dir}`, `Created worktree ${dir}`), open) === open) await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dir), { forceNewWindow: true });
}

// ---- Find lost commits (reflog): get work back after a reset, rebase, amend or deleted branch ----
const when = (ms: number) => { if (!ms) return ''; const d = new Date(ms), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
async function reflogCommand(host: Host) {
  const repo = await repoOf(host); if (!repo) return;
  const entries = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: t('正在读取 reflog…', 'Reading the reflog…') }, () => readReflog(repo));
  if (!entries.length) { void say.info(t('这个仓库没有 reflog 记录。', 'This repository has no reflog entries.')); return; }
  const lost = entries.filter(e => e.lost).length;
  type Pick = { oid: string; index: number };
  const items: Item<Pick>[] = entries.map(e => ({
    label: `${e.lost ? '$(warning) ' : '$(git-commit) '}${e.subject || e.oid.slice(0, 10)}`,
    description: `${e.oid.slice(0, 10)} · ${e.action}`,
    detail: `HEAD@{${e.index}} · ${when(e.time)} · ${e.author}${e.lost ? t(' · 不在任何分支上（只有 reflog 还记得它）', ' · on no branch (only the reflog still has it)') : ''}`,
    value: { oid: e.oid, index: e.index } }));
  const chosen = await vscode.window.showQuickPick(items, { title: t(`找回提交（reflog）· ${path.basename(repo.root)}`, `Find Lost Commits (reflog) · ${path.basename(repo.root)}`),
    placeHolder: lost ? t(`HEAD 去过的位置，最新的在前。${lost} 个提交不在任何分支上（⚠）。选一个来找回。`, `Where HEAD has been, newest first. ${lost} commit(s) are on no branch (⚠). Pick one to get it back.`)
      : t('HEAD 去过的位置，最新的在前。选一个来找回。', 'Where HEAD has been, newest first. Pick one to get it back.'),
    ignoreFocusOut: true, matchOnDescription: true, matchOnDetail: true });
  if (!chosen) return;
  const { oid } = chosen.value, short = oid.slice(0, 10);
  type Act = 'branch' | 'compare' | 'reset' | 'copy';
  const act = await pick<Act>([
    { label: t('$(git-branch) 在这里新建分支…', '$(git-branch) New Branch Here…'), description: t('最安全：保住这个提交，什么都不会被改动', 'The safe way: keeps this commit, changes nothing else'), value: 'branch' },
    { label: t('$(diff) 与本地比较', '$(diff) Compare with Local'), description: t('看它和你现在的文件有什么不同', 'See how it differs from your files now'), value: 'compare' },
    { label: t('$(history) 把当前分支重置到这里…', '$(history) Reset Current Branch Here…'), description: t('git reset --keep：保留本地修改，会丢的话 Git 会拒绝', 'git reset --keep: local changes are kept; Git refuses if they would be lost'), value: 'reset' },
    { label: t('$(copy) 复制提交号', '$(copy) Copy Revision Number'), value: 'copy' }], `${short} · ${chosen.label.replace(/^\$\([^)]+\) /, '')}`);
  if (!act) return;
  if (act.value === 'copy') { await vscode.env.clipboard.writeText(oid); void say.info(t(`已复制 ${oid}`, `Copied ${oid}`)); return; }
  if (act.value === 'compare') { await (await import('../diff/compareLocal')).compareWithLocal(host, repo, oid, short); return; }
  if (act.value === 'branch') {
    const name = await ask(t('在这里新建分支', 'New Branch Here'), t('分支名', 'Branch name'), `rescue-${oid.slice(0, 7)}`); if (!name) return;
    const b = await host.runWrite(repo, () => branchAt(repo, name, oid)).finally(() => host.refresh());
    void say.info(t(`已在 ${short} 新建分支 ${b}，这个提交找回来了。`, `Created branch ${b} at ${short}; the commit is safe.`)); return;
  }
  if (!await confirm(t(`把当前分支重置到 ${short}？`, `Reset the current branch to ${short}?`),
    t(`${repo.root}\n当前分支（或分离的 HEAD）移到 ${oid}。本地修改会保留；如果某个修改会被覆盖，Git 会拒绝并且什么都不改。原来的位置仍然记在 reflog 里，可以再找回。`,
      `${repo.root}\nMove the current branch (or detached HEAD) to ${oid}. Local changes are kept; if one would be overwritten, Git refuses and changes nothing. The old position stays in the reflog, so you can come back.`),
    t('重置', 'Reset'))) return;
  await host.runWrite(repo, () => resetKeep(repo, oid)).finally(() => host.refresh());
  void say.info(t(`当前分支已重置到 ${short}。`, `The current branch now points at ${short}.`));
}
export function registerRepoTools(host: Host): void {
  registerAnnotate(host);
  const run = (job: (host: Host) => Promise<void>) => () => job(host).catch(e => void say.error(errorText(e)));
  host.context.subscriptions.push(
    vscode.commands.registerCommand('branchwork.tags', run(tagsCommand)),
    vscode.commands.registerCommand('branchwork.remotes', run(remotesCommand)),
    vscode.commands.registerCommand('branchwork.createPatch', run(createPatchCommand)),
    vscode.commands.registerCommand('branchwork.applyPatch', run(applyPatchCommand)),
    vscode.commands.registerCommand('branchwork.newWorktree', run(newWorktreeCommand)),
    vscode.commands.registerCommand('branchwork.reflog', run(reflogCommand)));
}
