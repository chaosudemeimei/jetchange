import test from 'node:test';
import assert from 'node:assert/strict';
import { fileHistory, filesAt, previousText, resolveCommit, textAt } from '../src/history/data';
import { fixture, put } from './fixture';

test('file history follows renames, gives the name per commit, and the previous version of each change', async t => {
  const r = await fixture(t);
  const commit = async (subject: string) => { await r.run(['add', '-A']); await r.run(['commit', '-qm', subject]); };
  await put(r, 'old.txt', 'one\n'); await put(r, 'other.txt', 'x'); await commit('add');
  await put(r, 'old.txt', 'one\ntwo\n'); await commit('edit');
  await r.run(['mv', 'old.txt', 'new.txt']); await commit('rename');
  await put(r, 'new.txt', 'one\ntwo\nthree\n'); await put(r, 'other.txt', 'y'); await commit('edit again');
  const { entries, more } = await fileHistory(r, 'new.txt');
  assert.equal(more, false);
  assert.deepEqual(entries.map(e => [e.subject, e.path]), [['edit again', 'new.txt'], ['rename', 'new.txt'], ['edit', 'old.txt'], ['add', 'old.txt']]);
  assert.equal(await previousText(r, entries, 0), 'one\ntwo\n');
  assert.equal(await previousText(r, entries, 2), 'one\n');
  assert.equal(await previousText(r, entries, 3), '', 'the first version has no parent');
  assert.equal(await textAt(r, entries[2].oid, 'old.txt'), 'one\ntwo\n');
  assert.equal(await textAt(r, 'HEAD', 'old.txt'), undefined);
  await assert.rejects(textAt(r, '--output=x', 'new.txt'), /Unexpected revision/);
});
test('browsing a revision: names resolve to commits, hostile names do not, and the file list is that commit\'s tree', async t => {
  const r = await fixture(t);
  const commit = async (subject: string) => { await r.run(['add', '-A']); await r.run(['commit', '-qm', subject]); };
  await put(r, 'a.txt', 'a\n'); await put(r, 'src/deep/b.txt', 'b\n'); await commit('first');
  const first = (await r.run(['rev-parse', 'HEAD'])).trim();
  await put(r, 'c.txt', 'c\n'); await r.run(['rm', '-q', 'a.txt']); await commit('second'); await r.run(['tag', 'v1', first]);
  const head = (await r.run(['rev-parse', 'HEAD'])).trim();
  assert.equal(await resolveCommit(r, 'HEAD'), head); assert.equal(await resolveCommit(r, 'v1'), first); assert.equal(await resolveCommit(r, first.slice(0, 8)), first); assert.equal(await resolveCommit(r, 'HEAD~1'), first);
  for (const bad of ['', '   ', '--output=x', '-h', 'nope', 'HEAD:a.txt', 'a b', 'x\0y']) assert.equal(await resolveCommit(r, bad), undefined, JSON.stringify(bad));
  assert.deepEqual((await filesAt(r, first)).files.sort(), ['a.txt', 'src/deep/b.txt']);
  assert.deepEqual((await filesAt(r, head)).files.sort(), ['c.txt', 'src/deep/b.txt']);
  assert.equal(await textAt(r, first, 'a.txt'), 'a\n'); assert.equal(await textAt(r, head, 'a.txt'), undefined);
  await assert.rejects(filesAt(r, 'HEAD'), /object id/i);
});
