import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTree, filesUnder, isFromView, isToView, type TreeNode, type UntrackedModel } from '../src/branch/untrackedProtocol';

const model: UntrackedModel = { revision: 3, locale: 'zh-cn', operation: 'merge', sep: '\\', notice: '', busy: false, groups: [
  { repo: 'shop', branch: 'feature', files: ['web/src/main/resources/ver.properties', 'web/src/main/resources/extra.txt', 'notes.md'], modules: ['web'] },
  { repo: 'api', branch: 'main', files: ['gen/out.json'], modules: [] }
] };
const shape = (nodes: TreeNode[]): unknown => nodes.map(n => [n.kind, n.label, n.hint, n.count, ...(n.children.length ? [shape(n.children)] : [])]);

test('the tree groups like IDEA: repository → module → compressed folder chain → file, with counts and grey hints', () => {
  assert.deepEqual(shape(buildTree(model, { repo: true, module: true, dir: true })), [
    ['repo', 'shop', '', 3, [
      ['module', 'web', 'shop\\web', 2, [['dir', 'src\\main\\resources', '', 2, [['file', 'extra.txt', '', 1], ['file', 'ver.properties', '', 1]]]]],
      ['file', 'notes.md', '', 1]]],
    ['repo', 'api', '', 1, [['dir', 'gen', '', 1, [['file', 'out.json', '', 1]]]]]
  ]);
  assert.equal(buildTree(model, { repo: true, module: true, dir: true })[0].branch, 'feature');
});

test('Group By can turn off each level; without folders a file shows its folder, without repositories also its repository', () => {
  assert.deepEqual(shape(buildTree(model, { repo: true, module: false, dir: false })), [
    ['repo', 'shop', '', 3, [['file', 'extra.txt', 'web\\src\\main\\resources', 1], ['file', 'notes.md', '', 1], ['file', 'ver.properties', 'web\\src\\main\\resources', 1]]],
    ['repo', 'api', '', 1, [['file', 'out.json', 'gen', 1]]]
  ]);
  assert.deepEqual(buildTree(model, { repo: false, module: false, dir: false }).map(n => [n.label, n.hint]),
    [['extra.txt', 'shop\\web\\src\\main\\resources'], ['notes.md', 'shop'], ['out.json', 'api\\gen'], ['ver.properties', 'shop\\web\\src\\main\\resources']]);
  const empty = { ...model, groups: [{ ...model.groups[0], files: [] }] };
  assert.deepEqual(buildTree(empty, { repo: true, module: true, dir: true }), []);
});

test('selecting a folder addresses every file under it once, by group and index, never by path', () => {
  const [shop] = buildTree(model, { repo: true, module: true, dir: true });
  assert.deepEqual(filesUnder([shop.children[0]]).sort(), [[0, 0], [0, 1]]);
  assert.deepEqual(filesUnder([shop, shop.children[0]]).length, 3);
});

test('the protocol accepts only bounded, index-based requests and well-formed models', () => {
  for (const ok of [{ type: 'ready' }, { type: 'delete', revision: 1, files: [[0, 2]] }, { type: 'diff', revision: 0, file: [1, 0] }, { type: 'moveAside', revision: 2 }, { type: 'ok', revision: 2 }]) assert.ok(isFromView(ok), JSON.stringify(ok));
  for (const bad of [{ type: 'delete', revision: 1, files: ['../x'] }, { type: 'delete', revision: 1, files: [] }, { type: 'diff', revision: 1, file: [0, -1] },
    { type: 'ok' }, { type: 'exec', revision: 1 }, { type: 'diff', revision: 1, file: [0, 1, 2] }]) assert.ok(!isFromView(bad), JSON.stringify(bad));
  assert.ok(isToView({ type: 'model', model }));
  assert.ok(!isToView({ type: 'model', model: { ...model, operation: 'reset' } }));
  assert.ok(!isToView({ type: 'model', model: { ...model, groups: [{ ...model.groups[0], files: ['a\0b'] }] } }));
});
