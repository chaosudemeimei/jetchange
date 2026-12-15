/** Shared with IDEA's Pull dialog webview. No Node or VS Code imports in this module. */
export interface PullModel {
  readonly revision: number; readonly locale: 'en' | 'zh-cn';
  readonly repos: readonly string[]; readonly repo: number; readonly into: string;
  readonly remotes: readonly string[]; readonly remote: string; readonly branches: readonly string[]; readonly branch: string;
  readonly busy: boolean; readonly notice: string;
}
export interface PullFlags { readonly rebase: boolean; readonly ffOnly: boolean; readonly noFf: boolean; readonly squash: boolean; readonly noCommit: boolean; readonly noVerify: boolean }
export type FromView =
  | { type: 'ready' } | { type: 'cancel' }
  | { type: 'choose'; repo: number; remote: string }
  | { type: 'pull'; revision: number; branch: string; flags: PullFlags };
export type ToView = { type: 'model'; model: PullModel };
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 4096): v is string => typeof v === 'string' && v.length <= max && !v.includes('\0');
const flagNames = ['rebase', 'ffOnly', 'noFf', 'squash', 'noCommit', 'noVerify'] as const;
export function isFromView(v: unknown): v is FromView {
  if (!record(v)) return false;
  if (v.type === 'ready' || v.type === 'cancel') return true;
  if (v.type === 'choose') return Number.isInteger(v.repo) && (v.repo as number) >= 0 && (v.repo as number) < 1000 && text(v.remote, 255);
  return v.type === 'pull' && Number.isInteger(v.revision) && (v.revision as number) >= 0 && text(v.branch, 255) && record(v.flags) &&
    flagNames.every(k => typeof (v.flags as Record<string, unknown>)[k] === 'boolean');
}
export function isToView(v: unknown): v is ToView {
  if (!record(v) || v.type !== 'model' || !record(v.model)) return false;
  const m = v.model;
  return Number.isInteger(m.revision) && (m.locale === 'en' || m.locale === 'zh-cn') && Array.isArray(m.repos) && m.repos.every(r => text(r)) && Number.isInteger(m.repo) &&
    text(m.into) && Array.isArray(m.remotes) && m.remotes.every(r => text(r)) && text(m.remote) && Array.isArray(m.branches) && m.branches.length <= 20000 &&
    m.branches.every(b => text(b)) && text(m.branch) && typeof m.busy === 'boolean' && text(m.notice);
}
