import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import type { Repo } from '../src/git';
import { inProgress } from '../src/branch/refs';
import { conflicts } from '../src/merge/session';
import { acceptSide, runOperation } from '../src/merge/resolve';
import { isFromView, isToView, sideStates } from '../src/merge/conflictsProtocol';
import { fixture, put } from './fixture';

async function commit(r: Repo, subject: string, files: Record<string, string | null>) {
  for (const [f, data] of Object.entries(files)) { if (data === null) await r.run(['rm', '-q', '--', f]); else { await put(r, f, data); await r.run(['add', '--', f]); } }
  await r.run(['commit', '-qm', subject]);
}
/** main: a.txt / b.txt / c.txt edited; topic: a.txt edited differently, b.txt deleted, c.txt edited differently. */
async function conflicted(t: TestContext) {
  const r = await fixture(t);
  await commit(r, 'base', { 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': 'c\n' });
  await r.run(['switch', '-qc', 'topic']); await commit(r, 'topic', { 'a.txt': 'a topic\n', 'b.txt': null, 'c.txt': 'c topic\n' });
  await r.run(['switch', '-q', 'main']); await commit(r, 'main', { 'a.txt': 'a main\n', 'b.txt': 'b main\n', 'c.txt': 'c main\n' });
  await r.run(['merge', '--no-edit', 'topic'], { accept: [1] });
  return r;
}
const read = (r: Repo, f: string) => fs.readFile(r.workPath(f), 'utf8');

test('each side is described like IDEA from the index stages', async t => {
  const r = await conflicted(t), list = await conflicts(r);
  assert.deepEqual(list.map(c => [c.file, sideStates(c.stages)]), [
    ['a.txt', { yours: 'modified', theirs: 'modified' }], ['b.txt', { yours: 'modified', theirs: 'deleted' }], ['c.txt', { yours: 'modified', theirs: 'modified' }]]);
  assert.deepEqual(sideStates({ 2: {}, 3: {} }), { yours: 'added', theirs: 'added' });
});

test('Accept Yours / Accept Theirs resolve and stage the chosen versions; Continue commits the merge', async t => {
  const r = await conflicted(t), list = await conflicts(r), by = (f: string) => list.filter(c => c.file === f);
  await acceptSide(r, by('a.txt'), 'yours'); assert.equal(await read(r, 'a.txt'), 'a main\n');
  await acceptSide(r, by('b.txt'), 'theirs'); await assert.rejects(fs.access(r.workPath('b.txt')), 'theirs deleted b.txt');
  await assert.rejects(runOperation(r, 'merge', 'continue'), 'an unresolved file blocks Continue');
  await acceptSide(r, by('c.txt'), 'theirs'); assert.equal(await read(r, 'c.txt'), 'c topic\n');
  assert.deepEqual(await conflicts(r), []);
  await runOperation(r, 'merge', 'continue');
  assert.equal(await inProgress(r), undefined);
  assert.equal((await r.run(['log', '-1', '--format=%p'])).trim().split(' ').length, 2, 'a merge commit');
  assert.equal(await r.run(['show', 'HEAD:a.txt']), 'a main\n');
  await assert.rejects(r.run(['cat-file', '-e', 'HEAD:b.txt']));
});

test('Abort returns to the state before the merge; a rebase can be skipped', async t => {
  const r = await conflicted(t), before = (await r.run(['rev-parse', 'ORIG_HEAD'])).trim();
  await runOperation(r, 'merge', 'abort');
  assert.equal(await inProgress(r), undefined); assert.equal((await r.run(['rev-parse', 'HEAD'])).trim(), before); assert.equal(await read(r, 'a.txt'), 'a main\n');
  await assert.rejects(runOperation(r, 'merge', 'skip'), /cannot be skipped/);
  await r.run(['switch', '-q', 'topic']); await r.run(['rebase', 'main'], { accept: [1] });
  assert.equal(await inProgress(r), 'rebase');
  await runOperation(r, 'rebase', 'skip');
  assert.equal(await inProgress(r), undefined);
  assert.equal((await r.run(['rev-parse', 'HEAD'])).trim(), (await r.run(['rev-parse', 'main'])).trim(), 'the only commit was skipped');
});

test('the dialog protocol accepts only index-based actions', () => {
  for (const ok of [{ type: 'ready' }, { type: 'close' }, { type: 'accept', revision: 1, side: 'yours', files: [0, 2] }, { type: 'merge', revision: 0, file: 3 }, { type: 'operation', revision: 2, action: 'skip' }]) assert.ok(isFromView(ok));
  for (const bad of [{ type: 'accept', revision: 1, side: 'both', files: [0] }, { type: 'accept', revision: 1, side: 'yours', files: ['a.txt'] }, { type: 'operation', revision: 1, action: 'reset' }, { type: 'merge', file: 0 }]) assert.ok(!isFromView(bad));
  assert.ok(isToView({ type: 'model', model: { revision: 0, locale: 'zh-cn', repo: 'r', branch: 'main', operation: 'merge', busy: false, notice: '', files: [{ path: 'a', yours: 'modified', theirs: 'deleted' }] } }));
});
