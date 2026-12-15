import * as vscode from 'vscode';
import type { Host } from '../host';
import { autofetchOnce } from './fetchRound';

export function registerAutofetch(host: Host): void {
  let timer: ReturnType<typeof setInterval> | undefined, running = false;
  const minutes = () => {
    const v = vscode.workspace.getConfiguration('branchwork.git').get<number>('autofetchMinutes', 15);
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, 0), 24 * 60) : 15;
  };
  const tick = async () => {
    if (running || !vscode.workspace.isTrusted) return;
    running = true;
    try { if (await autofetchOnce(host.repos, host.log)) host.refresh(); }
    finally { running = false; }
  };
  const arm = () => {
    if (timer) clearInterval(timer); timer = undefined;
    const m = minutes();
    if (m > 0) { timer = setInterval(() => void tick(), m * 60000); timer.unref?.(); }
  };
  host.context.subscriptions.push({ dispose: () => { if (timer) clearInterval(timer); timer = undefined; } },
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('branchwork.git.autofetchMinutes')) arm(); }));
  arm();
}
