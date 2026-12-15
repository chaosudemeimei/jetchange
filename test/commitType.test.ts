import test from 'node:test';
import assert from 'node:assert/strict';
import { applyType, detectType, generatedMessage, subjectLength, tidyType } from '../src/commit/commitType';

test('commit type: insert, replace keeping scope and breaking mark, detect, tidy, subject length', () => {
  assert.deepEqual(applyType('', 'fix'), { text: 'fix(): ', cursor: 4 });
  assert.deepEqual(applyType('round totals', 'feat'), { text: 'feat(): round totals', cursor: 5 });
  assert.equal(applyType('fix(订单)!: 金额\n\nbody', 'refactor').text, 'refactor(订单)!: 金额\n\nbody');
  assert.equal(applyType('docs:readme', 'chore').text, 'chore(): readme');
  assert.equal(detectType('feat(ui): x'), 'feat'); assert.equal(detectType('wip: x'), ''); assert.equal(detectType('Merge branch'), '');
  assert.equal(tidyType('fix(): x'), 'fix: x'); assert.equal(tidyType('fix( )!: x'), 'fix!: x'); assert.equal(tidyType('fix(a): x'), 'fix(a): x'); assert.equal(tidyType('see fix(): later'), 'see fix(): later');
  assert.equal(subjectLength('fix(订单): 修复金额四舍五入\nbody'), 8); assert.equal(subjectLength('plain'), 5);
  for (const m of ["Merge branch 'master' into dev", "Merge remote-tracking branch 'origin/master' into dev", 'Revert "fix: x"', 'fixup! fix: x']) assert.equal(generatedMessage(m), true, m);
  assert.equal(generatedMessage('fix: merge branch handling'), false);
});
