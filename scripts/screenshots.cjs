// Render the extension's real webview bundles (commit form, Git Log, three-pane merge) in headless Chrome or Edge,
// fed with a FICTIONAL demo project, and save PNGs to docs/images/. No editor, repository or user data is involved.
// Usage: npm run compile && node scripts/screenshots.cjs [--browser <absolute chrome/edge path>] [--out <folder>] [--only <file.png>]
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process'), { pathToFileURL } = require('node:url'), { randomBytes } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const outArg = process.argv.indexOf('--out'), out = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.join(root, 'docs', 'images');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const { graph } = require(path.join(root, 'out/src/log/history.js'));
const version = require('../package.json').version;

function findBrowser() {
  const i = process.argv.indexOf('--browser'); if (i > 0) return process.argv[i + 1];
  const candidates = process.platform === 'win32'
    ? [path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'), path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe')]
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = candidates.find(p => p && fs.existsSync(p)); if (!found) throw Error('No Chrome/Edge found; pass --browser <path>.'); return found;
}
// VS Code "Dark Modern" theme tokens used by the stylesheets.
const theme = `:root { --vscode-font-family: 'Segoe UI', system-ui, sans-serif; --vscode-font-size: 13px; --vscode-editor-font-family: Consolas, 'Courier New', monospace;
  --vscode-editor-background: BG; --vscode-panel-background: BG; --vscode-foreground: #cccccc; --vscode-editor-foreground: #cccccc; --vscode-descriptionForeground: #9d9d9d;
  --vscode-input-background: #313131; --vscode-input-foreground: #cccccc; --vscode-input-border: #3c3c3c; --vscode-panel-border: #2b2b2b;
  --vscode-button-background: #0078d4; --vscode-button-foreground: #ffffff; --vscode-button-secondaryBackground: #313131; --vscode-button-secondaryForeground: #cccccc;
  --vscode-focusBorder: #0078d4; --vscode-list-hoverBackground: #2a2d2e; --vscode-list-activeSelectionBackground: #04395e; --vscode-list-inactiveSelectionBackground: #37373d;
  --vscode-list-activeSelectionForeground: #ffffff; --vscode-textLink-foreground: #4daafc; --vscode-badge-background: #616161; --vscode-badge-foreground: #f8f8f8;
  --vscode-charts-blue: #3794ff; --vscode-charts-green: #89d185; --vscode-charts-red: #f14c4c; --vscode-charts-orange: #d18616; --vscode-charts-purple: #b180d7; --vscode-charts-yellow: #cca700;
  --vscode-editorError-foreground: #f14c4c; --vscode-errorForeground: #f85149; --vscode-menu-background: #1f1f1f; --vscode-menu-border: #454545;
  --vscode-textBlockQuote-background: #2b2b2b; --vscode-textBlockQuote-border: #616161; --vscode-textCodeBlock-background: #2b2b2b; --vscode-symbolIcon-functionForeground: #b180d7;
  --vscode-diffEditor-insertedTextBackground: rgba(156,204,44,.2); --vscode-diffEditor-removedTextBackground: rgba(255,0,0,.2); --vscode-merge-currentContentBackground: rgba(64,200,174,.2); --vscode-merge-incomingContentBackground: rgba(64,166,255,.2); }`;
const sheet = read('media/base.css').replace(/@import url\('\.\/([a-z]+\.css)'\);/g, (_m, f) => read('media/' + f));
function page(name, bundle, replies, bg, width, after, lang = 'en') {
  const nonce = randomBytes(16).toString('hex');
  // The mock host answers the bundle's own requests exactly like the extension host would.
  const host = `const replies = ${JSON.stringify(replies)};
    const send = data => setTimeout(() => window.dispatchEvent(new MessageEvent('message', { data })), 0);
    window.acquireVsCodeApi = () => ({ postMessage(m) { for (const r of replies) if (r.on === m.type) for (const data of r.send) send(typeof data === 'string' ? JSON.parse(data) : data); } });`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'">
    <style nonce="${nonce}">${theme.replace(/BG/g, bg)}\n${sheet}\n${width ? `html{width:${width}px;overflow:hidden}` : ''}</style><title>${name}</title></head><body><main id="app"></main>
    <script nonce="${nonce}">${host}</script><script nonce="${nonce}">${read(`out/web/${bundle}.js`).replace(/<\/script/gi, '<\\/script')}</script>${after ? `<script nonce="${nonce}">setTimeout(() => { ${after} }, 400);</script>` : ''}</body></html>`;
}

// ---- Fictional demo data ----
const oid = n => n.repeat(40).slice(0, 40);
const files = [
  ['src/checkout/coupon.ts', '[A] Index: added', 'charts.green', false], ['src/checkout/cart.ts', '[M] Worktree: modified', 'charts.blue', false],
  ['src/api/client.ts', '[M] Worktree: modified', 'charts.blue', false], ['src/legacy/promo.ts', '[D] Worktree: deleted', 'descriptionForeground', false],
  ['src/ui/{Banner.tsx → PromoBanner.tsx}'.replace('{', '').replace('}', ''), '[R] Index: renamed', 'charts.purple', false], ['README.md', '[M] Worktree: modified', 'charts.blue', false],
  ['notes/todo.md', '[?] Untracked', 'charts.red', true], ['scripts/seed-demo.sh', '[?] Untracked', 'charts.red', true]
].map(([name, status, color, untracked], id) => ({ id, name, status, color, untracked }));
const commitState = { type: 'state', revision: 1, frame: 1, surface: 'sidebar', version, repos: ['~/work/acme-shop', '~/work/acme-api'], activeRepo: 0,
  root: '~/work/acme-shop', list: 'Default', branch: 'feature/coupons', slot: 0, files, checked: [0, 1, 2, 4], busy: false, notice: '', ack: 0, scope: 'demo',
  draft: 'feat(checkout): add coupon support\n\nApply percentage and fixed-amount coupons at checkout.\nCoupons are validated by the API before the order is placed.', draftVersion: 1, editAck: 0, locale: 'en',
  headMessage: 'feat(search): fuzzy product search', recent: ['feat(search): fuzzy product search', 'docs: describe the release process', 'fix(cart): keep quantity when the currency changes'] };

const day = d => `2026-12-0${d}T1${d}:2${d}:00+08:00`;
const C = { m2: oid('8a'), fix: oid('7b'), feat: oid('6c'), docs: oid('5d'), ref: oid('4e'), m1: oid('3f'), dep: oid('2a'), srch: oid('1b'), init: oid('0c') };
const commits = [
  [C.m2, [C.fix, C.feat], 'Alice Chen', day(9), "Merge branch 'feature/coupons' into 'main'"],
  [C.fix, [C.docs], 'Bob Li', day(8), 'fix(cart): keep quantity when the currency changes'],
  [C.feat, [C.ref], 'Alice Chen', day(8), 'feat(checkout): add coupon support'],
  [C.docs, [C.m1], 'Carol Wang', day(7), 'docs: describe the release process'],
  [C.ref, [C.m1], 'Bob Li', day(6), 'refactor(api): extract the HTTP client'],
  [C.m1, [C.dep, C.srch], 'Alice Chen', day(5), "Merge branch 'feature/search' into 'main'"],
  [C.dep, [C.init], 'Dependabot', day(4), 'chore(deps): bump vite from 5.1 to 5.2'],
  [C.srch, [C.init], 'Carol Wang', day(3), 'feat(search): fuzzy product search'],
  [C.init, [], 'Alice Chen', day(1), 'feat: initial storefront']
].map(([o, parents, author, date, subject]) => ({ oid: o, parents, author, date, subject }));
const refs = [{ name: 'refs/heads/feature/coupons', oid: C.feat }, { name: 'refs/heads/main', oid: C.m2 }, { name: 'refs/remotes/origin/main', oid: C.m2 }, { name: 'refs/tags/v1.2.0', oid: C.m1 }];
const logState = { type: 'state', rev: 1, repo: '~/work/acme-shop', head: C.m2, branch: 'refs/heads/main', refs, ref: '', search: '',
  filters: { author: '', since: '', until: '', path: '' }, datePreset: 'all', rows: graph(commits), more: false, capped: false, recovery: { label: '' }, planToken: null };
const detail = { type: 'detail', rev: 1, detail: { oid: C.m2, parents: [C.fix, C.feat], parent: 0, author: 'Alice Chen <alice@example.com>', date: day(9),
  message: "Merge branch 'feature/coupons' into 'main'\n\nfeat(checkout): add coupon support with server-side validation\n\nSee merge request acme/shop!128\n",
  files: [{ path: 'src/checkout/coupon.ts', previous: 'src/checkout/coupon.ts', status: 'A' }, { path: 'src/checkout/cart.ts', previous: 'src/checkout/cart.ts', status: 'M' },
    { path: 'src/ui/PromoBanner.tsx', previous: 'src/ui/Banner.tsx', status: 'R100' }, { path: 'src/legacy/promo.ts', previous: 'src/legacy/promo.ts', status: 'D' },
    { path: 'pricing-service/src/main/java/com/example/shop/pricing/CouponCalculator.java', previous: 'pricing-service/src/main/java/com/example/shop/pricing/CouponCalculator.java', status: 'A' },
    { path: 'pricing-service/src/test/java/com/example/shop/pricing/CouponCalculatorTest.java', previous: 'pricing-service/src/test/java/com/example/shop/pricing/CouponCalculatorTest.java', status: 'A' }], truncated: false,
  branches: ['HEAD', 'main', 'origin/main'] } };

const yours = 'export function total(cart: Cart): number {\n  const subtotal = sum(cart.items);\n  return round(subtotal * (1 + cart.taxRate));\n}\n';
const theirs = 'export function total(cart: Cart, coupon?: Coupon): number {\n  const subtotal = sum(cart.items) - discount(cart, coupon);\n  return round(subtotal * (1 + cart.taxRate));\n}\n';
const header = "import { round, sum } from './math';\n\n";
const base = header + 'export function total(cart: Cart): number {\n  const subtotal = sum(cart.items);\n  return subtotal * (1 + cart.taxRate);\n}\n';
const merge = { type: 'model', model: { file: 'src/checkout/cart.ts', yours: header + yours, theirs: header + theirs, base, note: '',
  regions: [{ kind: 'text', initial: "import { round, sum } from './math';\n\n" },
    { kind: 'conflict', initial: 'export function total(cart: Cart): number {\n  const subtotal = sum(cart.items);\n', yours: 'export function total(cart: Cart): number {\n  const subtotal = sum(cart.items);\n', theirs: 'export function total(cart: Cart, coupon?: Coupon): number {\n  const subtotal = sum(cart.items) - discount(cart, coupon);\n', base: 'export function total(cart: Cart): number {\n  const subtotal = sum(cart.items);\n' },
    { kind: 'text', initial: '  return round(subtotal * (1 + cart.taxRate));\n}\n', automatic: '  return round(subtotal * (1 + cart.taxRate));\n}\n' }] } };

const untracked = locale => ({ type: 'model', model: { revision: 1, locale, operation: 'merge', sep: '\\', notice: '', busy: false,
  groups: [{ repo: 'acme-shop', branch: 'feature/coupons', files: ['shop-web/src/main/resources/build-info.properties'], modules: ['shop-web'] }] } });
const javaLeft = ['package shop.web;', '', 'public class PriceService {', '    private static final int TIMEOUT = 3000;', '', '    public long price(long id) {', '        return client.get(id).amount();', '    }', '', '    // legacy cache', '    private final Cache cache = new Cache();', '}', ''].join('\n');
const javaRight = ['package shop.web;', '', 'public class PriceService {', '    private static final int TIMEOUT = 5000;', '', '    public long price(long id, String currency) {', '        Price p = client.get(id);', '        return p.convert(currency).amount();', '    }', '}', ''].join('\n');
const compare = locale => ({ type: 'model', model: { revision: 0, locale, fileSide: 'left', editable: true, notice: '', busy: false,
  left: { title: locale === 'zh-cn' ? '你的未跟踪文件 · acme-shop/shop-web/PriceService.java' : 'Your untracked file · acme-shop/shop-web/PriceService.java', text: javaLeft },
  right: { title: locale === 'zh-cn' ? '将要合并进来的版本 · 8d4774a18f' : 'Incoming version · 8d4774a18f', text: javaRight } } });
const pushRepo = (repo, branch, commits, extra = {}) => ({ repo, branch, remote: 'origin', remotes: ['origin'], target: branch, exists: true, tracked: true, more: false, behind: 0, unknownTip: false, checked: true, error: '',
  commits: commits.map(([short, subject], i) => ({ short, subject, author: 'Alice Chen', date: day(9 - i), files: [{ status: 'M', path: 'src/checkout/cart.ts' }, { status: 'A', path: 'src/checkout/coupon.ts' }, { status: 'M', path: 'shop-web/src/main/java/com/acme/shop/web/PriceController.java' }, { status: 'D', path: 'src/legacy/promo.ts' }] })), ...extra });
const pushModel = { type: 'model', model: { revision: 1, locale: 'zh-cn', busy: false, notice: '', repos: [
  pushRepo('acme-shop', 'feature/coupons', [['8a8a8a8a', 'feat(checkout): add coupon support'], ['7b7b7b7b', 'fix(cart): keep quantity when the currency changes']]),
  pushRepo('acme-api', 'feature/coupons', [['6c6c6c6c', 'feat(api): coupon validation endpoint']]),
  pushRepo('acme-docs', 'main', [['5d5d5d5d', 'docs: coupons']], { behind: 2 })] } };
const bigCommits = Array.from({ length: 1000 }, (_, i) => ({ oid: (i.toString(16).padStart(8, '0')).repeat(5), parents: i < 999 ? [((i + 1).toString(16).padStart(8, '0')).repeat(5)] : [], author: ['Alice Chen', 'Bob Li', 'Carol Wang'][i % 3], date: new Date(Date.UTC(2026, 11, 9) - i * 3600e3).toISOString(), subject: `commit number ${i}` }));
const bigState = { ...logState, head: bigCommits[0].oid, refs: [{ name: 'refs/heads/main', oid: bigCommits[0].oid }], rows: graph(bigCommits) };
const shots = [  // Chrome has a minimum window width (~500 px), so the sidebar width is fixed in CSS instead.
  { file: 'commit-form.png', bundle: 'commit', size: '600,640', width: 400, bg: '#181818', replies: [{ on: 'ready', send: [commitState, { type: 'focus' }] }] },
  { file: 'git-log.png', bundle: 'log', size: '1400,720', bg: '#181818', replies: [{ on: 'ready', send: [logState] }, { on: 'select', send: [detail] }] },
  { file: 'merge.png', bundle: 'merge', size: '1400,520', bg: '#1f1f1f', replies: [{ on: 'ready', send: [merge] }] },
  { file: 'merge-zh.png', bundle: 'merge', size: '1400,520', bg: '#1f1f1f', replies: [{ on: 'ready', send: [{ ...merge, model: { ...merge.model, locale: 'zh-cn' } }] }], extra: true },
  { file: 'commit-diff-zh.png', bundle: 'diff', size: '1200,420', bg: '#1f1f1f', replies: [{ on: 'ready', send: [{ type: 'model', model: { revision: 0, locale: 'zh-cn', fileSide: 'right', editable: true, notice: '', busy: false, selected: [7, 6, 13, 15, 17, 19, 21],
    left: { title: 'HEAD · shop-web/PriceService.java', text: javaRight }, right: { title: '你的版本 · shop-web/PriceService.java', text: javaLeft } } }] }], extra: true },
  { file: 'conflicts-zh.png', bundle: 'conflicts', size: '820,420', bg: '#1f1f1f', replies: [{ on: 'ready', send: [{ type: 'model', model: { revision: 1, locale: 'zh-cn', repo: 'acme-shop', branch: 'feature/coupons', operation: 'merge', busy: false, notice: '',
    files: [{ path: 'src/checkout/cart.ts', yours: 'modified', theirs: 'modified' }, { path: 'src/legacy/promo.ts', yours: 'modified', theirs: 'deleted' }, { path: 'docs/coupons.md', yours: 'added', theirs: 'added' }] } }] }], extra: true },
  { file: 'updateinfo-zh.png', bundle: 'updateinfo', size: '1100,380', bg: '#1f1f1f', replies: [{ on: 'ready', send: [{ type: 'model', model: { locale: 'zh-cn', when: '2026/12/10 09:30', groups: [
    { repo: 'acme-shop', branch: 'feature/coupons', range: '3f3f3f3f..8a8a8a8a', more: false, commits: [
      { short: '8a8a8a8', subject: 'fix(cart): keep quantity when the currency changes', author: 'Bob Li', date: day(8), files: [{ status: 'M', path: 'src/checkout/cart.ts' }, { status: 'A', path: 'src/checkout/currency.ts' }] },
      { short: '6c6c6c6', subject: 'docs: describe the release process', author: 'Carol Wang', date: day(7), files: [{ status: 'M', path: 'docs/release.md' }] }] },
    { repo: 'acme-api', branch: 'main', range: '1b1b1b1b..2a2a2a2a', more: false, commits: [{ short: '2a2a2a2', subject: 'chore(deps): bump vite from 5.1 to 5.2', author: 'Dependabot', date: day(4), files: [{ status: 'M', path: 'package.json' }, { status: 'D', path: 'legacy/old.js' }] }] }] } }] }], extra: true },
  { file: 'pull-zh.png', bundle: 'pull', size: '760,560', bg: '#1f1f1f', replies: [{ on: 'ready', send: [{ type: 'model', model: { revision: 0, locale: 'zh-cn', repos: ['acme-shop', 'acme-api'], repo: 0, into: 'feature/coupons', remotes: ['origin', 'upstream'], remote: 'origin', branches: ['main', 'feature/coupons', 'release/1.2'], branch: 'main', busy: false, notice: '' } }] }], extra: true },
  { file: 'history-zh.png', bundle: 'history', size: '1000,300', bg: '#1f1f1f', replies: [{ on: 'ready', send: [{ type: 'model', model: { locale: 'zh-cn', file: 'src/checkout/cart.ts', repo: 'acme-shop', more: false, notice: '', busy: false, rows: [
    { short: '7b7b7b7', subject: 'fix(cart): keep quantity when the currency changes', author: 'Bob Li', date: day(8), path: 'src/checkout/cart.ts' },
    { short: '6c6c6c6', subject: 'feat(checkout): add coupon support', author: 'Alice Chen', date: day(8), path: 'src/checkout/cart.ts' },
    { short: '0c0c0c0', subject: 'feat: initial storefront', author: 'Alice Chen', date: day(1), path: 'src/cart.ts' }] } }] }], extra: true },
  { file: 'compare-unified-zh.png', bundle: 'diff', size: '1200,460', bg: '#1f1f1f', replies: [{ on: 'ready', send: [compare('zh-cn')] }], extra: true,
    after: "const v = document.querySelectorAll('select.bw-df-select'); v[0].value = '1'; v[0].dispatchEvent(new Event('change')); v[1].value = '1'; v[1].dispatchEvent(new Event('change'));" },
  { file: 'push-zh.png', bundle: 'push', size: '1100,520', bg: '#1f1f1f', replies: [{ on: 'ready', send: [pushModel] }], extra: true },
  { file: 'log-drag.png', bundle: 'log', size: '1400,560', bg: '#181818', replies: [{ on: 'ready', send: [logState] }, { on: 'select', send: [detail] }], extra: true, after: "const bar = document.querySelector('.log-split-details'); const r = bar.getBoundingClientRect(); const at = (type, x) => bar.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x })); at('pointerdown', r.left + 2); at('pointermove', r.left - 260); at('pointerup', r.left - 260);" },
  { file: 'git-log-zh.png', bundle: 'log', size: '1400,560', bg: '#181818', lang: 'zh-CN', replies: [{ on: 'ready', send: [{ ...logState, repo: 'C:\\work\\acme-shop', rows: logState.rows }] }, { on: 'select', send: [{ ...detail, detail: { ...detail.detail, files: [...detail.detail.files, { path: 'shop-web/src/main/java/com/acme/shop/web/PriceController.java', previous: 'shop-web/src/main/java/com/acme/shop/web/PriceController.java', status: 'A' }, { path: 'shop-web/src/main/java/com/acme/shop/web/CartController.java', previous: 'shop-web/src/main/java/com/acme/shop/web/CartController.java', status: 'M' }], branches: ['HEAD', 'main', 'origin/main'] } }] }], extra: true },
  { file: 'commit-form-zh.png', bundle: 'commit', size: '600,640', width: 400, bg: '#181818', replies: [{ on: 'ready', send: [{ ...commitState, locale: 'zh-cn', headMessage: 'feat: earlier', recent: ['feat: earlier'] }, { type: 'focus' }] }], extra: true },
  { file: 'log-big.png', bundle: 'log', size: '1100,460', bg: '#181818', replies: [{ on: 'ready', send: [bigState] }], extra: true, after: "const s = document.querySelector('.log-scroll'); s.scrollTop = 500 * 24; s.dispatchEvent(new Event('scroll')); setTimeout(() => { document.title = String(document.querySelectorAll('tbody tr:not(.log-spacer)').length); const p = document.createElement('div'); p.textContent = 'rendered rows: ' + document.title; p.className = 'log-status'; document.querySelector('.log-footer').append(p); }, 200);" },
  { file: 'compare-zh.png', bundle: 'diff', size: '1200,460', bg: '#1f1f1f', replies: [{ on: 'ready', send: [compare('zh-cn')] }], extra: true },
  { file: 'untracked.png', bundle: 'untracked', size: '660,520', bg: '#1f1f1f', replies: [{ on: 'ready', send: [untracked('en')] }], extra: true },
  { file: 'untracked-zh.png', bundle: 'untracked', size: '660,520', bg: '#1f1f1f', replies: [{ on: 'ready', send: [untracked('zh-cn')] }], extra: true }
];
// English twins of the Chinese shots: README.md shows `*-en.png`, README.zh-CN.md shows `*-zh.png`.
for (const s of shots.filter(s => s.file.endsWith('-zh.png'))) {
  const file = s.file.replace('-zh.png', '-en.png'); if (shots.some(x => x.file === file || x.file === s.file.replace('-zh.png', '.png'))) continue;
  const json = JSON.stringify(s.replies).replaceAll('"zh-cn"', '"en"').replaceAll('你的版本', 'Your version');
  shots.push({ ...s, file, lang: undefined, replies: JSON.parse(json) });
}
// Only the two scroll/drag checks stay out of docs/images (render them with --only).
for (const s of shots) s.extra = s.file === 'log-big.png' || s.file === 'log-drag.png';
// Render-only checks (not README images): `--only wrap-check.png` shows the compare window with a very long line, wrapped.
const longLine = '    private static final String HELP = "' + 'a very long message that does not fit in one half of the window '.repeat(4) + '";';
shots.push({ file: 'wrap-check.png', bundle: 'diff', size: '1000,360', bg: '#1f1f1f', extra: true, replies: [{ on: 'ready', send: [{ ...compare('en'), model: { ...compare('en').model, left: { ...compare('en').model.left, text: javaLeft.replace('public class PriceService {', 'public class PriceService {\n' + longLine) }, right: { ...compare('en').model.right, text: javaRight.replace('public class PriceService {', 'public class PriceService {\n' + longLine + 'x') } } }] }],
  after: "document.querySelector('button[title=\"Wrap long lines\"]').click();" });
const browser = findBrowser(), tmp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'bw-shots-'));
fs.mkdirSync(out, { recursive: true });
try {
  for (const s of shots.filter(s => only ? s.file === only : !s.extra)) {
    const html = path.join(tmp, s.file + '.html'); fs.writeFileSync(html, page(s.file, s.bundle, s.replies, s.bg, s.width, s.after, s.lang));
    const target = path.join(out, s.file);
    const r = spawnSync(browser, ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--disable-sync', '--disable-background-networking', '--force-device-scale-factor=1', `--user-data-dir=${path.join(tmp, 'profile')}`,
      `--window-size=${s.size}`, '--virtual-time-budget=2500', `--screenshot=${target}`, pathToFileURL(html).href], { encoding: 'utf8', timeout: 60000, windowsHide: true });
    if (r.error || !fs.existsSync(target)) throw Error(`Rendering ${s.file} failed: ${r.error?.message || r.stderr?.slice(-400)}`);
    console.log(`${s.file}: ${fs.statSync(target).size} bytes`);
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); }
