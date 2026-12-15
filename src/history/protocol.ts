/** Shared with the file History webview. No Node or VS Code imports in this module. */
export interface HistoryRow { readonly short: string; readonly subject: string; readonly author: string; readonly date: string; readonly path: string }
export interface HistoryModel { readonly locale: 'en' | 'zh-cn'; readonly file: string; readonly repo: string; readonly rows: readonly HistoryRow[]; readonly more: boolean; readonly notice: string; readonly busy: boolean }
export type HistoryAction = 'diff' | 'local' | 'get';
export type FromView = { type: 'ready' } | { type: 'act'; action: HistoryAction; row: number };
export type ToView = { type: 'model'; model: HistoryModel };
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 4096 && !v.includes('\0');
export function isFromView(v: unknown): v is FromView {
  if (!record(v)) return false;
  if (v.type === 'ready') return true;
  return v.type === 'act' && ['diff', 'local', 'get'].includes(v.action as string) && Number.isInteger(v.row) && (v.row as number) >= 0 && (v.row as number) < 1000;
}
export function isToView(v: unknown): v is ToView {
  if (!record(v) || v.type !== 'model' || !record(v.model)) return false;
  const m = v.model;
  return (m.locale === 'en' || m.locale === 'zh-cn') && text(m.file) && text(m.repo) && text(m.notice) && typeof m.more === 'boolean' && typeof m.busy === 'boolean' &&
    Array.isArray(m.rows) && m.rows.length <= 1000 && m.rows.every((r: unknown) => record(r) && text(r.short) && text(r.subject) && text(r.author) && text(r.date) && text(r.path));
}
