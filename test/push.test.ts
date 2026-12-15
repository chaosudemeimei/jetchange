import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { Repo } from '../src/git';
import { readBranches } from '../src/branch/refs';
import { planPush, runPush } from '../src/branch/push';
import { fixture, put } from './fixture';

const tip = async (r: Repo, ref: string) => (await r.run(['rev-parse', '--verify', ref])).trim();
async function commit(r: Repo, subject: string, file: string) { await put(r, file, subject); await r.run(['add', '--', file]); await r.run(['commit', '-qm', subject]); return tip(r, 'HEAD'); }
async function setup(t: TestContext) {
  const r = await fixture(t), holder = await fixture(t);
  await commit(r, 'base', 'a.txt');
  const bare = new Repo(path.join(holder.root, 'server.git'));
  await holder.run(['init', '-q', '--bare', '--', bare.root]);
  await r.run(['remote', 'add', 'origin', bare.root]);
  await r.run(['push', '-q', '-u', 'origin', 'HEAD:refs/heads/main']);
  return { r, bare };
}
const none = { force: false, tags: 'none', setUpstream: true } as const;

test('a tracked branch pushes its outgoing commits, with their files, as a fast-forward', async t => {
  const { r, bare } = await setup(t);
  const oid = await commit(r, 'feature work', 'b.txt');
  const plan = await planPush(await readBranches(r));
  assert.equal(plan.remote, 'origin'); assert.equal(plan.target, 'refs/heads/main'); assert.equal(plan.tracked, true); assert.equal(plan.behind, 0);
  assert.deepEqual(plan.commits.map(c => [c.subject, c.files]), [['feature work', [{ status: 'A', path: 'b.txt' }]]]);
  assert.deepEqual(await runPush(plan, none), { pushed: true, note: '' });
  assert.equal(await tip(bare, 'refs/heads/main'), oid);
  assert.deepEqual((await planPush(await readBranches(r))).commits, []);
});

test('a new branch creates the remote branch, sets the upstream, and lists only commits no remote has', async t => {
  const { r, bare } = await setup(t);
  await r.run(['switch', '-qc', 'topic']); const oid = await commit(r, 'topic work', 'c.txt');
  const plan = await planPush(await readBranches(r));
  assert.equal(plan.target, 'refs/heads/topic'); assert.equal(plan.exists, false); assert.equal(plan.tracked, false);
  assert.deepEqual(plan.commits.map(c => c.subject), ['topic work']);
  const done = await runPush(plan, none);
  assert.equal(done.pushed, true); assert.match(done.note, /topic now tracks origin\/topic/);
  assert.equal(await tip(bare, 'refs/heads/topic'), oid);
  assert.equal((await r.run(['rev-parse', '--abbrev-ref', 'topic@{upstream}'])).trim(), 'origin/topic');
  const renamed = await planPush(await readBranches(r), { name: 'review/topic' });
  assert.equal(renamed.target, 'refs/heads/review/topic'); assert.equal(renamed.tracked, false);
  await assert.rejects(planPush(await readBranches(r), { name: 'bad..name' }), /valid remote branch name/);
});

test('a diverged branch is refused, Force Push uses a lease, and a remote that moved meanwhile is never overwritten', async t => {
  const { r, bare } = await setup(t), other = await fixture(t);
  await other.run(['clone', '-q', '-b', 'main', '--', bare.root, path.join(other.root, 'c')]); const peer = new Repo(path.join(other.root, 'c'));
  await peer.run(['config', 'user.name', 'Peer']); await peer.run(['config', 'user.email', 'peer@example.com']);
  await commit(peer, 'peer work', 'p.txt'); await peer.run(['push', '-q', 'origin', 'HEAD:main']);
  await r.run(['fetch', '-q', 'origin']); const mine = await commit(r, 'my work', 'm.txt');
  const plan = await planPush(await readBranches(r));
  assert.equal(plan.behind, 1); assert.equal(plan.unknownTip, false);
  await assert.rejects(runPush(plan, none), /Update first, or use Force Push/);
  await commit(peer, 'peer again', 'q.txt'); await peer.run(['push', '-q', 'origin', 'HEAD:main']);
  await assert.rejects(runPush(plan, { ...none, force: true }), /remote branch changed/);
  // The preview uses the last fetch (no network, like IDEA): it still shows the old remote tip until the next fetch.
  const fresh = await planPush(await readBranches(r));
  assert.equal(fresh.unknownTip, false); assert.equal(fresh.behind, 1, 'counts against origin/main as last fetched');
  await assert.rejects(runPush(fresh, { ...none, force: true }), /remote branch changed/, 'the lease still protects the unfetched peer commit');
  await r.run(['fetch', '-q', 'origin']);
  const forced = await planPush(await readBranches(r));
  assert.equal((await runPush(forced, { ...none, force: true })).pushed, true);
  assert.equal(await tip(bare, 'refs/heads/main'), mine);
});

test('push tags: all tags, or only annotated tags on the pushed commits (follow)', async t => {
  const { r, bare } = await setup(t);
  await commit(r, 'tagged', 't.txt'); await r.run(['tag', '-a', '-m', 'v1', 'v1']); await r.run(['tag', 'light']);
  await runPush(await planPush(await readBranches(r)), { ...none, tags: 'follow' });
  assert.deepEqual((await bare.run(['tag'])).trim().split('\n'), ['v1']);
  await commit(r, 'more', 'u.txt');
  await runPush(await planPush(await readBranches(r)), { ...none, tags: 'all' });
  assert.deepEqual((await bare.run(['tag'])).trim().split('\n').sort(), ['light', 'v1']);
});
