// Draw two "where is it" maps for the README: an IntelliJ IDEA window (schematic) and the same places in VS Code /
// Cursor / Kiro with JetChange. Matching numbers mark matching places. Uses the FICTIONAL screenshots in docs/images
// (run `npm run screenshots` first); no editor, repository or user data is involved.
// Usage: node scripts/layout-map.cjs [--browser <absolute chrome/edge path>]
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process'), { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..'), images = path.join(root, 'docs', 'images');
function findBrowser() {
  const i = process.argv.indexOf('--browser'); if (i > 0) return process.argv[i + 1];
  const candidates = process.platform === 'win32'
    ? [path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'), path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe')]
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = candidates.find(p => p && fs.existsSync(p)); if (!found) throw Error('No Chrome/Edge found; pass --browser <path>.'); return found;
}
const uri = (file, type = 'image/png') => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const icon = uri(path.join(root, 'media', 'branch.svg'), 'image/svg+xml');
const W = 1600, H = 980;
const css = `
* { box-sizing: border-box; } body { margin: 0; width: ${W}px; height: ${H}px; background: #181818; color: #cccccc; font: 13px 'Segoe UI', system-ui, sans-serif; overflow: hidden; position: relative; }
.mono { font-family: Consolas, 'Courier New', monospace; }
.box { position: absolute; border: 3px solid #ff3b30; border-radius: 6px; pointer-events: none; z-index: 5; }
.num { position: absolute; z-index: 6; width: 30px; height: 30px; border-radius: 50%; background: #ff3b30; color: #fff; font: bold 17px 'Segoe UI', sans-serif;
  display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 4px #0008; }
.abs { position: absolute; } .muted { color: #8b8b8b; } .ico { width: 22px; height: 22px; opacity: .85; }
.code div { height: 21px; white-space: pre; } .kw { color: #569cd6; } .ty { color: #4ec9b0; } .st { color: #ce9178; } .cm { color: #6a9955; }
.tab { display: inline-block; padding: 0 12px; line-height: 34px; color: #9d9d9d; font-size: 12px; letter-spacing: .3px; }
.tab.on { color: #e7e7e7; border-bottom: 1px solid #e7e7e7; }
.caption { position: absolute; right: 14px; bottom: 34px; z-index: 4; background: #000a; color: #ddd; padding: 3px 9px; border-radius: 4px; font-size: 12px; }`;
const marks = `<script>
for (const el of document.querySelectorAll('[data-mark]')) {
  const r = el.getBoundingClientRect(), p = 3, at = el.dataset.at || 'tl', W = innerWidth, H = innerHeight;
  const box = document.createElement('div'); box.className = 'box';
  Object.assign(box.style, { left: r.left - p + 'px', top: r.top - p + 'px', width: r.width + 2 * p + 'px', height: r.height + 2 * p + 'px' });
  let x = r.left - 16, y = r.top - 16;
  if (at === 'right') { x = r.right + 8; y = r.top + r.height / 2 - 15; } else if (at === 'left') { x = r.left - 42; y = r.top + r.height / 2 - 15; }
  else if (at === 'below') { x = r.left + r.width / 2 - 15; y = r.bottom + 8; } else if (at === 'inright') { x = r.right - 40; y = r.top + 8; } else if (at === 'above') { x = r.left + r.width / 2 - 15; y = r.top - 42; }
  const num = document.createElement('div'); num.className = 'num'; num.textContent = el.dataset.mark;
  Object.assign(num.style, { left: Math.max(2, Math.min(W - 32, x)) + 'px', top: Math.max(2, Math.min(H - 32, y)) + 'px' });
  document.body.append(box, num);
}
</script>`;
const code = [
  ['<span class="kw">package</span> com.example.shop.pricing;', ''],
  ['', ''],
  ['<span class="kw">import</span> java.math.BigDecimal;', ''],
  ['<span class="kw">import</span> java.util.List;', ''],
  ['', ''],
  ['<span class="cm">/** Applies percentage and fixed-amount coupons. */</span>', ''],
  ['<span class="kw">public class</span> <span class="ty">CouponCalculator</span> {', ''],
  ['    <span class="kw">private final</span> <span class="ty">List</span>&lt;<span class="ty">Coupon</span>&gt; coupons;', ''],
  ['', ''],
  ['    <span class="kw">public</span> <span class="ty">BigDecimal</span> apply(<span class="ty">BigDecimal</span> total) {', 'blame'],
  ['        <span class="ty">BigDecimal</span> result = total;', ''],
  ['        <span class="kw">for</span> (<span class="ty">Coupon</span> c : coupons) result = c.apply(result);', ''],
  ['        <span class="kw">return</span> result.max(<span class="ty">BigDecimal</span>.ZERO);', ''],
  ['    }', ''],
  ['}', '']
];
const editorLines = (blameText) => code.map(([t, b], i) => `<div><span class="muted" style="display:inline-block;width:34px;text-align:right;margin-right:18px">${i + 1}</span>${t}${b ? `<span data-mark="5" data-at="below" style="color:#7a7a7a;font-style:italic;margin-left:28px">${blameText}</span>` : ''}</div>`).join('');

// ---------- JetChange in VS Code / Cursor / Kiro ----------
function jetchange() {
  const commit = uri(path.join(images, 'commit-form.png')), log = uri(path.join(images, 'git-log.png'));
  const act = ['M3 3h7l2 3h9v15H3z', 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l6 6', 'M6 3v12M18 9v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9c0 4-6 3-12 6', 'M7 4l12 8-12 8z', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 13l4 4M13 17h7'];
  const svg = d => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="#8b8b8b" stroke-width="1.6"><path d="${d}"/></svg>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
  <div class="abs" style="left:0;top:0;width:${W}px;height:30px;background:#1f1f1f;border-bottom:1px solid #2b2b2b;display:flex;align-items:center;padding-left:14px;gap:18px;font-size:12px">
    <span>File</span><span>Edit</span><span>Selection</span><span>View</span><span>Go</span><span>Run</span><span>Terminal</span><span>Help</span>
    <span style="margin-left:420px" class="muted">CouponCalculator.java — acme-shop</span></div>
  <div class="abs" style="left:0;top:30px;width:48px;height:${H - 52}px;background:#181818;border-right:1px solid #2b2b2b;display:flex;flex-direction:column;align-items:center;gap:22px;padding-top:14px">
    ${act.map(svg).join('')}<img data-mark="1" data-at="right" class="ico" src="${icon}" style="opacity:1;filter:brightness(1.4)"></div>
  <div class="abs" style="left:48px;top:30px;width:420px;height:${H - 52}px;background:#181818;border-right:1px solid #2b2b2b">
    <div style="padding:0 16px;line-height:34px;font-size:11px;letter-spacing:.5px">JETCHANGE</div>
    <div style="padding:0 10px;line-height:22px;font-size:11px;font-weight:600">⌄ COMMIT</div>
    <div data-mark="2" data-at="right" style="height:560px;overflow:hidden;margin:0 4px"><img src="${commit}" style="display:block;margin-left:-4px;width:600px;height:640px;object-fit:none;object-position:0 -6px"></div>
    <div data-mark="3" data-at="right" style="margin:6px 4px 0"><div style="padding:0 10px;line-height:24px;font-size:11px;font-weight:600;border-top:1px solid #2b2b2b">› CHANGES BY REPOSITORY</div>
    <div style="padding:0 10px;line-height:24px;font-size:11px;font-weight:600;border-top:1px solid #2b2b2b">› SHELVES</div></div></div>
  <div class="abs" style="left:468px;top:30px;right:0;height:36px;background:#1f1f1f;border-bottom:1px solid #2b2b2b">
    <span class="tab on" style="line-height:35px;border-bottom:1px solid #0078d4;background:#181818;color:#fff">CouponCalculator.java</span>
    <span class="abs" style="right:14px;top:7px;display:flex;gap:14px;align-items:center"><span class="muted" style="font-size:16px">▷</span><img data-mark="4" data-at="below" class="ico" src="${icon}" style="width:20px;height:20px;opacity:1"><span class="muted" style="font-size:16px">◫</span><span class="muted">⋯</span></span></div>
  <div class="abs code mono" style="left:468px;top:74px;right:0;height:330px;padding:8px 0 0 10px;font-size:13px">${editorLines('Alice Chen, 2 days ago · feat(checkout): add coupon support')}</div>
  <div class="abs" style="left:468px;top:410px;right:0;height:${H - 432}px;border-top:1px solid #2b2b2b;background:#181818">
    <div style="height:34px;border-bottom:1px solid #2b2b2b"><span class="tab">PROBLEMS</span><span class="tab">OUTPUT</span><span class="tab">DEBUG CONSOLE</span><span class="tab">TERMINAL</span><span data-mark="6" data-at="right" class="tab on">JETCHANGE</span></div>
    <div data-mark="7" style="overflow:hidden;height:${H - 476}px;margin:4px"><img src="${log}" style="display:block;width:${W - 468}px;height:auto"></div></div>
  <div class="abs" style="left:0;bottom:0;width:${W}px;height:24px;background:#181818;border-top:1px solid #2b2b2b;display:flex;align-items:center;gap:16px;padding-left:12px;font-size:12px">
    <span class="muted">⊗ 0 ⚠ 0</span><span data-mark="8" data-at="above">⑂ Git</span><span data-mark="9" data-at="above">⑂ feature/coupons ↑1 ↓0 · acme-shop</span><span class="muted" style="margin-left:auto;margin-right:14px">Ln 10, Col 12 &nbsp; UTF-8 &nbsp; LF &nbsp; Java</span></div>
  ${marks}
  <div class="caption">JetChange · VS Code / Cursor / Kiro · fictional demo project</div>
  </body></html>`;
}

// ---------- IntelliJ IDEA (schematic) ----------
function idea() {
  const row = (t, extra = '') => `<div style="line-height:22px;padding-left:10px;white-space:nowrap;${extra}">${t}</div>`;
  const logRows = [['Merge branch \'feature/coupons\' into \'main\'', 'Alice Chen', '#3794ff'], ['fix(cart): keep quantity when the currency changes', 'Bob Li', '#3794ff'], ['feat(checkout): add coupon support', 'Alice Chen', '#d18616'],
    ['docs: describe the release process', 'Carol Wang', '#3794ff'], ['refactor(api): extract the HTTP client', 'Bob Li', '#3794ff'], ['Merge branch \'feature/search\' into \'main\'', 'Alice Chen', '#3794ff'], ['chore(deps): bump vite from 5.1 to 5.2', 'Dependabot', '#3794ff'], ['feat(search): fuzzy product search', 'Carol Wang', '#89d185']];
  const strip = (items) => items.map(([t, on]) => `<div style="width:34px;height:34px;border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:12px;${on ? 'background:#3b4a7a;color:#fff' : 'color:#8b8b8b'}">${t}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css} body { background: #1e1f22; } .pane { background: #2b2d30; }</style></head><body>
  <div class="abs" style="left:0;top:0;width:${W}px;height:40px;background:#2b2d30;border-bottom:1px solid #1e1f22;display:flex;align-items:center;gap:14px;padding-left:12px">
    <span style="font-size:16px">☰</span><span style="background:#3d6ec9;color:#fff;border-radius:4px;padding:1px 6px;font-weight:600">AS</span><span>acme-shop ⌄</span>
    <span data-mark="9" data-at="right" style="margin-left:6px;padding:0 4px">⑂ feature/coupons ⌄</span>
    <span class="muted" style="margin-left:70px;font-size:12px">File &nbsp; Edit &nbsp; View &nbsp; Navigate &nbsp; Code &nbsp; Refactor &nbsp; Build &nbsp; Run &nbsp; Tools &nbsp; <b data-mark="4" data-at="below" style="color:#ddd;padding:0 3px">Git</b> &nbsp; Window &nbsp; Help</span>
    <span class="muted" style="margin-left:auto;margin-right:16px">▷ &nbsp; ⚙</span></div>
  <div class="abs" style="left:0;top:40px;width:44px;height:${H - 64}px;background:#2b2d30;border-right:1px solid #1e1f22;display:flex;flex-direction:column;align-items:center;gap:10px;padding-top:10px">
    ${strip([['▤', 0], ['✓', 1], ['⑂', 0], ['⋯', 0]]).replace('background:#3b4a7a', 'background:#3b4a7a" data-mark="1" data-at="right')}</div>
  <div class="abs pane" style="left:44px;top:40px;width:424px;height:${H - 64}px;border-right:1px solid #1e1f22">
    <div style="line-height:34px;padding-left:12px;font-weight:600">Commit &nbsp;<span data-mark="3" data-at="right" class="muted" style="font-weight:400;padding:0 4px">Shelf</span></div><div data-mark="2" data-at="inright" style="position:absolute;left:4px;right:4px;top:38px;bottom:4px">
    <div style="line-height:26px;padding-left:12px" class="muted">↻ &nbsp; ⇄ &nbsp; ⊕ &nbsp; ⊖ &nbsp; ⌄</div>
    ${row('▾ ☑ <b>Changes</b> <span class="muted">6 files</span>')}${row('&nbsp;&nbsp;&nbsp;&nbsp;☑ <span style="color:#89d185">coupon.ts</span> <span class="muted">src/checkout</span>')}
    ${row('&nbsp;&nbsp;&nbsp;&nbsp;☑ <span style="color:#6897bb">cart.ts</span> <span class="muted">src/checkout</span>')}${row('&nbsp;&nbsp;&nbsp;&nbsp;☑ <span style="color:#6897bb">client.ts</span> <span class="muted">src/api</span>')}
    ${row('&nbsp;&nbsp;&nbsp;&nbsp;☐ <span class="muted" style="text-decoration:line-through">promo.ts</span> <span class="muted">src/legacy</span>')}${row('▸ ☐ <b>Unversioned Files</b> <span class="muted">2 files</span>', 'color:#d0705f')}
    <div style="position:absolute;left:0;right:0;top:430px;border-top:1px solid #1e1f22;padding:8px 12px">
      <div class="muted" style="line-height:26px">☐ Amend &nbsp;&nbsp; ⏱ &nbsp; ⚙</div>
      <div style="height:220px;background:#1e1f22;border-radius:4px;padding:8px" class="mono">feat(checkout): add coupon support<br><br>Apply percentage and fixed-amount coupons<br>at checkout.</div>
      <div style="margin-top:10px;display:flex;gap:8px"><span style="background:#3574f0;color:#fff;padding:4px 14px;border-radius:4px">Commit</span><span style="border:1px solid #555;padding:3px 12px;border-radius:4px">Commit and Push…</span></div></div></div></div>
  <div class="abs" style="left:468px;top:40px;right:0;height:34px;background:#2b2d30;border-bottom:1px solid #1e1f22"><span class="tab on" style="color:#fff;border-bottom:2px solid #3574f0">CouponCalculator.java</span></div>
  <div class="abs code mono" style="left:468px;top:82px;right:0;height:320px;padding:8px 0 0 10px;font-size:13px">${editorLines('Alice Chen, 2 days ago · feat(checkout): add coupon support')}</div>
  <div class="abs pane" style="left:468px;top:410px;right:0;height:${H - 434}px;border-top:1px solid #1e1f22">
    <div style="height:34px;border-bottom:1px solid #1e1f22"><span data-mark="6" data-at="right" style="display:inline-block"><span class="tab on" style="color:#fff">Git</span><span class="tab" style="color:#fff;border-bottom:2px solid #3574f0">Log</span></span><span class="tab">Console</span></div>
    <div data-mark="7" style="display:flex;height:${H - 478}px;margin:4px">
      <div style="width:200px;border-right:1px solid #1e1f22;padding-top:8px">${row('HEAD (Current Branch)')}${row('▾ Local')}${row('&nbsp;&nbsp;&nbsp;feature/coupons')}${row('&nbsp;&nbsp;&nbsp;main')}${row('▸ Remote')}</div>
      <div style="flex:1;padding-top:8px"><div class="muted" style="padding:0 10px 6px;font-size:12px">⌕ Text or hash &nbsp;&nbsp; Branch ⌄ &nbsp; User ⌄ &nbsp; Date ⌄ &nbsp; Paths ⌄</div>
        ${logRows.map(([s, a, c], i) => `<div style="display:flex;line-height:24px;padding:0 10px;${i === 0 ? 'background:#2e436e' : ''}"><span style="color:${c};width:22px">●</span><span style="flex:1">${s}</span><span class="muted" style="width:120px">${a}</span></div>`).join('')}</div>
      <div style="width:330px;border-left:1px solid #1e1f22;padding-top:8px">${row('<b>Changed files</b>')}${row('▾ pricing-service')}${row('&nbsp;&nbsp;&nbsp;<span style="color:#89d185">CouponCalculator.java</span>')}${row('▾ src/checkout')}${row('&nbsp;&nbsp;&nbsp;<span style="color:#6897bb">cart.ts</span>')}</div></div></div>
  <div class="abs" style="left:0;bottom:0;width:${W}px;height:24px;background:#2b2d30;border-top:1px solid #1e1f22;display:flex;align-items:center;padding-left:10px;font-size:12px">
    <span class="muted">acme-shop › src › CouponCalculator.java</span><span class="muted" style="margin-left:auto;margin-right:10px">10:12 &nbsp; LF &nbsp; UTF-8 &nbsp; 4 spaces</span><span data-mark="9" data-at="left" style="margin-right:14px;padding:0 4px">⑂ feature/coupons</span></div>
  ${marks}
  <div class="caption">IntelliJ IDEA (new UI) · schematic · fictional demo project</div>
  </body></html>`;
}

// Headless Chrome's page is smaller than --window-size (here 22 × 98 px less), so render a larger window and crop the
// PNG to the page with Node's zlib (8-bit RGB/RGBA, not interlaced, as Chrome writes it).
function cropPng(file, w, h) {
  const buf = fs.readFileSync(file), zlib = require('node:zlib');
  let pos = 8, width = 0, height = 0, type = 0; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), kind = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9]; if (data[8] !== 8 || data[12] !== 0) throw Error('Unsupported PNG'); }
    if (kind === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0; if (!bpp) throw Error('Unsupported PNG color type ' + type);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * bpp, rows = [];
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      line[i] = (line[i] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)) & 255;
    }
    rows.push(line); prev = line;
  }
  const out = Buffer.concat(rows.slice(0, h).map(r => Buffer.concat([Buffer.from([0]), r.subarray(0, w * bpp)])));
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (kind, data) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(kind, 4, 'ascii'); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0); return Buffer.concat([head, data, tail]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = type;
  fs.writeFileSync(file, Buffer.concat([buf.subarray(0, 8), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}
const browser = findBrowser(), tmp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'jc-map-'));
try {
  for (const [file, html] of [['where-jetchange.png', jetchange()], ['where-idea.png', idea()]]) {
    const page = path.join(tmp, file + '.html'), target = path.join(images, file); fs.writeFileSync(page, html);
    const r = spawnSync(browser, ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
      '--disable-background-networking', '--force-device-scale-factor=1', `--user-data-dir=${path.join(tmp, 'profile')}`, `--window-size=${W + 200},${H + 200}`, '--virtual-time-budget=1500',
      `--screenshot=${target}`, pathToFileURL(page).href], { encoding: 'utf8', timeout: 60000, windowsHide: true });
    if (r.error || !fs.existsSync(target)) throw Error(`Rendering ${file} failed: ${r.error?.message || r.stderr?.slice(-400)}`);
    cropPng(target, W, H);
    console.log(`${file}: ${fs.statSync(target).size} bytes`);
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); }
