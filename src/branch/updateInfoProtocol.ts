/** Shared with IDEA's "Update Info" webview. No Node or VS Code imports in this module. */
export interface InfoFile { readonly status: string; readonly path: string }
export interface InfoCommit { readonly short: string; readonly subject: string; readonly author: string; readonly date: string; readonly files: readonly InfoFile[] }
export interface InfoGroup { readonly repo: string; readonly branch: string; readonly range: string; readonly commits: readonly InfoCommit[]; readonly more: boolean }
export interface InfoModel { readonly locale: 'en' | 'zh-cn'; readonly when: string; readonly groups: readonly InfoGroup[] }
export type FromView = { type: 'ready' } | { type: 'open'; group: number; commit: number; file: number } | { type: 'log' };
export type ToView = { type: 'model'; model: InfoModel };

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100000;
const text = (v: unknown, max = 4096): v is string => typeof v === 'string' && v.length <= max && !v.includes('\0');
export function isFromView(v: unknown): v is FromView {
  if (!record(v)) return false;
  if (v.type === 'ready' || v.type === 'log') return true;
  return v.type === 'open' && int(v.group) && int(v.commit) && int(v.file);
}
export function isToView(v: unknown): v is ToView {
  if (!record(v) || v.type !== 'model' || !record(v.model)) return false;
  const m = v.model;
  return (m.locale === 'en' || m.locale === 'zh-cn') && text(m.when) && Array.isArray(m.groups) && m.groups.length <= 1000 &&
    m.groups.every((g: unknown) => record(g) && text(g.repo) && text(g.branch) && text(g.range) && typeof g.more === 'boolean' && Array.isArray(g.commits) && g.commits.length <= 500 &&
      g.commits.every((c: unknown) => record(c) && text(c.short) && text(c.subject) && text(c.author) && text(c.date) && Array.isArray(c.files) && c.files.length <= 2000 &&
        c.files.every((f: unknown) => record(f) && text(f.status, 8) && text(f.path))));
}
