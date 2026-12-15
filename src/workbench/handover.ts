import { mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type * as vscode from 'vscode';

/** File the 0.5.1 release writes so that JetChange (chaosudemeimei.jetchange) can take over the stored state. */
export const handoverFile = 'jetchange-handover.json';
export interface Handover { readonly version: 1; readonly from: string; readonly at: number; readonly state: Record<string, unknown> }
function dump(m: vscode.Memento): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of m.keys()) out[k] = m.get(k);
  return out;
}
/**
 * Branchwork 0.5.1 → JetChange: the extension ID changes, and the editor gives the new ID empty global and workspace
 * state. Write both stores next to this extension's storage on every activation; JetChange reads them once.
 */
export async function exportHandover(context: vscode.ExtensionContext): Promise<void> {
  const write = async (dir: string | undefined, state: Record<string, unknown>) => {
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    const data: Handover = { version: 1, from: context.extension?.id ?? 'branchwork.branchwork-git', at: Date.now(), state };
    await writeFile(path.join(dir, handoverFile), JSON.stringify(data), 'utf8');
  };
  await Promise.all([
    write(context.globalStorageUri?.scheme === 'file' ? context.globalStorageUri.fsPath : undefined, dump(context.globalState)),
    write(context.storageUri?.scheme === 'file' ? context.storageUri.fsPath : undefined, dump(context.workspaceState))
  ]);
}
