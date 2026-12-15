import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Repo } from '../src/git';
import { addRemote, addWorktree, applyPatch, commitPatch, createTag, deleteTag, localPatch, pushTag, redactUrl, remotes, removeRemote, removeWorktree, renameRemote, setRemoteUrl, tags } from '../src/repo/git';
import { fixture, put } from './fixture';

const head = async (r: Repo) => (await r.run(['rev-parse', 'HEAD'])).trim();
async function base(t: Parameters<typeof fixture>[0]) { const r = await fixture(t); await put(r, 'a.txt', 'one\n'); await r.run(['add', '--', 'a.txt']); await r.run(['commit', '-qm', 'base']); return r; }

test('tags: annotated or lightweight, listed newest first, deleted; pushed to and deleted on a remote', async t => {
  const r = await base(t), holder = await fixture(t), bare = new Repo(path.join(holder.root, 's.git'));
  await holder.run(['init', '-q', '--bare', '--', bare.root]); await r.run(['remote', 'add', 'origin', bare.root]);
  const at = await head(r);
  await createTag(r, 'v1.0', at, 'First release'); await createTag(r, 'light', at, '');
  const list = await tags(r);
  assert.deepEqual(list.map(x => [x.name, x.annotated, x.oid]).sort(), [['light', false, at], ['v1.0', true, at]]);
  assert.equal(list.find(x => x.name === 'v1.0')?.subject, 'First release');
  await assert.rejects(createTag(r, 'v1.0', at, ''), /already exists/); await assert.rejects(createTag(r, '-x', at, ''), /valid tag name/);
  await pushTag(r, 'origin', 'v1.0'); assert.equal((await bare.run(['tag'])).trim(), 'v1.0');
  await pushTag(r, 'origin', 'v1.0', true); assert.equal((await bare.run(['tag'])).trim(), '');
  await deleteTag(r, 'light'); assert.deepEqual((await tags(r)).map(x => x.name), ['v1.0']);
});

test('remotes: add, rename, change URL and remove; credentials in URLs are never shown', async t => {
  const r = await base(t);
  await addRemote(r, 'team', 'https://user:secret@example.com/acme/shop.git');
  assert.deepEqual(await remotes(r), [{ name: 'team', url: 'https://***@example.com/acme/shop.git' }]);
  await renameRemote(r, 'team', 'origin'); await setRemoteUrl(r, 'origin', 'https://example.com/acme/other.git');
  assert.deepEqual(await remotes(r), [{ name: 'origin', url: 'https://example.com/acme/other.git' }]);
  await assert.rejects(addRemote(r, 'x', '--upload-pack=evil'), /remote URL/); await assert.rejects(addRemote(r, '../x', 'u'), /remote name/);
  await removeRemote(r, 'origin'); assert.deepEqual(await remotes(r), []);
  assert.equal(redactUrl('ssh://git@example.com/x'), 'ssh://***@example.com/x');
});

test('patches: local changes and one commit round-trip; a patch that does not apply changes nothing', async t => {
  const r = await base(t), other = await base(t);
  await put(r, 'a.txt', 'one\ntwo\n'); const local = await localPatch(r);
  assert.match(local, /\+two/); await applyPatch(other, local); assert.equal(await fs.readFile(other.workPath('a.txt'), 'utf8'), 'one\ntwo\n');
  await r.run(['commit', '-qam', 'add two']); const mail = await commitPatch(r, await head(r));
  assert.match(mail, /Subject: \[PATCH\] add two/);
  await put(other, 'a.txt', 'completely different\n');
  await assert.rejects(applyPatch(other, mail), /does not apply/); assert.equal(await fs.readFile(other.workPath('a.txt'), 'utf8'), 'completely different\n');
});

test('worktrees: add with a new branch, then remove', async t => {
  const r = await base(t), holder = await fixture(t), dir = path.join(holder.root, 'wt');
  await fs.rm(dir, { recursive: true, force: true });
  await addWorktree(r, dir, 'side', true);
  assert.equal((await new Repo(dir).run(['branch', '--show-current'])).trim(), 'side');
  await removeWorktree(r, dir, false);
  await assert.rejects(fs.access(dir));
});
