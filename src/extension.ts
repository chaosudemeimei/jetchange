import * as vscode from 'vscode';
import { Runtime } from './workbench/runtime';
import { registerBranches } from './branch';
import { registerCommit } from './commit';
import { registerInsight } from './insight';
import { registerLog } from './log';
import { registerMerge } from './merge';
import { registerTools } from './tools';
import { registerHistory } from './history';
import { registerRepoTools } from './repo';
import { setReadGit } from './git';
import { detectReadGit, localGit } from './workbench/fastGit';
import { say } from './i18n';
import { registerAutofetch } from './workbench/autofetch';
import { exportHandover } from './workbench/handover';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // 0.5.1: leave the stored state for JetChange, which replaces this extension under a new ID.
  void exportHandover(context).catch(() => { /* JetChange then starts with empty state */ });
  if (!vscode.workspace.isTrusted) return;
  // Reads skip a slow PATH wrapper (writes still use it). See branchwork.git.readPath.
  const applyReadGit = () => {
    const setting = vscode.workspace.getConfiguration('branchwork.git').get<string>('readPath', '').trim(), exe = detectReadGit(setting);
    const local = setting === 'off' ? '' : localGit(exe); setReadGit(exe, local); return local || exe;
  };
  const host = new Runtime(context), fast = applyReadGit();
  if (fast) host.log(`Read-only Git commands use ${fast}; writes use the Git on PATH.`);
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('branchwork.git.readPath')) applyReadGit(); }));
  context.subscriptions.push(host,
    vscode.commands.registerCommand('branchwork.selectRepository', async () => {
      try { await host.selectRepo(); } catch (e) { void say.error(e instanceof Error ? e.message : String(e)); }
    }),
    vscode.commands.registerCommand('branchwork.refresh', () => host.discover()));
  await host.discover();
  registerCommit(host); registerLog(host); registerMerge(host); registerInsight(host); registerBranches(host); registerTools(host); registerHistory(host); registerRepoTools(host); registerAutofetch(host);
}
