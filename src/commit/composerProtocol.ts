/** Rows and repositories are handles into a host snapshot, never paths or Git arguments from the webview. */
export const messageLimit = 32768;
export type ComposerRequest = { type: 'ready' } | { type: 'dialog' } |
  { type: 'draft'; scope: string; edit: number; draftVersion: number; text: string } |
  /** `files`: IDEA's group or folder checkbox, several files in one request (`file` is the first of them). */
  { type: 'toggle'; frame: number; file: number; checked: boolean; op: number; files?: number[] } |
  { type: 'repo'; revision: number; repo: number; op: number } |
  /** `template`: the message came from the commit template; strip # lines and untouched placeholders like git. */
  { type: 'submit'; revision: number; text: string; push: boolean; op: number; amend?: boolean; author?: string; signoff?: boolean; template?: boolean } |
  /** `rollback`: IDEA Ctrl+Alt+Z on a file row instead of its diff (Ctrl+D / double-click). */
  { type: 'diff'; frame: number; file: number; rollback?: boolean };
/** Display language of the webview's own labels. Repository text is never translated. */
export type ComposerLocale = 'en' | 'zh-cn';
/** `group`: the repository folder name when the form shows all repositories (IDEA groups changes by root). */
export interface ComposerFile { id: number; name: string; status: string; color: string; untracked: boolean; group?: string }
interface Draft { scope: string; draft: string; draftVersion: number; editAck: number }
export interface ComposerState extends Draft {
  type: 'state'; revision: number; frame: number; surface: 'sidebar' | 'dialog'; version: string;
  repos: readonly string[]; activeRepo: number | null; root: string; list: string; branch: string; slot?: number;
  /** Sent on first display and inventory changes, not on each check or keystroke. */
  files?: readonly ComposerFile[]; checked: readonly number[]; busy: boolean; notice: string; ack: number; locale?: ComposerLocale;
  /** IDEA Amend: the full message of HEAD ('' = no commit yet). Recent messages for the history (Ctrl+M), newest first. */
  headMessage?: string; recent?: readonly string[];
  /** The form shows every repository's changes; `repo` value `repos.length` selects this mode. */
  all?: boolean;
  /** Recent commit authors for the Author field, "Name <email>". */
  authors?: readonly string[];
  /** The commit message template (setting, git commit.template, or the built-in one). */
  template?: string;
}
export type ComposerReply = ComposerState | ({ type: 'draft' } & Draft) | { type: 'focus' };
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const seq = (x: unknown): x is number => num(x) && x > 0;
/** IDEA's Author field: "Name <email>", as Git's --author expects. */
export const validAuthor = (x: unknown): x is string => typeof x === 'string' && x.length <= 256 && /^[^<>\r\n\0-][^<>\r\n\0]* <[^<>\s\0]+>$/.test(x);
export const validText = (x: unknown): x is string => typeof x === 'string' && x.length <= messageLimit && !x.includes('\0');
export function isRequest(x: unknown): x is ComposerRequest {
  if (!obj(x)) return false;
  switch (x.type) {
    case 'ready': case 'dialog': return true;
    case 'draft': return typeof x.scope === 'string' && x.scope.length <= 120000 && seq(x.edit) && num(x.draftVersion) && validText(x.text);
    case 'toggle': return seq(x.op) && num(x.frame) && num(x.file) && typeof x.checked === 'boolean' &&
      (x.files === undefined || (Array.isArray(x.files) && x.files.length > 0 && x.files.length <= 100000 && x.files.every(num)));
    case 'repo': return seq(x.op) && num(x.revision) && num(x.repo);
    case 'submit': return seq(x.op) && num(x.revision) && validText(x.text) && !!x.text.trim() && typeof x.push === 'boolean' && (x.amend === undefined || typeof x.amend === 'boolean') &&
      (x.author === undefined || validAuthor(x.author)) && (x.signoff === undefined || typeof x.signoff === 'boolean') && (x.template === undefined || typeof x.template === 'boolean');
    case 'diff': return num(x.frame) && num(x.file) && (x.rollback === undefined || x.rollback === true);
    default: return false;
  }
}
const colors = new Set(['charts.blue', 'charts.green', 'charts.red', 'charts.purple', 'charts.orange', 'descriptionForeground', 'editorError.foreground', 'foreground']);
function file(x: unknown): x is ComposerFile {
  return obj(x) && num(x.id) && typeof x.name === 'string' && typeof x.status === 'string' &&
    typeof x.color === 'string' && colors.has(x.color) && typeof x.untracked === 'boolean' && (x.group === undefined || (typeof x.group === 'string' && x.group.length <= 1024));
}
export function isReply(x: unknown): x is ComposerReply {
  if (!obj(x)) return false;
  if (x.type === 'focus') return true;
  if (typeof x.scope !== 'string' || !validText(x.draft) || !num(x.draftVersion) || !num(x.editAck)) return false;
  return x.type === 'draft' || (x.type === 'state' && num(x.revision) && num(x.frame) && num(x.ack) &&
    (x.surface === 'sidebar' || x.surface === 'dialog') && typeof x.version === 'string' && typeof x.root === 'string' &&
    typeof x.branch === 'string' && typeof x.list === 'string' && (x.slot === undefined || num(x.slot)) &&
    Array.isArray(x.repos) && x.repos.every(r => typeof r === 'string') &&
    (x.activeRepo === null || (num(x.activeRepo) && x.activeRepo < x.repos.length)) &&
    (x.files === undefined || (Array.isArray(x.files) && x.files.every(file))) && Array.isArray(x.checked) && x.checked.every(num) &&
    typeof x.busy === 'boolean' && typeof x.notice === 'string' && (x.locale === undefined || x.locale === 'en' || x.locale === 'zh-cn') &&
    (x.headMessage === undefined || validText(x.headMessage)) && (x.recent === undefined || (Array.isArray(x.recent) && x.recent.length <= 50 && x.recent.every(validText))) &&
    (x.all === undefined || typeof x.all === 'boolean') && (x.authors === undefined || (Array.isArray(x.authors) && x.authors.length <= 50 && x.authors.every(validAuthor))) && (x.template === undefined || (typeof x.template === 'string' && x.template.length <= 65536)));
}
