/**
 * IDEA's "Before Commit" checks on the lines a commit adds: leftover conflict markers, debug output and TODO/FIXME.
 * No VS Code imports: runs in plain tests. Only added lines count (code that was already there is not reported).
 */
import { isUtf8 } from 'node:buffer';
import { lstat, readFile } from 'node:fs/promises';
import type { Repo } from '../git';
import type { Change } from './repository';

export type FindingKind = 'conflict' | 'debug' | 'todo';
export interface Finding { readonly file: string; readonly line: number; readonly kind: FindingKind; readonly text: string }
const rules: [FindingKind, RegExp][] = [
  ['conflict', /^(<{7}|>{7})( |$)|^={7}$/],
  ['debug', /\bconsole\.(log|debug|trace)\s*\(|\bSystem\.(out|err)\.print(ln|f)?\s*\(|\.printStackTrace\s*\(\s*\)|^\s*debugger\s*;?\s*$|\bvar_dump\s*\(|\bfmt\.Print(ln|f)?\s*\(/],
  ['todo', /\b(TODO|FIXME|XXX)\b/]
];
const LIMIT = 200, FILE_LIMIT = 1 << 20;
function check(file: string, line: number, text: string, out: Finding[]) {
  for (const [kind, re] of rules) if (re.test(text)) { out.push({ file, line, kind, text: text.trim().slice(0, 160) }); return; }
}
/** Added lines of a unified diff with zero context (git diff -U0), with their line numbers in the new file. */
export function addedLines(diff: string): { file: string; line: number; text: string }[] {
  const out: { file: string; line: number; text: string }[] = [];
  let file = '', at = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) { file = raw === '+++ /dev/null' ? '' : raw.slice(4).replace(/^b\//, ''); continue; }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) { at = Number(hunk[1]); continue; }
    if (!file || !at) continue;
    if (raw.startsWith('+')) { out.push({ file, line: at, text: raw.slice(1).replace(/\r$/, '') }); at++; }
    else if (raw.startsWith(' ')) at++;
  }
  return out;
}
/** Findings in the lines these rows would add (tracked: working file vs HEAD; untracked: the whole file). */
export async function scanChanges(repo: Repo, rows: readonly Change[]): Promise<Finding[]> {
  const found: Finding[] = [];
  const tracked = rows.filter(r => r.xy !== '??' && r.xy[1] !== 'D' && r.xy[0] !== 'D').map(r => r.path);
  const untracked = rows.filter(r => r.xy === '??' && !r.path.endsWith('/')).map(r => r.path);
  if (tracked.length) {
    const head = (await repo.result(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { accept: [1] })).code === 0;
    if (head) {
      const diff = await repo.run(['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '-U0', 'HEAD', '--', ...tracked], { maxBytes: 16 << 20, timeoutMs: 30000 });
      for (const a of addedLines(diff)) { check(a.file, a.line, a.text, found); if (found.length >= LIMIT) return found; }
    } else untracked.push(...tracked); // no commit yet: every line is new
  }
  for (const file of untracked) {
    const full = repo.workPath(file), s = await lstat(full).catch(() => undefined);
    if (!s?.isFile() || s.size > FILE_LIMIT) continue;
    const bytes = await readFile(full).catch(() => undefined);
    if (!bytes || bytes.includes(0) || !isUtf8(bytes)) continue;
    bytes.toString('utf8').split('\n').forEach((text, i) => { if (found.length < LIMIT) check(file, i + 1, text.replace(/\r$/, ''), found); });
  }
  return found;
}
