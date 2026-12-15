import * as vscode from 'vscode';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { current, readBranches } from './refs';
import { pullChoices, runPull, type PullChoices } from './pull';
import { isFromView, type PullModel, type ToView } from './pullProtocol';
import { say } from '../i18n';

const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
/**
 * IntelliJ IDEA's Pull dialog: repository (in a multi-repository project), remote, the branch to pull into the current
 * branch, and Modify options (--rebase, --ff-only, --no-ff, --squash, --no-commit, --no-verify).
 */
export async function openPull(host: Host, start: Repo): Promise<void> {
  const repos = host.repos.length ? [...host.repos] : [start], zh = () => uiLocale() === 'zh-cn';
  let index = Math.max(0, repos.indexOf(start)), choices: PullChoices = await pullChoices(await readBranches(repos[index]));
  let into = current(await readBranches(repos[index])), revision = 0, busy = false, notice = '', closed = false;
  const panel = vscode.window.createWebviewPanel('branchwork.pull', zh() ? '拉取' : 'Pull Changes', vscode.ViewColumn.Active, { retainContextWhenHidden: true });
  const model = (): PullModel => ({ revision, locale: uiLocale(), repos: repos.map(r => path.basename(r.root)), repo: index, into, ...choices, busy, notice });
  const send = () => { if (!closed) void panel.webview.postMessage({ type: 'model', model: model() } satisfies ToView); };
  const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
    if (closed || !isFromView(raw)) return;
    if (raw.type === 'ready') { send(); return; }
    if (raw.type === 'cancel') { panel.dispose(); return; }
    if (busy) return;
    if (raw.type === 'choose') {
      busy = true; notice = ''; send();
      try {
        const repo = repos[raw.repo]; if (!repo) throw new Error('Choose a repository.');
        const s = await readBranches(repo), changed = raw.repo !== index;
        choices = await pullChoices(s, changed ? undefined : raw.remote); index = raw.repo; into = current(s); revision++;
      } catch (e) { notice = errorText(e); }
      finally { busy = false; send(); }
      return;
    }
    if (raw.revision !== revision) { send(); return; }
    if (!raw.branch) { notice = zh() ? '选择要拉取的分支。' : 'Choose the branch to pull.'; send(); return; }
    const repo = repos[index];
    busy = true; notice = ''; send();
    try {
      const r = await host.runWrite(repo, async () => runPull(await readBranches(repo), { remote: choices.remote, branch: raw.branch, ...raw.flags }), { anyOpenRepo: true });
      host.refresh();
      if (r.kind === 'conflict') {
        panel.dispose(); const open = zh() ? '解决冲突' : 'Resolve Conflicts';
        if (await say.warn(r.text, open) === open) { if (host.repo !== repo) await host.selectRepo(repo); await vscode.commands.executeCommand('branchwork.resolveConflicts'); }
        return;
      }
      void say.info(`${path.basename(repo.root)}: ${r.text}`); panel.dispose();
    } catch (e) { notice = errorText(e); busy = false; send(); }
  });
  panel.onDidDispose(() => { closed = true; listener.dispose(); });
  mountView(panel.webview, host.context.extensionUri, 'pull', 'Pull Changes');
}
