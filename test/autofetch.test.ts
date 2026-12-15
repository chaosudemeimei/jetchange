import test from 'node:test';
import assert from 'node:assert/strict';
import { autofetchOnce } from '../src/workbench/fetchRound';
import type { Repo } from '../src/git';

const fake = (root: string, code: number | 'throw') => ({ root,
  result: async () => { if (code === 'throw') throw new Error('offline'); return { code, stdout: Buffer.alloc(0), stderr: code ? 'auth failed' : '' }; } }) as unknown as Repo;

test('auto-fetch (IDEA background fetch): every repository gets its own attempt; refresh only after a success', async () => {
  const seen: string[] = [], logs: string[] = [];
  const ok = await autofetchOnce([fake('/a', 0), fake('/b', 1), fake('/c', 'throw')], s => logs.push(s));
  assert.equal(ok, true, 'one success is enough to refresh');
  assert.equal(logs.length, 1, 'only real failures are logged'); assert.match(logs[0], /\/b: auth failed/);
  assert.deepEqual(await (async () => { const l: string[] = []; const r = await autofetchOnce([fake('/a', 1)], s => l.push(s)); return [r, l.length]; })(), [false, 1]);
  assert.equal(await autofetchOnce([], () => {}), false);
  void seen;
});
