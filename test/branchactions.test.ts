import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { existsSync } from 'node:fs';
import { changeBranch, type Approval, type Controls } from '../src/branch/operations';
import { readBranches } from '../src/branch/refs';
import { addWorktree } from '../src/repo/git';
import { fixture, put } from './fixture';

class UI implements Controls {
  prompts: Approval[] = [];
  guard() {} refresh() {}
  async confirm(p: Approval) { this.prompts.push(p); return true; }
  async write(_r: unknown, job: () => Promise<void>) { await job(); }
}
const tip = async (r: Awaited<ReturnType<typeof fixture>>, ref: string) => (await r.run(['rev-parse', ref])).trim();

test("IDEA branch menu: New Branch from 'X' starts at X and switches; local changes come along", async t => {
  const r = await fixture(t), ui = new UI();
  await put(r, 'a.txt', '1\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  await r.run(['switch', '-qc', 'topic']); await put(r, 't.txt', 't\n'); await r.run(['add', '--', 't.txt']); await r.run(['commit', '-qm', 'topic work']);
  await r.run(['switch', '-q', 'main']); await put(r, 'note.txt', 'local edit\n');
  const out = await changeBranch(await readBranches(r), { kind: 'create', name: 'fix', from: 'refs/heads/topic' }, ui);
  assert.match(out ?? '', /new local branch fix \(from topic\)/);
  assert.equal((await r.run(['symbolic-ref', 'HEAD'])).trim(), 'refs/heads/fix');
  assert.equal(await tip(r, 'fix'), await tip(r, 'topic'), 'starts at topic, not at main');
  assert.ok(existsSync(r.workPath('note.txt')), 'the untracked local edit came along');
  await assert.rejects(changeBranch(await readBranches(r), { kind: 'create', name: 'fix', from: 'refs/heads/main' }, ui), /already exists/);
});

test("IDEA branch menu: Checkout and Rebase onto 'current' is one git rebase current X", async t => {
  const r = await fixture(t), ui = new UI();
  await put(r, 'a.txt', '1\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  await r.run(['switch', '-qc', 'topic']); await put(r, 't.txt', 't\n'); await r.run(['add', '--', 't.txt']); await r.run(['commit', '-qm', 'topic work']);
  await r.run(['switch', '-q', 'main']); await put(r, 'm.txt', 'm\n'); await r.run(['add', '--', 'm.txt']); await r.run(['commit', '-qm', 'main work']);
  const main = await tip(r, 'main');
  await changeBranch(await readBranches(r), { kind: 'checkoutRebase', ref: 'refs/heads/topic' }, ui);
  assert.equal((await r.run(['symbolic-ref', 'HEAD'])).trim(), 'refs/heads/topic', 'topic is checked out');
  assert.equal((await tip(r, 'topic~1')), main, 'topic now sits on top of main');
  assert.equal(await tip(r, 'main'), main, 'main is not touched');
  assert.equal(ui.prompts.at(-1)?.safe, false, 'rewriting history always asks');
  await assert.rejects(changeBranch(await readBranches(r), { kind: 'checkoutRebase', ref: 'refs/heads/topic' }, ui), /other than the current branch/);
});

test("IDEA branch menu: New Worktree from 'X' with a new branch starts at X", async t => {
  const r = await fixture(t), other = await fixture(t);
  await put(r, 'a.txt', '1\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  await r.run(['switch', '-qc', 'topic']); await put(r, 't.txt', 't\n'); await r.run(['add', '--', 't.txt']); await r.run(['commit', '-qm', 'topic work']); await r.run(['switch', '-q', 'main']);
  const dir = path.join(other.root, 'wt');
  await addWorktree(r, dir, 'topic-worktree', true, await tip(r, 'topic'));
  assert.equal(await tip(r, 'topic-worktree'), await tip(r, 'topic'));
  assert.ok(existsSync(path.join(dir, 't.txt')), 'the new worktree has the files of topic');
  await assert.rejects(addWorktree(r, path.join(other.root, 'wt2'), 'x', true, 'not-an-oid'), /full commit/);
});
