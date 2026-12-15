import * as vscode from 'vscode';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { mountView } from '../view';
import { uiLocale } from '../commit/composer';
import { showTextDiff } from '../diff/viewer';
import { isFromView, type InfoGroup, type InfoModel, type ToView } from './updateInfoProtocol';
import { readUpdateInfo, type UpdateRange } from './updateInfoData';
import { say } from '../i18n';

/**
 * IntelliJ IDEA's "Update Info" tab: after Update Project, the commits that arrived in each repository, their files,
 * and (double-click) a read-only IDEA-style comparison of a file before and after the commit.
 */
export async function showUpdateInfo(host: Host, ranges: readonly UpdateRange[]): Promise<void> {
  const data = await Promise.all(ranges.map(r => readUpdateInfo(r)));
  const groups: InfoGroup[] = data.map((d, i) => ({ repo: path.basename(ranges[i].repo.root), branch: ranges[i].branch, range: `${ranges[i].from.slice(0, 8)}..${ranges[i].to.slice(0, 8)}`, commits: d.commits, more: d.more }));
  const zh = uiLocale() === 'zh-cn';
  const panel = vscode.window.createWebviewPanel('branchwork.updateInfo', zh ? '更新信息' : 'Update Info', vscode.ViewColumn.Active, { retainContextWhenHidden: true });
  const model: InfoModel = { locale: uiLocale(), when: new Date().toLocaleString(), groups };
  const listener = panel.webview.onDidReceiveMessage(async (raw: unknown) => {
    if (!isFromView(raw)) return;
    if (raw.type === 'ready') { void panel.webview.postMessage({ type: 'model', model } satisfies ToView); return; }
    if (raw.type === 'log') { await vscode.commands.executeCommand('branchwork.showLog'); return; }
    const d = data[raw.group], r = ranges[raw.group], c = d?.oids[raw.commit], f = d?.commits[raw.commit]?.files[raw.file];
    if (!d || !r || !c || !f) return;
    const [before, after] = await Promise.all([fileAt(r.repo, `${c}^`, f.before ?? f.path), fileAt(r.repo, c, f.path)]);
    const name = f.path.split('/').pop() || f.path, short = c.slice(0, 10);
    if (!showTextDiff(host, { title: `${name} (${short})`, leftTitle: `${short}^ · ${f.before ?? f.path}`, leftText: before, rightTitle: `${short} · ${f.path}`, rightText: after }))
      void say.warn(zh ? `${name} 不是文本文件，无法对比。` : `${name} is not a text file and cannot be compared.`);
  });
  panel.onDidDispose(() => listener.dispose());
  mountView(panel.webview, host.context.extensionUri, 'updateinfo', 'Update Info');
}
/** A file's text at a revision; '' when it does not exist there (added or deleted by the commit). */
async function fileAt(repo: Repo, rev: string, file: string): Promise<string> {
  const r = await repo.result(['show', `${rev}:${file}`], { accept: [128], maxBytes: 4 << 20 }).catch(() => undefined);
  return r && !r.code ? r.stdout.toString('utf8') : '';
}
