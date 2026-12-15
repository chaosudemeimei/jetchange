import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { copyLocalHistory, handoverFile, importHandover, migrateSettings, newKey, oldId, type Inspect } from '../src/workbench/handover';
import { cleanup } from './fixture';

class Memory { data = new Map<string, unknown>(); keys() { return [...this.data.keys()]; } get<T>(k: string) { return this.data.get(k) as T; } async update(k: string, v: unknown) { this.data.set(k, v); } }
async function storage(t: { after(f: () => Promise<void>): void }) {
  const root = await mkdtemp(path.join(tmpdir(), 'jetchange-handover-')); t.after(() => cleanup(root));
  const mine = path.join(root, 'chaosudemeimei.jetchange'), old = path.join(root, oldId); await mkdir(old, { recursive: true });
  return { mine, old };
}
test('Branchwork → JetChange: stored state is taken over once, keys renamed, existing values kept', async t => {
  const { mine, old } = await storage(t);
  await writeFile(path.join(old, handoverFile), JSON.stringify({ version: 1, from: oldId, at: 1, state: {
    'branchwork.changelists.v1:/work': { active: 'Default' }, 'branchwork.commit.messages': ['fix: a'], selectedRoot: '/work', 'jetchange.keep': 'old' } }));
  const m = new Memory(); m.data.set('jetchange.keep', 'mine');
  assert.equal(await importHandover(mine, m), 3);
  assert.deepEqual(m.get('jetchange.changelists.v1:/work'), { active: 'Default' }); assert.deepEqual(m.get('jetchange.commit.messages'), ['fix: a']);
  assert.equal(m.get('selectedRoot'), '/work', 'unprefixed keys keep their name'); assert.equal(m.get('jetchange.keep'), 'mine', 'never overwritten');
  assert.ok(existsSync(path.join(old, handoverFile + '.imported')) && !existsSync(path.join(old, handoverFile)), 'read once');
  assert.equal(await importHandover(mine, new Memory()), 0); assert.equal(await importHandover(undefined, m), 0);
  assert.equal(newKey('branchwork.x.y'), 'jetchange.x.y'); assert.equal(newKey('extraRoots'), 'extraRoots');
});
test('Branchwork → JetChange: local history is copied once; settings move at every level without overwriting', async t => {
  const { mine, old } = await storage(t);
  await mkdir(path.join(old, 'insight-history-v1', 'a'), { recursive: true }); await writeFile(path.join(old, 'insight-history-v1', 'a', 'snap'), 'v1');
  assert.equal(await copyLocalHistory(mine), true); assert.equal(await readFile(path.join(mine, 'insight-history-v1', 'a', 'snap'), 'utf8'), 'v1');
  assert.equal(await copyLocalHistory(mine), false, 'not twice');
  const values: Record<string, Inspect> = { 'branchwork.language': { globalValue: 'zh-cn' }, 'branchwork.log.openOnStartup': { workspaceValue: false }, 'jetchange.ideaShortcuts': { globalValue: true }, 'branchwork.ideaShortcuts': { globalValue: false } };
  const writes: string[] = [];
  const moved = await migrateSettings(['jetchange.language', 'jetchange.log.openOnStartup', 'jetchange.ideaShortcuts', 'other.x'], {
    inspect: (k, folder) => folder ? (k === 'branchwork.language' ? { workspaceFolderValue: 'en' } : {}) : values[k],
    update: async (k, v, target) => { writes.push(`${target}:${k}=${JSON.stringify(v)}`); }
  }, ['folder-a']);
  assert.deepEqual(writes, ['global:jetchange.language="zh-cn"', 'folder:jetchange.language="en"', 'workspace:jetchange.log.openOnStartup=false'], 'an existing jetchange value wins');
  assert.equal(moved.length, 3);
});
