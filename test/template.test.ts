import test from 'node:test';
import assert from 'node:assert/strict';
import { builtinTemplate, cleanMessage, placeholders } from '../src/commit/template';

test('commit template: comment lines and untouched placeholders are removed, like git commit with an editor', () => {
  const zh = builtinTemplate('zh-cn');
  assert.deepEqual(placeholders(zh), ['<模块>', '<描述>', '<具体描述>', '<问题单号>']);
  const filled = zh.replace('fix(<模块>): <描述>', 'fix(订单): 修复金额四舍五入').replace('<具体描述>', '金额先按分取整再换算。');
  assert.deepEqual(cleanMessage(filled, zh), { text: 'fix(订单): 修复金额四舍五入\n\n金额先按分取整再换算。' }, 'the untouched <问题单号> line and every # line are gone');
  assert.deepEqual(cleanMessage(zh, zh), { error: 'placeholder', token: '<模块>' }, 'an unfilled subject is refused');
  assert.deepEqual(cleanMessage('# only comments\n\n<具体描述>\n', zh), { error: 'empty' });
  assert.deepEqual(cleanMessage('feat: List<String> parser\n#123 is not a comment here?\n', zh), { text: 'feat: List<String> parser' }, 'a <…> that is not a template placeholder stays; # lines are comments, as in git');
  assert.match(builtinTemplate('en'), /^fix\(<scope>\): <subject>/);
});
