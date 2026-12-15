/** Shared with the compare webview. No Node or VS Code imports in this module. */
export const MAX_DIFF_TEXT = 2 * 1024 * 1024;
export type DiffLocale = 'en' | 'zh-cn';
export interface DiffSide { readonly title: string; readonly text: string }
export interface DiffModel {
  /** Increases whenever the left text on disk changes (load, save, external edit). */
  readonly revision: number;
  readonly locale: DiffLocale;
  readonly left: DiffSide;
  readonly right: DiffSide;
  /** Which side is the working file (editable when `editable`); the other side is a read-only version. */
  readonly fileSide: 'left' | 'right';
  readonly editable: boolean;
  readonly notice: string;
  readonly busy: boolean;
  /** Partial commit: ids of the changed lines included in the next commit (work line j = 2j, HEAD line i = 2i + 1). Absent = no checkboxes. */
  readonly selected?: readonly number[];
}
export type FromView =
  | { type: 'ready' }
  | { type: 'save'; revision: number; text: string }
  | { type: 'open' }
  | { type: 'dirty'; dirty: boolean }
  | { type: 'select'; revision: number; selected: number[] };
export type ToView = { type: 'model'; model: DiffModel };

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max = MAX_DIFF_TEXT): v is string => typeof v === 'string' && v.length <= max && !v.includes('\0');
const indexes = (v: unknown): v is number[] => Array.isArray(v) && v.length <= 100000 && v.every(n => Number.isInteger(n) && n >= 0 && n < 2000000);
const side = (v: unknown): v is DiffSide => record(v) && text(v.title, 4096) && text(v.text);
export function isFromView(v: unknown): v is FromView {
  if (!record(v)) return false;
  if (v.type === 'ready' || v.type === 'open') return true;
  if (v.type === 'dirty') return typeof v.dirty === 'boolean';
  if (v.type === 'select') return Number.isInteger(v.revision) && (v.revision as number) >= 0 && indexes(v.selected);
  return v.type === 'save' && Number.isInteger(v.revision) && (v.revision as number) >= 0 && text(v.text);
}
export function isToView(v: unknown): v is ToView {
  if (!record(v) || v.type !== 'model' || !record(v.model)) return false;
  const m = v.model;
  return Number.isInteger(m.revision) && (m.locale === 'en' || m.locale === 'zh-cn') && side(m.left) && side(m.right) && (m.fileSide === 'left' || m.fileSide === 'right') &&
    typeof m.editable === 'boolean' && text(m.notice, 8192) && typeof m.busy === 'boolean' && (m.selected === undefined || indexes(m.selected));
}
