import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { detectReadGit, localGit } from '../src/workbench/fastGit';
import { changeBranch, type Approval, type Controls } from '../src/branch/operations';
import { readBranches } from '../src/branch/refs';
import { fixture, put } from './fixture';

test('reads use Git for Windows only when the PATH git is a wrapper; an explicit path or "off" wins', () => {
  const real = path.win32.join('C:\\Program Files', 'Git', 'cmd', 'git.exe'), shim = path.win32.join('E:\\home\\me\\.git-ai', 'bin', 'git.exe');
  const has = (...files: string[]) => (f: string) => files.includes(f);
  const env = { PATH: [path.win32.dirname(shim), path.win32.dirname(real)].join(path.win32.delimiter), ProgramFiles: 'C:\\Program Files' };
  assert.equal(detectReadGit('', env, 'win32', has(shim, real)), real);
  assert.equal(detectReadGit('', { ...env, PATH: path.win32.dirname(real) }, 'win32', has(real)), '', 'PATH git is already real');
  assert.equal(detectReadGit('', env, 'win32', has(shim)), '', 'no other Git installed');
  assert.equal(detectReadGit('off', env, 'win32', has(shim, real)), '');
  assert.equal(detectReadGit(real, env, 'win32', has(real)), real);
  assert.equal(detectReadGit('relative\\git.exe', env, 'win32', () => true), '', 'only absolute explicit paths');
});

test('local reads skip the Git for Windows launcher (cmd\\git.exe starts mingw64\\bin\\git.exe)', () => {
  const cmd = path.win32.join('C:\\Program Files', 'Git', 'cmd', 'git.exe'), real = path.win32.join('C:\\Program Files', 'Git', 'mingw64', 'bin', 'git.exe');
  const has = (...files: string[]) => (f: string) => files.includes(f);
  assert.equal(localGit(cmd, {}, 'win32', has(cmd, real)), real);
  assert.equal(localGit('', { PATH: path.win32.dirname(cmd) }, 'win32', has(cmd, real)), real, 'also when PATH git is the real launcher');
  assert.equal(localGit(cmd, {}, 'win32', has(cmd)), '', 'unusual layout');
  assert.equal(localGit('/usr/bin/git', {}, 'linux', () => true), '');
});

class UI implements Controls {
  prompts: Approval[] = [];
  constructor(readonly askSafe?: boolean) {}
  guard() {} refresh() {}
  async confirm(p: Approval) { this.prompts.push(p); return true; }
  async write(_r: unknown, job: () => Promise<void>) { await job(); }
}
test('like IDEA, safe operations run without a confirmation; rewriting or stashing ones still ask', async t => {
  const r = await fixture(t);
  await put(r, 'a.txt', 'one\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']);
  const quiet = new UI(false);
  await changeBranch(await readBranches(r), { kind: 'create', name: 'side' }, quiet);
  await changeBranch(await readBranches(r), { kind: 'switch', ref: 'refs/heads/main' }, quiet).catch(async () => changeBranch(await readBranches(r), { kind: 'switch', ref: 'refs/heads/master' }, quiet));
  assert.equal(quiet.prompts.length, 0, 'create and switch did not ask');
  await r.run(['switch', '-q', 'side']); await put(r, 'b.txt', 'two\n'); await r.run(['add', '--', 'b.txt']); await r.run(['commit', '-qm', 'side work']);
  const main = (await r.run(['for-each-ref', '--format=%(refname)', 'refs/heads/main', 'refs/heads/master'])).trim().split('\n')[0];
  await r.run(['switch', '-q', main.replace('refs/heads/', '')]);
  await changeBranch(await readBranches(r), { kind: 'merge', ref: 'refs/heads/side' }, quiet);
  assert.equal(quiet.prompts.length, 0, 'a merge with nothing to stash did not ask');
  await r.run(['switch', '-q', 'side']); await r.run(['commit', '-q', '--allow-empty', '-m', 'more']);
  await changeBranch(await readBranches(r), { kind: 'rebase', ref: main }, quiet);
  assert.equal(quiet.prompts.length, 1, 'rebase rewrites commits and still asks');
  const ask = new UI(undefined);
  await changeBranch(await readBranches(r), { kind: 'create', name: 'asked' }, ask);
  assert.equal(ask.prompts.length, 1, 'hosts that do not opt out keep asking');
});
