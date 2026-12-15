import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { boundedStatus } from '../src/commit/changesTree';
import { applyRollback, describeRollback, planRollback } from '../src/commit/rollback';
import { fixture, put } from './fixture';

const read = (file: string) => fs.readFile(file, 'utf8');

test('Rollback restores modified, staged, deleted and renamed files to HEAD, unversions added files, and keeps a copy of every current version', async t => {
  const r = await fixture(t);
  for (const [f, v] of [['a.txt', 'a head'], ['b.txt', 'b head'], ['c.txt', 'c head'], ['old name.txt', 'moved'], ['keep.txt', 'untouched']]) await put(r, f, v);
  await r.run(['add', '-A']); await r.run(['commit', '-qm', 'base']);
  await put(r, 'a.txt', 'a edited');
  await put(r, 'b.txt', 'b staged'); await r.run(['add', '--', 'b.txt']); await put(r, 'b.txt', 'b staged then edited');
  await fs.unlink(r.workPath('c.txt'));
  await put(r, 'd new.txt', 'd added'); await r.run(['add', '--', 'd new.txt']);
  await r.run(['mv', '--', 'old name.txt', 'new name.txt']);
  await put(r, 'loose.log', 'untracked');
  const rows = (await boundedStatus(r)).filter(c => c.xy !== '??');
  const plan = await planRollback(r, rows);
  assert.deepEqual(plan.restore.sort(), ['a.txt', 'b.txt', 'c.txt', 'old name.txt']);
  assert.deepEqual(plan.unversion.sort(), ['d new.txt', 'new name.txt']);
  assert.match(describeRollback(plan), /Restore to HEAD[\s\S]*Remove from version control, keep the file on disk/);
  let guards = 0; const saved = await applyRollback(plan, () => { guards++; });
  assert.ok(guards >= 2, 'the caller can veto right before the copy and right before Git writes');
  assert.equal(await read(r.workPath('a.txt')), 'a head'); assert.equal(await read(r.workPath('b.txt')), 'b head');
  assert.equal(await read(r.workPath('c.txt')), 'c head'); assert.equal(await read(r.workPath('old name.txt')), 'moved');
  assert.equal(await read(r.workPath('d new.txt')), 'd added', 'an added file is not deleted');
  assert.equal(await read(r.workPath('loose.log')), 'untracked');
  const after = await boundedStatus(r);
  assert.deepEqual(after.map(c => `${c.xy} ${c.path}`).sort(), ['?? d new.txt', '?? loose.log', '?? new name.txt']);
  assert.ok(saved && saved.includes(path.join('.git', 'branchwork-rollback')));
  assert.equal(await read(path.join(saved, 'a.txt')), 'a edited'); assert.equal(await read(path.join(saved, 'b.txt')), 'b staged then edited');
  assert.equal(await read(path.join(saved, 'd new.txt')), 'd added');
  await assert.rejects(fs.stat(path.join(saved, 'c.txt')), { code: 'ENOENT' }, 'a deleted file has nothing to copy');
  assert.equal(await read(r.workPath('keep.txt')), 'untouched');
});

test('Rollback refuses untracked and conflicted files, and works on an unborn branch', async t => {
  const r = await fixture(t);
  await put(r, 'first.txt', 'staged before the first commit'); await r.run(['add', '--', 'first.txt']); await put(r, 'loose', 'x');
  const rows = await boundedStatus(r);
  await assert.rejects(planRollback(r, rows), /Untracked files are not under version control/);
  const plan = await planRollback(r, rows.filter(c => c.xy !== '??'));
  assert.deepEqual([plan.restore, plan.unversion], [[], ['first.txt']]);
  await applyRollback(plan, () => {});
  assert.equal(await read(r.workPath('first.txt')), 'staged before the first commit');
  assert.deepEqual((await boundedStatus(r)).map(c => c.xy).sort(), ['??', '??']);
  await assert.rejects(planRollback(r, [{ xy: 'UU', path: 'x' }]), /Resolve the conflict first/);
  await assert.rejects(planRollback(r, []), /at least one/);
});
