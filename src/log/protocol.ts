// Data only. This module also runs in the sandboxed webview.
import { isDatePreset, queryPath, queryText, validFilters, type DatePreset, type LogFilters } from './filters';
// Hard ceilings at both ends of the picker protocol; no repository data is added to a normal state message.
export const MAX_CHOICES = 128;
export interface PathChoice { name: string; directory: boolean }
export type ChoiceTarget = { picker: 'author' } | { picker: 'path'; directory: string };
export type ChoiceList = { picker: 'author'; items: string[]; limited: boolean } | { picker: 'path'; directory: string; items: PathChoice[]; limited: boolean };
interface ChoiceStamp { rev: number; repo: string; requestId: number }
export type ChoiceRequest = { type: 'choices' } & ChoiceStamp & ChoiceTarget;
export type ChoiceReply = { type: 'choices' } & ChoiceStamp & ChoiceList;
export type ChoiceError = { type: 'choiceError'; text: string } & ChoiceStamp;
export const childPath = (dir: string, name: string): string => dir ? `${dir}/${name}` : name;
export const PAGE = 64, MAX_COMMITS = 1024, MAX_REFS = 512, MAX_LANES = 96;
export const MAX_FILES = 1000, MAX_PLAN = 50, MAX_MESSAGE = 32768;
export const actions = ['compare-local', 'checkout', 'branch', 'tag', 'patch', 'cherry-pick', 'revert', 'undo', 'reset-soft', 'reset-mixed', 'reset-hard', 'rebase'] as const;
export type Action = typeof actions[number];
export const verbs = ['pick', 'reword', 'fixup', 'squash', 'drop'] as const;
export type Verb = typeof verbs[number];
export interface Step { oid: string; verb: Verb; message?: string }
export interface Ref { name: string; oid: string }
/** `repo`: index into State.repos when the log shows several repositories (IDEA's multi-root log). */
/** email: the author's email, only to bold your own commits. */
export interface Commit { oid: string; parents: string[]; author: string; date: string; subject: string; repo?: number; email?: string }
export interface Line { kind: 'in' | 'out' | 'through'; from: number; to: number; color: number }
export interface Row extends Commit { lane: number; color: number; width: number; lines: Line[] }
export interface FileChange { path: string; previous: string; status: string }
/** `branches`: local and remote branches (and HEAD) that contain the commit, sent in a second, later message. */
export interface Details { oid: string; parents: string[]; parent: number; author: string; date: string; message: string; files: FileChange[]; truncated: boolean; branches?: string[] }
export interface PlanItem { oid: string; message: string }
export interface Recovery { label: string; id?: string }
export interface State { type: 'state'; rev: number; repo: string; head: string; branch: string; refs: Ref[]; ref: string; search: string; filters: LogFilters; rows: Row[]; more: boolean; capped: boolean; recovery: Recovery; /** Several repositories in one log: their folder names, indexed by Row.repo. */ repos?: string[];
  /** IDEA "Show History for Selection": rows are the commits that touched these lines, not a paged walk. */ pinned?: { path: string; from: number; to: number };
  /** The repository's user.name / user.email: IDEA shows your own commits in bold. */ me?: { name: string; email: string };
  /** The search text is code, not a message: commits that added or removed it (git log -S). */ code?: boolean }
export type ToView = State | ChoiceReply | ChoiceError | { type: 'detail'; rev: number; detail: Details } | { type: 'plan'; rev: number; token: string; branch: string; commits: PlanItem[] } | { type: 'notice'; rev: number; text: string; error: boolean };
export type ToHost = ChoiceRequest | { type: 'ready' | 'repository' } | { type: 'query'; rev: number; repo?: string; queryId?: number; ref: string; search: string; filters?: LogFilters; datePreset?: DatePreset; code?: boolean } | { type: 'copyRevision'; rev: number; oid: string } | { type: 'more'; rev: number } | { type: 'select'; rev: number; oid: string; parent: number } | { type: 'diff'; rev: number; oid: string; parent: number; file: number } | { type: 'act'; rev: number; oid: string; action: Action } | { type: 'apply'; rev: number; token: string; steps: Step[] } | { type: 'recover'; rev: number; id: string; mode: 'abort' | 'continue' };

const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max && !x.includes('\0');
const int = (x: unknown, max = Number.MAX_SAFE_INTEGER): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 && x <= max;
const list = <T>(x: unknown, max: number, predicate: (v: unknown) => v is T): x is T[] => Array.isArray(x) && x.length <= max && x.every(predicate);
export const oid = (s: unknown): s is string => typeof s === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(s);
const token = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{32}$/.test(s);
export { queryText } from './filters';
/** A scope: '' (all refs), or one or more full ref names separated by newlines (IDEA's multi-select branch filter). */
const oneRef = (s: string) => s.length <= 1024 && /^refs\/(heads|tags|remotes)\/.+$/u.test(s);
const refName = (s: unknown): s is string => text(s, 32 * 1024) && (s === '' || s.split('\n').every((r, i, a) => oneRef(r) && a.indexOf(r) === i && a.length <= 64));
/** The refs of a scope value. */
export const scopeRefs = (scope: string) => scope && scope !== 'HEAD' ? scope.split('\n') : [];
export const validStep = (x: unknown): x is Step => record(x) && oid(x.oid) && verbs.some(v => v === x.verb) && (x.verb === 'reword' ? text(x.message, MAX_MESSAGE) && !!x.message.trim() : x.message === undefined);
const only = (x: Record<string, unknown>, keys: string[]) => Object.keys(x).every(k => keys.includes(k));
const repoName = (x: unknown): x is string => text(x, 32768) && x !== '';
const stamped = (x: Record<string, unknown>) => int(x.requestId) && repoName(x.repo); // callers already checked rev
const stampKeys = ['type', 'rev', 'repo', 'requestId'];
function choiceShape(x: Record<string, unknown>, reply: boolean): boolean {
  if (!stamped(x) || (reply && typeof x.limited !== 'boolean')) return false;
  if (reply) {
    if (!Array.isArray(x.items) || x.items.length > MAX_CHOICES) return false;
    for (let i = 0; i < x.items.length; i++) if (!Object.hasOwn(x.items, i)) return false;
  }
  const keys = [...stampKeys, 'picker', ...(reply ? ['items', 'limited'] : [])];
  if (x.picker === 'author') return only(x, keys) && (!reply || list(x.items, MAX_CHOICES, (v): v is string => queryText(v) && !!v));
  const dir = x.directory;
  return x.picker === 'path' && queryPath(dir) && only(x, [...keys, 'directory']) && (!reply || list(x.items, MAX_CHOICES,
    (v): v is PathChoice => record(v) && only(v, ['name', 'directory']) && typeof v.directory === 'boolean' && typeof v.name === 'string' && !!v.name && !v.name.includes('/') && queryPath(childPath(dir, v.name))));
}
export function fromView(x: unknown): x is ToHost {
  if (!record(x)) return false;
  if (x.type === 'ready' || x.type === 'repository') return true;
  if (!int(x.rev)) return false;
  switch (x.type) {
    case 'choices': return choiceShape(x, false);
    case 'query': return only(x, ['type', 'rev', 'repo', 'queryId', 'ref', 'search', 'filters', 'datePreset', 'code']) && (x.code === undefined || typeof x.code === 'boolean') && (x.queryId === undefined || int(x.queryId)) && (x.repo === undefined || repoName(x.repo)) && refName(x.ref) && queryText(x.search) && (x.filters === undefined || validFilters(x.filters)) && (x.datePreset === undefined || isDatePreset(x.datePreset));
    case 'copyRevision': return oid(x.oid);
    case 'more': return true;
    case 'select': return oid(x.oid) && int(x.parent, MAX_LANES);
    case 'diff': return oid(x.oid) && int(x.parent, MAX_LANES) && int(x.file, MAX_FILES - 1);
    case 'act': return oid(x.oid) && actions.some(a => a === x.action);
    case 'apply': return token(x.token) && list(x.steps, MAX_PLAN, validStep) && x.steps.length > 0;
    case 'recover': return token(x.id) && (x.mode === 'abort' || x.mode === 'continue');
    default: return false;
  }
}
const line = (x: unknown): x is Line => record(x) && (x.kind === 'in' || x.kind === 'out' || x.kind === 'through') && int(x.from, MAX_LANES - 1) && int(x.to, MAX_LANES - 1) && int(x.color, 7);
const row = (x: unknown): x is Row => record(x) && oid(x.oid) && list(x.parents, MAX_LANES, oid) && text(x.author, 1024) && text(x.date, 100) && text(x.subject, 4096) && int(x.lane, MAX_LANES - 1) && int(x.color, 7) && int(x.width, MAX_LANES) && list(x.lines, MAX_LANES * 2 + 1, line) && (x.repo === undefined || int(x.repo, 63)) && (x.email === undefined || text(x.email, 320));
const file = (x: unknown): x is FileChange => record(x) && text(x.path, 8192) && text(x.previous, 8192) && text(x.status, 8);
const details = (x: unknown): x is Details => record(x) && oid(x.oid) && list(x.parents, MAX_LANES, oid) && int(x.parent, MAX_LANES) && text(x.author, 4096) && text(x.date, 100) && text(x.message, 512 * 1024) && list(x.files, MAX_FILES, file) && typeof x.truncated === 'boolean' &&
  (x.branches === undefined || list(x.branches, 500, (b: unknown) => text(b, 512)));
const ref = (x: unknown): x is Ref => record(x) && typeof x.name === 'string' && oneRef(x.name) && oid(x.oid);
const item = (x: unknown): x is PlanItem => record(x) && oid(x.oid) && text(x.message, MAX_MESSAGE);
export function fromHost(x: unknown): x is ToView {
  if (!record(x) || !int(x.rev)) return false;
  switch (x.type) {
    case 'state': return (x.code === undefined || typeof x.code === 'boolean') && (x.me === undefined || (record(x.me) && only(x.me, ['name', 'email']) && text(x.me.name, 320) && text(x.me.email, 320))) && (x.repos === undefined || list(x.repos, 64, (r: unknown) => text(r, 1024))) &&
      (x.pinned === undefined || (record(x.pinned) && only(x.pinned, ['path', 'from', 'to']) && queryPath(x.pinned.path) && !!x.pinned.path && int(x.pinned.from, 1000000) && int(x.pinned.to, 1000000) && x.pinned.from >= 1 && x.pinned.from <= x.pinned.to)) && text(x.repo, 32768) && (x.head === '' || oid(x.head)) && text(x.branch, 1024) && list(x.refs, MAX_REFS, ref) && refName(x.ref) && queryText(x.search) && validFilters(x.filters) && list(x.rows, MAX_COMMITS, row) && typeof x.more === 'boolean' && typeof x.capped === 'boolean' && record(x.recovery) && text(x.recovery.label, 4096) && (x.recovery.id === undefined || token(x.recovery.id));
    case 'choices': return choiceShape(x, true);
    case 'choiceError': return stamped(x) && only(x, [...stampKeys, 'text']) && text(x.text, 1024);
    case 'detail': return details(x.detail);
    case 'plan': return token(x.token) && text(x.branch, 1024) && list(x.commits, MAX_PLAN, item) && x.commits.length > 0;
    case 'notice': return text(x.text, 16384) && typeof x.error === 'boolean';
    default: return false;
  }
}
