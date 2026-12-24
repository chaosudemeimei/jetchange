// Draw docs/images/social-preview.png (1280 x 640): the card GitHub, chat apps and forums show when the repository link is shared.
// Upload it once under the repository's Settings -> Social preview (GitHub has no API for that).
// Uses the fictional screenshots in docs/images (run `npm run screenshots` first). Usage: node scripts/social-preview.cjs [--browser <path>]
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process'), { pathToFileURL } = require('node:url');
const { cropPng } = require('./png-crop.cjs');
const root = path.resolve(__dirname, '..'), images = path.join(root, 'docs', 'images');
function findBrowser() {
  const i = process.argv.indexOf('--browser'); if (i > 0) return process.argv[i + 1];
  const candidates = process.platform === 'win32'
    ? [path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'), path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe')]
    : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = candidates.find(p => p && fs.existsSync(p)); if (!found) throw Error('No Chrome/Edge found; pass --browser <path>.'); return found;
}
const uri = file => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
const W = 1280, H = 640;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; } body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; position: relative; color: #fff;
  background: radial-gradient(900px 600px at 0% 0%, #5b3fd0 0%, #3b2a8f 45%, #1d1650 100%); font-family: 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif; }
.glow { position: absolute; right: -180px; bottom: -220px; width: 760px; height: 760px; border-radius: 50%; background: radial-gradient(circle, #e8590c88 0%, #e8590c00 70%); }
.brand { position: absolute; left: 72px; top: 64px; display: flex; align-items: center; gap: 22px; }
.brand img { width: 96px; height: 96px; border-radius: 22px; box-shadow: 0 8px 28px #0006; }
.brand h1 { margin: 0; font-size: 76px; letter-spacing: -1px; font-weight: 700; }
.tag { position: absolute; left: 72px; top: 200px; width: 560px; font-size: 38px; line-height: 1.25; font-weight: 600; }
.tag span { color: #ffd43b; }
.list { position: absolute; left: 72px; top: 376px; width: 560px; font-size: 24px; line-height: 1.55; color: #e9e6ff; }
.list b { color: #fff; }
.chips { position: absolute; left: 72px; bottom: 56px; display: flex; gap: 12px; }
.chips i { font-style: normal; font-size: 22px; padding: 6px 16px; border-radius: 999px; background: #ffffff22; border: 1px solid #ffffff44; }
.shot { position: absolute; border-radius: 12px; box-shadow: 0 18px 50px #000a; border: 1px solid #ffffff33; background: #181818; }
.s1 { left: 690px; top: 70px; width: 520px; height: 300px; object-fit: cover; object-position: 0 0; }
.s2 { left: 760px; top: 330px; width: 460px; height: 250px; object-fit: cover; object-position: 0 0; }
</style></head><body>
<div class="glow"></div>
<div class="brand"><img src="${uri(path.join(root, 'media', 'icon.png'))}"><h1>JetChange</h1></div>
<div class="tag">IntelliJ IDEA's Git, <span>inside VS Code, Cursor and Kiro</span></div>
<div class="list">Commit without staging · Changelists &amp; Shelf<br>Git Log graph · Update Project · 3-pane merge<br><b>IDEA shortcuts</b>: Ctrl+K · Ctrl+Shift+K · Ctrl+T · Alt+9</div>
<div class="chips"><i>Open VSX</i><i>VS Code Marketplace</i><i>Apache-2.0</i></div>
<img class="shot s1" src="${uri(path.join(images, 'git-log.png'))}"><img class="shot s2" src="${uri(path.join(images, 'merge.png'))}">
</body></html>`;
const browser = findBrowser(), tmp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'jc-social-'));
try {
  const page = path.join(tmp, 'card.html'), target = path.join(images, 'social-preview.png'); fs.writeFileSync(page, html);
  const r = spawnSync(browser, ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking',
    '--force-device-scale-factor=1', `--user-data-dir=${path.join(tmp, 'profile')}`, `--window-size=${W + 200},${H + 200}`, '--virtual-time-budget=1500', `--screenshot=${target}`, pathToFileURL(page).href], { encoding: 'utf8', timeout: 60000, windowsHide: true });
  if (r.error || !fs.existsSync(target)) throw Error(`Rendering failed: ${r.error?.message || r.stderr?.slice(-400)}`);
  cropPng(target, W, H); console.log(`social-preview.png: ${fs.statSync(target).size} bytes`);
} finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); }
