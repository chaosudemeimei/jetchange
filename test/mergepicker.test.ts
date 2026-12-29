import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import * as path from 'node:path';
import type { Host } from '../src/host';
import type { Repo } from '../src/git';
import { fixture, put } from './fixture';

test('merge command chooses a worktree before the source, never merges on cancel, and skips the first picker for a single root', async t => {
  const a = await fixture(t), b = await fixture(t);
  for (const r of [a,b]) { await put(r, 'base', 'base'); await r.run(['add','.']); await r.run(['commit','-qm','base']); }
  await b.run(['branch','dev']); await b.run(['switch','-qc','master']); await put(b,'new','source'); await b.run(['add','.']); await b.run(['commit','-qm','source']); await b.run(['switch','-q','dev']);
  const head = async (r: Repo) => (await r.run(['rev-parse','HEAD'])).trim();
  const oldA = await head(a), oldB = await head(b), source = (await b.run(['rev-parse','master'])).trim();
  let active = a, roots = [a,b], mode = 'cancel-root';
  const calls: string[] = [], errors: string[] = [], subs: {dispose(): void}[] = [], cmds = new Map<string, () => Promise<void>>();
  type Item = { label: string; value: unknown; detail: string; description: string };
  const api = { StatusBarAlignment: {Left: 1}, workspace: {isTrusted:true, textDocuments:[], notebookDocuments:[], getConfiguration: () => ({get: (k:string, v:unknown) => k === 'safeOperations' ? false : v})},
    window: {tabGroups:{all:[]}, createStatusBarItem: () => ({show(){}, hide(){}, dispose(){}}), showInformationMessage: async () => undefined, showErrorMessage: async (s:string) => { errors.push(s); },
      showQuickPick: async (items: Item[], opts: { title: string; placeHolder: string }) => {
        if (items.some(i => i.value === b)) { calls.push('root'); assert.match(opts.title,/Choose Repository/); assert.deepEqual(items.map(i => [i.label,i.detail,i.description]), [[path.basename(a.root),a.root,'Current: main'],[path.basename(b.root),b.root,'Current: dev']]); return mode === 'cancel-root' ? undefined : items.find(i => i.value === b); }
        calls.push('branch'); assert.ok(opts.title.includes(b.root) && opts.title.includes('dev')); assert.equal(opts.placeHolder,'Choose the source branch to merge into dev'); assert.deepEqual(items.map(i => i.value), ['refs/heads/master','refs/heads/main']);
        if (mode === 'switch') active = a;
        return mode === 'cancel-branch' ? undefined : items[0];
      }}, commands: {registerCommand:(id:string, fn:()=>Promise<void>) => {cmds.set(id,fn); return {dispose(){}};}}};
  const original = Module.prototype.require;
  t.mock.method(Module.prototype,'require',function(this: NodeJS.Module,id:string){return id === 'vscode' ? api : original.call(this,id);});
  const host = {get repo(){return active;},get repos(){return roots;},selectRepo:async(r:Repo)=>active=r,context:{subscriptions:subs},refresh(){},log(){},onDidChange:()=>({dispose(){}}),runWrite:async(r:Repo,job:()=>Promise<unknown>)=>{assert.equal(r,active);return job();}} as unknown as Host;
  (await import('../src/branch')).registerBranches(host); t.after(()=>subs.forEach(s=>s.dispose()));
  const merge = cmds.get('jetchange.mergeBranch')!;
  await merge(); assert.deepEqual(calls.splice(0),['root']); assert.equal(active,a);
  mode='cancel-branch'; await merge(); assert.deepEqual(calls.splice(0),['root','branch']); assert.equal(await head(b),oldB);
  mode='switch'; await merge(); assert.match(errors.pop() ?? '', /active repository changed/i); assert.equal(await head(b),oldB);
  mode='merge'; await merge(); assert.deepEqual(calls.splice(0),['root','branch','root','branch']); assert.equal(await head(b),source); assert.equal(await head(a),oldA);
  roots=[b]; mode='cancel-branch'; await merge(); assert.deepEqual(calls,['branch']); assert.deepEqual(errors,[]);
});
