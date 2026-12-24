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
import { copyLocalHistory, importHandover, migrateSettings } from './workbench/handover';
import { registerOnboarding } from './workbench/onboarding';

/** Branchwork → JetChange: take over the old extension's settings, stored state and local history (each only once). */
async function takeOver(context: vscode.ExtensionContext): Promise<void> {
  const dir = (u?: vscode.Uri) => u?.scheme === 'file' ? u.fsPath : undefined;
  const [global, workspace] = await Promise.all([importHandover(dir(context.globalStorageUri), context.globalState), importHandover(dir(context.storageUri), context.workspaceState)]);
  const copied = await copyLocalHistory(dir(context.storageUri)).catch(() => false);
  const keys = Object.keys((context.extension?.packageJSON as { contributes?: { configuration?: { properties?: object } } } | undefined)?.contributes?.configuration?.properties ?? {});
  const targets = { global: vscode.ConfigurationTarget.Global, workspace: vscode.ConfigurationTarget.Workspace, folder: vscode.ConfigurationTarget.WorkspaceFolder };
  const moved = await migrateSettings(keys, {
    inspect: (key, folder) => vscode.workspace.getConfiguration(undefined, (folder as vscode.WorkspaceFolder | undefined)?.uri).inspect(key),
    update: (key, value, target, folder) => Promise.resolve(vscode.workspace.getConfiguration(undefined, (folder as vscode.WorkspaceFolder | undefined)?.uri).update(key, value, targets[target]))
  }, vscode.workspace.workspaceFolders ?? []);
  if (global || workspace || copied || moved.length) console.log(`JetChange took over from Branchwork: ${global + workspace} stored values, ${moved.length} settings${copied ? ', local history' : ''}.`);
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // Before anything reads state or settings (the runtime reads the selected repository at once).
  await takeOver(context).catch(() => { /* start with defaults */ });
  if (!vscode.workspace.isTrusted) return;
  // Reads skip a slow PATH wrapper (writes still use it). See jetchange.git.readPath.
  const applyReadGit = () => {
    const setting = vscode.workspace.getConfiguration('jetchange.git').get<string>('readPath', '').trim(), exe = detectReadGit(setting);
    const local = setting === 'off' ? '' : localGit(exe); setReadGit(exe, local); return local || exe;
  };
  const host = new Runtime(context), fast = applyReadGit();
  if (fast) host.log(`Read-only Git commands use ${fast}; writes use the Git on PATH.`);
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('jetchange.git.readPath')) applyReadGit(); }));
  context.subscriptions.push(host,
    vscode.commands.registerCommand('jetchange.selectRepository', async () => {
      try { await host.selectRepo(); } catch (e) { void say.error(e instanceof Error ? e.message : String(e)); }
    }),
    vscode.commands.registerCommand('jetchange.refresh', () => host.discover()));
  await host.discover();
  registerCommit(host); registerLog(host); registerMerge(host); registerInsight(host); registerBranches(host); registerTools(host); registerHistory(host); registerRepoTools(host); registerAutofetch(host); registerOnboarding(host);
}
