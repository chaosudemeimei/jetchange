import * as os from 'node:os';
export const issues = 'https://github.com/chaosudemeimei/jetchange/issues';
/** One line per fact a maintainer needs to reproduce a problem. Nothing is sent anywhere: the user decides what to post. */
export interface Diagnostics { editor: string; editorVersion: string; extensionVersion: string; git: string; os: string }
/** The template's "Editor" drop-down accepts VS Code, Cursor, Kiro or Other. */
export function editorName(appName: string): string {
  if (/cursor/i.test(appName)) return 'Cursor';
  if (/kiro/i.test(appName)) return 'Kiro';
  if (/visual studio code|vs ?code/i.test(appName)) return 'VS Code';
  return 'Other';
}
export function osName(platform: string): string { return platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : 'Linux'; }
/** The new-issue link with the form fields filled in (GitHub issue forms read ids from the query string). */
export function issueUrl(template: 'bug_report.yml' | 'feature_request.yml', d: Diagnostics): string {
  const q = new URLSearchParams({ template });
  if (template === 'bug_report.yml') {
    q.set('editor', d.editor); q.set('editor-version', d.editorVersion); q.set('extension-version', d.extensionVersion); q.set('git-version', d.git); q.set('os', d.os);
  }
  return `${issues}/new?${q.toString()}`;
}
export function diagnosticText(d: Diagnostics): string {
  return [`JetChange ${d.extensionVersion}`, `${d.editor} ${d.editorVersion}`, d.git, `${d.os} (${os.release()})`].join('\n');
}
