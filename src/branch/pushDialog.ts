import * as vscode from 'vscode';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { readBranches } from './refs';
import { planPush, runPush, type PushPlan } from './push';
import { isFromView, type PushModel, type PushRepoView, type ToView } from './pushProtocol';
import { say } from '../i18n';

const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
interface Entry { readonly repo: Repo; plan?: PushPlan; error: string; checked: boolean }
/** Commits on the current branch that no remote-tracking branch has (local check, no network). */
async function hasOutgoing(repo: Repo): Promise<boolean> {
  const r = await repo.result(['rev-list', '--count', '--max-count=1', 'HEAD', '--not', '--remotes', '--'], { accept: [128] }).catch(() => undefined);
  return !!r && r.code === 0 && Number(r.stdout.toString('utf8').trim()) > 0;
}
const pushable = (p?: PushPlan) => !!p && !(p.behind > 0 || p.unknownTip) && (p.commits.length > 0 || !p.exists);
/**
 * IntelliJ IDEA's Push dialog: every open repository with outgoing commits (the active one always), each with its
 * destination (remote and branch, editable), the outgoing commits and the files of the selected one; Push Tags,
 * set upstream, Push (all checked repositories) and Force Push (one repository, with lease).
 * Resolves true when something was pushed. `expectedHead` (commit and push) must still be the active branch tip.
 */
export async function openPush(host: Host, repo: Repo, expectedHead?: string): Promise<boolean> {
  const zh = () => uiLocale() === 'zh-cn';
  // Reading the repositories is local (no network), but show that something is happening from the first moment.
  const entries: Entry[] = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: zh() ? '正在准备推送…' : 'Preparing Push…' }, async () => {
    const plan = async (r: Repo, i: number): Promise<Entry | undefined> => {
      try { const p = await planPush(await readBranches(r)); return { repo: r, plan: p, error: '', checked: i === 0 || pushable(p) }; }
      catch (e) { if (i === 0) throw e; return { repo: r, error: errorText(e), checked: false }; }
    };
    // The active repository and the outgoing check of the others run at the same time.
    const [first, rest] = await Promise.all([plan(repo, 0), Promise.all(host.repos.filter(r => r !== repo).map(async r => await hasOutgoing(r) ? plan(r, 1) : undefined))]);
    return [first!, ...rest.filter((e): e is Entry => !!e)];
  });
  if (expectedHead && entries[0].plan?.head !== expectedHead) throw new Error(zh() ? '提交后分支又变了，没有推送。请重新打开推送。' : 'The branch moved after the commit. Nothing was pushed; open Push again.');
  const title = entries.length > 1 ? (zh() ? `推送 · ${entries.length} 个仓库` : `Push · ${entries.length} repositories`) : `${zh() ? '推送' : 'Push'} · ${path.basename(repo.root)}`;
  const panel = vscode.window.createWebviewPanel('branchwork.push', title, vscode.ViewColumn.Active, { retainContextWhenHidden: true });
  let revision = 0, busy = false, notice = '', progress = '', closed = false, anyPushed = false, finish!: (pushed: boolean) => void;
  const done = new Promise<boolean>(resolve => { finish = resolve; });
  const view = (e: Entry): PushRepoView => {
    const p = e.plan, name = path.basename(e.repo.root);
    if (!p) return { repo: name, branch: '', remote: '', remotes: [], target: '', exists: false, tracked: false, commits: [], more: false, behind: 0, unknownTip: false, checked: false, error: e.error };
    return { repo: name, branch: p.local.slice('refs/heads/'.length), remote: p.remote, remotes: p.remotes, target: p.target.slice('refs/heads/'.length), exists: p.exists, tracked: p.tracked,
      commits: p.commits.map(c => ({ short: c.short, subject: c.subject, author: c.author, date: c.date, files: c.files.map(f => ({ status: f.status, path: f.path })) })),
      more: p.more, behind: p.behind, unknownTip: p.unknownTip, checked: e.checked, error: e.error };
  };
  const model = (): PushModel => ({ revision, locale: uiLocale(), repos: entries.map(view), busy, notice, ...(busy && progress ? { progress } : {}) });
  const send = () => { if (!closed) void panel.webview.postMessage({ type: 'model', model: model() } satisfies ToView); };
  const close = (pushed: boolean) => { if (closed) return; closed = true; finish(pushed); panel.dispose(); };
  const dest = (p: PushPlan) => `${p.remote}/${p.target.slice('refs/heads/'.length)}`;
  const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
    if (closed || !isFromView(raw)) return;
    if (raw.type === 'ready') { send(); return; }
    if (raw.type === 'cancel') { close(anyPushed); return; }
    if (busy) return;
    if (raw.type === 'check') { const e = entries[raw.repo]; if (e?.plan) { e.checked = raw.checked; revision++; } send(); return; }
    if (raw.type === 'retarget') {
      const e = entries[raw.repo]; if (!e) return;
      busy = true; notice = ''; progress = zh() ? '正在读取目标分支…' : 'Reading the destination…'; send();
      try { e.plan = await planPush(await readBranches(e.repo), { remote: raw.remote, name: raw.name.trim() }); e.error = ''; revision++; }
      catch (err) { notice = `${path.basename(e.repo.root)}: ${errorText(err)}`; }
      finally { busy = false; send(); }
      return;
    }
    if (raw.revision !== revision) { send(); return; }
    const chosen = entries.filter(e => e.checked && e.plan);
    if (!chosen.length) { notice = zh() ? '先勾选要推送的仓库。' : 'Check a repository to push.'; send(); return; }
    if (raw.force) {
      if (chosen.length !== 1) { notice = zh() ? '强制推送一次只能选一个仓库。' : 'Force Push works on one checked repository at a time.'; send(); return; }
      const p = chosen[0].plan!, yes = zh() ? '强制推送' : 'Force Push';
      const ask = zh() ? `强制推送到 ${dest(p)}？` : `Force push to ${dest(p)}?`;
      const detail = zh() ? `远程分支上有 ${p.unknownTip ? '你还没拉取的' : `${p.behind} 个`}提交会被你的版本替换。只有在远程分支仍是刚才看到的版本时才会推送（--force-with-lease）。` :
        `${p.unknownTip ? 'Commits you have not fetched' : `${p.behind} commit(s)`} on the remote branch will be replaced by yours. The push only happens if the remote branch is still what was shown (--force-with-lease).`;
      if (await say.warn(ask, { modal: true, detail }, yes) !== yes) { revision++; send(); return; } // unlocks the button in the dialog
    }
    busy = true; notice = ''; send();
    // Push each checked repository; one failure does not stop the others, and the dialog stays open to show it.
    const done: string[] = [], failed: string[] = [], pushedEntries: Entry[] = [];
    const branchOf = (p: PushPlan) => p.local.slice('refs/heads/'.length);
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: zh() ? '推送' : 'Push' }, async report => {
      for (const [k, e] of chosen.entries()) {
        const p = e.plan!, name = path.basename(e.repo.root);
        progress = (zh() ? `正在推送 ${branchOf(p)} → ${dest(p)}` : `Pushing ${branchOf(p)} → ${dest(p)}`) + (chosen.length > 1 ? ` (${k + 1}/${chosen.length})` : '') + '…';
        report.report({ message: progress }); send();
        try {
          const r = await host.runWrite(e.repo, () => runPush(p, { force: raw.force, tags: raw.tags, setUpstream: raw.setUpstream }), { anyOpenRepo: true });
          anyPushed ||= r.pushed;
          done.push(r.pushed ? (zh() ? `${name} → ${dest(p)}${r.note}` : `${name} → ${dest(p)}.${r.note}`) : (zh() ? `${name}：${dest(p)} 已经是最新的` : `${name}: ${dest(p)} was already up to date`));
          e.checked = false; pushedEntries.push(e);
        } catch (err) { failed.push(`${name}: ${errorText(err)}`); }
      }
    });
    host.refresh();
    // The dialog closes on success, so only re-read what is shown again (after a failure, the dialog stays open).
    if (failed.length) {
      progress = zh() ? '正在刷新…' : 'Refreshing…'; send();
      await Promise.all(pushedEntries.map(async e => {
        const p = e.plan!;
        try { e.plan = await planPush(await readBranches(e.repo), { remote: p.remote, name: p.target.slice('refs/heads/'.length) }); } catch { /* shown as pushed */ }
      }));
    }
    revision++; busy = false; progress = '';
    if (!failed.length) { void say.info((zh() ? '已推送：' : 'Pushed: ') + done.join(zh() ? '；' : '; ')); close(anyPushed); return; }
    notice = [...(done.length ? [(zh() ? '已推送：' : 'Pushed: ') + done.join('; ')] : []), ...failed].join('\n'); send();
  });
  panel.onDidDispose(() => { listener.dispose(); if (!closed) { closed = true; finish(anyPushed); } });
  mountView(panel.webview, host.context.extensionUri, 'push', 'Push Commits');
  return done;
}
