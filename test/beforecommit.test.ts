import test from 'node:test';
import assert from 'node:assert/strict';
import { addedLines, scanChanges } from '../src/commit/beforeCommit';
import { fixture, put } from './fixture';

test('Before Commit: only added lines count; conflict markers, debug output and TODO are found with file and line', async t => {
  const r = await fixture(t);
  await put(r, 'Old.java', 'class Old {\n  // TODO already here\n}\n'); await r.run(['add', '--', 'Old.java']); await r.run(['commit', '-qm', 'base']);
  await put(r, 'Old.java', 'class Old {\n  // TODO already here\n  void f() { System.out.println("x"); }\n<<<<<<< HEAD\n}\n');
  await put(r, 'new.ts', 'export const a = 1;\nconsole.log(a); // FIXME remove\n');
  const found = await scanChanges(r, [{ xy: ' M', path: 'Old.java' }, { xy: '??', path: 'new.ts' }]);
  assert.deepEqual(found.map(f => [f.file, f.line, f.kind]), [['Old.java', 3, 'debug'], ['Old.java', 4, 'conflict'], ['new.ts', 2, 'debug']],
    'the TODO that was already committed is not reported; one finding per line');
  await put(r, 'Old.java', 'class Old {\n  // TODO already here\n}\n');
  assert.deepEqual(await scanChanges(r, [{ xy: ' M', path: 'Old.java' }]), [], 'nothing added, nothing found');
  assert.deepEqual(await scanChanges(r, [{ xy: ' D', path: 'gone.txt' }]), [], 'deletions add no lines');
});
test('Before Commit: added-line numbers from a zero-context diff', () => {
  const diff = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -2,0 +3,2 @@\n+one\n+two\n@@ -9 +11 @@\n-old\n+new\n';
  assert.deepEqual(addedLines(diff), [{ file: 'x', line: 3, text: 'one' }, { file: 'x', line: 4, text: 'two' }, { file: 'x', line: 11, text: 'new' }]);
});
