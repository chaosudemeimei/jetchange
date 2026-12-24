import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { runCheckCommand, tail } from '../src/commit/beforeCommitCommand';
import { describeProblem, pickProblems, problemCounts, problemLevel, type Problem } from '../src/commit/beforeCommitProblems';
const node = `"${process.execPath}"`;
function inTemp<T>(job: (dir: string) => Promise<T>): Promise<T> {
  const dir = realpathSync.native(mkdtempSync(path.join(realpathSync.native(tmpdir()), 'jetchange-cmd-')));
  return job(dir).finally(() => rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }));
}
test('a command that succeeds reports exit code 0 and runs in the given folder', () => inTemp(async dir => {
  const r = await runCheckCommand(dir, `${node} -e "console.log(process.cwd()); console.log(process.env.JETCHANGE_BEFORE_COMMIT)"`, 20000);
  assert.equal(r.code, 0); assert.equal(r.timedOut, false); assert.equal(r.cancelled, false);
  const [cwd, flag] = r.output.trim().split('\n');
  assert.equal(realpathSync.native(cwd), dir); assert.equal(flag, '1');
}));
test('a failing command reports its exit code and what it printed on both streams', () => inTemp(async dir => {
  const r = await runCheckCommand(dir, `${node} -e "console.log('out line'); console.error('err line'); process.exit(3)"`, 20000);
  assert.equal(r.code, 3); assert.match(r.output, /out line/); assert.match(r.output, /err line/);
}));
test('a command that is too slow is stopped and reported as timed out', () => inTemp(async dir => {
  const started = Date.now();
  const r = await runCheckCommand(dir, `${node} -e "setTimeout(() => {}, 60000)"`, 700);
  assert.equal(r.timedOut, true); assert.ok(Date.now() - started < 15000, 'the process tree was stopped, not waited for');
}));
test('a command can be cancelled', () => inTemp(async dir => {
  const abort = new AbortController(); setTimeout(() => abort.abort(), 500);
  const r = await runCheckCommand(dir, `${node} -e "setTimeout(() => {}, 60000)"`, 60000, abort.signal);
  assert.equal(r.cancelled, true); assert.equal(r.timedOut, false);
}));
test('a command that cannot start is reported without a hang', () => inTemp(async dir => {
  const r = await runCheckCommand(path.join(dir, 'missing-folder'), 'echo hi', 20000);
  assert.notEqual(r.code, 0);
}));
test('only the end of very long output is kept', () => inTemp(async dir => {
  const r = await runCheckCommand(dir, `${node} -e "for (let i = 0; i < 30000; i++) console.log('line ' + i)"`, 30000);
  assert.equal(r.code, 0); assert.ok(r.output.length <= 64 * 1024); assert.match(r.output, /line 29999/);
}));
test('tail shows the last lines and says how many were left out, without colour codes', () => {
  const text = Array.from({ length: 40 }, (_, i) => `row ${i}`).join('\n');
  const t = tail(text, 5).split('\n');
  assert.equal(t.length, 6); assert.match(t[0], /35 earlier lines/); assert.equal(t[5], 'row 39');
  assert.equal(tail('\u001b[31mred\u001b[0m'), 'red');
});
const problems: Problem[] = [
  { file: 'b.ts', line: 9, severity: 'warning', message: 'unused variable', source: 'ts' },
  { file: 'b.ts', line: 2, severity: 'error', message: "Cannot find name 'x'.\nsecond line", source: 'ts' },
  { file: 'a.ts', line: 7, severity: 'error', message: 'bad' },
  { file: 'a.ts', line: 1, severity: 'warning', message: 'meh' }
];
test('problem levels: only errors, errors and warnings, or nothing; unknown values mean off', () => {
  assert.deepEqual(pickProblems(problems, 'off'), []);
  assert.deepEqual(pickProblems(problems, 'errors').map(p => `${p.file}:${p.line}`), ['a.ts:7', 'b.ts:2']);
  assert.deepEqual(pickProblems(problems, 'warnings').map(p => `${p.file}:${p.line}`), ['a.ts:7', 'b.ts:2', 'a.ts:1', 'b.ts:9']);
  assert.equal(problemLevel('errors'), 'errors'); assert.equal(problemLevel('warnings'), 'warnings'); assert.equal(problemLevel('x'), 'off'); assert.equal(problemLevel(undefined), 'off');
});
test('problems are counted and described on one line', () => {
  assert.deepEqual(problemCounts(problems), { errors: 2, warnings: 2 });
  assert.equal(describeProblem(problems[1]), "b.ts:2  ✖ Cannot find name 'x'. (ts)");
  assert.equal(describeProblem(problems[3]), 'a.ts:1  ⚠ meh');
});
