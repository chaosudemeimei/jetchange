import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBlock, diffLines, diffWords, joinLines, splitLines } from '../src/diff/lineDiff';
import { isFromView, isToView } from '../src/diff/protocol';

const kinds = (a: string[], b: string[]) => diffLines(a, b).map(x => `${x.kind}:${x.a0}-${x.a1}/${x.b0}-${x.b1}`);

test('lines keep the line ending style and the final newline, and join back byte for byte', () => {
  for (const text of ['', 'a', 'a\n', 'a\r\nb\r\n', '\n', 'x\n\ny']) assert.equal(joinLines(splitLines(text)), text, JSON.stringify(text));
  assert.deepEqual(splitLines('a\r\nb'), { lines: ['a', 'b'], eol: '\r\n', finalNewline: false });
});

test('blocks are classified like IDEA: modified (both sides), inserted (right only), deleted (left only)', () => {
  assert.deepEqual(kinds(['version=1'], ['version=2']), ['modified:0-1/0-1']);
  assert.deepEqual(kinds(['a', 'c'], ['a', 'b', 'c']), ['equal:0-1/0-1', 'inserted:1-1/1-2', 'equal:1-2/2-3']);
  assert.deepEqual(kinds(['a', 'b', 'c'], ['a', 'c']), ['equal:0-1/0-1', 'deleted:1-2/1-1', 'equal:2-3/1-2']);
  assert.deepEqual(kinds(['a', 'x', 'c', 'd'], ['a', 'y', 'c', 'd', 'e']), ['equal:0-1/0-1', 'modified:1-2/1-2', 'equal:2-4/2-4', 'inserted:4-4/4-5']);
  assert.deepEqual(kinds([], []), []); assert.deepEqual(kinds(['same'], ['same']), ['equal:0-1/0-1']);
});

test('the shortest edit script is found inside the changed middle, and a huge distance falls back to one block', () => {
  const a = Array.from({ length: 300 }, (_, i) => `line ${i}`), b = a.filter((_, i) => i % 50 !== 7);
  const blocks = diffLines(a, b);
  assert.equal(blocks.filter(x => x.kind === 'deleted').length, 6); assert.equal(blocks.filter(x => x.kind !== 'equal' && x.kind !== 'deleted').length, 0);
  const big = diffLines(['p', ...a, 's'], ['p', ...a.map(x => x + '!'), 's'], 10);
  assert.deepEqual(big.map(x => x.kind), ['equal', 'modified', 'equal']);
});

test('changed words are highlighted inside a modified line, including CJK text', () => {
  const w = diffWords('version=htl-prd-2026-12-04_17:25:19', 'version=htl-prd-2026-11-30_10:48:58');
  assert.ok(w.a.length > 0 && w.b.length > 0); assert.equal('version=htl-prd-2026-12-04_17:25:19'.slice(0, w.a[0][0]), 'version=htl-prd-2026-');
  assert.deepEqual(diffWords('保留 旧 文本', '保留 新 文本'), { a: [[3, 4]], b: [[3, 4]] });
  assert.deepEqual(diffWords('', 'x'), { a: [], b: [[0, 1]] });
});

test('accepting a change replaces exactly that block on the left side', () => {
  const left = ['a', 'old', 'c', 'gone'], right = ['a', 'new', 'c'];
  const [, mod, , del] = diffLines(left, right);
  assert.deepEqual(applyBlock(left, right, mod), ['a', 'new', 'c', 'gone']);
  assert.deepEqual(applyBlock(left, right, del), ['a', 'old', 'c']);
});

test('the compare protocol accepts only bounded text messages', () => {
  for (const ok of [{ type: 'ready' }, { type: 'open' }, { type: 'dirty', dirty: true }, { type: 'save', revision: 2, text: 'x\n' }]) assert.ok(isFromView(ok));
  for (const bad of [{ type: 'save', revision: -1, text: 'x' }, { type: 'save', revision: 1, text: 'a\0b' }, { type: 'write', path: '/etc/x' }, { type: 'dirty' }]) assert.ok(!isFromView(bad));
  const model = { revision: 0, locale: 'zh-cn', fileSide: 'right', editable: true, notice: '', busy: false, left: { title: 'L', text: 'a' }, right: { title: 'R', text: 'b' } };
  assert.ok(isToView({ type: 'model', model })); assert.ok(!isToView({ type: 'model', model: { ...model, fileSide: 'top' } })); assert.ok(!isToView({ type: 'model', model: { ...model, left: { title: 'L' } } }));
});
