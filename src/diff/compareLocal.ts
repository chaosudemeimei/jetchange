import * as vscode from 'vscode';
import * as path from 'node:path';
import type { Host } from '../host';
import type { Repo } from '../git';
import { uiLocale } from '../commit/composer';
import { showFileDiff } from './viewer';
import { say } from '../i18n';

/**
 * IDEA "Compare with Local" / "Show Diff with Working Tree": the files that differ between a revision (a commit or a
 * branch) and the working tree, then the IDEA compare window (revision read-only on the left, your file editable).
 * `label` names the revision in titles, e.g. a short hash or a branch name.
 */
export async function compareWithLocal(host: Host, repo: Repo, rev: string, label: string): Promise<void> {
  const zh = uiLocale() === 'zh-cn';
  const raw = await repo.run(['diff', '--name-status', '--no-renames', '-z', rev, '--'], { maxBytes: 4 << 20 });
  const parts = raw.split('\0'), files: { status: string; file: string }[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) if (parts[i]) files.push({ status: parts[i], file: parts[i + 1] });
  if (!files.length) { void say.info(zh ? `工作区和 ${label} 完全相同。` : `The working tree matches ${label}.`); return; }
  const names: Record<string, string> = zh ? { M: '修改', A: '仅本地有', D: '本地已删除', T: '类型改变' } : { M: 'Modified', A: 'Only local', D: 'Deleted locally', T: 'Type changed' };
  const pick = await vscode.window.showQuickPick(files.map(f => ({ label: f.file, description: names[f.status[0]] ?? f.status, f })),
    { title: zh ? `与本地比较：${label} ↔ 工作区（${files.length} 个文件）` : `Compare with Local: ${label} ↔ working tree (${files.length} files)`, matchOnDescription: true, ignoreFocusOut: true });
  if (!pick) return;
  const { status, file } = pick.f, name = path.basename(file), local = zh ? '本地' : 'Local';
  const old = status[0] === 'A' ? '' : await repo.run(['show', `${rev}:${file}`], { maxBytes: 2 << 20 });
  const shown = status[0] !== 'D' && await showFileDiff(host, { repo, file, otherText: old, fileSide: 'right',
    otherTitle: `${label} · ${file}`, fileTitle: `${local} · ${file}`, panelTitle: `${name} (${label} ↔ ${local})` }).catch(() => false);
  if (!shown) await vscode.commands.executeCommand('vscode.diff', host.textUri(name, old),
    status[0] === 'D' ? host.textUri(`deleted-${name}`, '') : vscode.Uri.file(repo.workPath(file)), `${file} (${label} ↔ ${local})`);
}
