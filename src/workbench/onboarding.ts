import * as vscode from 'vscode';
import { execFile } from 'node:child_process';
import type { Host } from '../host';
import { say, uiLocale } from '../i18n';
import { diagnosticText, editorName, issueUrl, issues, osName, type Diagnostics } from './feedback';
function gitVersion(): Promise<string> {
  return new Promise(resolve => execFile('git', ['--version'], { timeout: 3000, windowsHide: true }, (error, stdout) => resolve(error ? 'unknown' : stdout.trim().replace(/^git version\s+/i, ''))));
}
async function collect(context: vscode.ExtensionContext): Promise<Diagnostics> {
  return {
    editor: editorName(vscode.env.appName), editorVersion: vscode.version, extensionVersion: String((context.extension?.packageJSON as { version?: string } | undefined)?.version ?? 'unknown'),
    git: await gitVersion(), os: osName(process.platform)
  };
}
const walkthrough = 'chaosudemeimei.jetchange#jetchange.gettingStarted';
async function openWalkthrough(): Promise<void> {
  try { await vscode.commands.executeCommand('workbench.action.openWalkthrough', walkthrough, false); }
  catch { void say.info('Open the JetChange icon in the Activity Bar to start: check files, then press Ctrl+K.'); }
}
async function reportIssue(context: vscode.ExtensionContext): Promise<void> {
  const zh = uiLocale() === 'zh-cn';
  const pick = await vscode.window.showQuickPick([
    { label: zh ? '$(bug) 报告问题' : '$(bug) Report a bug', detail: zh ? '在 GitHub 打开问题表单，版本信息已自动填好' : 'Opens the GitHub form with your versions filled in', id: 'bug' },
    { label: zh ? '$(lightbulb) 提建议' : '$(lightbulb) Suggest a feature', detail: zh ? '在 GitHub 打开功能建议表单' : 'Opens the GitHub feature request form', id: 'feature' },
    { label: zh ? '$(list-unordered) 查看已有问题' : '$(list-unordered) Browse existing issues', detail: issues, id: 'list' },
    { label: zh ? '$(copy) 复制版本信息' : '$(copy) Copy version details', detail: zh ? '只复制到剪贴板，不会发送到任何地方' : 'Copies to the clipboard only; nothing is sent anywhere', id: 'copy' }
  ], { title: zh ? 'JetChange：反馈' : 'JetChange: Feedback' });
  if (!pick) return;
  const d = await collect(context);
  if (pick.id === 'copy') { await vscode.env.clipboard.writeText(diagnosticText(d)); void say.info('Version details copied.'); return; }
  const url = pick.id === 'list' ? issues : issueUrl(pick.id === 'bug' ? 'bug_report.yml' : 'feature_request.yml', d);
  await vscode.env.openExternal(vscode.Uri.parse(url));
}
const noticeKey = 'jetchange.shortcutsNoticeShown';
/** Shown once, in the first workspace that has a repository: the shortcuts replace some of the editor's keys. */
export async function shortcutNotice(context: vscode.ExtensionContext, hasRepo: boolean): Promise<void> {
  if (!hasRepo || context.globalState.get<boolean>(noticeKey)) return;
  await context.globalState.update(noticeKey, true);
  if (!vscode.workspace.getConfiguration('jetchange').get<boolean>('ideaShortcuts', true)) return;
  const mac = process.platform === 'darwin', mod = mac ? 'Cmd' : 'Ctrl';
  const start = 'Getting Started', off = 'Turn Off Shortcuts', keys = 'Show Shortcuts';
  const answer = await say.info(`JetChange uses IntelliJ IDEA's shortcuts in Git folders: ${mod}+K commit, ${mod}+Shift+K push, ${mod}+T update project, ${mac ? 'Cmd+9' : 'Alt+9'} Git log. They replace the editor's own keys there.`, start, keys, off);
  if (answer === start) await openWalkthrough();
  else if (answer === keys) await vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', 'jetchange');
  else if (answer === off) await vscode.workspace.getConfiguration('jetchange').update('ideaShortcuts', false, vscode.ConfigurationTarget.Global);
}
export function registerOnboarding(host: Host): void {
  const context = host.context;
  context.subscriptions.push(
    vscode.commands.registerCommand('jetchange.gettingStarted', () => openWalkthrough()),
    vscode.commands.registerCommand('jetchange.reportIssue', () => reportIssue(context).catch(e => host.log(e instanceof Error ? e.message : String(e)))));
  void shortcutNotice(context, host.repos.length > 0).catch(() => { /* a notice is never worth an error */ });
}
