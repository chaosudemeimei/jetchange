import * as vscode from 'vscode';
import * as path from 'node:path';
import type { Host } from '../host';
import { GitError, type Repo } from '../git';
import { gitSections } from './menu';
import { expectCommit, fetchUpstream, pushRequest, pushUpstream } from './remote';
import { branchStatus } from './status';
import { anchor } from '../log/history';
import { display } from './upstream';
import { guardBuffers } from './buffers';
import { compare, comparisonSides } from './compare';
import { changeBranch, UntrackedInTheWay, type Controls } from './operations';
import type { UntrackedOperation } from './untrackedProtocol';
import type { Blocked } from './untrackedDialog';
import { localize, say, uiLocale } from '../i18n';
import { addWorktree } from '../repo/git';
const openUpdateInfo = async (host: Host, ranges: import('./updateInfoData').UpdateRange[]) => (await import('./updateInfo')).showUpdateInfo(host, ranges);
/** Loaded on first use: the dialog module is only needed when files are in the way. */
const showUntracked = async (host: Host, operation: UntrackedOperation, blocked: Blocked[]) => (await import('./untrackedDialog')).showUntracked(host, operation, blocked);
import { current, inProgress, pinRepository, readBranches, recovery, short, type Branch, type Branches, type Operation } from './refs';
import { checkoutRemote, deleteBranch, deleteRemoteBranch, renameBranch } from './manage';
import { runPull } from './pull';
import { prepareUpdate, runUpdate, shortRef, summarize, updateOtherBranch, type UpdateMethod, type UpdateTarget } from './updateAll';

const branchesId = 'jetchange.branches', updateId = 'jetchange.updateProject', menuId = 'jetchange.gitMenu', resolveId = 'jetchange.resolveConflicts';
const label = display;
const filename = (value: string) => (value.split('/').pop() || 'file').replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120) || 'file';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 8000);
const title = (s: Branches) => `${path.basename(s.repo.root)} · ${current(s)}`;
type Item<K> = vscode.QuickPickItem & { value: K };
function pick<K>(items: Item<K>[], heading: string, hint: string) {
  // Shown in the UI language; the chosen item is returned as passed (its value never changes).
  const shown = items.map(i => ({ ...i, label: localize(i.label), ...(i.description ? { description: localize(i.description) } : {}), ...(i.detail ? { detail: localize(i.detail) } : {}) }));
  return vscode.window.showQuickPick(shown, { title: localize(heading), placeHolder: localize(hint), matchOnDescription: true, matchOnDetail: true, ignoreFocusOut: true });
}
function checkEditors(repo: Repo, ignoreUntitled = false): void {
  const dirty = new Set<vscode.Uri>();
  for (const doc of [...vscode.workspace.textDocuments, ...vscode.workspace.notebookDocuments]) if (doc.isDirty && !doc.isClosed) dirty.add(doc.uri);
  for (const group of vscode.window.tabGroups.all) for (const tab of group.tabs) {
    if (!tab.isDirty || !tab.input || typeof tab.input !== 'object') continue;
    for (const key of ['uri', 'modified', 'result']) {
      const uri: unknown = (tab.input as Record<string, unknown>)[key];
      if (uri instanceof vscode.Uri) dirty.add(uri);
    }
  }
  if (!ignoreUntitled && [...dirty].some(uri => uri.scheme === 'untitled')) throw new Error('Save or close unsaved untitled editors first; their worktree cannot be determined.');
  guardBuffers(repo.root, [...dirty].filter(uri => ['file', 'vscode-remote', 'vscode-notebook-cell'].includes(uri.scheme)).map(uri => uri.fsPath));
}
interface Session { host: Host; repo: Repo; check(): void; ui: Controls }
async function showRecovery(session: Session, op: Operation, error?: string): Promise<void> {
  session.check();
  const open = 'Resolve Conflicts';
  const answer = await say.warn(`${error ? error + '\n' : ''}${session.repo.root}\n${recovery(op)}`, open);
  if (answer === open) { session.check(); await vscode.commands.executeCommand(resolveId); }
}
async function interact<T>(host: Host, task: (session: Session) => Promise<T>, options: { root?: string; repo?: Repo; refsOnly?: boolean; remote?: boolean } = {}): Promise<T | undefined> {
  if (options.root !== undefined && host.repo?.root !== options.root) throw new Error('The active repository is not the one that was committed. Nothing was pushed.');
  const repo = options.repo ?? host.repo ?? await host.selectRepo(); if (!repo) return;
  const pin = pinRepository(host, repo), check = pin.check;
  const ui: Controls = {
    guard: () => { check(); if (!options.refsOnly) checkEditors(repo); }, write: (r, job) => host.runWrite(r, job), refresh: () => host.refresh(),
    confirm: async p => await say.warn(p.title, { modal: true, detail: p.detail }, p.button) === p.button,
    askSafe: typeof vscode.workspace.getConfiguration === 'function' ? vscode.workspace.getConfiguration('jetchange.confirm').get<boolean>('safeOperations', false) : undefined
  };
  const session = { host, repo, check, ui };
  try { check(); return await task(session); }
  catch (e) {
    host.refresh();
    const op = pin.active() ? await inProgress(repo).catch(() => undefined) : undefined;
    const detail = options.remote && e instanceof GitError ? 'Git could not verify or complete the operation. Check the repository, upstream configuration and Git hooks before retrying.' : message(e);
    if (op && pin.active()) await showRecovery(session, op, detail === recovery(op) ? undefined : detail);
    else void say.error(detail);
  } finally { pin.dispose(); }
}
async function showComparison(ctx: Session, s: Branches, target: Branch): Promise<void> {
  const c = await compare(s, target.ref); ctx.check();
  const direction = `${current(s)} @ ${short(c.left)} → ${target.name} @ ${short(c.right)}`;
  if (!c.changes.length) { void say.info(`No changed files: ${direction}.`); return; }
  const file = await pick(c.changes.map((f, index) => ({ label: label(f.after), description: f.status, detail: f.before === f.after ? undefined : `From ${label(f.before)}`, value: index })),
    `Compare: ${direction}`, `${c.changes.length} changed paths · choose one to open its commit-to-commit diff`);
  if (!file) return;
  ctx.check(); const [left, right] = await comparisonSides(c, file.value); ctx.check();
  const f = c.changes[file.value];
  await vscode.commands.executeCommand('vscode.diff', ctx.host.textUri(filename(f.before), left), ctx.host.textUri(filename(f.after), right), `${label(f.after)} (${direction})`, { preview: true });
}
function inform(result: string | undefined): void { if (result) void say.info(result); }
/**
 * Run a merge, rebase, checkout or update. If untracked files are in the way, show IDEA's
 * "Untracked Files Preventing …" dialog; when the user has deleted or moved them, run the operation again.
 */
async function movable<T>(ctx: Session, operation: UntrackedOperation, run: () => Promise<T>): Promise<T | undefined> {
  for (;;) {
    try { return await run(); }
    catch (e) {
      if (!(e instanceof UntrackedInTheWay)) throw e;
      ctx.check();
      const choice = await showUntracked(ctx.host, operation, [{ repo: ctx.repo, branch: e.branch, paths: e.paths, incoming: e.incoming }]);
      ctx.host.refresh();
      if (choice !== 'continue') return;
      ctx.check();
    }
  }
}/** Unsaved text documents inside one of these worktrees. Untitled buffers are not files Git could overwrite. */
function unsavedIn(roots: readonly Repo[]): vscode.TextDocument[] {
  return vscode.workspace.textDocuments.filter(doc => doc.isDirty && !doc.isClosed && doc.uri.scheme === 'file' && roots.some(repo => {
    try { guardBuffers(repo.root, [doc.uri.fsPath]); return false; } catch { return true; }
  }));
}
/** Local tracking state per local branch, e.g. "behind 22" (from the last fetch; no network). */
async function tracking(repo: Repo): Promise<Map<string, string>> {
  const raw = await repo.run(['for-each-ref', '--format=%(refname)%00%(upstream:track,nobracket)', 'refs/heads/'], { maxBytes: 1 << 20 }).catch(() => '');
  return new Map(raw.split(/\r?\n/).filter(Boolean).map(l => l.split('\0') as [string, string]));
}
const excludedKey = 'jetchange.update.excluded', othersKey = 'jetchange.update.otherBranches';
type RepoChoice = Item<UpdateTarget | 'others'>;
/**
 * The "box" that chooses which repositories Update Project covers (all by default, the last choice is remembered
 * per workspace), and whether other local branches are fast-forwarded too.
 */
async function chooseRepositories(host: Host, ready: readonly UpdateTarget[], skipped: readonly { name: string; text: string }[]): Promise<{ targets: UpdateTarget[]; otherBranches: boolean } | undefined> {
  const state = host.context.workspaceState, excluded = new Set(state.get<string[]>(excludedKey, []));
  const fallback = vscode.workspace.getConfiguration('jetchange.update').get<boolean>('otherBranches', true);
  const otherDefault = state.get<boolean>(othersKey, fallback);
  const tracks = await Promise.all(ready.map(t => tracking(t.repo)));
  const note = (m: Map<string, string>, ref: string) => { const v = m.get(ref); return v ? ` (${v})` : ''; };
  const items: RepoChoice[] = ready.map((t, i) => ({
    label: `$(repo) ${display(t.name)}`, value: t, picked: !excluded.has(t.repo.root),
    description: `${display(shortRef(t.s.branch))} ← ${display(shortRef(t.u.ref))}${note(tracks[i], t.s.branch)}`,
    detail: t.others.length ? `Other local branches: ${t.others.map(b => `${display(shortRef(b.local))}${note(tracks[i], b.local)}`).join(', ')}` : undefined
  }));
  const anyOthers = ready.some(t => t.others.length);
  if (anyOthers) items.push({ label: 'Options', kind: vscode.QuickPickItemKind.Separator, value: 'others' },
    { label: '$(git-branch) Also update other local branches (fast-forward only)', value: 'others', picked: otherDefault,
      detail: 'Like IDEA\'s Update on a branch that is not checked out (git fetch origin master:master). No checkout, no merge; diverged branches are left alone.' });
  const skippedText = skipped.length ? ` · Skipped: ${skipped.map(o => `${o.name} (${o.text})`).join('; ')}` : '';
  const picked = await vscode.window.showQuickPick(items, {
    title: 'Update Project: choose repositories', canPickMany: true, ignoreFocusOut: true, matchOnDescription: true,
    placeHolder: `Each checked repository: fetch, then update its current branch from its upstream${skippedText}`
  });
  if (!picked) return;
  const targets = picked.map(p => p.value).filter((v): v is UpdateTarget => v !== 'others');
  const otherBranches = anyOthers ? picked.some(p => p.value === 'others') : otherDefault;
  await state.update(excludedKey, ready.filter(t => !targets.includes(t)).map(t => t.repo.root));
  if (anyOthers) await state.update(othersKey, otherBranches);
  if (!targets.length) { void say.info('Update Project: no repository was selected. Nothing was changed.'); return; }
  return { targets, otherBranches };
}
const redact = (text: string) => text.replace(/(\w+:\/\/)[^@\s/]+@/g, '$1***@').replace(/\b(gh[pousr]_|github_pat_)[A-Za-z0-9_]+/g, '***');
/**
 * IntelliJ IDEA "Update Project": fetch and update EVERY repository in the workspace in one go.
 * One dialog (Merge / Rebase), a progress notification, then a summary that names each repository.
 */
async function updateAll(host: Host): Promise<void> {
  if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace first.');
  const repos = [...host.repos];
  if (!repos.length) { void say.info('Update Project: no Git repository is open in this workspace.'); return; }
  const { ready, skipped } = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Update Project: checking repositories…' }, () => prepareUpdate(repos));
  if (!ready.length) {
    void say.warn(`Update Project: nothing to update. ${skipped.map(o => `${o.name}: ${o.text}`).join(' · ')}`, { modal: true });
    return;
  }
  const chosen = await chooseRepositories(host, ready, skipped);
  if (!chosen) return;
  const { targets, otherBranches } = chosen;
  const unsaved = unsavedIn(targets.map(t => t.repo));
  const preferred = vscode.workspace.getConfiguration('jetchange.update').get<string>('method', 'merge') === 'rebase' ? 'rebase' : 'merge';
  const buttons = [...(preferred === 'rebase' ? ['Rebase', 'Merge'] : ['Merge', 'Rebase']), 'Reset to Remote…'];
  const others = (t: UpdateTarget) => otherBranches && t.others.length ? `; also fast-forward ${t.others.map(b => shortRef(b.local)).join(', ')}` : '';
  const detail = [
    ...targets.map(t => `• ${t.name}: ${shortRef(t.s.branch)} ← ${display(shortRef(t.u.ref))}${others(t)}`),
    ...skipped.map(o => `• ${o.name}: skipped — ${o.text}`), '',
    'Like IntelliJ IDEA: fetch, then bring the CURRENT branch of each repository up to date with ITS OWN upstream (git pull).',
    'It does not merge one branch into another (e.g. master into feature); use Git → Merge… for that.',
    'If the current branch also has local commits:',
    '  Merge — merge the incoming commits into it (git pull --no-rebase).',
    '  Rebase — replay your local commits on top of them (git pull --rebase).',
    '  Reset to Remote — drop local commits and make the branch exactly the remote one (a backup ref keeps them).',
    ...(otherBranches ? ['Other local branches are only fast-forwarded (like IDEA\'s branch Update); diverged ones are left alone.'] : []),
    'Local changes stay in place; changes in files the update touches are stashed and re-applied. Nothing is pushed.',
    ...(unsaved.length ? ['', `${unsaved.length} unsaved file(s) in these repositories will be saved first.`] : [])
  ].join('\n');
  const choice = await say.info(`Update ${targets.length === 1 ? targets[0].name : `${targets.length} repositories`}?`, { modal: true, detail }, ...buttons);
  if (!choice) return;
  for (const doc of unsaved) if (!await doc.save()) throw new Error(`Could not save ${doc.uri.fsPath}. Nothing was updated.`);
  const method: UpdateMethod = choice === 'Rebase' ? 'rebase' : choice === 'Merge' ? 'merge' : 'reset';
  if (method === 'reset') {
    // Second confirmation that names what is dropped (local commits only; changes in files are kept).
    const lines = await Promise.all(targets.map(async t => {
      const ahead = Number((await t.repo.run(['rev-list', '--count', `${t.u.target.oid}..${t.s.head}`]).catch(() => '0')).trim());
      return `• ${t.name}: ${shortRef(t.s.branch)} → ${display(shortRef(t.u.ref))}${ahead ? ` — drops ${ahead} local commit(s)` : ''}`;
    }));
    const yes = 'Reset to Remote';
    if (await say.warn('Reset to the remote branch?', { modal: true, detail: `${lines.join('\n')}\n\nAfter fetching, each current branch is moved to its remote branch (git reset --keep). Dropped commits stay reachable under refs/branchwork/backup/. Local changes in files are kept; if they would be overwritten, that repository is skipped.` }, yes) !== yes) return;
  }
  const controls = { write: <T>(repo: Repo, job: () => Promise<T>) => host.runWrite(repo, job, { anyOpenRepo: true }), guard: (repo: Repo) => checkEditors(repo, true) };
  let done = 0;
  const outcomes = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Update Project' }, async progress => {
    progress.report({ message: `fetching ${targets.map(t => t.name).join(', ')}…` });
    return Promise.all(targets.map(async t => {
      const outcome = await runUpdate(t, { method, otherBranches }, controls);
      progress.report({ message: `${++done}/${targets.length} · ${t.name}: ${outcome.kind}`, increment: 100 / targets.length });
      return outcome;
    }));
  });
  host.refresh();
  // IDEA opens the Update Info tab with the commits that arrived (jetchange.update.showInfo).
  const ranges = outcomes.filter(o => o.range).map(o => ({ repo: o.repo, branch: shortRef(targets.find(t => t.repo === o.repo)?.s.branch ?? ''), from: o.range!.from, to: o.range!.to }));
  if (ranges.length && vscode.workspace.getConfiguration('jetchange.update').get<boolean>('showInfo', true)) void openUpdateInfo(host, ranges);
  const all = [...outcomes, ...skipped], { title, lines, worst } = summarize(all);
  host.log(`[${new Date().toLocaleString()}] ${title} — ${method}`);
  for (const line of lines) host.log(`  ${line}`);
  for (const o of outcomes) {
    const git = o.cause instanceof Error && o.cause.cause instanceof GitError ? o.cause.cause : o.cause instanceof GitError ? o.cause : undefined;
    if (git?.stderr) host.log(`  ${o.name} (Git): ${redact(git.stderr.trim()).slice(0, 2000)}`);
  }
  const text = `${title}. ${lines.join(' · ')}`;
  const blocked = outcomes.filter((o): o is typeof o & { cause: UntrackedInTheWay } => o.kind === 'failed' && o.cause instanceof UntrackedInTheWay);
  if (blocked.length) {
    // Like IDEA: show the files in the way right away; once they are deleted or moved, update again.
    const choice = await showUntracked(host, 'update', blocked.map(o => ({ repo: o.repo, branch: o.cause.branch, paths: o.cause.paths, incoming: o.cause.incoming })));
    host.refresh();
    if (choice === 'continue') { await updateAll(host); return; }
  }
  const viewCommits = uiLocale() === 'zh-cn' ? '查看拉下来的提交' : 'View Incoming Commits';
  const actions = [...(ranges.length ? [viewCommits] : []), worst === 'conflict' ? 'Resolve Conflicts' : 'Show Git Log', 'Details'];
  const answer = worst === 'conflict' || worst === 'failed' ? await say.warn(text, ...actions) : await say.info(text, ...actions);
  if (answer === viewCommits) { await openUpdateInfo(host, ranges); return; }
  if (answer === 'Details') host.showOutput?.();
  else if (answer === 'Show Git Log') await vscode.commands.executeCommand('jetchange.showLog');
  else if (answer === 'Resolve Conflicts') {
    const conflict = outcomes.find(o => o.kind === 'conflict');
    if (conflict && conflict.repo !== host.repo) await host.selectRepo(conflict.repo);
    await vscode.commands.executeCommand(resolveId);
  }
}
async function create(ctx: Session, s: Branches): Promise<void> {
  ctx.check(); if (s.operation) throw new Error(recovery(s.operation));
  const name = await vscode.window.showInputBox({ title: `Create and switch: ${title(s)}`, prompt: 'New local branch name', ignoreFocusOut: true });
  if (!name) return; ctx.check(); inform(await changeBranch(s, { kind: 'create', name }, ctx.ui));
}
async function chooseRepository(host: Host, title: string): Promise<Repo | undefined> {
  if (host.repos.length < 2) return host.repo ?? await host.selectRepo();
  const zh = uiLocale() === 'zh-cn';
  const items = await Promise.all(host.repos.map(async repo => ({
    label: display(path.basename(repo.root)), detail: display(repo.root), value: repo,
    description: await anchor(repo).then(a => `${zh ? '当前分支' : 'Current'}: ${display(current(a))}`, () => zh ? '当前分支：未知' : 'Current: unknown')
  })));
  const choice = await vscode.window.showQuickPick(items, { title: localize(title), matchOnDetail: true, matchOnDescription: true, ignoreFocusOut: true });
  if (!choice) return;
  if (!host.repos.includes(choice.value)) throw new Error('The selected repository is no longer open.');
  if (choice.value !== host.repo && await host.selectRepo(choice.value) !== choice.value) return;
  return choice.value;
}
async function mergeIntoCurrent(host: Host): Promise<void> {
  const repo = await chooseRepository(host, 'Merge into Current Branch: Choose Repository');
  if (repo) await interact(host, ctx => chooseTarget(ctx, 'merge'), { repo });
}
async function chooseTarget(ctx: Session, kind: 'merge' | 'rebase'): Promise<void> {
  const s = await readBranches(ctx.repo); ctx.check();
  if (s.operation) throw new Error(recovery(s.operation));
  if (!s.branch || !s.head) throw new Error('Check out a local branch with an initial commit first.');
  const sources = s.refs.filter(b => b.ref !== s.branch);
  if (kind === 'merge') {
    const rank = (b: Branch) => b.ref === 'refs/heads/master' ? 0 : b.ref === 'refs/heads/main' ? 1 : 2;
    sources.sort((a, b) => rank(a) - rank(b));
  }
  const targets = sources.map(b => ({ label: label(b.name), description: `${b.kind === 'local' ? 'Local' : 'Remote-tracking'} · ${short(b.oid)}`, detail: display(b.ref), value: b.ref }));
  if (!targets.length) throw new Error('No other local or remote-tracking branch is available. Create a branch or fetch the intended ref with Git first.');
  const heading = kind === 'merge' ? `Merge into ${display(s.repo.root)} · ${current(s)}` : `Rebase ${title(s)}`;
  const hint = kind === 'merge' ? `Choose the source branch to merge into ${current(s)}` : 'Choose the base onto which to replay current';
  const choice = await pick(targets, heading, hint);
  if (!choice) return; ctx.check(); inform(await movable(ctx, kind, () => changeBranch(s, { kind, ref: choice.value }, ctx.ui)));
}
async function branchPicker(ctx: Session): Promise<void> {
  const s = await readBranches(ctx.repo); ctx.check();
  const items: Item<'create' | 'update' | 'recovery' | Branch>[] = s.operation ? [
    { label: `$(warning) Git ${s.operation} in progress…`, description: 'Recovery steps and Resolve Conflicts', value: 'recovery' }
  ] : [
    { label: '$(add) New Branch and Switch…', description: 'Create at the displayed HEAD', value: 'create' },
    { label: '$(arrow-down) Update Project…', description: 'All repositories · fetch, then fast-forward, merge or rebase', value: 'update' }
  ];
  for (const b of s.refs) {
    const here = b.ref === s.branch;
    items.push({ label: `${here ? '$(check) ' : ''}${label(b.name)}`, description: `${here ? 'Current · ' : ''}${b.kind === 'local' ? 'Local' : 'Remote-tracking'} · ${short(b.oid)}`, value: b });
  }
  const choice = await pick(items, `Branches: ${title(s)}`, 'Choose a branch to compare or act on, or select a project action');
  if (!choice) return; ctx.check();
  const b = choice.value;
  if (b === 'recovery') { await showRecovery(ctx, s.operation!); return; }
  if (b === 'update') { await updateAll(ctx.host); return; }
  if (b === 'create') { await create(ctx, s); return; }
  if (b.ref === s.branch) { await currentBranchActions(ctx, s); return; }
  type Action = 'switch' | 'compare' | 'merge' | 'rebase' | 'update' | 'updateMerge' | 'checkoutRemote' | 'pullMerge' | 'pullRebase' | 'rename' | 'delete' | 'deleteRemote' | 'worktree'
  | 'createFrom' | 'checkoutRebase' | 'newWorktree' | 'track';
  const actions: Item<Action>[] = [];
  const here = label(current(s)), there = label(b.name);
  const remoteUpstream = b.kind === 'local' && !!b.upstream && b.upstream.remote !== '.';
  const track = remoteUpstream ? (await tracking(ctx.repo)).get(b.ref) : undefined;
  const behind = !!track && /behind/.test(track), trackNote = track ? ` · ${track} (last fetch)` : '';
  const slash = b.name.indexOf('/'), remoteName = b.kind === 'remote' ? b.name.slice(0, slash) : '', remoteBranch = b.kind === 'remote' ? b.name.slice(slash + 1) : '';
  if (!s.operation && b.kind === 'local') actions.push({ label: 'Checkout', description: 'Switch to this local branch', value: 'switch' });
  if (!s.operation && b.kind === 'remote') actions.push({ label: 'Checkout', description: `New local branch '${label(remoteBranch)}' that tracks ${there}`, value: 'checkoutRemote' });
  if (!s.operation) actions.push({ label: `New Branch from '${there}'…`, description: 'Create a new local branch here and switch to it', value: 'createFrom' });
  if (!s.operation && b.kind === 'local' && s.branch && s.head) actions.push({ label: `Checkout and Rebase onto '${here}'`, description: `Switch to ${there}, then replay its commits onto ${here}`, value: 'checkoutRebase' });
  if (!s.operation && remoteUpstream) actions.push({ label: '$(arrow-down) Update', description: `Fetch ${label(shortRef(b.upstream!.ref))}, then fast-forward ${there}${trackNote}`, detail: 'Like IDEA (git fetch origin master:master). No checkout; a diverged branch is left alone.', value: 'update' });
  if (!s.operation && s.branch && s.head) {
    if (remoteUpstream) actions.push({ label: `Update '${there}', then Merge into '${here}'`, description: behind ? `${there} is ${track}` : undefined, detail: `The usual "sync my branch with ${there}" in one step`, value: 'updateMerge' });
    if (b.kind === 'remote') actions.push({ label: `Pull into '${here}' Using Merge`, description: `Fetch ${there}, then merge it`, value: 'pullMerge' }, { label: `Pull into '${here}' Using Rebase`, description: `Fetch ${there}, then rebase onto it`, value: 'pullRebase' });
    actions.push({ label: `Merge '${there}' into '${here}'`, description: behind ? `warning: local ${there} is ${track}; Update it first or merge ${label(shortRef(b.upstream!.ref))}` : undefined, value: 'merge' },
      { label: `Rebase '${here}' onto '${there}'`, value: 'rebase' });
  }
  if (s.head) actions.push({ label: `Compare with '${here}'`, detail: `${current(s)} (left) → ${b.name} (right)`, value: 'compare' });
  actions.push({ label: 'Show Diff with Working Tree', detail: `${b.name} (left) → your working files (right, editable)`, value: 'worktree' });
  if (!s.operation) actions.push({ label: `New Worktree from '${there}'…`, description: 'Check it out (or a new branch from it) in another folder', value: 'newWorktree' });
  if (!s.operation && b.kind === 'local') actions.push({ label: 'Track Branch…', description: b.upstream && b.upstream.remote !== '.' ? `Now: ${label(shortRef(b.upstream.ref))}` : 'Not tracking a remote branch', value: 'track' });
  if (!s.operation && b.kind === 'local') actions.push({ label: 'Rename…', value: 'rename' }, { label: '$(trash) Delete', value: 'delete' });
  if (!s.operation && b.kind === 'remote') actions.push({ label: '$(trash) Delete Remote Branch…', description: `git push ${label(remoteName)} --delete ${label(remoteBranch)}`, value: 'deleteRemote' });
  if (!actions.length) { void say.info('No action is available for this branch until HEAD has a commit.'); return; }
  const action = await pick(actions, `${b.ref} @ ${short(b.oid)}`, `Current checkout: ${title(s)}`);
  if (!action) return; ctx.check();
  const write = <T>(job: () => Promise<T>) => ctx.host.runWrite(ctx.repo, job).finally(() => ctx.host.refresh());
  if (action.value === 'compare') { await showComparison(ctx, s, b); return; }
  if (action.value === 'worktree') { await (await import('../diff/compareLocal')).compareWithLocal(ctx.host, ctx.repo, b.ref, b.name); return; }
  if (action.value === 'checkoutRemote') {
    const name = await vscode.window.showInputBox({ title: `Checkout ${b.name}`, prompt: 'New local branch name (it will track the remote branch)', value: remoteBranch, ignoreFocusOut: true });
    if (!name) return; ctx.check();
    inform(`Switched to ${await write(() => checkoutRemote(ctx.repo, b.name, name))}, tracking ${b.name}.`); return;
  }
  if (action.value === 'pullMerge' || action.value === 'pullRebase') {
    const rebase = action.value === 'pullRebase';
    const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Pull ${b.name}` },
      () => write(async () => runPull(await readBranches(ctx.repo), { remote: remoteName, branch: remoteBranch, rebase, ffOnly: false, noFf: false, squash: false, noCommit: false, noVerify: false })));
    if (r.kind === 'conflict') { if (await say.warn(r.text, 'Resolve Conflicts') === 'Resolve Conflicts') await vscode.commands.executeCommand(resolveId); return; }
    inform(r.text); return;
  }
  if (action.value === 'createFrom') {
    const name = await vscode.window.showInputBox({ title: localize(`New Branch from '${there}'`), prompt: localize('New branch name'), value: b.kind === 'remote' ? remoteBranch : '', ignoreFocusOut: true });
    if (!name) return; ctx.check();
    const result = await movable(ctx, 'checkout', () => changeBranch(s, { kind: 'create', name, from: b.ref }, ctx.ui)); if (result) inform(result); return;
  }
  if (action.value === 'checkoutRebase') {
    const result = await movable(ctx, 'rebase', () => changeBranch(s, { kind: 'checkoutRebase', ref: b.ref }, ctx.ui)); if (result) inform(result); return;
  }
  if (action.value === 'newWorktree') {
    const [parent] = await vscode.window.showOpenDialog({ title: localize('Choose the parent folder of the new worktree'), canSelectFiles: false, canSelectFolders: true, defaultUri: vscode.Uri.file(path.dirname(ctx.repo.root)), openLabel: localize('Use This Folder') }) ?? [];
    if (!parent) return;
    const own = b.kind === 'local' && b.ref !== s.branch;
    const how = own ? await pick<'existing' | 'new'>([{ label: `Check out '${there}'`, value: 'existing' }, { label: `New branch from '${there}'…`, value: 'new' }], localize(`New Worktree from '${there}'`), '') : { value: 'new' as const };
    if (!how) return;
    const name = how.value === 'existing' ? b.name : await vscode.window.showInputBox({ title: localize(`New Worktree from '${there}'`), prompt: localize('New branch name'), value: b.kind === 'remote' ? remoteBranch : `${b.name}-worktree`, ignoreFocusOut: true });
    if (!name) return; ctx.check();
    const dir = path.join(parent.fsPath, `${path.basename(ctx.repo.root)}-${name.replace(/[\\/:*?"<>|]+/g, '-')}`);
    await write(() => addWorktree(ctx.repo, dir, name, how.value === 'new', how.value === 'new' ? b.oid : undefined));
    const open = localize('Open in New Window');
    if (await say.info(`Created worktree ${dir}`, open) === open) await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dir), { forceNewWindow: true });
    return;
  }
  if (action.value === 'track') {
    type Track = { name: string } | 'none';
    const now = b.upstream && b.upstream.remote !== '.' ? shortRef(b.upstream.ref) : '';
    const items: Item<Track>[] = s.refs.filter(r => r.kind === 'remote' && !/\/HEAD$/.test(r.name)).map(r => ({ label: `${r.name === now ? '$(check) ' : ''}${r.name}`, value: { name: r.name } }));
    items.push({ label: '$(circle-slash) Stop Tracking', description: localize('git branch --unset-upstream'), value: 'none' });
    const choice = await pick(items, localize(`Track Branch: ${there}`), now ? `Now: ${now}` : 'Not tracking a remote branch');
    if (!choice) return; ctx.check();
    const v = choice.value, args = v === 'none' ? ['branch', '--unset-upstream', '--', b.name] : ['branch', `--set-upstream-to=${v.name}`, '--', b.name];
    const r = await write(() => ctx.repo.result(args, { accept: [1, 128] }));
    if (r.code !== 0 && !(v === 'none' && !now)) throw new Error(r.stderr.trim() || 'Could not change the tracked branch.');
    inform(v === 'none' ? `${b.name} no longer tracks a remote branch.` : `${b.name} now tracks ${v.name}.`); return;
  }
  if (action.value === 'rename') {
    const name = await vscode.window.showInputBox({ title: `Rename ${b.name}`, prompt: 'New branch name', value: b.name, ignoreFocusOut: true });
    if (!name || name === b.name) return; ctx.check();
    inform(`Renamed ${b.name} to ${await write(() => renameBranch(ctx.repo, b.name, name))}.`); return;
  }
  if (action.value === 'delete') {
    if (await say.warn(`Delete branch ${b.name}?`, { modal: true, detail: 'Only the local branch is deleted. Its commits stay reachable from other branches and the reflog.' }, 'Delete') !== 'Delete') return;
    ctx.check();
    if (await write(() => deleteBranch(ctx.repo, b.name, false)) === 'unmerged') {
      if (await say.warn(`${b.name} is not fully merged. Delete it anyway?`, { modal: true, detail: 'Its commits that are not on any other branch can then only be found in the reflog.' }, 'Delete Anyway') !== 'Delete Anyway') return;
      await write(() => deleteBranch(ctx.repo, b.name, true));
    }
    inform(`Deleted branch ${b.name}.`); return;
  }
  if (action.value === 'deleteRemote') {
    if (await say.warn(`Delete ${remoteBranch} on ${remoteName}?`, { modal: true, detail: `The branch is deleted on the server for everyone (git push ${remoteName} --delete ${remoteBranch}). Local branches are not changed.` }, 'Delete Remote Branch') !== 'Delete Remote Branch') return;
    ctx.check();
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Delete ${b.name}` }, () => write(() => deleteRemoteBranch(ctx.repo, remoteName, remoteBranch)));
    inform(`Deleted ${remoteBranch} on ${remoteName}.`); return;
  }
  if (action.value === 'update' || action.value === 'updateMerge') {
    const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Update ${there}` },
      () => updateOtherBranch(ctx.repo, b.ref, { write: (repo, job) => ctx.host.runWrite(repo, job), guard: () => ctx.check() }));
    ctx.host.refresh();
    if (r.kind === 'skipped') { void say.warn(r.text); return; }
    if (action.value === 'update') { void say.info(r.text); return; }
    ctx.check();
    const fresh = await readBranches(ctx.repo); ctx.check();
    const merged = await movable(ctx, 'merge', () => changeBranch(fresh, { kind: 'merge', ref: b.ref }, ctx.ui));
    if (merged) void say.info(`${r.text} ${merged}`);
    return;
  }
  const kind = action.value;
  const result = await movable(ctx, kind === 'switch' ? 'checkout' : kind, () => changeBranch(s, { kind, ref: b.ref }, ctx.ui)); if (result) void say.info(result);
}
/** IDEA's popup for the current branch: Push, Pull, New Branch from here, Rename, Show Log. */
async function currentBranchActions(ctx: Session, s: Branches): Promise<void> {
  const name = current(s);
  const action = await pick<'push' | 'pull' | 'create' | 'rename' | 'log'>([
    { label: '$(repo-push) Push…', value: 'push' }, { label: '$(repo-pull) Pull…', value: 'pull' },
    { label: '$(add) New Branch from Here…', value: 'create' }, { label: 'Rename…', value: 'rename' }, { label: '$(git-commit) Show in Git Log', value: 'log' }
  ], `${name} (current) @ ${short(s.head)}`, title(s));
  if (!action) return; ctx.check();
  if (action.value === 'push') await vscode.commands.executeCommand('jetchange.push');
  else if (action.value === 'pull') await vscode.commands.executeCommand('jetchange.pull');
  else if (action.value === 'create') await create(ctx, s);
  else if (action.value === 'log') await vscode.commands.executeCommand('jetchange.showLog');
  else {
    const next = await vscode.window.showInputBox({ title: `Rename ${name}`, prompt: 'New branch name', value: name, ignoreFocusOut: true });
    if (!next || next === name) return; ctx.check();
    inform(`Renamed ${name} to ${await ctx.host.runWrite(ctx.repo, () => renameBranch(ctx.repo, name, next)).finally(() => ctx.host.refresh())}.`);
  }
}async function gitMenu(host: Host): Promise<void> {
  const repo = host.repo, pin = repo && pinRepository(host, repo);
  try {
    const items: Item<string>[] = [];
    // IDEA shows the operation in progress first, with Continue / Abort (here: in the Conflicts dialog).
    const op = repo ? await inProgress(repo).catch(() => undefined) : undefined;
    if (op && ['merge', 'rebase', 'cherry-pick', 'revert'].includes(op)) items.push({ label: op, kind: vscode.QuickPickItemKind.Separator, value: '' },
      { label: ` Git ${op} in progress: Conflicts, Continue, Skip, Abort…`, value: resolveId });
    for (const section of gitSections(!!repo, process.platform === 'darwin')) {
      items.push({ label: section.label, kind: vscode.QuickPickItemKind.Separator, value: '' }, ...section.actions);
    }
    const action = await pick(items, repo ? `Git: ${display(repo.root)}` : 'Git', repo ? 'Choose a Git action' : 'Select or clone a repository');
    if (!action?.value) return; pin?.check();
    await vscode.commands.executeCommand(action.value);
  } finally { pin?.dispose(); }
}

export function registerBranches(host: Host): void {
  const status = vscode.window.createStatusBarItem(branchesId, vscode.StatusBarAlignment.Left, 50);
  status.name = 'JetChange Current Branch and Repository'; status.command = branchesId;
  const menu = vscode.window.createStatusBarItem(menuId, vscode.StatusBarAlignment.Left, 51);
  menu.name = 'JetChange Menu'; menu.text = '$(source-control) Git'; menu.command = menuId;
  menu.tooltip = 'Open Git Menu'; menu.accessibilityInformation = { label: 'Open Git Menu' }; menu.show();

  let generation = 0, previous: Repo | undefined, running = false, disposed = false, timer: ReturnType<typeof setTimeout> | undefined, retry: ReturnType<typeof setTimeout> | undefined;
  // Coalesce host events, including events during a slow read. Never poll or paint a previous worktree.
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { timer = undefined; void paint(); }, 160); };
  async function paint() {
    const epoch = generation, repo = host.repo;
    if (running || disposed || !repo) return;
    running = true;
    try {
      const a = await branchStatus(repo);
      if (epoch !== generation || repo !== host.repo || disposed) return;
      const c = a.counts, prefix = c?.limited ? '≥' : '';
      const counts = c ? ` ↑${prefix}${c.ahead} ↓${prefix}${c.behind}` : a.upstream ? ' ↑? ↓?' : '';
      const tracking = a.upstream ? `${display(a.upstream)} · ${c ? `${prefix}${c.ahead} ahead, ${prefix}${c.behind} behind${c.limited ? ' (bounded estimate)' : ''}` : 'counts unavailable'}` : 'No upstream';
      status.text = `$(git-branch) ${label(current(a))}${counts} · ${label(path.basename(repo.root))}`;
      status.tooltip = `${display(repo.root)}\n${display(a.branch) || 'Detached HEAD'} @ ${a.head || 'no commits'}\n${tracking} (local tracking data)\nOpen Branches`;
      status.accessibilityInformation = { label: `${display(current(a))}, ${tracking}, open branches` }; status.show();
    } catch (e) {
      // Keep the branch on screen: a slow or failed read is no reason to hide it. Try again shortly.
      if (epoch !== generation || disposed) return;
      host.log?.(`Branch status: ${e instanceof Error ? e.message : String(e)}`);
      if (!status.text) { status.text = `$(git-branch) ${label(path.basename(repo.root))}`; status.tooltip = display(repo.root); status.show(); }
      if (!retry) retry = setTimeout(() => { retry = undefined; if (!disposed && host.repo === repo) schedule(); }, 5000);
    }
    finally { running = false; if (!disposed && epoch !== generation && host.repo && !timer) schedule(); }
  }
  const refresh = () => {
    generation++; clearTimeout(timer); timer = undefined;
    // Another repository: show its name at once (the branch follows in a moment) instead of an empty slot.
    if (!host.repo) status.hide();
    else if (previous !== host.repo) { status.text = `$(git-branch) … · ${label(path.basename(host.repo.root))}`; status.tooltip = display(host.repo.root); status.show(); }
    previous = host.repo;
    if (host.repo) schedule();
  };
  const subs = host.context.subscriptions;
  subs.push(status, menu, (host.onDidChangeHistory ?? host.onDidChange)(refresh), { dispose: () => { disposed = true; generation++; clearTimeout(timer); clearTimeout(retry); } });
  function register<T>(id: string, task: (...args: unknown[]) => Promise<T>, failure?: T) {
    subs.push(vscode.commands.registerCommand(id, (...args: unknown[]) => task(...args).catch(e => { void say.error(message(e)); return failure; })));
  }
  register(menuId, () => gitMenu(host));
  register(branchesId, () => interact(host, branchPicker));
  register('jetchange.newBranch', async () => { const repo = await chooseRepository(host, 'New Branch: Choose Repository'); if (repo) await interact(host, async ctx => create(ctx, await readBranches(ctx.repo)), { repo }); });
  register('jetchange.mergeBranch', () => mergeIntoCurrent(host));
  register('jetchange.rebaseBranch', async () => { const repo = await chooseRepository(host, 'Rebase: Choose Repository'); if (repo) await interact(host, ctx => chooseTarget(ctx, 'rebase'), { repo }); });
  register(updateId, () => updateAll(host));
  // IDEA's Pull dialog: repository, remote, branch and options (--rebase, --ff-only, --no-ff, --squash, --no-commit, --no-verify).
  register('jetchange.pull', () => interact(host, async ctx => (await import('./pullDialog')).openPull(ctx.host, ctx.repo), { remote: true }));
  register('jetchange.fetch', () => interact(host, async ctx => inform(await fetchUpstream(await readBranches(ctx.repo), ctx.ui)), { refsOnly: true, remote: true }));
  // IDEA's Push dialog: destination, outgoing commits and files, Push Tags, Push / Force Push (with lease).
  register('jetchange.push', async (...args) => {
    const expected = pushRequest(args);
    return await interact(host, async ctx => {
      const s = await readBranches(ctx.repo); expectCommit(s, expected); // a stale commit-and-push handoff never opens any UI
      if (vscode.workspace.getConfiguration?.('jetchange.push').get<string>('dialog', 'idea') === 'compact') {
        const report = await pushUpstream(s, ctx.ui, expected); inform(report?.message); return report?.pushed === true;
      }
      return (await import('./pushDialog')).openPush(ctx.host, ctx.repo, expected?.oid);
    }, { root: expected?.root, refsOnly: true, remote: true }) ?? false;
  }, false);
  refresh();
}
