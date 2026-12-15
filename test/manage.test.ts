import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { Repo } from '../src/git';
import { checkoutRemote, deleteBranch, deleteRemoteBranch, renameBranch } from '../src/branch/manage';
import { fixture, put } from './fixture';

const has = async (r: Repo, ref: string) => (await r.result(['rev-parse', '--verify', '--quiet', ref], { accept: [1] })).code === 0;

test('rename, delete (refusing an unmerged branch until forced) and never the current branch', async t => {
  const r = await fixture(t);
  await put(r, 'a.txt', 'a'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  await r.run(['branch', 'old']);
  assert.equal(await renameBranch(r, 'old', 'new'), 'new'); assert.ok(await has(r, 'refs/heads/new')); assert.ok(!await has(r, 'refs/heads/old'));
  await assert.rejects(renameBranch(r, 'new', 'bad..name'), /valid branch name/);
  await assert.rejects(renameBranch(r, 'new', 'main'), /already exists/);
  assert.equal(await deleteBranch(r, 'new', false), 'deleted');
  await r.run(['switch', '-qc', 'work']); await put(r, 'b.txt', 'b'); await r.run(['add', '--', 'b.txt']); await r.run(['commit', '-qm', 'work']); await r.run(['switch', '-q', 'main']);
  assert.equal(await deleteBranch(r, 'work', false), 'unmerged'); assert.ok(await has(r, 'refs/heads/work'));
  assert.equal(await deleteBranch(r, 'work', true), 'deleted'); assert.ok(!await has(r, 'refs/heads/work'));
  await assert.rejects(deleteBranch(r, 'main', true), /current branch cannot be deleted/);
});

test('checkout a remote branch as a tracked local branch; delete a branch on the server', async t => {
  const r = await fixture(t), holder = await fixture(t);
  await put(r, 'a.txt', 'a'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  const bare = new Repo(path.join(holder.root, 'server.git'));
  await holder.run(['init', '-q', '--bare', '--', bare.root]); await r.run(['remote', 'add', 'origin', bare.root]);
  await r.run(['push', '-q', 'origin', 'HEAD:refs/heads/main', 'HEAD:refs/heads/feature/x']); await r.run(['fetch', '-q', 'origin']);
  assert.equal(await checkoutRemote(r, 'origin/feature/x', 'feature/x'), 'feature/x');
  assert.equal((await r.run(['branch', '--show-current'])).trim(), 'feature/x');
  assert.equal((await r.run(['rev-parse', '--abbrev-ref', '@{upstream}'])).trim(), 'origin/feature/x');
  await assert.rejects(checkoutRemote(r, 'origin/feature/x', 'feature/x'), /already exists/);
  await assert.rejects(checkoutRemote(r, 'origin/missing', 'missing'), /not a fetched/);
  await r.run(['switch', '-q', 'main']);
  await deleteRemoteBranch(r, 'origin', 'feature/x');
  assert.ok(!await has(bare, 'refs/heads/feature/x')); assert.ok(!await has(r, 'refs/remotes/origin/feature/x'));
  await assert.rejects(deleteRemoteBranch(r, '--upload-pack=x', 'main'), /Unexpected remote/);
});
