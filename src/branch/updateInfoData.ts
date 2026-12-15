/** Git reads for the Update Info window. No VS Code imports, so they run under plain Node tests. */
import { assertOid, type Repo } from '../git';
import type { InfoCommit, InfoFile } from './updateInfoProtocol';

/** One branch that an update moved, from → to. */
export interface UpdateRange { readonly repo: Repo; readonly branch: string; readonly from: string; readonly to: string }
export interface InfoFileSource extends InfoFile { readonly before?: string }
const LIMIT = 200;

/** The commits in from..to (newest first, at most 200), each with its changed files (merges: against the first parent). */
export async function readUpdateInfo(r: UpdateRange): Promise<{ commits: (InfoCommit & { files: InfoFileSource[] })[]; oids: string[]; more: boolean }> {
  assertOid(r.from); assertOid(r.to);
  const raw = await r.repo.run(['log', '--no-color', `--max-count=${LIMIT + 1}`, '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1e', `${r.from}..${r.to}`, '--'], { maxBytes: 4 << 20 });
  const rows = raw.split('\x1e').map(s => s.trim()).filter(Boolean).map(s => s.split('\x1f'));
  const more = rows.length > LIMIT, shown = rows.slice(0, LIMIT);
  const commits = await Promise.all(shown.map(async ([oid, short, author, date, subject]) => ({ short, author, date, subject: subject ?? '', files: await commitFiles(r.repo, assertOid(oid)) })));
  return { commits, oids: shown.map(([oid]) => oid), more };
}
/** Files changed by one commit (merges: against the first parent), renames with their old path. */
export async function commitFiles(repo: Repo, oid: string): Promise<InfoFileSource[]> {
  const tokens = (await repo.run(['show', '--format=', '--name-status', '-z', '-M', '--diff-merges=first-parent', oid, '--'], { maxBytes: 4 << 20 })).split('\0').filter(Boolean);
  const out: InfoFileSource[] = [];
  for (let i = 0; i < tokens.length && out.length < 2000; i++) {
    const status = tokens[i];
    if (/^[RC]/.test(status)) { out.push({ status: status[0], before: tokens[i + 1], path: tokens[i + 2] }); i += 2; }
    else { out.push({ status: status[0], path: tokens[i + 1] }); i += 1; }
  }
  return out;
}
