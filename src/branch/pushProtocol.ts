/** Shared with IDEA's Push dialog webview. No Node or VS Code imports in this module. */
import type { InfoFile } from './updateInfoProtocol';
export interface PushViewCommit { readonly short: string; readonly subject: string; readonly author: string; readonly date: string; readonly files: readonly InfoFile[] }
/** One repository in the dialog (IDEA lists every repository with outgoing commits). */
export interface PushRepoView {
  readonly repo: string; readonly branch: string;
  readonly remote: string; readonly remotes: readonly string[]; readonly target: string;
  readonly exists: boolean; readonly tracked: boolean;
  readonly commits: readonly PushViewCommit[]; readonly more: boolean;
  readonly behind: number; readonly unknownTip: boolean;
  /** Ticked for the next Push. */
  readonly checked: boolean;
  /** A problem reading this repository; it cannot be pushed from here. */
  readonly error: string;
}
export interface PushModel {
  readonly revision: number; readonly locale: 'en' | 'zh-cn';
  readonly repos: readonly PushRepoView[];
  readonly busy: boolean; readonly notice: string;
  /** What is running now (\"Pushing dev → origin/dev…\"), shown with a spinner and the elapsed time while busy. */
  readonly progress?: string;
}
export type PushTagsChoice = 'none' | 'follow' | 'all';
export type FromView =
  | { type: 'ready' }
  | { type: 'retarget'; repo: number; remote: string; name: string }
  | { type: 'check'; repo: number; checked: boolean }
  | { type: 'push'; revision: number; force: boolean; tags: PushTagsChoice; setUpstream: boolean }
  | { type: 'cancel' };
export type ToView = { type: 'model'; model: PushModel };
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 4096): v is string => typeof v === 'string' && v.length <= max && !v.includes('\0');
const index = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 100;
export function isFromView(v: unknown): v is FromView {
  if (!record(v)) return false;
  if (v.type === 'ready' || v.type === 'cancel') return true;
  if (v.type === 'retarget') return index(v.repo) && text(v.remote, 255) && text(v.name, 255);
  if (v.type === 'check') return index(v.repo) && typeof v.checked === 'boolean';
  return v.type === 'push' && Number.isInteger(v.revision) && (v.revision as number) >= 0 && typeof v.force === 'boolean' && typeof v.setUpstream === 'boolean' && ['none', 'follow', 'all'].includes(v.tags as string);
}
const repoView = (m: unknown): boolean => record(m) && text(m.repo) && text(m.branch) && text(m.remote) && text(m.target) && text(m.error) &&
  Array.isArray(m.remotes) && m.remotes.every(r => text(r)) && typeof m.exists === 'boolean' && typeof m.tracked === 'boolean' && typeof m.more === 'boolean' &&
  typeof m.checked === 'boolean' && typeof m.unknownTip === 'boolean' && Number.isInteger(m.behind) && Array.isArray(m.commits) && m.commits.length <= 500 &&
  m.commits.every((c: unknown) => record(c) && text(c.short) && text(c.subject) && text(c.author) && text(c.date) && Array.isArray(c.files) && c.files.every((f: unknown) => record(f) && text(f.status, 8) && text(f.path)));
export function isToView(v: unknown): v is ToView {
  if (!record(v) || v.type !== 'model' || !record(v.model)) return false;
  const m = v.model;
  return Number.isInteger(m.revision) && (m.locale === 'en' || m.locale === 'zh-cn') && text(m.notice) && typeof m.busy === 'boolean' && (m.progress === undefined || text(m.progress)) &&
    Array.isArray(m.repos) && m.repos.length > 0 && m.repos.length <= 100 && m.repos.every(repoView);
}
