import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { Control } from './helpers/composerBrowser';
import type { PushModel } from '../src/branch/pushProtocol';

/** The shipped Push dialog bundle in a minimal document (same Control as the commit form tests). */
async function dialog() {
  const bundle = await readFile(path.join(__dirname, '../web/push.js'), 'utf8');
  const doc: { active?: Control } = {}, app = new Control('main', doc);
  const sent: { type: string }[] = []; let listener!: (e: { data: unknown }) => void;
  runInNewContext(bundle, {
    acquireVsCodeApi: () => ({ postMessage: (m: { type: string }) => sent.push(structuredClone(m)) }),
    document: { getElementById: () => app, createElement: (tag: string) => new Control(tag, doc), createElementNS: (_ns: string, tag: string) => new Control(tag, doc), addEventListener() {}, documentElement: { setAttribute() {} } },
    window: { addEventListener: (_n: string, fn: typeof listener) => { listener = fn; } },
    // No real timer: the elapsed-time ticker must not keep the test process alive.
    setInterval: () => 1, clearInterval: () => {}
  });
  const show = (m: Partial<PushModel>) => listener({ data: { type: 'model', model: { revision: 1, locale: 'en', busy: false, notice: '', repos: [{
    repo: 'shop', branch: 'dev', remote: 'origin', remotes: ['origin'], target: 'dev', exists: true, tracked: true,
    commits: [{ short: 'abc1234', subject: 'work', author: 'Me', date: '2026-12-15T10:00:00Z', files: [{ status: 'M', path: 'a.ts' }] }],
    more: false, behind: 0, unknownTip: false, checked: true, error: '' }], ...m } } });
  const pushButton = () => app.all('button').find(b => b.className === 'bw-ps-primary')!;
  const status = () => app.all('p').find(p => p.className === 'bw-ps-progress')!;
  return { app, sent, show, pushButton, status };
}

test('Push dialog: one click sends one push, the button locks at once and a progress line shows what runs', async () => {
  const d = await dialog();
  d.show({});
  assert.equal(d.pushButton().textContent, 'Push'); assert.equal(d.status().hidden, true);
  d.pushButton().click(); d.pushButton().click(); // an impatient second click
  assert.equal(d.sent.filter(m => m.type === 'push').length, 1, 'the second click sends nothing');
  assert.equal(d.pushButton().textContent, 'Pushing…'); assert.equal(d.pushButton().disabled, true);
  assert.equal(d.status().hidden, false, 'progress is visible before the host answers');
  d.show({ busy: true, progress: 'Pushing dev → origin/dev…' });
  assert.match(d.status().textContent, /Pushing dev → origin\/dev…/); assert.match(d.status().textContent, /\ds/, 'elapsed time');
  d.show({ revision: 2, notice: 'shop: rejected' });
  assert.equal(d.status().hidden, true); assert.equal(d.pushButton().textContent, 'Push'); assert.equal(d.pushButton().disabled, false, 'a failed push unlocks the button');
});

test('Push dialog speaks Chinese while pushing', async () => {
  const d = await dialog();
  d.show({ locale: 'zh-cn' }); d.pushButton().click();
  assert.equal(d.pushButton().textContent, '正在推送…'); assert.match(d.status().textContent, /正在推送…/); assert.match(d.status().textContent, /已用 \d+ 秒/);
});
