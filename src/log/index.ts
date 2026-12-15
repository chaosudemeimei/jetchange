import * as vscode from 'vscode';
import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { commitPatch, createTag } from '../repo/git';
import type { Repo } from '../git';
import type { Host } from '../host';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { containing, diffSides, graph, lineHistory, mergeLogs, page, selectCommit, snapshot } from './history';
import type { Selection, Snapshot } from './history';
import { instructions, LogOperations, prepareRebase } from './operations';
import type { Outcome, Plan, Simple } from './operations';
import { guardBuffers } from '../branch/buffers';
import { HEAD_SCOPE, panelRequest, type PanelReply, type PanelRequest, type PanelState } from './panel';
import { MAX_COMMITS, PAGE, type Action, type ChoiceRequest, type Commit, type Recovery, type Ref, type Row } from './protocol';
import { datePresets, EMPTY_FILTERS, filteredHistory, logPreset, presetRange, type LogFilters, type LogPreset } from './filters';
import { SnapshotChoices } from './choices';
import { say } from '../i18n';

const ID = 'branchwork.log';
const abbrev = (id: string) => id.slice(0, 12);
const shortBranch = (ref: string) => ref.replace(/^refs\/heads\//, '') || '(detached HEAD)';
const clipped = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 16000);
async function confirm(title: string, detail: string, button: string): Promise<boolean> {
  return await say.warn(title, { modal: true, detail }, button) === button;
}
function filename(name: string): string {
  // textUri needs a display name/extension, never a path to open from the working tree.
  return (name.split('/').pop() || 'file').replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120) || 'file';
}
function guardEditors(repo: Repo): void {
  // Git status cannot see in-memory edits, including custom editors and notebooks.
  const dirty = new Set<vscode.Uri>();
  for (const doc of [...vscode.workspace.textDocuments, ...vscode.workspace.notebookDocuments]) if (doc.isDirty && !doc.isClosed) dirty.add(doc.uri);
  for (const group of vscode.window.tabGroups.all) for (const tab of group.tabs) {
    if (!tab.isDirty || !tab.input || typeof tab.input !== 'object') continue;
    for (const key of ['uri', 'modified', 'result']) {
      const uri: unknown = (tab.input as Record<string, unknown>)[key];
      if (uri instanceof vscode.Uri) dirty.add(uri);
    }
  }
  if ([...dirty].some(uri => uri.scheme === 'untitled')) throw new Error('Save or close unsaved untitled editors first; their repository cannot be determined.');
  const paths = [...dirty].filter(uri => ['file', 'vscode-remote', 'vscode-notebook-cell'].includes(uri.scheme)).map(uri => uri.fsPath);
  try { guardBuffers(repo.root, paths); }
  catch (cause) { throw new Error('Cannot proceed with unsaved editor changes. Save or close dirty editors in this repository and try again.', { cause }); }
}
function resolveLog(host: Host, operations: LogOperations, view: vscode.WebviewView, onDispose: () => void, handoff: { preset?: LogPreset }): (preset?: LogPreset) => Promise<void> {
  mountView(view.webview, host.context.extensionUri, 'log', 'Git Log', uiLocale());
  let revision = 0, ref = '', search = '', code = false, filters: LogFilters = EMPTY_FILTERS, pinned: { path: string; from: number; to: number } | undefined;
  let commits: Commit[] = [], displayed: Row[] = [], more = false, capped = false;
  let repo: Repo | undefined, snap: Snapshot | undefined, selected: Selection | undefined, plan: Plan | undefined;
  let recovery: Recovery = { label: '' }, ready = false, disposed = false, writing = false;
  let tail = Promise.resolve();
  let choiceCache: SnapshotChoices | undefined, choiceEpoch = 0, waiting: { m: ChoiceRequest; epoch: number } | undefined;
  const send = (m: PanelReply) => { if (!disposed) void view.webview.postMessage(m); };
  const notice = (text: string, error = false) => send({ type: 'notice', rev: revision, text: text.slice(0, 16000), error });
  const queue = (fn: () => Promise<void>) => tail = tail.then(async () => { if (!disposed) await fn(); }).catch((e: unknown) => notice(clipped(e), true));
  const assertCurrent = (target: Repo) => { if (disposed || target !== host.repo || target !== repo) throw new Error('The active repository changed; no action was taken.'); };
  const emit = (queryId?: number) => {
    const now = new Date(), datePreset = datePresets.find(p => { const range = presetRange(p, now); return filters.since === range.since && filters.until === range.until; });
    const state: PanelState = { type: 'state', rev: revision, repo: repo?.root ?? '', head: snap?.head ?? '', branch: snap?.branch ?? '', refs: snap?.refs ?? [], ref, search, filters, datePreset, queryId, rows: displayed, more, capped, recovery, planToken: plan?.token ?? null, ...(pinned ? { pinned } : {}), ...(snap?.me ? { me: snap.me } : {}), ...(code && search ? { code: true } : {}) };
    send(state);
  };
  const emitPlan = () => { if (plan) send({ type: 'plan', rev: revision, token: plan.token, branch: shortBranch(plan.anchor.branch), commits: plan.commits }); };
  /** Commit details by repository, commit and parent: a commit never changes, so clicking back is instant. The
   * branches that contain it depend on the refs and are dropped whenever the refs are read again. */
  const details = new Map<string, { s: Promise<Selection>; branches: Promise<string[]> }>();
  const detailsOf = (target: Repo, commit: Commit, parent: number) => {
    const k = `${target.root}\0${commit.oid}\0${parent}`; let hit = details.get(k);
    if (!hit) {
      hit = { s: selectCommit(target, commit.oid, parent, commit.parents), branches: containing(target, commit.oid) };
      hit.branches.catch(() => { /* optional */ }); hit.s.catch(() => details.delete(k));
      details.set(k, hit); if (details.size > 64) details.delete(details.keys().next().value!);
    } else { details.delete(k); details.set(k, hit); }
    return hit;
  };
  /** Show one commit's details (single-repository log). Shared by the queued path and the immediate click path. */
  let selectTicket = 0;
  const selectOne = async (target: Repo, commit: Commit, parent: number) => {
    // Only the newest click is answered: a slower reply for an earlier click is never sent after it.
    const ticket = ++selectTicket;
    // IDEA's "In 5 branches: HEAD, feature, master, origin/master, origin/feature" is read at the same time and shown when ready.
    let hit = detailsOf(target, commit, parent), s = await hit.s;
    // Never answer a click with another commit's details (a wrong cache entry would leave the pane waiting).
    if (s.detail.oid !== commit.oid || s.detail.parent !== parent) { details.clear(); hit = detailsOf(target, commit, parent); s = await hit.s; }
    if (ticket !== selectTicket) return;
    assertCurrent(target); selected = s;
    const rev = revision; send({ type: 'detail', rev, detail: s.detail });
    // Arrow Down is the usual next step: read the next commit's details in the background.
    const next = commits[commits.indexOf(commit) + 1]; if (next && parent === 0) void detailsOf(target, next, 0).s.catch(() => { /* optional */ });
    void hit.branches.then(branches => { if (ticket === selectTicket && selected === s && repo === target) send({ type: 'detail', rev: revision, detail: { ...s.detail, branches } }); }, () => { /* optional */ });
  };
  const resetRows = () => { revision++; commits = []; displayed = []; more = false; capped = false; selected = undefined; };
  const load = async () => {
    if (!repo || !snap) return;
    // A Show History / Show in Git Log handoff is one queued query, applied exactly once on the next load.
    if (handoff.preset) {
      const preset = handoff.preset; handoff.preset = undefined;
      ref = ''; search = preset.search ?? ''; code = false; filters = preset.path && !preset.lines ? { ...EMPTY_FILTERS, path: preset.path } : EMPTY_FILTERS;
      plan = undefined; multi = undefined;
      pinned = preset.lines && preset.path ? { path: preset.path, from: preset.lines[0], to: preset.lines[1] } : undefined;
      commits = []; displayed = []; more = false; capped = false;
    }
    // IDEA "Show History for Selection": a fixed list from git log -L, no paging, until the next query.
    if (pinned) {
      const list = await lineHistory(repo, pinned.path, pinned.from, pinned.to);
      assertCurrent(repo);
      commits = list; displayed = graph(list, false); more = false; capped = false; return;
    }
    const p = await page(repo, snap, ref, search, commits.length, PAGE, filters, code);
    assertCurrent(repo);
    // Validate lane bounds before committing the new page to view state.
    const next = [...commits, ...p.commits]; displayed = graph(next, filteredHistory(search, filters));
    commits = next; more = p.more; capped = p.capped;
  };
  // ---- IDEA's multi-root log: several repositories in one list, newest first, one color per repository ----
  let multi: Repo[] | undefined, multiRepo: Repo | undefined;
  const buffers = new Map<Repo, { snap: Snapshot; commits: Commit[]; more: boolean }>(), owner = new Map<string, Repo>();
  const repoName = (r: Repo) => path.basename(r.root) || r.root;
  /** The part of the branch filter that exists in one repository; undefined = nothing to show there. */
  const scopeIn = (s: Snapshot): string | undefined => {
    if (!ref || ref === HEAD_SCOPE) return ref;
    const here = ref.split('\n').filter(n => s.refs.some(r => r.name === n));
    return here.length ? here.join('\n') : undefined;
  };
  const loadMulti = async () => {
    const list = multi ?? [];
    await Promise.all(list.map(async r => {
      const b = buffers.get(r); if (!b || !b.more) return;
      const scope = scopeIn(b.snap); if (scope === undefined) { b.more = false; return; }
      const p = await page(r, b.snap, scope, search, b.commits.length, PAGE, filters, code);
      b.commits.push(...p.commits); b.more = p.more;
    }));
    const m = mergeLogs(list.map(r => buffers.get(r) ?? { commits: [], more: false }), MAX_COMMITS);
    owner.clear(); for (const [oid, i] of m.owner) owner.set(oid, list[i]);
    commits = m.commits; displayed = graph(commits, filteredHistory(search, filters));
    more = m.more; capped = commits.length >= MAX_COMMITS;  };
  const refreshMulti = async (): Promise<void> => {
    resetRows(); buffers.clear(); owner.clear(); repo = undefined; snap = undefined; recovery = { label: '' }; multiRepo = undefined;
    multi = (multi ?? []).filter(r => host.repos.includes(r));
    if (multi.length < 2) { const only = multi[0]; multi = undefined; if (only && only !== host.repo) await host.selectRepo(only); return refresh(); }
    try {
      details.clear(); const snaps = await Promise.all(multi.map(r => snapshot(r)));
      multi.forEach((r, i) => buffers.set(r, { snap: snaps[i], commits: [], more: true }));
      await loadMulti();
    } finally { emitMulti(); }
  };
  const emitMulti = (queryId?: number) => {
    const list = multi ?? [], seen = new Set<string>(), refs: Ref[] = [];
    for (const b of buffers.values()) for (const r of b.snap.refs) { const k = `${r.name}\0${r.oid}`; if (!seen.has(k) && refs.length < 512) { seen.add(k); refs.push(r); } }
    const now = new Date(), datePreset = datePresets.find(p => { const range = presetRange(p, now); return filters.since === range.since && filters.until === range.until; });
    send({ type: 'state', rev: revision, repo: list.map(r => r.root).join('\n'), repos: list.map(repoName), head: '', branch: '', refs, ref, search, filters, datePreset, queryId,
      rows: displayed, more, capped, recovery: { label: '' }, planToken: null, ...(code && search ? { code: true } : {}) });
  };
  /** Choose one or several repositories (IDEA: the multi-root log and its Repository filter). */
  const chooseRepositories = async () => {
    const zh = uiLocale() === 'zh-cn', current = new Set(multi ?? (host.repo ? [host.repo] : []));
    type Pick = vscode.QuickPickItem & { repo?: Repo };
    const items: Pick[] = host.repos.map(r => ({ label: repoName(r), description: r.root, picked: current.has(r), repo: r }));
    const picked = await vscode.window.showQuickPick(items, { canPickMany: true, title: zh ? 'Git 日志：选择仓库（可多选，选多个就合并显示）' : 'Git Log: repositories (pick several to see them together)', ignoreFocusOut: true, matchOnDescription: true });
    if (!picked?.length) return;
    const chosen = picked.map(p => p.repo).filter((r): r is Repo => !!r);
    if (chosen.length === 1) { multi = undefined; if (chosen[0] !== host.repo) await host.selectRepo(chosen[0]); ref = ''; search = ''; code = false; filters = EMPTY_FILTERS; await refresh(); return; }
    multi = host.repos.filter(r => chosen.includes(r)); ref = ''; search = ''; code = false; filters = EMPTY_FILTERS; plan = undefined; await refreshMulti();
  };
  /** Requests while several repositories are shown. Writes switch to the commit's repository first. */
  const receiveMulti = async (m: Exclude<PanelRequest, ChoiceRequest>) => {
    if (m.type === 'ready') { ready = true; await refreshMulti(); return; }
    if (m.type === 'repository') { await chooseRepositories(); return; }
    if (m.type === 'refresh') { await refreshMulti(); return; }
    if (!('rev' in m)) return;
    if (m.rev !== revision && (m.type === 'select' || m.type === 'more')) return;
    if (m.type === 'query') {
      const known = [...buffers.values()].flatMap(b => b.snap.refs);
      if (m.ref && m.ref !== HEAD_SCOPE && !m.ref.split('\n').every(name => known.some(r => r.name === name))) throw new Error('Unknown ref.');
      ref = m.ref; search = m.search; code = m.code === true; filters = m.filters ?? EMPTY_FILTERS;
      if (m.datePreset) filters = { ...filters, ...presetRange(m.datePreset) };
      resetRows(); for (const b of buffers.values()) { b.commits = []; b.more = true; }
      try { await loadMulti(); } finally { emitMulti(m.queryId); } return;
    }
    if (m.type === 'more') { if (more) { await loadMulti(); emitMulti(); } return; }
    if (!('oid' in m)) return;
    const commit = commits.find(c => c.oid === m.oid), target = owner.get(m.oid);
    if (!commit || !target) throw new Error('Commit is outside this log view.');
    if (m.type === 'copyRevision') { await vscode.env.clipboard.writeText(commit.oid); notice('Full revision number copied.'); return; }
    if (m.type === 'select') {
      const hit = detailsOf(target, commit, m.parent), s = await hit.s; selected = s; multiRepo = target; send({ type: 'detail', rev: revision, detail: s.detail });
      const rev = revision;
      void hit.branches.then(branches => { if (selected === s && revision === rev) send({ type: 'detail', rev, detail: { ...s.detail, branches } }); }, () => { /* optional */ });
      return;
    }
    if (m.type === 'diff') {
      const t = multiRepo;
      if (!t || !selected || selected.detail.oid !== m.oid || selected.detail.parent !== m.parent || !selected.entries[m.file]) throw new Error('Select the displayed file again.');
      const entry = selected.entries[m.file]; const [left, right] = await diffSides(t, selected, m.file);
      await vscode.commands.executeCommand('vscode.diff', host.textUri(filename(entry.previous), left), host.textUri(filename(entry.path), right), `${repoName(t)}: ${entry.path} (${abbrev(selected.detail.parents[m.parent] ?? 'empty tree')} ↔ ${abbrev(m.oid)})`, { preview: true });
      return;
    }
    if (m.type === 'act') {
      // Every write keeps the single-repository checks: show that repository, then run the same action there.
      multi = undefined; if (target !== host.repo) await host.selectRepo(target);
      await refresh(); assertCurrent(target);
      const { repo: _r, ...plain } = commit; void _r;
      await act(target, plain, m.action);
    }
  };
  const sameRefs = (a: Snapshot, b: Snapshot) => a.head === b.head && a.branch === b.branch && a.refs.length === b.refs.length && a.refs.every((r, i) => r.name === b.refs[i].name && r.oid === b.refs[i].oid);
  /**
   * Reload the log. A Git metadata event that did not move HEAD or any ref (a fetch that brought nothing, another
   * tool touching the refs directory) changes nothing here: keep the rows, the selection and the revision, so a
   * click in flight is not dropped and the details do not flash "Loading…". `force`: the user asked for it.
   */
  const refresh = async (force = false): Promise<void> => {
    if (multi) return refreshMulti();
    const target = host.repo;
    if (!force && !handoff.preset && target && target === repo && snap && (commits.length || displayed.length || pinned)) {
      const [nextSnap, nextRecovery] = await Promise.all([snapshot(target), operations.status(target)]);
      if (target === host.repo && target === repo && !multi && !handoff.preset && sameRefs(snap, nextSnap) && JSON.stringify(nextRecovery) === JSON.stringify(recovery)) return;
    }
    if (repo !== host.repo) { ref = ''; search = ''; code = false; filters = EMPTY_FILTERS; plan = undefined; choiceCache = undefined; choiceEpoch++; pinned = undefined; }
    const previous = snap;
    repo = host.repo; snap = undefined; recovery = { label: '' }; resetRows();
    try {
      if (repo) {
        [snap, recovery] = await Promise.all([snapshot(repo), operations.status(repo)]);
        // Details of a commit never change; only "in N branches" depends on the refs.
        if (!previous || !sameRefs(previous, snap)) details.clear();
        assertCurrent(repo); await load();
      }
    } finally { if (repo === host.repo) emit(); }
  };
  const write = async (target: Repo, kind: Simple['kind'] | 'rebase' | 'recover', prompt: [string, string, string], job: () => Promise<Outcome>) => {
    const draft = plan;
    const check = () => {
      assertCurrent(target);
      if (kind === 'rebase' && (!draft || plan !== draft)) throw new Error('This rebase plan has expired.');
      if (kind !== 'branch') guardEditors(target);
    };
    check(); if (!await confirm(...prompt)) return;
    let outcome: Outcome; writing = true;
    try { outcome = await host.runWrite(target, async () => { check(); return job(); }); }
    catch (e) { try { await refresh(); } catch (readError) { host.log(`Git Log refresh: ${clipped(readError)}`); } throw e; }
    finally { writing = false; }
    if (kind === 'rebase') plan = undefined; // Success or an owned pause. A rejected apply keeps the draft editable.
    try { await refresh(); } catch (readError) { notice(`${outcome.message}\nCould not refresh Git Log: ${clipped(readError)}`, true); return; }
    notice(outcome.message, outcome.paused);
    if (outcome.paused) void say.warn('Git paused. Inspect the conflict, then use Continue or Abort in Git Log.');
  };
  /** IDEA's Git Log context actions that do not move HEAD: New Tag here, Create Patch from this commit. */
  const extras = async (target: Repo, id: string, action: 'tag' | 'patch') => {
    const zh = uiLocale() === 'zh-cn';
    if (action === 'patch') {
      const subject = (await target.run(['log', '-1', '--format=%f', id])).trim().slice(0, 60) || abbrev(id);
      const file = await vscode.window.showSaveDialog({ title: zh ? '保存补丁' : 'Save Patch', defaultUri: vscode.Uri.file(path.join(target.root, `${subject}.patch`)), filters: { Patch: ['patch'] } });
      if (!file) return;
      await writeFile(file.fsPath, await commitPatch(target, id), 'utf8');
      notice(zh ? `已保存 ${abbrev(id)} 的补丁：${file.fsPath}` : `Saved the patch of ${abbrev(id)}: ${file.fsPath}`, false); return;
    }
    const name = await vscode.window.showInputBox({ title: zh ? `在 ${abbrev(id)} 新建标签` : `New tag at ${abbrev(id)}`, prompt: zh ? '标签名' : 'Tag name', ignoreFocusOut: true }); if (!name) return;
    const message = await vscode.window.showInputBox({ title: name, prompt: zh ? '说明（留空 = 轻量标签）' : 'Message (empty = lightweight tag)', ignoreFocusOut: true }); if (message === undefined) return;
    assertCurrent(target); const created = await host.runWrite(target, () => createTag(target, name, id, message))
    try { await refresh(); } catch { /* the notice below still reports the tag */ }
    notice(zh ? `已在 ${abbrev(id)} 创建标签 ${created}。` : `Created tag ${created} at ${abbrev(id)}.`, false);
  };
  /** IDEA "Compare with Local" (shared with the branch popup's Show Diff with Working Tree). */
  const compareLocal = async (target: Repo, id: string) => (await import('../diff/compareLocal')).compareWithLocal(host, target, id, abbrev(id));
  const act = async (target: Repo, commit: Commit, action: Action) => {
    const expected = { head: snap!.head, branch: snap!.branch }, on = shortBranch(expected.branch), id = commit.oid;
    if (action === 'rebase') {
      if (plan) throw new Error('Apply or cancel the open rebase plan before starting another.');
      const candidate = await prepareRebase(target, id, expected); assertCurrent(target); plan = candidate; emit(); emitPlan(); return; // the state carries the plan token too
    }
    if (action === 'tag' || action === 'patch') { await extras(target, id, action); return; }
    if (action === 'compare-local') { await compareLocal(target, id); return; }
    if (action === 'undo') {
      // IDEA "Undo Commit": only the newest commit of the current branch; its changes stay in the working tree and index.
      if (id !== expected.head || !expected.branch) throw new Error('Undo Commit works on the newest commit of the current branch. Use Reset for older commits.');
      if (commit.parents.length !== 1) throw new Error('Undo Commit needs a commit with exactly one parent (not a merge or the first commit).');
      const remote = (await target.result(['branch', '-r', '--contains', id], { accept: [1, 129] }).catch(() => undefined))?.stdout.toString().trim().split('\n')[0]?.trim();
      const zh = uiLocale() === 'zh-cn';
      const warn = remote ? (zh ? `\n\n这个提交已经推送到 ${remote}，撤销后再推送需要强制推送。` : `\n\nThis commit is already pushed to ${remote}; pushing afterwards needs a force push.`) : '';
      await write(target, 'reset', [zh ? `撤销提交 ${abbrev(id)}？` : `Undo commit ${abbrev(id)}?`,
        `${target.root}\n${id}\n${zh ? '删除这个提交，它的修改保留在工作区和暂存区，可以重新提交。' : 'Removes this commit and keeps its changes in the working tree and index, ready to commit again.'}${warn}`, zh ? '撤销提交' : 'Undo Commit'],
        () => operations.execute(target, expected, { kind: 'reset', mode: 'soft', oid: commit.parents[0] }));
      return;
    }
    let op: Simple; let title: string, detail: string, label: string;
    switch (action) {
      case 'branch': {
        const name = await vscode.window.showInputBox({ title: `New local branch at ${abbrev(id)}`, prompt: 'Branch name (does not change your checkout)', ignoreFocusOut: true, validateInput: s => !s.trim() || s.length > 240 ? 'Enter a branch name of 1–240 characters.' : undefined });
        if (!name) return;
        op = { kind: 'branch', name, oid: id }; title = `Create local branch ${name}?`; detail = 'Creates a branch at this commit without switching branches.'; label = 'Create Branch'; break;
      }
      case 'checkout': op = { kind: 'checkout', oid: id }; title = `Detach HEAD at ${abbrev(id)}?`; detail = `Leaves ${on} without moving its tip. New commits will not belong to a branch.`; label = 'Checkout Detached'; break;
      case 'cherry-pick': case 'revert': {
        let mainline: number | undefined;
        if (commit.parents.length > 1) {
          const parent = await vscode.window.showQuickPick(commit.parents.map((oid, i) => ({ label: `Parent ${i + 1}: ${abbrev(oid)}`, index: i + 1 })), { title: 'Choose the merge mainline', placeHolder: 'Use changes relative to this parent', ignoreFocusOut: true });
          if (!parent) return; mainline = parent.index;
        }
        op = { kind: action, oid: id, mainline }; label = action === 'revert' ? 'Revert' : 'Cherry-Pick'; title = `${label} ${abbrev(id)} on ${on}?`; detail = `${action === 'revert' ? 'Apply the inverse change' : 'Replay this change'} as a new commit${mainline ? ` relative to parent ${mainline}` : ''}. Git may pause for conflicts.`; break;
      }
      case 'reset-soft': case 'reset-mixed': case 'reset-hard': {
        const mode = action === 'reset-soft' ? 'soft' : action === 'reset-mixed' ? 'mixed' : 'hard';
        op = { kind: 'reset', mode, oid: id }; title = `Reset ${on} to ${abbrev(id)} (${mode})?`;
        detail = `Moves the current branch tip. ${mode === 'soft' ? 'Leaves the index and working tree unchanged.' : mode === 'mixed' ? 'Resets the index and leaves the working files unchanged.' : 'Replaces the index and tracked working files. Obstructing ignored files may also be lost.'}`;
        label = `Reset ${mode}`; break;
      }
    }
    await write(target, op.kind, [title, `${target.root}\n${id}\n${detail}`, label], () => operations.execute(target, expected, op));
  };
  const readChoices = async (m: ChoiceRequest, epoch: number) => {
    if (multi) { send({ type: 'choiceError', rev: m.rev, repo: m.repo, requestId: m.requestId, text: uiLocale() === 'zh-cn' ? '同时显示多个仓库时不能浏览这个列表，请直接输入，或只选一个仓库。' : 'Not available while several repositories are shown. Type a value, or show one repository.' }); return; }
    const target = repo, captured = snap;
    const current = () => ready && !disposed && view.visible && target === host.repo && target === repo && captured === snap &&
      m.repo === target?.root && m.rev === revision && epoch === choiceEpoch;
    if (!target || !captured || !current()) return;
    const stamp = { rev: m.rev, repo: m.repo, requestId: m.requestId };
    if (!vscode.workspace.isTrusted) { send({ type: 'choiceError', ...stamp, text: 'Trust this workspace to browse repository choices.' }); return; }
    try {
      if (choiceCache?.repo !== target) choiceCache = new SnapshotChoices(target);
      const list = await choiceCache.get(captured, ref, m, () => {
        if (!current() || !vscode.workspace.isTrusted) throw new Error('This picker request has expired.');
      });
      if (current() && vscode.workspace.isTrusted) send({ type: 'choices', ...stamp, ...list });
    } catch (e) {
      if (current() && vscode.workspace.isTrusted) send({ type: 'choiceError', ...stamp, text: clipped(e).replaceAll('\0', '').slice(0, 1024) });
    }
  };
  // A rapidly changed picker may have one running and one pending read, never a backlog per click.
  const requestChoices = (m: ChoiceRequest) => {
    const scheduled = !!waiting; waiting = { m, epoch: choiceEpoch };
    if (!scheduled) return queue(async () => { const next = waiting; waiting = undefined; if (next) await readChoices(next.m, next.epoch); });
  };
  const receive = async (m: Exclude<PanelRequest, ChoiceRequest>) => {
    if (multi) return receiveMulti(m);
    if (m.type === 'ready') { ready = true; await refresh(true); emitPlan(); return; }
    // With several repositories open, choose one or several (merged log); otherwise the usual picker.
    if (m.type === 'repository') { if (host.repos.length > 1) await chooseRepositories(); else { await host.selectRepo(); if (repo !== host.repo) await refresh(); } return; }
    if (m.type === 'refresh') {
      // The user asked for fresh data; an older view revision is no reason to refuse.
      const draft = plan;
      if (draft && !await confirm('Discard this rebase plan and refresh?', 'The pending steps and edited commit messages will be lost. Cancel to keep editing.', 'Discard Plan and Refresh')) return;
      if (repo !== host.repo || plan !== draft) return;
      plan = undefined; await refresh(true); return;
    }
    const target = repo;
    if (!target) throw new Error('Select a Git repository first.');
    assertCurrent(target);
    if (m.type === 'apply' || m.type === 'cancelPlan') {
      // A focus/save may have advanced the graph revision while the user was typing.
      // Bind these two commands to the worktree and the original plan, not a page of rows.
      const p = plan; if (!p || p.token !== m.token || m.rev > revision) throw new Error('This rebase plan has expired.');
      // Nothing moved: no reload, but the view must learn that the plan is gone.
      if (m.type === 'cancelPlan') { plan = undefined; emit(); return; }
      instructions(p, m.steps);
      const summary = m.steps.map(s => `${s.verb} ${abbrev(s.oid)}${s.verb === 'reword' ? ': ' + s.message!.split('\n')[0].slice(0, 100) : ''}`).join('\n');
      await write(target, 'rebase', [`Rewrite ${m.steps.length} commits on ${shortBranch(p.anchor.branch)}?`, `${target.root}\nRewrites commit IDs. Do not rebase shared history without coordinating. No push will be performed.\n\n${summary}`, 'Rebase'], () => operations.rebase(target, p, m.steps));
      return;
    }
    if (!('rev' in m) || !snap) return;
    if (m.rev !== revision) {
      // A refresh (e.g. after Update Project) replaced the snapshot while this request was in flight. The view
      // re-selects and re-pages on the newer state by itself, so these are dropped silently. A query is a full
      // filter specification and applies to the current snapshot. Actions on one commit proceed only if that
      // commit is still shown; writes are re-validated and confirmed anyway.
      if (m.type === 'select' || m.type === 'more') return;
      if (m.type === 'query') throw new Error('The log was refreshed while this filter was being applied. Apply it again.');
      if (m.type !== 'recover' && !('oid' in m && commits.some(c => c.oid === m.oid))) throw new Error('The log was refreshed and this commit is no longer shown. Select it again.');
    }
    if (m.type === 'query') {
      if (!vscode.workspace.isTrusted || (m.repo !== undefined && m.repo !== target.root)) throw new Error('This query is not for the current trusted repository.');
      const known = snap.refs; if (m.ref && m.ref !== HEAD_SCOPE && !m.ref.split('\n').every(name => known.some(r => r.name === name))) throw new Error('Unknown ref.');
      ref = m.ref; search = m.search; code = m.code === true; filters = m.filters ?? EMPTY_FILTERS; pinned = undefined;
      if (m.datePreset) filters = { ...filters, ...presetRange(m.datePreset) };
      resetRows(); try { await load(); } finally { if (repo === host.repo && vscode.workspace.isTrusted) emit(m.queryId); } return;
    }
    if (m.type === 'more') { if (more) { await load(); emit(); } return; }
    if (m.type === 'recover') {
      if (!recovery.id || recovery.id !== m.id) throw new Error('This operation is not owned by Branchwork.');
      const label = m.mode === 'abort' ? 'Abort' : 'Continue';
      await write(target, 'recover', [`${label} the paused Git operation?`, `${target.root}\n${m.mode === 'abort' ? 'Restore the original branch tip. Conflict resolutions and in-progress changes may be lost.' : 'Commit the staged resolution and resume the confirmed operation.'}`, label], () => operations.recover(target, m.id, m.mode));
      return;
    }
    if (!('oid' in m)) return;
    const commit = commits.find(c => c.oid === m.oid); if (!commit) throw new Error('Commit is outside this log view.');
    if (m.type === 'copyRevision') { await vscode.env.clipboard.writeText(commit.oid); notice('Full revision number copied.'); return; }
    if (m.type === 'act') { await act(target, commit, m.action); return; }
    if (m.type === 'select') { await selectOne(target, commit, m.parent); return; }
    if (m.type === 'diff') {
      if (!selected || selected.detail.oid !== m.oid || selected.detail.parent !== m.parent || !selected.entries[m.file]) throw new Error('Select the displayed file again.');
      const entry = selected.entries[m.file]; const [left, right] = await diffSides(target, selected, m.file); assertCurrent(target);
      await vscode.commands.executeCommand('vscode.diff', host.textUri(filename(entry.previous), left), host.textUri(filename(entry.path), right), `${entry.path} (${abbrev(selected.detail.parents[m.parent] ?? 'empty tree')} ↔ ${abbrev(m.oid)})`, { preview: true });
    }
  };
  let refreshQueued = false, hiddenChange = false;
  const subscriptions = [
    view.webview.onDidReceiveMessage((m: unknown) => {
      if (!panelRequest(m)) return notice('Unsupported Git Log request.', true);
      if (m.type === 'choices') return requestChoices(m);
      // A click on a commit that is shown right now is answered at once, not after a queued refresh or page load:
      // reading details is read-only and the details of a commit never change.
      if (m.type === 'select' && !multi && ready && repo && repo === host.repo && snap && m.rev === revision) {
        const commit = commits.find(c => c.oid === m.oid);
        if (commit && Number.isInteger(m.parent) && m.parent >= 0 && m.parent < Math.max(1, commit.parents.length)) {
          const target = repo;
          return void selectOne(target, commit, m.parent).catch((e: unknown) => notice(clipped(e), true));
        }
      }
      return queue(() => receive(m));
    }),
    (host.onDidChangeHistory ?? host.onDidChange)(() => {
      if (repo !== host.repo) { plan = undefined; choiceEpoch++; choiceCache = undefined; } // Invalidate even a switch away and back mid-request.
      if (!view.visible) { hiddenChange = true; return; }
      if (ready && (!writing || repo !== host.repo) && !refreshQueued) { refreshQueued = true; return queue(async () => { refreshQueued = false; await refresh(); }); }
    }),
    view.onDidChangeVisibility(() => {
      if (ready && view.visible) return queue(async () => { if (hiddenChange || repo !== host.repo) { hiddenChange = false; await refresh(); } else emit(); emitPlan(); });
    })
  ];
  view.onDidDispose(() => { disposed = true; for (const sub of subscriptions) sub.dispose(); onDispose(); });
  // Explicit Show Log can revisit an already-mounted startup view. Its ordinary refresh
  // preserves the same-repository draft; neither this callback nor passive refresh opens a view.
  return (preset?: LogPreset) => {
    // A preset without a resolved view survives in the handoff until the view resolves and loads.
    if (preset) handoff.preset = preset;
    return ready && !disposed ? queue(refresh) : Promise.resolve();
  };
}
export function registerLog(host: Host): void {
  const operations = new LogOperations();
  const handoff: { preset?: LogPreset } = {};
  let revisit: ((preset?: LogPreset) => Promise<void>) | undefined;
  /** Open the log, optionally with a preset handed over by Show History / Show in Git Log. */
  const openLog = async (preset?: LogPreset) => {
    const mounted = revisit; await vscode.commands.executeCommand(`${ID}.focus`);
    if (mounted) await mounted(preset); else if (preset) handoff.preset = preset;
  };
  /** IDEA: Git > Show History for the file, or for the selected lines (log -L). */
  const showHistory = async (arg: unknown, selection: boolean) => {
    const uri = arg instanceof vscode.Uri ? arg : vscode.window.activeTextEditor?.document.uri;
    if (!uri || uri.scheme !== 'file') throw new Error('Open a file of a Git worktree first.');
    const match = host.repos.map(r => ({ r, rel: path.relative(r.root, uri.fsPath) }))
      .filter(m => m.rel && !m.rel.startsWith('..') && !path.isAbsolute(m.rel))
      .sort((a, b) => b.r.root.length - a.r.root.length)[0];
    if (!match) throw new Error('This file is not inside an open Git worktree.');
    let lines: readonly [number, number] | undefined;
    const editor = vscode.window.activeTextEditor;
    if (selection) {
      if (!editor || editor.document.uri.toString() !== uri.toString() || editor.selection.isEmpty) throw new Error('Select lines of the file first.');
      const start = editor.selection.start.line + 1;
      const end = editor.selection.end.character === 0 && editor.selection.end.line > editor.selection.start.line ? editor.selection.end.line : editor.selection.end.line + 1;
      lines = [Math.min(start, end), Math.max(start, end)];
    }
    const preset = logPreset({ path: match.rel.split(path.sep).join('/'), ...(lines ? { lines } : {}) });
    if (!preset) throw new Error('This file is not inside an open Git worktree.');
    if (host.repo !== match.r) await host.selectRepo(match.r);
    await openLog(preset);
  };
  host.context.subscriptions.push(vscode.window.registerWebviewViewProvider(ID, { resolveWebviewView: view => {
    const reload: (preset?: LogPreset) => Promise<void> = resolveLog(host, operations, view, () => { if (revisit === reload) revisit = undefined; }, handoff);
    revisit = reload;
  } }, { webviewOptions: { retainContextWhenHidden: true } }), vscode.commands.registerCommand('branchwork.showLog', async (arg?: unknown) => {
    await openLog(logPreset(arg));
  }), vscode.commands.registerCommand('branchwork.showGitHistory', async (arg?: unknown) => {
    await showHistory(arg, false).catch(e => say.error(clipped(e)));
  }), vscode.commands.registerCommand('branchwork.showGitHistorySelection', async () => {
    await showHistory(undefined, true).catch(e => say.error(clipped(e)));
  }));
  // Registration runs once, after repository discovery. Never subscribe to focus/save/repo changes to open a panel.
  if (vscode.workspace.isTrusted && host.repo && vscode.workspace.getConfiguration('branchwork.log').get('openOnStartup', true)) {
    void vscode.commands.executeCommand(`${ID}.focus`, { preserveFocus: true }).then(undefined, e => host.log(`Could not reveal Git Log: ${clipped(e)}`));
  }
}
