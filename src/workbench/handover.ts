import { cp, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type * as vscode from 'vscode';

/**
 * Branchwork (branchwork.branchwork-git) became JetChange (chaosudemeimei.jetchange). The editor gives a new extension
 * ID empty global and workspace state, a new storage folder and new setting names, so the move is done here:
 * Branchwork 0.5.1 wrote both state stores to `handoverFile` next to its storage; JetChange reads them once.
 */
export const handoverFile = 'jetchange-handover.json';
export const oldId = 'branchwork.branchwork-git';
export interface Handover { readonly version: 1; readonly from: string; readonly at: number; readonly state: Record<string, unknown> }
type Memento = Pick<vscode.Memento, 'keys' | 'get' | 'update'>;
function dump(m: Memento): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of m.keys()) out[k] = m.get(k);
  return out;
}
/** Branchwork 0.5.1: write both stores next to this extension's storage (kept for the record; JetChange does not call it). */
export async function exportHandover(context: vscode.ExtensionContext): Promise<void> {
  const write = async (dir: string | undefined, state: Record<string, unknown>) => {
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    const data: Handover = { version: 1, from: context.extension?.id ?? oldId, at: Date.now(), state };
    await writeFile(path.join(dir, handoverFile), JSON.stringify(data), 'utf8');
  };
  await Promise.all([
    write(context.globalStorageUri?.scheme === 'file' ? context.globalStorageUri.fsPath : undefined, dump(context.globalState)),
    write(context.storageUri?.scheme === 'file' ? context.storageUri.fsPath : undefined, dump(context.workspaceState))
  ]);
}
/** The old name of a stored key: `branchwork.x` → `jetchange.x`; keys without the prefix keep their name. */
export const newKey = (k: string) => k.startsWith('branchwork.') ? 'jetchange.' + k.slice('branchwork.'.length) : k;
/** The old extension's folder next to one of ours (globalStorage/<id>, workspaceStorage/<hash>/<id>). */
export const sibling = (dir: string) => path.join(path.dirname(dir), oldId);
/**
 * Read the old extension's handover file into `target`, once: keys JetChange already has are kept, and the file is
 * renamed afterwards so it is never read twice. Returns the number of keys taken over.
 */
export async function importHandover(ownDir: string | undefined, target: Memento): Promise<number> {
  if (!ownDir) return 0;
  const file = path.join(sibling(ownDir), handoverFile);
  let data: Handover;
  try { data = JSON.parse(await readFile(file, 'utf8')) as Handover; } catch { return 0; }
  if (data?.version !== 1 || !data.state || typeof data.state !== 'object') return 0;
  let n = 0;
  for (const [k, v] of Object.entries(data.state)) {
    const to = newKey(k);
    if (target.get(to) === undefined && v !== undefined) { await target.update(to, v); n++; }
  }
  await rename(file, file + '.imported').catch(() => { /* read-only: the existing values win next time anyway */ });
  return n;
}
/** Local history snapshots live in the workspace storage folder: copy the old folder's once, if ours has none. */
export async function copyLocalHistory(ownDir: string | undefined, name = 'insight-history-v1'): Promise<boolean> {
  if (!ownDir) return false;
  const from = path.join(sibling(ownDir), name), to = path.join(ownDir, name);
  if (!(await stat(from).catch(() => undefined))?.isDirectory() || await stat(to).catch(() => undefined)) return false;
  await mkdir(ownDir, { recursive: true });
  await cp(from, to, { recursive: true, errorOnExist: false, force: false });
  return true;
}
export interface Inspect { globalValue?: unknown; workspaceValue?: unknown; workspaceFolderValue?: unknown }
export interface SettingsApi {
  inspect(key: string, folder?: unknown): Inspect | undefined;
  update(key: string, value: unknown, target: 'global' | 'workspace' | 'folder', folder?: unknown): Promise<void>;
}
/**
 * `branchwork.*` settings → `jetchange.*`, at the user, workspace and folder level, whenever JetChange has no value
 * there yet. The old keys stay in settings.json: an editor refuses to write a setting no installed extension declares.
 */
export async function migrateSettings(keys: readonly string[], api: SettingsApi, folders: readonly unknown[]): Promise<string[]> {
  const moved: string[] = [];
  for (const key of keys) {
    if (!key.startsWith('jetchange.')) continue;
    const old = 'branchwork.' + key.slice('jetchange.'.length);
    const was = api.inspect(old), now = api.inspect(key);
    if (was?.globalValue !== undefined && now?.globalValue === undefined) { await api.update(key, was.globalValue, 'global'); moved.push(key); }
    if (was?.workspaceValue !== undefined && now?.workspaceValue === undefined) { await api.update(key, was.workspaceValue, 'workspace'); moved.push(key); }
    for (const folder of folders) {
      const a = api.inspect(old, folder), b = api.inspect(key, folder);
      if (a?.workspaceFolderValue !== undefined && b?.workspaceFolderValue === undefined) { await api.update(key, a.workspaceFolderValue, 'folder', folder); moved.push(key); }
    }
  }
  return moved;
}
