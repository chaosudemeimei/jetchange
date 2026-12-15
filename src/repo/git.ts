/** Tags, remotes, patches and worktrees (IDEA: Git → New Tag, Manage Remotes, Create / Apply Patch, Worktrees). No VS Code imports. */
import { assertOid, type Repo } from '../git';

const REMOTE = /^[\p{L}\p{N}_][\p{L}\p{N}._-]*$/u;
const option = (v: string) => !v || v.startsWith('-') || /[\0\r\n]/.test(v);
async function refName(repo: Repo, kind: 'tags' | 'heads', name: string): Promise<string> {
  const n = name.trim();
  if (option(n) || (await repo.result(['check-ref-format', `refs/${kind}/${n}`], { accept: [1] })).code) throw new Error(`Enter a valid ${kind === 'tags' ? 'tag' : 'branch'} name.`);
  return n;
}
function remoteName(name: string): string { const n = name.trim(); if (!REMOTE.test(n)) throw new Error('Enter a remote name made of letters, digits, ".", "_" or "-".'); return n; }
function remoteUrl(url: string): string { const u = url.trim(); if (option(u)) throw new Error('Enter a remote URL or path.'); return u; }
/** Never show credentials that are part of a URL. */
export const redactUrl = (url: string) => url.replace(/(\w+:\/\/)[^@/\s]+@/, '$1***@');

// ---- tags ----
export interface Tag { readonly name: string; readonly oid: string; readonly annotated: boolean; readonly subject: string }
export async function tags(repo: Repo): Promise<Tag[]> {
  const raw = await repo.run(['for-each-ref', '--sort=-creatordate', '--format=%(refname:strip=2)%00%(objecttype)%00%(*objectname)%(objectname)%00%(contents:subject)', 'refs/tags/'], { maxBytes: 4 << 20 });
  return raw.split('\n').filter(Boolean).map(l => { const [name, type, oids, subject] = l.split('\0'); return { name, annotated: type === 'tag', oid: oids.slice(0, 40), subject: subject ?? '' }; });
}
/** An annotated tag when a message is given, otherwise a lightweight one, at `at` (a commit ID). */
export async function createTag(repo: Repo, name: string, at: string, message: string): Promise<string> {
  const n = await refName(repo, 'tags', name); assertOid(at);
  if ((await repo.result(['rev-parse', '--verify', '--quiet', `refs/tags/${n}`], { accept: [1] })).code === 0) throw new Error(`Tag ${n} already exists.`);
  await repo.run(['tag', ...(message.trim() ? ['-a', '-m', message.trim()] : []), '--', n, at]);
  return n;
}
export async function deleteTag(repo: Repo, name: string): Promise<void> { await repo.run(['tag', '-d', '--', await refName(repo, 'tags', name)]); }
export async function pushTag(repo: Repo, remote: string, name: string, del = false): Promise<void> {
  const r = remoteName(remote), n = await refName(repo, 'tags', name);
  await repo.run(['push', '--porcelain', '--no-progress', '--', r, del ? `:refs/tags/${n}` : `refs/tags/${n}:refs/tags/${n}`], { timeoutMs: 180000 });
}

// ---- remotes ----
export async function remotes(repo: Repo): Promise<{ name: string; url: string }[]> {
  const names = (await repo.run(['remote'])).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  return Promise.all(names.map(async name => ({ name, url: redactUrl((await repo.run(['remote', 'get-url', '--', name]).catch(() => '')).trim()) })));
}
export async function addRemote(repo: Repo, name: string, url: string): Promise<void> { await repo.run(['remote', 'add', '--', remoteName(name), remoteUrl(url)]); }
export async function renameRemote(repo: Repo, from: string, to: string): Promise<void> { await repo.run(['remote', 'rename', '--', remoteName(from), remoteName(to)]); }
export async function removeRemote(repo: Repo, name: string): Promise<void> { await repo.run(['remote', 'remove', '--', remoteName(name)]); }
export async function setRemoteUrl(repo: Repo, name: string, url: string): Promise<void> { await repo.run(['remote', 'set-url', '--', remoteName(name), remoteUrl(url)]); }

// ---- patches ----
/** Local changes (tracked files, against HEAD) as a patch; `files` limits it to those paths. */
export async function localPatch(repo: Repo, files: readonly string[] = []): Promise<string> {
  return repo.run(['diff', '--no-color', '--no-ext-diff', '--binary', 'HEAD', '--', ...files], { maxBytes: 64 << 20 });
}
/** One commit as a mail-style patch (git format-patch), with author and message. */
export async function commitPatch(repo: Repo, oid: string): Promise<string> {
  return repo.run(['format-patch', '-1', '--stdout', '--no-color', '--binary', assertOid(oid)], { maxBytes: 64 << 20 });
}
/** Apply a patch to the working tree; a mail-style patch with --3way fallback. Checks first, so a failed check changes nothing. */
export async function applyPatch(repo: Repo, patch: string): Promise<void> {
  const input = Buffer.from(patch, 'utf8');
  const check = await repo.result(['apply', '--check', '--whitespace=nowarn', '-'], { input, accept: [1] });
  if (check.code) {
    const three = await repo.result(['apply', '--3way', '--whitespace=nowarn', '-'], { input, accept: [1] });
    if (three.code) throw new Error(`The patch does not apply: ${three.stderr.trim().split('\n')[0] ?? ''}. Nothing was changed.`);
    return;
  }
  await repo.run(['apply', '--whitespace=nowarn', '-'], { input });
}

// ---- worktrees ----
/** git worktree add: a new branch at HEAD or at `start` (`newBranch`), or an existing branch. */
export async function addWorktree(repo: Repo, dir: string, branch: string, newBranch: boolean, start?: string): Promise<void> {
  if (option(dir)) throw new Error('Choose a folder for the worktree.');
  const b = await refName(repo, 'heads', branch);
  if (start !== undefined && !/^[0-9a-f]{40,64}$/.test(start)) throw new Error('Expected a full commit or object ID.');
  await repo.run(['worktree', 'add', ...(newBranch ? ['-b', b, '--', dir, ...(start ? [start] : [])] : ['--', dir, b])]);
}
export async function removeWorktree(repo: Repo, dir: string, force: boolean): Promise<void> {
  if (option(dir)) throw new Error('Unexpected worktree path.');
  await repo.run(['worktree', 'remove', ...(force ? ['--force'] : []), '--', dir]);
}

// ---- reflog: find lost commits (after a reset, rebase, amend or deleted branch) ----
export interface ReflogEntry {
  readonly oid: string; readonly index: number;
  /** Git's description of the move, e.g. "reset: moving to HEAD~2", "rebase (finish): …", "commit (amend): …". */
  readonly action: string; readonly time: number; readonly subject: string; readonly author: string;
  /** No branch, tag or remote branch contains this commit any more: only the reflog still knows it. */
  readonly lost: boolean;
}
/** Where HEAD has been, newest first (up to `limit` moves), with the commits no ref contains marked as lost. */
export async function readReflog(repo: Repo, limit = 300): Promise<ReflogEntry[]> {
  const r = await repo.result(['reflog', 'show', '--no-abbrev', '--date=unix', `--max-count=${limit}`, '--format=%H%x00%gd%x00%gs%x00%s%x00%an%x1e', 'HEAD', '--'], { accept: [128], maxBytes: 8 << 20 });
  if (r.code !== 0) return []; // no commits yet, or no reflog (core.logAllRefUpdates=false)
  const rows = r.stdout.toString('utf8').split('\x1e').map(s => s.replace(/^\n/, '')).filter(Boolean).map(s => s.split('\0'));
  const parsed = rows.filter(f => f.length === 5 && /^[0-9a-f]{40,64}$/.test(f[0])).map((f, index) => ({
    oid: f[0], index, action: f[2].slice(0, 500), time: Number(/@\{(\d+)\}$/.exec(f[1])?.[1] ?? 0) * 1000, subject: f[3].slice(0, 500), author: f[4].slice(0, 200) }));
  const unique = [...new Set(parsed.map(p => p.oid))];
  // Commits garbage-collected since cannot be restored; leave them out. Then: which ones does no ref contain?
  const kinds = unique.length ? (await repo.run(['cat-file', '--batch-check=%(objectname) %(objecttype)'], { input: unique.join('\n') + '\n', maxBytes: 1 << 20 })).split('\n') : [];
  const present = new Set(kinds.map(l => l.split(' ')).filter(([, type]) => type === 'commit').map(([oid]) => oid));
  const alive = unique.filter(o => present.has(o));
  const unreachable = alive.length ? new Set((await repo.run(['rev-list', '--stdin', '--not', '--branches', '--tags', '--remotes'], { input: alive.join('\n') + '\n', maxBytes: 16 << 20, timeoutMs: 60000 })).split('\n').filter(Boolean)) : new Set<string>();
  return parsed.filter(p => present.has(p.oid)).map(p => ({ ...p, lost: unreachable.has(p.oid) }));
}
/** Restore a lost commit as a new branch (nothing else changes: no checkout, no reset). */
export async function branchAt(repo: Repo, name: string, oid: string): Promise<string> {
  if (!/^[0-9a-f]{40,64}$/.test(oid)) throw new Error('Expected a full commit or object ID.');
  const b = await refName(repo, 'heads', name);
  await repo.run(['branch', '--no-track', b, oid]); return b;
}
/** Move the current branch (or a detached HEAD) to `oid`, keeping local changes; Git refuses if they would be lost. */
export async function resetKeep(repo: Repo, oid: string): Promise<void> {
  if (!/^[0-9a-f]{40,64}$/.test(oid)) throw new Error('Expected a full commit or object ID.');
  await repo.run(['reset', '--keep', oid]);
}
