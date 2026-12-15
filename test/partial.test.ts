import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { changedLineIds, changesBetween, headLineId, partialLines, partialText, workLineId } from '../src/diff/lineDiff';
import { changes, commitFiles } from '../src/commit/repository';
import { fixture, put } from './fixture';

test('partial text keeps HEAD lines except the chosen changes, line endings and final newline included', () => {
  const head = 'a\nb\nc\nd\n', work = 'A\nb\nc\nD\nE\n';
  assert.equal(changesBetween(head, work).length, 2);
  assert.equal(partialText(head, work, new Set([0])), 'A\nb\nc\nd\n');
  assert.equal(partialText(head, work, new Set([1])), 'a\nb\nc\nD\nE\n');
  assert.equal(partialText(head, work, new Set([0, 1])), work);
  assert.equal(partialText(head, work, new Set()), head);
  assert.equal(partialText('x\r\ny\r\n', 'X\r\ny\r\n', new Set([0])), 'X\r\ny\r\n');
  // Only the final newline differs: no line changed, so there is nothing to choose and the file commits whole.
  assert.equal(changesBetween('x\ny', 'x\ny\n').length, 0);
  assert.equal(partialText('a\nb', 'a\nB\n', new Set([0])), 'a\nB\n');
});

test('a partial commit commits only the chosen changes, keeps the rest as local changes, and never touches working files', async t => {
  const r = await fixture(t);
  await put(r, 'app.txt', 'one\ntwo\nthree\nfour\n'); await put(r, 'other.txt', 'x\n');
  await r.run(['add', '--', 'app.txt', 'other.txt']); await r.run(['commit', '-qm', 'base']);
  const work = 'ONE\ntwo\nthree\nFOUR\n';
  await put(r, 'app.txt', work); await put(r, 'other.txt', 'x changed\n');
  const rows = (await changes(r)).filter(c => c.path === 'app.txt' || c.path === 'other.txt');
  assert.equal(rows.length, 2);
  await commitFiles(r, rows, 'only the first line', new Map([['app.txt', partialText('one\ntwo\nthree\nfour\n', work, new Set([0]))]]));
  assert.equal(await r.run(['show', 'HEAD:app.txt']), 'ONE\ntwo\nthree\nfour\n');
  assert.equal(await r.run(['show', 'HEAD:other.txt']), 'x changed\n', 'a whole checked file is committed as usual');
  assert.equal(await fs.readFile(r.workPath('app.txt'), 'utf8'), work, 'the working file keeps every change');
  assert.equal((await r.run(['diff', '--cached', '--name-only'])).trim(), '', 'the index matches the new HEAD');
  assert.match(await r.run(['diff', '--', 'app.txt']), /-four\n\+FOUR/);
  assert.equal((await r.run(['log', '-1', '--format=%s'])).trim(), 'only the first line');
  await assert.rejects(commitFiles(r, (await changes(r)).filter(c => c.path === 'app.txt'), 'x', new Map([['elsewhere.txt', 'y']])), /Invalid partial commit/);
});

test('Amend rewrites only the message, or adds checked files and partial changes, keeping the parent', async t => {
  const r = await fixture(t), tip = async () => (await r.run(['rev-parse', 'HEAD'])).trim();
  await assert.rejects(commitFiles(r, [], 'x', undefined, true), /no commit to amend/);
  await put(r, 'a.txt', 'one\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']); const base = await tip();
  await put(r, 'b.txt', 'first\n'); await r.run(['add', '--', 'b.txt']); await r.run(['commit', '-qm', 'tpyo']);
  await put(r, 'a.txt', 'one\nstaged elsewhere\n'); await r.run(['add', '--', 'a.txt']);
  await commitFiles(r, [], 'typo fixed', undefined, true);
  assert.equal((await r.run(['log', '-1', '--format=%s%n%P'])).trim(), `typo fixed\n${base}`);
  assert.equal((await r.run(['diff', '--cached', '--name-only'])).trim(), 'a.txt', 'a message-only amend keeps the index as it was');
  await r.run(['reset', '-q', '--', 'a.txt']);
  await put(r, 'b.txt', 'first\nsecond\nthird\n');
  const rows = (await changes(r)).filter(c => c.path === 'b.txt');
  await commitFiles(r, rows, 'typo fixed, with b', new Map([['b.txt', partialText('first\n', 'first\nsecond\nthird\n', new Set([0]))]]), true);
  assert.equal((await r.run(['log', '-1', '--format=%s%n%P'])).trim(), `typo fixed, with b\n${base}`);
  assert.equal(await r.run(['show', 'HEAD:b.txt']), 'first\nsecond\nthird\n');
  assert.equal((await r.run(['rev-list', '--count', 'HEAD'])).trim(), '2', 'no extra commit');
  await put(r, 'a.txt', 'one\namended in\n');
  await commitFiles(r, (await changes(r)).filter(c => c.path === 'a.txt'), 'whole file amend', undefined, true);
  assert.equal(await r.run(['show', 'HEAD:a.txt']), 'one\namended in\n'); assert.equal((await r.run(['rev-list', '--count', 'HEAD'])).trim(), '2');
});

test('line-level partial commit: single new lines, single removed lines, and half of a replaced line', async () => {
  const head = 'a\nold1\nold2\nz\n', work = 'a\nnew1\nnew2\nnew3\nz\n';
  const ids = changedLineIds(head, work);
  assert.deepEqual(ids, [headLineId(1), headLineId(2), workLineId(1), workLineId(2), workLineId(3)]);
  assert.equal(partialLines(head, work, new Set(ids)), work);
  assert.equal(partialLines(head, work, new Set()), head);
  assert.equal(partialLines(head, work, new Set([workLineId(2)])), 'a\nold1\nold2\nnew2\nz\n', 'only add one line');
  assert.equal(partialLines(head, work, new Set([headLineId(1)])), 'a\nold2\nz\n', 'only remove one line');
  assert.equal(partialLines(head, work, new Set([headLineId(1), workLineId(1)])), 'a\nold2\nnew1\nz\n', 'replace one line');
  assert.equal(partialLines('a\nb', 'a\nb\nc\n', new Set([workLineId(2)])), 'a\nb\nc\n');
  assert.equal(partialText(head, work, new Set([0])), work, 'a whole change is all of its lines');
});

test('partial unshelve restores only the chosen files; the preview shows a file before and after shelving', async t => {
  const { shelveFiles, restoreShelf, shelfFileTexts } = await import('../src/commit/shelves');
  const r = await fixture(t);
  await put(r, 'a.txt', 'a\n'); await put(r, 'b.txt', 'b\n'); await r.run(['add', '--', 'a.txt', 'b.txt']); await r.run(['commit', '-qm', 'base']);
  await put(r, 'a.txt', 'a changed\n'); await put(r, 'b.txt', 'b changed\n'); await put(r, 'new.txt', 'brand new\n');
  const s = await shelveFiles(r, await changes(r), 'work in progress');
  assert.equal(await fs.readFile(r.workPath('a.txt'), 'utf8'), 'a\n'); await assert.rejects(fs.access(r.workPath('new.txt')));
  assert.deepEqual(await shelfFileTexts(r, s, 'a.txt'), { before: 'a\n', after: 'a changed\n' });
  assert.deepEqual(await shelfFileTexts(r, s, 'new.txt'), { before: '', after: 'brand new\n' });
  await assert.rejects(shelfFileTexts(r, s, 'missing.txt'), /not in the shelf/);
  await restoreShelf(r, s, ['b.txt', 'new.txt']);
  assert.equal(await fs.readFile(r.workPath('a.txt'), 'utf8'), 'a\n', 'a file that was not chosen stays as it is');
  assert.equal(await fs.readFile(r.workPath('b.txt'), 'utf8'), 'b changed\n'); assert.equal(await fs.readFile(r.workPath('new.txt'), 'utf8'), 'brand new\n');
  await restoreShelf(r, s, ['a.txt']); assert.equal(await fs.readFile(r.workPath('a.txt'), 'utf8'), 'a changed\n', 'the shelf is kept, so the rest can follow later');
  await assert.rejects(restoreShelf(r, s, ['nope.txt']), /at least one file/);
});
