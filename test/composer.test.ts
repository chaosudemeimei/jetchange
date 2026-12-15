import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import Module from 'node:module';
import type * as vscode from 'vscode';
import { Repo } from '../src/git';
import type { Host } from '../src/host';
import type { Change } from '../src/commit/repository';
import type { ComposerScope } from '../src/commit/composer';
import { isRequest, isReply, type ComposerReply, type ComposerState } from '../src/commit/composerProtocol';
import { ComposerBrowser } from './helpers/composerBrowser';

const turn = () => new Promise<void>(resolve => setImmediate(resolve));
const modified = { xy: ' M', path: 'nested/<file>.ts' }, added = { xy: 'A ', path: 'new.ts' }, loose = { xy: '??', path: 'out.log' };
const longMessage = 'Fix checkout selection\n\nKeep the worktree and message together.\n保留这一行。';
class Signal<T> {
  private readonly listeners = new Set<(event: T) => void>();
  readonly event = (listener: (event: T) => void) => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
  fire(value: T) { for (const fn of this.listeners) fn(value); }
}
/** The two VS Code endpoints have different lifecycles, but load exactly the same shipped bundle. */
class Dock {
  visible = true; reveals = 0; browser!: ComposerBrowser; outbound: ComposerReply[] = [];
  readonly input = new Signal<unknown>(); readonly visibility = new Signal<void>(); private readonly closed = new Signal<void>();
  readonly onDidDispose = this.closed.event; readonly onDidChangeVisibility = this.visibility.event; readonly onDidChangeViewState = this.visibility.event;
  constructor(private readonly bundle: string) {}
  readonly webview = { onDidReceiveMessage: this.input.event, mount: (asset: string) => {
    assert.equal(asset, 'commit'); this.browser = new ComposerBrowser(this.bundle, request => queueMicrotask(() => this.input.fire(request)));
  }, postMessage: (m: ComposerReply) => { this.outbound.push(m); queueMicrotask(() => this.browser.receive(m)); return Promise.resolve(true); } };
  setVisible(visible: boolean) { this.visible = visible; this.visibility.fire(); }
  reveal() { this.reveals++; this.setVisible(true); }
  dispose() { this.visible = false; this.closed.fire(); }
  get state() { const s = this.outbound.filter((m): m is ComposerState => m.type === 'state').at(-1); assert.ok(s); return s; }
}
const vscodeStub = { __esModule: true };
async function fixture(t: TestContext, initial = [modified, added, loose] as Change[]) {
  const bundle = await readFile(path.join(__dirname, '../web/commit.js'), 'utf8');
  const one = new Repo('/work/one'), two = new Repo('/elsewhere/one');
  const diffs: string[] = [];
  const model = { active: one as Repo | undefined, repos: [one, two], presentation: 'sidebar', language: 'auto', reads: 0,
    outcome: 'commit' as 'commit' | 'cancel' | 'dirty', hold: undefined as Promise<void> | undefined, readError: '' };
  const work = new Map([one, two].map((r, i) => [r, { branch: i ? 'topic' : 'main', list: 'Default', rows: [...initial], checks: new Set<string>() }]));
  const panels: Dock[] = [], side = new Dock(bundle), commands: string[] = [], choices: Repo[] = [], log: string[] = [];
  const attempts: { root: string; files: string[]; message: string; push: boolean }[] = [], toggles: string[] = [];
  const subscriptions: vscode.Disposable[] = []; let provider!: vscode.WebviewViewProvider;
  Object.assign(vscodeStub, { env: { language: 'en' }, workspace: { getConfiguration: () => ({ get: (key: string, fallback?: unknown) =>
    key === 'presentation' ? model.presentation : key === 'language' ? model.language : fallback }) }, ViewColumn: { Active: -1 },
    commands: { executeCommand: async (cmd: string) => { commands.push(cmd); } }, window: {
      registerWebviewViewProvider: (id: string, p: vscode.WebviewViewProvider) => { assert.equal(id, 'branchwork.composer'); provider = p; return { dispose() {} }; },
      createWebviewPanel: () => { const panel = new Dock(bundle); panels.push(panel); return panel; }
    } });
  const original = Module.prototype.require, hook = t.mock.method(Module.prototype, 'require', function(this: NodeJS.Module, name: string) {
    if (name === 'vscode') return vscodeStub;
    if (name === '../view') return { mountView: (view: Dock['webview'], _uri: unknown, asset: string) => view.mount(asset) };
    return original.call(this, name);
  });
  const { registerComposer } = await import('../src/commit/composer').finally(() => hook.mock.restore());
  const host = { get repo() { return model.active; }, get repos() { return model.repos; }, log: (text: string) => log.push(text),
    context: { subscriptions, extension: { packageJSON: { version: '7.2.4-fixture' } } },
    async selectRepo(r: Repo) { assert.ok(model.repos.includes(r)); choices.push(r); model.active = r; composer.refresh(); return r; } } as unknown as Host;
  const composer = registerComposer(host, {
    async read(all) {
      model.reads++; if (model.readError) throw new Error(model.readError);
      const repo = model.active; if (!repo) return;
      const single = (r: Repo): ComposerScope => {
        const w = work.get(r)!, checked = [...new Set(w.rows.filter(c => w.checks.has(c.path)).map(c => c.path))];
        return { repo: r, list: w.list, branch: w.branch, slot: r === one ? 2 : 5, rows: w.rows, checked };
      };
      if (!all) return single(repo);
      const parts = model.repos.map(single);
      return { repo, list: 'All repositories', branch: '', rows: parts.flatMap(p => p.rows), owners: parts.flatMap((p, i) => p.rows.map(() => i)), parts,
        checked: parts.flatMap((p, i) => p.checked.map(c => `${i}\0${c}`)) };
    },
    toggle(scope, row, checked) {
      const part = scope.parts ? scope.parts[scope.owners![scope.rows.indexOf(row)]] : scope;
      assert.equal(scope.repo, model.active); const w = work.get(part.repo)!; assert.equal(part.rows, w.rows); assert.ok(w.rows.includes(row));
      if (checked) w.checks.add(row.path); else w.checks.delete(row.path); toggles.push(row.path); composer.refresh();
    },
    async submit(scope: ComposerScope, rows, message, push) {
      if (scope.parts) {
        for (const p of scope.parts) { const mine = rows.filter(r => p.rows.includes(r)); if (mine.length) attempts.push({ root: p.repo.root, files: mine.map(r => r.path), message, push }); }
        for (const r of rows) for (const w of work.values()) w.checks.delete(r.path); composer.refresh(); return true;
      }
      assert.equal(scope.repo, model.active); attempts.push({ root: scope.repo.root, files: rows.map(r => r.path), message, push });
      if (model.hold) await model.hold;
      if (model.outcome === 'dirty') throw new Error('Save the selected dirty editor buffers before changing these files.');
      if (model.outcome === 'cancel') return false;
      for (const r of rows) work.get(scope.repo)!.checks.delete(r.path); composer.refresh(); return true;
    },
    async diff(scope, row) { assert.equal(scope.repo, model.active); assert.ok(work.get(scope.repo)!.rows.includes(row)); diffs.push(`${scope.repo.root}:${row.path}`); }
  });
  provider.resolveWebviewView(side as unknown as vscode.WebviewView, {} as vscode.WebviewViewResolveContext, {} as vscode.CancellationToken);
  t.after(() => { side.dispose(); for (const s of subscriptions) s.dispose(); }); await turn();
  return { model, work, side, panels, one, two, composer, commands, choices, attempts, toggles, log, diffs };
}

test('composer protocol accepts bounded text and snapshot handles, not paths or commands', () => {
  for (const request of [{ type: 'ready' }, { type: 'dialog' }, { type: 'toggle', frame: 1, file: 0, checked: false, op: 1 },
    { type: 'repo', revision: 2, repo: 0, op: 1 }, { type: 'submit', revision: 0, text: longMessage, push: true, op: 2 }]) assert.ok(isRequest(request));
  for (const request of [{ type: 'exec', command: 'other' }, { type: 'choose', revision: 1 }, { type: 'toggle', file: '../x', frame: 1, checked: true, op: 1 },
    { type: 'submit', text: 'x', push: true, op: 1 }, { type: 'submit', revision: 1, text: 'x', op: 1 }, { type: 'repo', repo: '/elsewhere', revision: 0, op: 1 },
    { type: 'draft', scope: 'A', text: 'x'.repeat(32769), edit: 1 }, { type: 'submit', revision: 0, text: 'x\0y', push: false, op: 1 }]) assert.ok(!isRequest(request));
  assert.ok(!isReply({ type: 'state' })); assert.ok(!isReply({ type: 'cmd' }));
});

test('shipped sidebar and reusable dialog commit checked files with exact multiline text, locally or with push', async t => {
  const { side, model, work, one, composer, panels, commands, attempts } = await fixture(t), ui = side.browser;
  assert.ok(isReply(side.state)); assert.ok(ui.at('header').title.includes('Branchwork Git v7.2.4-fixture'), 'version in the toolbar tooltip');
  assert.ok(ui.app.textContent.includes('Worktree #3 · Branch: main · Changelist: Default')); assert.ok(ui.at('header').title.includes(one.root));
  assert.equal(ui.at('select').children.find(o => o.attrs.get('aria-label') === one.root)?.textContent, 'one — /work', 'the worktree picker shows the folder name (plus its parent when two share a name)');
  const fields = ui.message.parent!; assert.ok(fields.children.indexOf(ui.at('section')) < fields.children.indexOf(ui.message));
  assert.equal(ui.box(modified.path).checked, false); assert.ok(ui.commit.disabled && ui.push.disabled); assert.match(ui.hint, /Check.*enter/i);
  await composer.open(); await turn(); assert.deepEqual(commands, ['branchwork.composer.focus']); assert.equal(ui.doc.active, ui.box(modified.path));
  ui.box(modified.path).click(); ui.message.fill(longMessage); await turn();
  assert.equal(ui.commit.disabled, false); assert.ok(work.get(one)!.checks.has(modified.path), 'same selection model as Changes');
  ui.commit.click(); ui.push.click(); await turn(); // a second button cannot dispatch another write
  assert.deepEqual(attempts, [{ root: one.root, files: [modified.path], message: longMessage, push: false }]);
  assert.equal(ui.message.value, ''); assert.equal(ui.box(modified.path).checked, false);

  ui.labelled('Open Commit Dialog…').click(); await turn(); const panel = panels[0], popup = panel.browser;
  model.presentation = 'dialog'; await composer.open(); await composer.open(true); await turn();
  assert.equal(panels.length, 1); assert.equal(panel.reveals, 2); assert.equal(panel.state.surface, 'dialog');
  assert.ok(popup.labelled('Open Commit Dialog…').hidden); assert.equal(popup.at('details').open, true);
  assert.equal(popup.app.all('details')[1].open, false); popup.labelled('Unversioned Files (1)').click();
  popup.box(loose.path).click(); popup.message.fill(longMessage + '\nPush this one.'); await turn();
  ui.labelled('Unversioned Files (1)').click(); assert.ok(ui.box(loose.path).checked); assert.equal(ui.message.value, popup.message.value);
  work.get(one)!.checks.add(added.path); composer.refresh(); await turn(); assert.ok(popup.box(added.path).checked && ui.box(added.path).checked);
  popup.push.click(); await turn(); assert.deepEqual(attempts.at(-1), { root: one.root, files: [added.path, loose.path], message: longMessage + '\nPush this one.', push: true });
  assert.equal(ui.message.value, ''); assert.equal(popup.message.value, ''); assert.ok(popup.push.disabled && ui.commit.disabled);
  panel.dispose(); await composer.open(true); await turn(); assert.equal(panels.length, 2, 'a closed dialog can be reopened');
  panels[1].setVisible(false); side.setVisible(false); const before = model.reads; composer.refresh(); await turn(); assert.equal(model.reads, before);
});

test('worktree picker and changelists isolate drafts and checks; obsolete submit, repository and file handles cannot retarget', async t => {
  const { model, work, side, one, two, composer, choices, attempts, toggles } = await fixture(t), ui = side.browser, picker = ui.at('select');
  // Folder names like IDEA; two worktrees with the same name stay distinguishable, and the full path is the accessible name.
  assert.deepEqual(picker.all('option').map(o => o.textContent), ['one — /work', 'one — /elsewhere', 'All repositories']);
  assert.deepEqual(picker.all('option').slice(0, 2).map(o => o.attrs.get('aria-label')), [one.root, two.root]);
  ui.box(modified.path).click(); ui.message.fill(longMessage); await turn(); const first = side.state;
  picker.fill('1'); ui.commit.click(); await turn(); assert.equal(model.active, two); assert.deepEqual(choices, [two]);
  assert.equal(ui.box(modified.path).checked, false); assert.equal(ui.message.value, ''); assert.ok(ui.app.textContent.includes('Branch: topic'));
  ui.message.fill('Second worktree'); await turn(); const count = toggles.length;
  side.input.fire({ type: 'toggle', frame: first.frame, file: 0, checked: true, op: 3 });
  side.input.fire({ type: 'submit', revision: first.revision, text: longMessage, push: true, op: 4 });
  side.input.fire({ type: 'repo', revision: first.revision, repo: 0, op: 5 }); await turn();
  assert.equal(toggles.length, count); assert.deepEqual(attempts, []); assert.deepEqual(choices, [two]); assert.equal(ui.message.value, 'Second worktree');
  // Deliver new documents for both scopes (a hidden panel may be recreated by VS Code).
  side.webview.mount('commit'); await turn(); const fresh = side.browser;
  fresh.at('select').fill('0'); await turn(); assert.equal(model.active, one); assert.ok(fresh.box(modified.path).checked); assert.equal(fresh.message.value, longMessage);
  const w = work.get(one)!; w.list = 'Separate fix'; w.rows = [added]; composer.refresh(); await turn();
  assert.equal(fresh.message.value, ''); assert.ok(fresh.commit.disabled); fresh.message.fill('Other list draft'); await turn();
  w.list = 'Default'; w.rows = [modified, added, loose]; composer.refresh(); await turn(); assert.equal(fresh.message.value, longMessage);
  fresh.at('select').fill('1'); await turn(); assert.equal(fresh.message.value, 'Second worktree');
});

test('rapid checks coalesce without crossing an inventory change, and stale native selection is never submitted', async t => {
  const { work, side, one, composer, attempts } = await fixture(t), ui = side.browser, w = work.get(one)!;
  ui.box(modified.path).click(); ui.box(added.path).click(); ui.box(modified.path).click(); ui.message.fill(longMessage);
  assert.equal(ui.box(modified.path).checked, false); assert.equal(ui.box(added.path).checked, true); assert.ok(ui.commit.disabled);
  await turn(); assert.deepEqual([...w.checks], [added.path]); assert.equal(ui.commit.disabled, false);
  w.checks.add(modified.path); // native tree click between render and submit, even without an intervening paint
  ui.commit.click(); await turn(); assert.equal(attempts.length, 0); assert.match(ui.notice, /selection changed/i); assert.ok(ui.box(modified.path).checked);
  ui.box(modified.path).click(); ui.box(added.path).click(); w.rows = [loose, added]; composer.refresh(); await turn();
  assert.ok(w.checks.has(added.path), 'queued deselection must not run on the replacement inventory'); assert.equal(attempts.length, 0);
  assert.equal(ui.message.value, longMessage); assert.ok(ui.box(added.path).checked);
});

test('dirty or cancelled submissions keep the shared draft, and an in-flight confirmation locks both surfaces', async t => {
  const { model, side, composer, panels, attempts } = await fixture(t), ui = side.browser;
  await composer.open(true); await turn(); const popup = panels[0].browser;
  ui.box(modified.path).click(); ui.message.fill(longMessage); await turn(); model.outcome = 'dirty';
  popup.push.click(); await turn(); assert.match(popup.notice, /Save the selected dirty editor/); assert.equal(ui.message.value, longMessage); assert.ok(popup.box(modified.path).checked);
  model.outcome = 'cancel'; let release!: () => void; model.hold = new Promise<void>(resolve => { release = resolve; });
  ui.message.fire('keydown', { key: 'Enter', ctrlKey: true }); await turn();
  assert.ok(ui.commit.disabled && popup.push.disabled && popup.message.disabled && popup.at('select').disabled); assert.match(popup.hint, /Waiting/);
  popup.commit.click(); release(); await turn(); assert.equal(attempts.length, 2); assert.equal(ui.message.value, longMessage); assert.equal(popup.message.value, longMessage);
  assert.equal(ui.commit.disabled, false); assert.ok(ui.box(modified.path).checked);
  const reads = model.reads; ui.message.fill('New draft'); await turn(); assert.equal(popup.message.value, 'New draft'); assert.equal(model.reads, reads, 'typing does not re-read status');
});

test('large inventories page by group and color both filename and status with the native theme tokens', async t => {
  const deleted = { xy: ' D', path: 'gone' }, conflict = { xy: 'UU', path: 'merge' }, renamed = { xy: 'R ', path: 'new-name', from: 'old-name' };
  const tracked = Array.from({ length: 600 }, (_, i) => ({ xy: ' M', path: `tracked/${i}` }));
  const extra = Array.from({ length: 1200 }, (_, i) => ({ xy: '??', path: `loose/${i}` }));
  const { side, work, one } = await fixture(t, [modified, added, deleted, conflict, renamed, loose, ...tracked, ...extra]), ui = side.browser;
  // One page of 100 file checkboxes per open group, a check-all box per group, and the options: Amend, Sign-off, Author.
  assert.equal(ui.app.all('input').length, 105); assert.equal(ui.app.all('img').length, 0);
  ui.labelled('Unversioned Files (1201)').click(); assert.equal(ui.app.all('input').length, 205);
  const css = await readFile(path.join(__dirname, '../../media/commit.css'), 'utf8');
  assert.match(css, /\.bw-file-name,\s*\.bw-file-status\s*\{\s*color:\s*inherit/);
  for (const [name, token, status, base, folder] of [[modified.path, 'charts.blue', '[M] Worktree: modified', '<file>.ts', 'nested'], [added.path, 'charts.green', '[A] Index: added', 'new.ts', ''],
    [loose.path, 'charts.red', '[?] Untracked', 'out.log', ''], [deleted.path, 'descriptionForeground', '[D] Worktree: deleted', 'gone', ''],
    [conflict.path, 'editorError.foreground', '[!] Conflict (UU)', 'merge', ''], ['old-name → new-name', 'charts.purple', '[R] Index: renamed', 'new-name', '']]) {
    const box = ui.box(name), row = box.parent!; assert.equal(row.attrs.get('data-color'), token); assert.equal(box.type, 'checkbox');
    // IDEA: the name, then its folder in grey; the status is a one-letter badge with the full text as tooltip.
    assert.deepEqual(row.all('span').map(n => n.className), ['bw-file-name', 'bw-file-dir', 'bw-file-status']);
    assert.ok(row.all('svg')[0]?.attrs.get('data-kind'), 'IDEA file-type icon before the name');
    const [n, d, s] = row.all('span'); assert.equal(n.textContent, base); assert.equal(d.textContent, folder);
    assert.equal(s.textContent, status.slice(1, 2)); assert.ok(s.title.startsWith(status));
    assert.ok(box.attrs.get('aria-label')?.includes(name)); assert.ok(css.includes(`[data-color="${token}"] { color: var(--vscode-${token.replace('.', '-')});`));
  }
  ui.at('button', 'Next').click(); assert.equal(ui.app.all('input').length, 205); ui.box('tracked/135').click(); await turn();
  assert.deepEqual([...work.get(one)!.checks], ['tracked/135']); assert.equal(side.state.files, undefined, 'a checkbox ack need not resend thousands of filenames');
  ui.at('button', 'Previous').click(); ui.at('button', 'Next').click(); assert.ok(ui.box('tracked/135').checked);
  // IDEA's group box checks every file of the group, across pages, with one request.
  const before = side.browser.sent.length; ui.labelled('Check all: Unversioned Files').click(); await turn();
  const bulk = side.browser.sent.slice(before).filter(m => m.type === 'toggle');
  assert.equal(bulk.length, 1); assert.equal(bulk[0].type === 'toggle' && bulk[0].files?.length, 1201);
  assert.equal(work.get(one)!.checks.size, 1202); assert.ok(ui.box('loose/0').checked);});

test('a hidden form acknowledges rejected checks and saves a late draft only to its original worktree', async t => {
  const { side, model, two, one, work, composer } = await fixture(t), ui = side.browser;
  const deliver = side.input.fire.bind(side.input); let lastEdit: unknown;
  side.input.fire = request => { if (isRequest(request) && request.type === 'draft') lastEdit = request; else deliver(request); };
  ui.message.fill(longMessage); ui.box(modified.path).click(); side.setVisible(false); await turn();
  assert.equal(work.get(one)!.checks.size, 0); model.active = two; composer.refresh(); side.setVisible(true); await turn();
  assert.ok(!ui.at('select').disabled); assert.equal(ui.message.value, ''); assert.equal(ui.box(modified.path).checked, false);
  side.input.fire = deliver; assert.ok(lastEdit); deliver(lastEdit); await turn(); assert.equal(ui.message.value, '');
  ui.message.fill('Only in the second worktree'); await turn(); ui.at('select').fill('0'); await turn();
  assert.equal(ui.message.value, longMessage); assert.equal(ui.box(modified.path).checked, false);
  ui.at('select').fill('1'); await turn(); assert.equal(ui.message.value, 'Only in the second worktree');
});

test('an unreadable or missing worktree leaves both actions visible, disabled and explained', async t => {
  const { model, side, composer, choices, two } = await fixture(t, []), ui = side.browser;
  assert.match(ui.hint, /No changed files/); model.readError = 'Cannot read status'; composer.refresh(); await turn();
  assert.equal(ui.notice, 'Cannot read status'); assert.equal(ui.at('select').disabled, false); ui.at('select').fill('1'); await turn(); assert.deepEqual(choices, [two]);
  model.readError = ''; model.active = undefined; model.repos = []; composer.refresh(); await turn();
  assert.ok(ui.commit.disabled && ui.push.disabled && ui.message.disabled); assert.ok(!ui.commit.hidden && !ui.push.hidden); assert.match(ui.hint, /Open a trusted local Git worktree/);
});

test('double-click or Enter on a file name opens its diff without toggling; stale handles are ignored', async t => {
  const { side, work, one, two, model, composer, diffs, toggles } = await fixture(t), ui = side.browser;
  ui.name(modified.path).fire('dblclick'); await turn();
  assert.deepEqual(diffs, [`${one.root}:${modified.path}`]); assert.equal(ui.box(modified.path).checked, false); assert.deepEqual(toggles, []);
  ui.name(added.path).fire('keydown', { key: 'Enter' }); await turn(); assert.equal(diffs.at(-1), `${one.root}:${added.path}`);
  const old = side.state; model.active = two; work.get(two)!.rows = [loose]; composer.refresh(); await turn();
  side.input.fire({ type: 'diff', frame: old.frame, file: 0 }); await turn(); assert.equal(diffs.length, 2, 'an old frame handle cannot open a diff in another worktree');
  assert.ok(!isRequest({ type: 'diff', frame: 1, file: '../secret' }));
});

test('the form follows branchwork.language (auto = the computer, editor = the editor) without losing the draft', async t => {
  const { side, model, composer } = await fixture(t), ui = side.browser;
  assert.ok(ui.app.textContent.includes('Commit message')); ui.message.fill('草稿保留'); await turn();
  model.language = 'zh-cn'; composer.refresh(); await turn();
  assert.equal(side.state.locale, 'zh-cn'); assert.equal(ui.at('button', '提交').textContent, '提交'); assert.ok(ui.at('button', '提交并推送…'));
  assert.ok(ui.app.textContent.includes('提交说明')); assert.ok(ui.app.textContent.includes('分支: main')); assert.equal(ui.message.value, '草稿保留');
  model.language = 'en'; composer.refresh(); await turn(); assert.ok(ui.at('button', 'Commit and Push…')); assert.equal(ui.message.value, '草稿保留');
  // auto (the default) follows the computer's language, not the editor's.
  const pinned = process.env.BRANCHWORK_SYSTEM_LANGUAGE; t.after(() => { process.env.BRANCHWORK_SYSTEM_LANGUAGE = pinned; });
  process.env.BRANCHWORK_SYSTEM_LANGUAGE = 'zh-CN'; model.language = 'auto'; composer.refresh(); await turn(); assert.equal(side.state.locale, 'zh-cn', 'Chinese computer, English editor');
  // editor follows the editor's display language (the stub's English).
  model.language = 'editor'; composer.refresh(); await turn(); assert.equal(side.state.locale, 'en');
  process.env.BRANCHWORK_SYSTEM_LANGUAGE = 'en-US'; model.language = 'auto'; composer.refresh(); await turn(); assert.equal(side.state.locale, 'en');
  assert.equal(ui.message.value, '草稿保留');
});
test('the computer language: Windows uses the OS (not LANG, which Git for Windows sets to en_US); others use LC_ALL / LANG', async () => {
  const { systemLanguage } = await import('../src/i18n');
  assert.equal(systemLanguage({ BRANCHWORK_SYSTEM_LANGUAGE: 'zh-CN', LANG: 'en_US.UTF-8' }, 'win32'), 'zh-CN');
  assert.equal(systemLanguage({ LC_ALL: 'zh_CN.UTF-8', LANG: 'en_US.UTF-8' }, 'linux'), 'zh_CN.UTF-8');
  assert.equal(systemLanguage({ LANG: 'zh_CN.UTF-8' }, 'darwin'), 'zh_CN.UTF-8');
  assert.equal(systemLanguage({ LANG: 'en_US.UTF-8' }, 'win32'), Intl.DateTimeFormat().resolvedOptions().locale, 'Windows ignores LANG');
  assert.equal(systemLanguage({ LANG: 'C' }, 'linux'), Intl.DateTimeFormat().resolvedOptions().locale, 'C locale falls back to Intl');
});

test('All repositories (IDEA): one form groups changes by repository and commits each repository its own files', async t => {
  const { model, work, side, one, two, attempts, toggles } = await fixture(t), ui = side.browser, picker = ui.at('select');
  work.get(two)!.rows = [{ xy: ' M', path: 'other.ts' }];
  picker.fill('2'); await turn();
  assert.equal(model.active, one, 'the active worktree stays as it was'); assert.equal(side.state.all, true); assert.equal(picker.value, '2');
  assert.ok(ui.app.textContent.includes('All repositories'));
  // Both folders are called "one", so the headings fall back to the full paths.
  assert.deepEqual(side.state.files?.map(f => f.group), [one.root, one.root, one.root, two.root]);
  ui.box('other.ts').click(); ui.box(modified.path).click(); await turn();
  assert.deepEqual(toggles, ['other.ts', modified.path]); assert.ok(work.get(two)!.checks.has('other.ts') && work.get(one)!.checks.has(modified.path));
  // The repository heading's box checks every file of that repository only.
  const heading = ui.labelled(`Check all in repository ${two.root}`); assert.equal(heading.checked, true);
  heading.click(); await turn(); assert.ok(!work.get(two)!.checks.has('other.ts') && work.get(one)!.checks.has(modified.path));
  heading.click(); await turn(); assert.ok(work.get(two)!.checks.has('other.ts'));
  ui.message.fill('Across repositories'); await turn(); ui.commit.click(); await turn();
  assert.deepEqual(attempts, [{ root: one.root, files: [modified.path], message: 'Across repositories', push: false },
    { root: two.root, files: ['other.ts'], message: 'Across repositories', push: false }]);
  picker.fill('1'); await turn(); assert.equal(model.active, two); assert.equal(side.state.all, false);
});

test('host messages, modal details and buttons follow the UI language; the clicked button comes back as passed', async t => {
  const { model, one } = await fixture(t);
  const { localize, say } = await import('../src/i18n');
  const asked: unknown[][] = [];
  Object.assign((vscodeStub as unknown as { window: Record<string, unknown> }).window, { showWarningMessage: async (...args: unknown[]) => { asked.push(args); return args.at(-1); } });
  assert.equal(localize('Check files in the active changelist first.'), 'Check files in the active changelist first.', 'English stays English');
  assert.equal(await say.warn('Delete branch topic?', { modal: true, detail: 'x' }, 'Delete'), 'Delete');
  model.language = 'zh-cn';
  assert.equal(localize('Check files in the active changelist first.'), '请先在当前更改列表里勾选文件。');
  assert.equal(localize(`Committed 2 checked change(s) in ${one.root}: 0123456789ab. Push completed.`), `已在 ${one.root} 提交勾选的 2 个改动：0123456789ab。推送完成。`);
  assert.equal(localize('Text Git printed that has no translation'), 'Text Git printed that has no translation');
  // The branch popup (IDEA's menu): whole labels are translated; a short word never changes inside other text.
  assert.equal(localize("New Branch from 'master'…"), "从 'master' 新建分支…");
  assert.equal(localize("Checkout and Rebase onto 'dev'"), "签出并变基到 'dev'");
  assert.equal(localize("New Worktree from 'master'…"), "来自 'master' 的新工作树…");
  assert.equal(localize("Merge 'master' into 'dev'"), "将 'master' 合并到 'dev' 中");
  assert.equal(localize('$(arrow-down) Update'), '$(arrow-down) 更新');
  assert.equal(localize('$(arrow-down) Update Project…'), '$(arrow-down) 更新项目…');
  assert.equal(localize('Track Branch…'), '跟踪分支…'); assert.equal(localize('Checkout'), '签出');
  assert.equal(localize('Checkout something else'), 'Checkout something else', 'only the whole label');
  asked.length = 0;
  assert.equal(await say.warn('Delete branch topic?', { modal: true, detail: 'Only the local branch is deleted. Its commits stay reachable from other branches and the reflog.' }, 'Resolve Conflicts'), 'Resolve Conflicts');
  assert.deepEqual(asked[0], ['删除分支 topic？', { modal: true, detail: '只删除本地分支。它的提交仍然可以从其他分支和 reflog 找到。' }, '解决冲突']);
});

test('Type dropdown (Conventional Commits): one pick sets type(scope): at the start, keeps the scope, follows typing; an empty scope is not committed', async t => {
  const { side, attempts } = await fixture(t), ui = side.browser;
  const type = () => ui.app.all('select').find(s => s.id === 'commit-type')!;
  const count = () => ui.app.all('span').find(s => s.className.split(' ').includes('bw-subject-count'))!;
  assert.deepEqual(type().all('option').map(o => o.value), ['', 'feat', 'fix', 'docs', 'style', 'refactor', 'test', 'chore']);
  assert.ok(!ui.app.textContent.includes('Use template'), 'no template text block any more');
  type().fill('fix'); await turn(); assert.equal(ui.message.value, 'fix(): ', 'empty message → type with an empty scope to fill in');
  ui.message.fill('fix(cart): round totals'); await turn(); assert.equal(type().value, 'fix'); assert.equal(count().textContent, '', 'no hint while the first line is short');
  type().fill('feat'); await turn(); assert.equal(ui.message.value, 'feat(cart): round totals', 'the scope and subject stay');
  ui.message.fill('docs: readme'); await turn(); assert.equal(type().value, 'docs', 'the dropdown follows what is typed');
  ui.message.fill('plain message'); await turn(); assert.equal(type().value, '');
  ui.message.fill('fix: ' + 'x'.repeat(51)); await turn(); assert.ok(count().className.includes('bw-long'), 'over 50 characters is flagged'); assert.equal(count().textContent, 'First line: 51 characters (keep it to 50)');
  ui.message.fill("Merge branch 'master' of example.com:team/shop into dev_" + 'x'.repeat(40)); await turn(); assert.equal(count().textContent, '', 'a merge message Git wrote is not flagged');
  ui.box(modified.path).click(); ui.message.fill('fix(): round totals'); await turn(); ui.commit.click(); await turn();
  assert.equal(attempts.at(-1)?.message, 'fix: round totals', 'an empty scope is dropped when committing');
});

