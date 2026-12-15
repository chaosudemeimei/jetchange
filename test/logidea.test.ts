import test from 'node:test';
import assert from 'node:assert/strict';
import { containing, lineHistory, page, readBlobs, snapshot } from '../src/log/history';
import { logPreset } from '../src/log/filters';
import { dirKind, fileKind } from '../src/web/fileIcons';
import { EMPTY_FILTERS } from '../src/log/filters';
import { fileTree } from '../src/web/commitDetail';
import { fixture, put } from './fixture';

test('the search box finds a commit by full or abbreviated hash, like IDEA; text still searches messages', async t => {
  const r = await fixture(t);
  for (const [file, subject] of [['a', 'first change'], ['b', 'second change'], ['c', 'third change']]) { await put(r, file, file); await r.run(['add', '--', file]); await r.run(['commit', '-qm', subject]); }
  const second = (await r.run(['rev-parse', 'HEAD~1'])).trim(), snap = await snapshot(r);
  for (const q of [second, second.slice(0, 7)]) {
    const p = await page(r, snap, '', q, 0, 50, EMPTY_FILTERS);
    assert.deepEqual(p.commits.map(c => c.subject), ['second change'], q);
  }
  assert.deepEqual((await page(r, snap, '', 'third', 0, 50, EMPTY_FILTERS)).commits.map(c => c.subject), ['third change']);
  assert.deepEqual((await page(r, snap, '', 'deadbeef', 0, 50, EMPTY_FILTERS)).commits, [], 'an unknown hash-looking text is a message search');
});

test('"In N branches": HEAD, local and remote branches that contain the commit; symbolic remote HEADs are skipped', async t => {
  const r = await fixture(t);
  await put(r, 'a', '1'); await r.run(['add', '--', 'a']); await r.run(['commit', '-qm', 'base']);
  const base = (await r.run(['rev-parse', 'HEAD'])).trim();
  await r.run(['branch', 'side']); await r.run(['update-ref', 'refs/remotes/origin/side', base]);
  await r.run(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/side']);
  await put(r, 'b', '2'); await r.run(['add', '--', 'b']); await r.run(['commit', '-qm', 'tip']);
  const tip = (await r.run(['rev-parse', 'HEAD'])).trim(), current = (await r.run(['branch', '--show-current'])).trim();
  assert.deepEqual(await containing(r, base), ['HEAD', ...[current, 'side'].sort(), 'origin/side']);
  assert.deepEqual(await containing(r, tip), ['HEAD', current]);
  await r.run(['switch', '-q', 'side']);
  assert.deepEqual(await containing(r, tip), [current], 'not in HEAD after switching away');
});

test('the changes tree joins single-folder chains and counts files per folder, like IDEA', () => {
  const f = (path: string) => ({ path, previous: path, status: 'M' });
  const root = fileTree([f('shop-client/src/main/java/a/A.java'), f('shop-client/src/main/java/a/B.java'), f('shop-common/src/main/X.java'), f('README.md')]);
  const shape = (d: ReturnType<typeof fileTree>): unknown => ({ name: d.name, count: d.count, files: d.files.map(x => x.f.path.split('/').pop()), dirs: [...d.dirs.values()].map(shape) });
  // IDEA: the module comes first ("shop-client"), then the joined folder chain inside it.
  assert.deepEqual(shape(root), { name: '', count: 4, files: ['README.md'], dirs: [
    { name: 'shop-client', count: 2, files: [], dirs: [{ name: 'src/main/java/a', count: 2, files: ['A.java', 'B.java'], dirs: [] }] },
    { name: 'shop-common', count: 1, files: [], dirs: [{ name: 'src/main', count: 1, files: ['X.java'], dirs: [] }] }] });
  assert.equal(root.dirs.get('shop-client')!.module, true);
  const nested = fileTree([f('services/api/pom.xml'), f('services/api/Readme.md')]);
  assert.deepEqual(shape(nested), { name: '', count: 2, files: [], dirs: [{ name: 'services', count: 2, files: [], dirs: [{ name: 'api', count: 2, files: ['pom.xml', 'Readme.md'], dirs: [] }] }] }, 'a chain never swallows a module');
});

test('IDEA icons: Java kinds by name, file types by extension, folders by source-root role', () => {
  assert.deepEqual(['CheckoutRequestUtils.java', 'IOrderService.java', 'OrderStatusEnum.java', 'PriceException.java', 'CouponCalculatorTest.java', 'AbstractCrawler.java', 'Main.kt', 'pom.xml', 'build.gradle.kts', 'app.ts', 'a.json', 'a.yml', 'x.properties', 'notes'].map(fileKind),
    ['class', 'interface', 'enum', 'exception', 'test', 'abstract', 'kotlin', 'maven', 'gradle', 'ts', 'json', 'yaml', 'properties', 'file']);
  assert.deepEqual(['shop-client/src/main/java/com/x', 'm/src/test/java', 'm/src/main/resources/a', 'm/src/test/resources', 'docs'].map(dirKind), ['source', 'test', 'resources', 'test-resources', 'folder']);
});

test('both sides of a diff are read with one Git process; oversized blobs are refused', async t => {
  const r = await fixture(t);
  await put(r, 'a.txt', 'one\n'); await put(r, 'b.txt', 'two\n'); await r.run(['add', '--', 'a.txt', 'b.txt']); await r.run(['commit', '-qm', 'base']);
  const [a, b] = (await r.run(['rev-parse', 'HEAD:a.txt', 'HEAD:b.txt'])).trim().split('\n');
  const blobs = await readBlobs(r, [a, b, a], 1 << 20);
  assert.equal(blobs.get(a)!.toString(), 'one\n'); assert.equal(blobs.get(b)!.toString(), 'two\n');
  await assert.rejects(readBlobs(r, [a], 2), /limited to 1 MiB/);
});

test('several branches can be shown together (IDEA multi-select branch filter); unknown names are refused', async t => {
  const r = await fixture(t);
  await put(r, 'a', '1'); await r.run(['add', '--', 'a']); await r.run(['commit', '-qm', 'base']);
  for (const b of ['one', 'two', 'three']) { await r.run(['switch', '-qc', b, 'HEAD~0']); await put(r, b, b); await r.run(['add', '--', b]); await r.run(['commit', '-qm', `on ${b}`]); await r.run(['switch', '-q', '-']); }
  const snap = await snapshot(r), subjects = async (scope: string) => (await page(r, snap, scope, '', 0, 50, EMPTY_FILTERS)).commits.map(c => c.subject).sort();
  assert.deepEqual(await subjects('refs/heads/one\nrefs/heads/two'), ['base', 'on one', 'on two']);
  assert.deepEqual(await subjects('refs/heads/three'), ['base', 'on three']);
  await assert.rejects(page(r, snap, 'refs/heads/one\nrefs/heads/missing', '', 0, 50, EMPTY_FILTERS), /not part of this repository/);
  const { fromView } = await import('../src/log/protocol');
  const q = (ref: string) => fromView({ type: 'query', rev: 0, ref, search: '' });
  assert.ok(q('refs/heads/one\nrefs/heads/two')); assert.ok(!q('refs/heads/one\nrefs/heads/one'), 'no duplicates'); assert.ok(!q('refs/heads/one\n--all'), 'only full ref names');
});

test('the multi-root log merges repositories newest first and never shows a commit out of order', async () => {
  const { mergeLogs } = await import('../src/log/history');
  const c = (oid: string, hour: number) => ({ oid: oid.repeat(40).slice(0, 40), parents: [], author: 'a', subject: oid, date: new Date(Date.UTC(2026, 0, 1, hour)).toISOString() });
  const a = { commits: [c('a', 10), c('b', 8)], more: true }, b = { commits: [c('c', 9), c('d', 7), c('e', 3)], more: false };
  const m = mergeLogs([a, b], 1024);
  // "a" has more commits: nothing older than its oldest loaded one (08:00) can be placed yet.
  assert.deepEqual(m.commits.map(x => [x.subject, x.repo]), [['a', 0], ['c', 1], ['b', 0]]);
  assert.equal(m.more, true); assert.equal(m.owner.get(c('d', 0).oid), undefined);
  const all = mergeLogs([{ ...a, more: false }, b], 1024);
  assert.deepEqual(all.commits.map(x => x.subject), ['a', 'c', 'b', 'd', 'e']); assert.equal(all.more, false);
  assert.equal(mergeLogs([{ commits: [c('a', 1)], more: false }, { commits: [c('a', 1)], more: false }], 10).commits.length, 1, 'the same commit in two worktrees is shown once');
  assert.equal(mergeLogs([{ commits: [c('a', 2), c('b', 1)], more: false }], 1).commits.length, 1);
});

test('Show History for Selection (git log -L): only commits that touched the lines, newest first; bad ranges are refused', async t => {
  const r = await fixture(t);
  await put(r, 'f.txt', 'one\ntwo\nthree\n'); await r.run(['add', '--', 'f.txt']); await r.run(['commit', '-qm', 'base']);
  const base = (await r.run(['rev-parse', 'HEAD'])).trim();
  await put(r, 'f.txt', 'ONE\ntwo\nthree\n'); await r.run(['commit', '-qam', 'line one']);
  const lineOne = (await r.run(['rev-parse', 'HEAD'])).trim();
  await put(r, 'f.txt', 'ONE\ntwo\nTHREE\n'); await r.run(['commit', '-qam', 'line three']);
  const lineThree = (await r.run(['rev-parse', 'HEAD'])).trim();
  assert.deepEqual((await lineHistory(r, 'f.txt', 3, 3)).map(c => c.oid), [lineThree, base]);
  assert.deepEqual((await lineHistory(r, 'f.txt', 1, 2)).map(c => c.oid), [lineOne, base], 'a commit that touched only line 3 is not in the history of lines 1-2');
  assert.deepEqual((await lineHistory(r, 'f.txt', 1, 3)).map(c => c.oid), [lineThree, lineOne, base], 'the whole file sees every touching commit, newest first');
  assert.equal((await lineHistory(r, 'f.txt', 1, 1))[0].subject, 'line one');
  await assert.rejects(lineHistory(r, 'f.txt', 0, 2), /Select lines/);
  await assert.rejects(lineHistory(r, '../f.txt', 1, 2), /path/i);
});

test('logPreset: the Show History / Show in Git Log handoff is validated, never a command or a raw path from outside', () => {
  assert.deepEqual(logPreset({ search: 'a'.repeat(40).replace(/a/g, 'b') }), { search: 'b'.repeat(40) });
  assert.deepEqual(logPreset({ path: 'src/main.ts' }), { path: 'src/main.ts' });
  assert.deepEqual(logPreset({ path: 'a/b.txt', lines: [3, 9] }), { path: 'a/b.txt', lines: [3, 9] });
  assert.deepEqual(logPreset({ search: 'x', junk: true }), { search: 'x' }, 'unknown keys are ignored');
  for (const bad of [{}, { search: '' }, { path: '../x' }, { path: 'a', lines: [9, 3] }, { path: 'a', lines: ['1', 2] }, 'x', 5]) assert.equal(logPreset(bad), undefined, JSON.stringify(bad));
});

test('Find in history (git log -S): code search finds the commits that added and removed the text, not those that only mention it', async t => {
  const r = await fixture(t);
  await put(r, 'a.ts', 'const x = 1;\n'); await r.run(['add', '--', 'a.ts']); await r.run(['commit', '-qm', 'base']);
  await put(r, 'a.ts', 'const x = 1;\nfunction roundTotals() {}\n'); await r.run(['commit', '-qam', 'add helper']); const added = (await r.run(['rev-parse', 'HEAD'])).trim();
  await put(r, 'b.ts', 'other\n'); await r.run(['add', '--', 'b.ts']); await r.run(['commit', '-qm', 'mention roundTotals in a message only']);
  await put(r, 'a.ts', 'const x = 1;\n'); await r.run(['commit', '-qam', 'drop helper']); const removed = (await r.run(['rev-parse', 'HEAD'])).trim();
  const snap = await snapshot(r);
  const code = (await page(r, snap, '', 'roundTotals', 0, 50, EMPTY_FILTERS, true)).commits.map(c => c.oid);
  assert.deepEqual(code, [removed, added], 'added and removed, newest first');
  const message = (await page(r, snap, '', 'roundTotals', 0, 50, EMPTY_FILTERS)).commits.map(c => c.subject);
  assert.deepEqual(message, ['mention roundTotals in a message only'], 'a message search is unchanged');
  assert.deepEqual((await page(r, snap, '', added.slice(0, 8), 0, 50, EMPTY_FILTERS, true)).commits, [], 'in code mode a hash is just text');
});
