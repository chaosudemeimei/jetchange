import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Repo } from '../src/git';
import { inProgress } from '../src/branch/refs';
import { moveAside, UntrackedInTheWay } from '../src/branch/operations';
import { prepareUpdate, runUpdate, summarize, updateOtherBranch, type UpdateControls } from '../src/branch/updateAll';
import { fixture, put } from './fixture';
import { readUpdateInfo } from '../src/branch/updateInfoData';

const head = async (r: Repo, rev = 'HEAD') => (await r.run(['rev-parse', '--verify', rev])).trim();
const parents = async (r: Repo) => (await r.run(['show', '-s', '--format=%P', 'HEAD'])).trim().split(' ');
async function commit(r: Repo, subject: string, file: string, data: string) { await put(r, file, data); await r.run(['add', '--', file]); await r.run(['commit', '-qm', subject]); return head(r); }
const read = (r: Repo, file: string) => fs.readFile(r.workPath(file), 'utf8');
const stashes = async (r: Repo) => (await r.run(['stash', 'list', '--format=%H'])).split('\n').filter(Boolean).length;
const ui: UpdateControls = { write: (_repo, job) => job(), guard: () => {} };

/** A server (bare), a publisher that pushes to it via fetch-into-bare (no push), and a client tracking origin/main. */
async function project(t: TestContext) {
  const publisher = await fixture(t), holder = await fixture(t), client = await fixture(t);
  const base = await commit(publisher, 'base', 'shared.txt', 'one\ntwo\nthree\n');
  const bare = new Repo(path.join(holder.root, 'server.git'));
  await holder.run(['clone', '-q', '--bare', '--no-local', '--', publisher.root, bare.root]);
  await client.run(['remote', 'add', 'origin', bare.root]); await client.run(['fetch', '-q', 'origin']);
  await client.run(['switch', '-qc', 'work', '--track', 'origin/main']);
  const publish = async (subject: string, file: string, data: string) => {
    const oid = await commit(publisher, subject, file, data);
    await bare.run(['fetch', '-q', '--', publisher.root, 'refs/heads/main:refs/heads/main']); return oid;
  };
  return { client, base, publish };
}
async function update(r: Repo, method: 'merge' | 'rebase' | 'reset' = 'merge') {
  const { ready, skipped } = await prepareUpdate([r]); assert.deepEqual(skipped, []); assert.equal(ready.length, 1);
  return runUpdate(ready[0], method, ui);
}

test('fast-forward fetches the upstream; unrelated local edits, staging and untracked files stay exactly as they were', async t => {
  const { client, publish } = await project(t);
  const incoming = await publish('incoming', 'incoming.txt', 'from server\n');
  await put(client, 'shared.txt', 'one\ntwo\nthree\nlocal edit\n'); await client.run(['add', '--', 'shared.txt']);
  await put(client, 'notes.txt', 'untracked');
  const o = await update(client);
  assert.equal(o.kind, 'updated'); assert.match(o.text, /work fast-forwarded to origin\/main: 1 incoming commit, 1 file changed/);
  assert.equal(await head(client), incoming); assert.equal(await read(client, 'incoming.txt'), 'from server\n');
  assert.equal(await read(client, 'shared.txt'), 'one\ntwo\nthree\nlocal edit\n'); assert.equal((await client.run(['diff', '--cached', '--name-only'])).trim(), 'shared.txt');
  assert.equal(await read(client, 'notes.txt'), 'untracked'); assert.equal(await stashes(client), 0);
});

test('a branch with local and incoming commits is merged (Git message) or rebased, as chosen', async t => {
  for (const method of ['merge', 'rebase'] as const) {
    const { client, publish } = await project(t);
    const theirs = await publish('server change', 'server.txt', 'server\n'); const ours = await commit(client, 'local change', 'local.txt', 'local\n');
    const o = await update(client, method);
    assert.equal(o.kind, 'updated', o.text);
    if (method === 'merge') {
      assert.deepEqual(await parents(client), [ours, theirs]);
      assert.equal((await client.run(['log', '-1', '--format=%s'])).trim(), "Merge remote-tracking branch 'origin/main' into work");
    } else {
      assert.deepEqual(await parents(client), [theirs]); assert.equal((await client.run(['log', '-1', '--format=%s'])).trim(), 'local change');
    }
    assert.equal(await read(client, 'server.txt'), 'server\n'); assert.equal(await read(client, 'local.txt'), 'local\n');
  }
});

test('an edit in a file the update changes is stashed and re-applied; up-to-date repositories report it and nothing moves', async t => {
  const { client, publish } = await project(t);
  await publish('server edit', 'shared.txt', 'ONE\ntwo\nthree\n'); await put(client, 'shared.txt', 'one\ntwo\nthree local\n');
  const o = await update(client); assert.equal(o.kind, 'updated', o.text); assert.match(o.text, /re-applied/);
  assert.equal(await read(client, 'shared.txt'), 'ONE\ntwo\nthree local\n'); assert.equal(await stashes(client), 0);
  const again = await update(client); assert.equal(again.kind, 'current'); assert.match(again.text, /up to date with origin\/main/);
  await commit(client, 'unpushed', 'mine.txt', 'x'); const ahead = await update(client); assert.equal(ahead.kind, 'current'); assert.match(ahead.text, /1 local commit not pushed yet/);
});

test('conflicts stop with a clear outcome; an untracked file in the way or a guard stops before anything changes', async t => {
  const conflict = await project(t);
  await conflict.publish('server line', 'shared.txt', 'one SERVER\ntwo\nthree\n'); await commit(conflict.client, 'local line', 'shared.txt', 'one LOCAL\ntwo\nthree\n');
  const c = await update(conflict.client); assert.equal(c.kind, 'conflict'); assert.match(c.text, /Resolve Conflicts.*commit the merge/);
  assert.equal(await inProgress(conflict.client), 'merge');
  const blocked = await project(t), before = await head(blocked.client);
  await blocked.publish('adds a file', 'new.txt', 'server version'); await put(blocked.client, 'new.txt', 'my untracked draft');
  const b = await update(blocked.client); assert.equal(b.kind, 'failed'); assert.match(b.text, /untracked file.*new\.txt/);
  assert.equal(await head(blocked.client), before); assert.equal(await read(blocked.client, 'new.txt'), 'my untracked draft');
  const guarded = await project(t), g0 = await head(guarded.client); await guarded.publish('x', 'x.txt', 'x');
  const { ready } = await prepareUpdate([guarded.client]);
  const g = await runUpdate(ready[0], 'merge', { write: (_r, job) => job(), guard: () => { throw new Error('Save or discard unsaved editor changes in this repository before changing branches.'); } });
  assert.equal(g.kind, 'failed'); assert.match(g.text, /unsaved editor/); assert.equal(await head(guarded.client), g0);
});

test('prepareUpdate covers every repository and explains each one it skips; summarize names them all', async t => {
  const a = await project(t), noUpstream = await fixture(t), detached = await project(t);
  await commit(noUpstream, 'base', 'f', 'x');
  await detached.client.run(['switch', '-q', '--detach', 'HEAD']);
  await a.publish('incoming', 'i.txt', 'i');
  const { ready, skipped } = await prepareUpdate([a.client, noUpstream, detached.client]);
  assert.deepEqual(ready.map(r => r.repo), [a.client]);
  assert.deepEqual(skipped.map(s => s.repo), [noUpstream, detached.client]);
  assert.match(skipped[0].text, /No upstream is configured/); assert.match(skipped[1].text, /not on a local branch/);
  const outcomes = [await runUpdate(ready[0], 'merge', ui), ...skipped];
  const s = summarize(outcomes); assert.equal(s.worst, 'updated'); assert.match(s.title, /^Project updated \(1 updated, 2 skipped\)$/); assert.equal(s.lines.length, 3);
});

test('other local branches (e.g. master while feature is checked out) are fast-forwarded only when chosen, with the same single fetch', async t => {
  for (const otherBranches of [true, false]) {
    const { client, base, publish } = await project(t);
    await client.run(['branch', '-q', '--track', 'stable', 'origin/main']);
    const incoming = await publish('incoming', 'i.txt', 'i');
    const { ready } = await prepareUpdate([client]);
    assert.deepEqual(ready[0].others.map(b => b.local), ['refs/heads/stable']);
    const o = await runUpdate(ready[0], { method: 'merge', otherBranches }, ui);
    assert.equal(o.kind, 'updated', o.text); assert.equal(await head(client), incoming);
    assert.equal(await head(client, 'refs/heads/stable'), otherBranches ? incoming : base);
    if (otherBranches) assert.match(summarize([o]).lines[0], /Other branches: stable fast-forwarded to origin\/main \(1 incoming commit\)/);
    else assert.deepEqual(o.branches, []);
  }
});

test('a diverged other branch is left alone; one checked out in another worktree is never a candidate', async t => {
  const { client, publish } = await project(t);
  await client.run(['branch', '-q', '--track', 'stable', 'origin/main']);
  await client.run(['branch', '-q', '--track', 'busy', 'origin/main']);
  const wt = await fixture(t); await fs.rm(wt.root, { recursive: true, force: true });
  await client.run(['worktree', 'add', '-q', wt.root, 'busy']);
  const tree = (await client.run(['rev-parse', 'stable^{tree}'])).trim(), old = await head(client, 'stable');
  const local = (await client.run(['commit-tree', '-p', old, '-m', 'local only', tree])).trim();
  await client.run(['update-ref', 'refs/heads/stable', local, old]);
  await publish('incoming', 'i.txt', 'i');
  const { ready } = await prepareUpdate([client]);
  assert.deepEqual(ready[0].others.map(b => b.local), ['refs/heads/stable']);
  const o = await runUpdate(ready[0], { method: 'merge', otherBranches: true }, ui);
  assert.equal(o.kind, 'updated', o.text); assert.equal(await head(client, 'stable'), local);
  assert.match(o.branches?.[0] ?? '', /stable and origin\/main have diverged; not changed/);
});

test('Update on a branch that is not checked out fetches and fast-forwards it without touching the checkout', async t => {
  const { client, base, publish } = await project(t);
  await client.run(['branch', '-q', '--track', 'stable', 'origin/main']);
  await put(client, 'shared.txt', 'dirty\n');
  const incoming = await publish('incoming', 'i.txt', 'i');
  const r = await updateOtherBranch(client, 'refs/heads/stable', ui);
  assert.equal(r.kind, 'updated'); assert.match(r.text, /stable fast-forwarded to origin\/main \(1 incoming commit\)/);
  assert.equal(await head(client, 'stable'), incoming); assert.equal(await head(client), base); assert.equal(await read(client, 'shared.txt'), 'dirty\n');
  assert.equal((await updateOtherBranch(client, 'refs/heads/stable', ui)).kind, 'current');
  await assert.rejects(updateOtherBranch(client, 'refs/heads/work', ui), /current branch/);
});
test('an untracked file in the way (e.g. a generated version file) can be moved aside into the Git dir, then the update succeeds', async t => {
  const { client, publish } = await project(t);
  const incoming = await publish('adds generated file', 'res/ver.properties', 'version=server\n');
  await put(client, 'res/ver.properties', 'version=local build\n');
  const first = await update(client);
  assert.equal(first.kind, 'failed'); assert.ok(first.cause instanceof UntrackedInTheWay); assert.deepEqual((first.cause as UntrackedInTheWay).paths, ['res/ver.properties']);
  await assert.rejects(moveAside(client, ['res/../x']), /Invalid repository-relative path/);
  const where = await moveAside(client, (first.cause as UntrackedInTheWay).paths);
  const gitDir = (await client.run(['rev-parse', '--absolute-git-dir'])).trim();
  assert.ok(where.startsWith(path.join(gitDir, 'branchwork-untracked')), where);
  assert.equal(await fs.readFile(path.join(where, 'res', 'ver.properties'), 'utf8'), 'version=local build\n');
  const again = await update(client); assert.equal(again.kind, 'updated', again.text); assert.equal(await head(client), incoming);
  assert.equal(await read(client, 'res/ver.properties'), 'version=server\n');
  await assert.rejects(moveAside(client, ['res/ver.properties']), /now tracked/);
  assert.equal(await read(client, 'res/ver.properties'), 'version=server\n');
});
test('Update Info lists exactly the commits an update brought, newest first, with their files and renames', async t => {
  const { client, publish } = await project(t);
  await publish('first incoming', 'one.txt', '1'); await publish('second incoming', 'two.txt', '2');
  const before = await head(client), o = await update(client);
  assert.equal(o.kind, 'updated'); assert.deepEqual(o.range, { from: before, to: await head(client) });
  const info = await readUpdateInfo({ repo: client, branch: 'work', from: o.range!.from, to: o.range!.to });
  assert.deepEqual(info.commits.map(c => c.subject), ['second incoming', 'first incoming']);
  assert.deepEqual(info.commits[0].files, [{ status: 'A', path: 'two.txt' }]); assert.equal(info.more, false);
  await client.run(['mv', 'two.txt', 'renamed.txt']); await client.run(['commit', '-qm', 'rename']);
  const renamed = await readUpdateInfo({ repo: client, branch: 'work', from: o.range!.to, to: await head(client) });
  assert.deepEqual(renamed.commits[0].files, [{ status: 'R', before: 'two.txt', path: 'renamed.txt' }]);
  assert.equal((await update(client)).range, undefined, 'nothing came in');
});
test('Reset to the Remote Branch drops local commits into a backup ref, keeps local file changes, and refuses when they would be overwritten', async t => {
  const { client, publish } = await project(t);
  const theirs = await publish('server', 'server.txt', 'server\n'); const ours = await commit(client, 'local only', 'local.txt', 'local\n');
  await put(client, 'notes.txt', 'untracked keeps\n'); await put(client, 'shared.txt', 'one\ntwo\nthree\nmine\n');
  const o = await update(client, 'reset');
  assert.equal(o.kind, 'updated', o.text); assert.match(o.text, /1 local commit dropped \(kept as refs\/branchwork\/backup\/work\//);
  assert.equal(await head(client), theirs);
  const backups = (await client.run(['for-each-ref', '--format=%(objectname)', 'refs/branchwork/backup/'])).trim();
  assert.equal(backups, ours, 'the dropped commit stays reachable');
  assert.equal(await read(client, 'shared.txt'), 'one\ntwo\nthree\nmine\n'); assert.equal(await read(client, 'notes.txt'), 'untracked keeps\n');
  const again = await update(client, 'reset'); assert.equal(again.kind, 'current');
  const blocked = await project(t);
  await blocked.publish('server edits shared', 'shared.txt', 'SERVER\n'); await put(blocked.client, 'shared.txt', 'local edit\n');
  const before = await head(blocked.client), b = await update(blocked.client, 'reset');
  assert.equal(b.kind, 'failed'); assert.match(b.text, /Reset stopped/); assert.equal(await head(blocked.client), before);
  assert.equal(await read(blocked.client, 'shared.txt'), 'local edit\n');
  assert.equal((await blocked.client.run(['for-each-ref', 'refs/branchwork/backup/'])).trim(), '', 'no backup left behind');
});
