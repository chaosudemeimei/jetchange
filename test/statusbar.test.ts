import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import type { Host } from '../src/host';
import { Repo, type RunOptions } from '../src/git';
import { fixture, put } from './fixture';

/** The status bar branch item never disappears because a read is slow or fails (e.g. during Update Project). */
test('status bar: the branch item stays visible when a status read fails, and fills in on the retry', async t => {
  const r = await fixture(t);
  await put(r, 'a.txt', '1\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  const log: string[] = [], item = { text: '', tooltip: '', shown: false, hides: 0, show() { this.shown = true; }, hide() { this.shown = false; this.hides++; }, dispose() {} };
  const listeners = new Set<() => void>();
  const api = { StatusBarAlignment: { Left: 1 }, ProgressLocation: { Window: 1, Notification: 2 }, env: { language: 'en' },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (_k: string, f: unknown) => f }), textDocuments: [], notebookDocuments: [], onDidChangeConfiguration: () => ({ dispose() {} }) },
    window: { createStatusBarItem: (id: string) => id === 'branchwork.branches' ? item : { show() {}, hide() {}, dispose() {} }, tabGroups: { all: [] } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} } };
  const original = Module.prototype.require;
  const shim = t.mock.method(Module.prototype, 'require', function(this: NodeJS.Module, id: string) { return id === 'vscode' ? api : original.call(this, id); });
  // The first status read fails (a busy machine), later ones succeed.
  let failures = 1; const run = r.run.bind(r);
  t.mock.method(r, 'run', async (args: readonly string[], o?: RunOptions) => {
    if (args.includes('symbolic-ref') && o?.priority && failures-- > 0) throw new Error('Git timed out; inspect repository status before retrying.');
    return run(args, o);
  });
  const subscriptions: { dispose(): void }[] = [];
  const host = { repo: r, repos: [r], context: { subscriptions }, log: (s: string) => log.push(s), refresh() {},
    onDidChange: (f: () => void) => (listeners.add(f), { dispose: () => listeners.delete(f) }) } as unknown as Host;
  try { (await import('../src/branch')).registerBranches(host); } finally { shim.mock.restore(); }
  t.after(() => { for (const s of subscriptions) s.dispose(); });
  assert.equal(item.shown, true, 'shown at once, before any Git read'); assert.match(item.text, /…/);
  for (let i = 0; i < 400 && !/main/.test(item.text); i++) await new Promise(res => setTimeout(res, 25));
  assert.match(item.text, /main/, 'the retry fills in the branch'); assert.equal(item.shown, true); assert.equal(item.hides, 0, 'never hidden');
  assert.ok(log.some(l => /Branch status: Git timed out/.test(l)), 'the failure is logged, not shown');
  void Repo;
});
