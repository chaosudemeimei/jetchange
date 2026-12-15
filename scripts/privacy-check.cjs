// Fail when a tracked (or new, not ignored) text file contains credentials or personal data.
// Generic rules live here. Names that must never appear (your company, colleagues, private projects) go in the
// git-ignored file `.privacy-denylist` (one regular expression per line, `#` comments), so the list itself is
// never published. `--history` also scans every commit that is not on a remote yet (run before pushing).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 1 << 28 }).toString('utf8');
const rules = [
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['OpenAI-style key', /\bsk-[A-Za-z0-9_-]{32,}/],
  ['Private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Real user path', /\b[A-Za-z]:\\{1,2}Users\\{1,2}(?!me\b|<|\$|%|\{)[A-Za-z0-9._-]+|\/(?:Users|home)\/(?!me\b|runner\b|user\b|<|\$)[a-z0-9._-]{2,}\//],
  ['Email outside example domains', /\b[A-Za-z0-9._%+-]+@(?!(?:[a-z0-9-]+\.)*example\.(?:com|org|net|test|invalid)\b|users\.noreply\.github\.com\b)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+\b/]
];
const local = path.join(root, '.privacy-denylist');
if (fs.existsSync(local)) for (const line of fs.readFileSync(local, 'utf8').split(/\r?\n/)) {
  const p = line.trim(); if (p && !p.startsWith('#')) rules.push(['Private name (.privacy-denylist)', new RegExp(p, 'i')]);
}
// Files that legitimately hold patterns: this checker, and the redaction code and its test.
const skip = new Set(['scripts/privacy-check.cjs', 'package-lock.json']);
const allowLine = /const redact|secret-detector:ignore|privacy:ignore/;
const binary = /\.(png|jpe?g|gif|ico|vsix|zip|gz|woff2?)$/i;
function scan(name, text, where) {
  const found = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (allowLine.test(line)) return;
    for (const [label, re] of rules) if (re.test(line)) found.push(`${where}${name}:${i + 1}: ${label}: ${line.trim().slice(0, 160)}`);
  });
  return found;
}
const problems = [];
const files = git('ls-files', '--cached', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean);
for (const f of files) {
  if (skip.has(f) || binary.test(f) || !fs.existsSync(path.join(root, f))) continue;
  problems.push(...scan(f, fs.readFileSync(path.join(root, f), 'utf8'), ''));
}
const all = process.argv.includes('--all-history');
if (all || process.argv.includes('--history')) {
  // Commits on no remote branch yet: what the next push would publish, including old versions of files.
  // Branches and tags only: the stash and the reflog are never pushed.
  const revs = git('rev-list', '--branches', '--tags', ...(all ? [] : ['--not', '--remotes'])).trim().split('\n').filter(Boolean), seen = new Set();
  for (const r of revs) {
    const who = git('log', '-1', '--format=%an <%ae>%n%cn <%ce>%n%B', r);
    problems.push(...scan(`commit ${r.slice(0, 8)} (author/message)`, who, ''));
    for (const entry of git('ls-tree', '-r', '-z', r).split('\0').filter(Boolean)) {
      const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(entry);
      if (!m || seen.has(m[1]) || skip.has(m[2]) || binary.test(m[2])) continue;
      seen.add(m[1]); problems.push(...scan(m[2], git('cat-file', 'blob', m[1]), `${r.slice(0, 8)}:`));
    }
  }
}
if (problems.length) {
  console.error(`Privacy check failed (${problems.length}):\n${[...new Set(problems)].slice(0, 200).join('\n')}`);
  process.exit(1);
}
console.log(`Privacy check passed: ${files.length} files${all ? ' and the whole history' : process.argv.includes('--history') ? ' and unpushed history' : ''}${fs.existsSync(local) ? ', with the local denylist' : ' (no .privacy-denylist: generic rules only)'}.`);
