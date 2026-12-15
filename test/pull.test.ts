import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { Repo } from '../src/git';
import { inProgress, readBranches } from '../src/branch/refs';
import { checkOptions, pullChoices, runPull, type PullOptions } from '../src/branch/pull';
import { fixture, put } from './fixture';

const tip = async (r: Repo, ref = 'HEAD') => (await r.run(['rev-parse', '--verify', ref])).trim();
async function commit(r: Repo, subject: string, file: string, data = subject) { await put(r, file, data); await r.run(['add', '--', file]); await r.run(['commit', '-qm', subject]); return tip(r); }
/** A server with main and other, a peer that publishes, and a client tracking origin/main. */
async function setup(t: TestContext) {
  const peer = await fixture(t), holder = await fixture(t), client = await fixture(t);
  await commit(peer, 'base', 'a.txt', 'one\ntwo\n');
  const bare = new Repo(path.join(holder.root, 'server.git'));
  await holder.run(['clone', '-q', '--bare', '--no-local', '--', peer.root, bare.root]);
  await bare.run(['branch', 'other', 'main']);
  await client.run(['remote', 'add', 'origin', bare.root]); await client.run(['fetch', '-q', 'origin']);
  await client.run(['switch', '-qc', 'work', '--track', 'origin/main']);
  const publish = async (subject: string, file: string, data = subject, branch = 'main') => {
    await peer.run(['switch', '-q', '-C', branch, `${branch === 'main' ? 'main' : 'main'}`]).catch(() => undefined);
    const oid = await commit(peer, subject, file, data); await bare.run(['fetch', '-q', '--', peer.root, `+HEAD:refs/heads/${branch}`]); return oid;
  };
  return { client, publish };
}
const opts = (o: Partial<PullOptions> = {}): PullOptions => ({ remote: 'origin', branch: 'main', rebase: false, ffOnly: false, noFf: false, squash: false, noCommit: false, noVerify: false, ...o });

test('the dialog defaults to the tracked branch and lists the remote-tracking branches of the chosen remote', async t => {
  const { client } = await setup(t);
  const c = await pullChoices(await readBranches(client));
  assert.deepEqual([c.remotes, c.remote, c.branch, [...c.branches].sort()], [['origin'], 'origin', 'main', ['main', 'other']]);
  await assert.rejects(pullChoices(await readBranches(client), 'nope'), /configured remotes/);
  assert.throws(() => checkOptions(opts({ rebase: true, squash: true })), /--rebase/);
  assert.throws(() => checkOptions(opts({ ffOnly: true, noFf: true })), /--ff-only/);
});

test('pull fast-forwards by default, merges with a Git-style message, or --no-ff creates a merge commit', async t => {
  const a = await setup(t), incoming = await a.publish('incoming', 'b.txt');
  assert.equal((await runPull(await readBranches(a.client), opts())).kind, 'done'); assert.equal(await tip(a.client), incoming);
  assert.equal((await runPull(await readBranches(a.client), opts())).kind, 'current');
  const b = await setup(t), theirs = await b.publish('theirs', 'c.txt'), ours = await commit(b.client, 'ours', 'd.txt');
  await runPull(await readBranches(b.client), opts());
  assert.deepEqual((await b.client.run(['show', '-s', '--format=%P%n%s', 'HEAD'])).trim().split('\n'), [`${ours} ${theirs}`, "Merge remote-tracking branch 'origin/main' into work"]);
  const c = await setup(t); await c.publish('x', 'x.txt');
  await runPull(await readBranches(c.client), opts({ noFf: true }));
  assert.equal((await c.client.run(['show', '-s', '--format=%P', 'HEAD'])).trim().split(' ').length, 2);
});

test('--rebase replays local commits, --ff-only refuses a divergence, --squash stages without committing', async t => {
  const a = await setup(t), theirs = await a.publish('theirs', 'c.txt'); await commit(a.client, 'ours', 'd.txt');
  await runPull(await readBranches(a.client), opts({ rebase: true }));
  assert.equal((await a.client.run(['show', '-s', '--format=%P%n%s', 'HEAD'])).trim(), `${theirs}\nours`);
  const b = await setup(t); await b.publish('theirs', 'c.txt'); const ours = await commit(b.client, 'ours', 'd.txt');
  await assert.rejects(runPull(await readBranches(b.client), opts({ ffOnly: true })), /diverged/); assert.equal(await tip(b.client), ours);
  const before = await tip(b.client);
  await runPull(await readBranches(b.client), opts({ squash: true }));
  assert.equal(await tip(b.client), before); assert.equal((await b.client.run(['diff', '--cached', '--name-only'])).trim(), 'c.txt');
});

test('a conflict is reported with the merge left in progress; another remote branch can be pulled by name', async t => {
  const a = await setup(t); await a.publish('server', 'a.txt', 'one SERVER\ntwo\n'); await commit(a.client, 'local', 'a.txt', 'one LOCAL\ntwo\n');
  const r = await runPull(await readBranches(a.client), opts()); assert.equal(r.kind, 'conflict'); assert.equal(await inProgress(a.client), 'merge');
  const b = await setup(t), other = await b.publish('on other', 'o.txt', 'o', 'other');
  await runPull(await readBranches(b.client), opts({ branch: 'other' }));
  assert.equal(await tip(b.client), other);
  await assert.rejects(runPull(await readBranches(b.client), opts({ branch: 'missing' })), /Fetch did not complete/);
});
