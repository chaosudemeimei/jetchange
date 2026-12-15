/** Shared with IDEA's "Conflicts" dialog webview. No Node or VS Code imports in this module. */
export type ConflictSideState = 'modified' | 'added' | 'deleted';
export type ConflictOperation = 'merge' | 'rebase' | 'cherry-pick' | 'revert';
export interface ConflictRow { readonly path: string; readonly yours: ConflictSideState; readonly theirs: ConflictSideState }
export interface ConflictsModel {
  readonly revision: number;
  readonly locale: 'en' | 'zh-cn';
  readonly repo: string;
  readonly branch: string;
  /** The Git operation in progress, if any: decides which of Continue / Skip / Abort are offered. */
  readonly operation?: ConflictOperation;
  readonly files: readonly ConflictRow[];
  readonly busy: boolean;
  readonly notice: string;
}
export type ConflictAction = 'continue' | 'skip' | 'abort';
export type FromView =
  | { type: 'ready' }
  | { type: 'accept'; revision: number; side: 'yours' | 'theirs'; files: number[] }
  | { type: 'merge'; revision: number; file: number }
  | { type: 'operation'; revision: number; action: ConflictAction }
  | { type: 'close' };
export type ToView = { type: 'model'; model: ConflictsModel };

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, max = 1 << 30): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 4096 && !v.includes('\0');
const states = ['modified', 'added', 'deleted'];
export function isFromView(v: unknown): v is FromView {
  if (!record(v)) return false;
  if (v.type === 'ready' || v.type === 'close') return true;
  if (!int(v.revision)) return false;
  if (v.type === 'accept') return (v.side === 'yours' || v.side === 'theirs') && Array.isArray(v.files) && v.files.length > 0 && v.files.length <= 10000 && v.files.every(f => int(f, 10000));
  if (v.type === 'merge') return int(v.file, 10000);
  return v.type === 'operation' && ['continue', 'skip', 'abort'].includes(v.action as string);
}
export function isToView(v: unknown): v is ToView {
  if (!record(v) || v.type !== 'model' || !record(v.model)) return false;
  const m = v.model;
  return int(m.revision) && (m.locale === 'en' || m.locale === 'zh-cn') && text(m.repo) && text(m.branch) && text(m.notice) && typeof m.busy === 'boolean' &&
    (m.operation === undefined || ['merge', 'rebase', 'cherry-pick', 'revert'].includes(m.operation as string)) &&
    Array.isArray(m.files) && m.files.length <= 10000 && m.files.every((f: unknown) => record(f) && text(f.path) && states.includes(f.yours as string) && states.includes(f.theirs as string));
}
/** What each side did, from the index stages Git keeps for an unmerged path (1 = base, 2 = yours, 3 = theirs). */
export function sideStates(stages: { 1?: unknown; 2?: unknown; 3?: unknown }): { yours: ConflictSideState; theirs: ConflictSideState } {
  const side = (s: unknown): ConflictSideState => s ? (stages[1] ? 'modified' : 'added') : 'deleted';
  return { yours: side(stages[2]), theirs: side(stages[3]) };
}
