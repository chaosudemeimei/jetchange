import test from 'node:test';
import assert from 'node:assert/strict';
import { branchAt, readReflog, resetKeep } from '../src/repo/git';
import { fixture, put } from './fixture';

test('Find lost commits: a commit thrown away by reset --hard is in the reflog as lost, and New Branch Here brings it back', async t => {
  const r = await fixture(t);
  await put(r, 'a.txt', '1\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  await put(r, 'a.txt', '2\n'); await r.run(['commit', '-qam', 'precious work']); const precious = (await r.run(['rev-parse', 'HEAD'])).trim();
  await r.run(['reset', '-q', '--hard', 'HEAD~1']);
  const entries = await readReflog(r);
  assert.equal(entries[0].action, 'reset: moving to HEAD~1', 'newest first, with what Git did');
  const lostOne = entries.find(e => e.oid === precious);
  assert.ok(lostOne, 'the thrown-away commit is listed'); assert.equal(lostOne.lost, true); assert.equal(lostOne.subject, 'precious work');
  assert.equal(entries.find(e => e.subject === 'base')?.lost, false, 'a commit that main still has is not lost');
  assert.ok(entries.every(e => e.time > 0 && e.author === 'Test Author'));
  assert.equal(await branchAt(r, 'rescue', precious), 'rescue');
  assert.equal((await r.run(['rev-parse', 'rescue'])).trim(), precious);
  assert.equal((await readReflog(r)).find(e => e.oid === precious)?.lost, false, 'no longer lost once a branch has it');
  await assert.rejects(branchAt(r, '-x', precious), /valid branch name/); await assert.rejects(branchAt(r, 'ok', 'HEAD'), /full commit/);
});

test('Reset Current Branch Here keeps local changes (git reset --keep) and refuses to lose them', async t => {
  const r = await fixture(t);
  await put(r, 'a.txt', '1\n'); await put(r, 'b.txt', 'b\n'); await r.run(['add', '--', 'a.txt', 'b.txt']); await r.run(['commit', '-qm', 'base']); const base = (await r.run(['rev-parse', 'HEAD'])).trim();
  await put(r, 'a.txt', '2\n'); await r.run(['commit', '-qam', 'second']); const second = (await r.run(['rev-parse', 'HEAD'])).trim();
  await put(r, 'b.txt', 'my edit\n');
  await resetKeep(r, base); assert.equal((await r.run(['rev-parse', 'HEAD'])).trim(), base);
  assert.match(await r.run(['status', '--porcelain']), / M b\.txt/, 'the unrelated local edit is kept');
  await put(r, 'a.txt', 'conflicting edit\n');
  await assert.rejects(resetKeep(r, second), 'Git refuses when a local change would be overwritten');
  assert.equal((await r.run(['rev-parse', 'HEAD'])).trim(), base, 'nothing moved');
  assert.deepEqual(await readReflog(await fixture(t)), [], 'a repository without commits has no reflog');
});
