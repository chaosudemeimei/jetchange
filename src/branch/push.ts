/** IntelliJ IDEA's Push dialog, Git side. No VS Code imports, so it runs under plain Node tests. */
import { assertOid, type Repo } from '../git';
import type { Branches } from './refs';
import { upstream } from './upstream';
import { commitFiles, type InfoFileSource } from './updateInfoData';

export interface PushCommit { readonly oid: string; readonly short: string; readonly subject: string; readonly author: string; readonly date: string; readonly files: readonly InfoFileSource[] }
export interface PushPlan {
  readonly repo: Repo;
  /** Local branch (refs/heads/…) and its tip. */
  readonly local: string; readonly head: string;
  readonly remote: string; readonly remotes: readonly string[];
  /** Destination branch on the remote, refs/heads/…; `exists` = the server has it, at `remoteTip`. */
  readonly target: string; readonly exists: boolean; readonly remoteTip?: string;
  /** The local branch already tracks exactly this destination. */
  readonly tracked: boolean;
  readonly commits: readonly PushCommit[]; readonly more: boolean;
  /** Commits on the remote branch that are not in the local branch (a normal push would be rejected). */
  readonly behind: number;
  /** The remote tip is not known locally: fetch first (or force-push without seeing what is overwritten). */
  readonly unknownTip: boolean;
}
export type PushTags = 'none' | 'follow' | 'all';
export interface PushOptions { readonly force: boolean; readonly tags: PushTags; readonly setUpstream: boolean }
const LIMIT = 200;
const REMOTE = /^[\p{L}\p{N}_][\p{L}\p{N}._-]*$/u;

async function remotes(repo: Repo): Promise<string[]> {
  return (await repo.run(['remote'])).split(/\r?\n/).map(s => s.trim()).filter(r => REMOTE.test(r));
}
/**
 * The destination's tip as of the last fetch (refs/remotes/<remote>/<branch>), like IDEA's Push dialog: no network,
 * so the dialog opens at once. The push itself is still checked by the server (a non-fast-forward is rejected),
 * and Force Push leases against exactly this tip, so commits fetched by nobody are never overwritten silently.
 */
async function trackingTip(repo: Repo, remote: string, target: string): Promise<string | undefined> {
  const ref = `refs/remotes/${remote}/${target.slice('refs/heads/'.length)}`;
  const r = await repo.result(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { accept: [1, 128] });
  const oid = r.code === 0 ? r.stdout.toString('utf8').trim() : '';
  return oid ? assertOid(oid) : undefined;
}
const count = async (repo: Repo, range: string) => Number((await repo.run(['rev-list', '--count', range, '--'])).trim());

/** What Push would send from the current branch: destination, outgoing commits with files, and whether it is a fast-forward. */
export async function planPush(s: Branches, choice: { remote?: string; name?: string } = {}): Promise<PushPlan> {
  if (s.operation) throw new Error(`Finish the ${s.operation} before pushing.`);
  if (!s.head || !s.branch.startsWith('refs/heads/')) throw new Error('Check out a local branch with a commit to push.');
  const repo = s.repo, branchName = s.branch.slice('refs/heads/'.length);
  const all = await remotes(repo);
  if (!all.length) throw new Error('This repository has no remote to push to. Add one with Git (git remote add origin <url>).');
  const own = s.refs.find(b => b.ref === s.branch)?.upstream;
  const remote = choice.remote ?? (own && own.remote !== '.' ? own.remote : all.includes('origin') ? 'origin' : all[0]);
  const target = choice.name !== undefined ? `refs/heads/${choice.name}` : own && own.remote === remote ? own.source : `refs/heads/${branchName}`;
  if (!all.includes(remote)) throw new Error('Choose one of the configured remotes.');
  const tracked = !!own && own.remote === remote && own.source === target;
  // Independent local reads run together: name check, the strict upstream checks, and the last-fetched tip.
  const [format, , remoteTip] = await Promise.all([
    repo.result(['check-ref-format', target], { accept: [1] }),
    tracked ? upstream(s, 'push') : undefined, // the same strict destination checks as the single-branch push
    trackingTip(repo, remote, target)]);
  if (format.code) throw new Error('Enter a valid remote branch name.');
  const exists = !!remoteTip, unknownTip = false;
  const base = remoteTip ? [`^${remoteTip}`] : ['--not', `--remotes=${remote}`];
  const raw = await repo.run(['log', '--no-color', `--max-count=${LIMIT + 1}`, '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1e', s.head, ...base, '--'], { maxBytes: 4 << 20 });
  const rows = raw.split('\x1e').map(x => x.trim()).filter(Boolean).map(x => x.split('\x1f'));
  const [commits, behind] = await Promise.all([
    Promise.all(rows.slice(0, LIMIT).map(async ([oid, short, author, date, subject]) => ({ oid: assertOid(oid), short, author, date, subject: subject ?? '', files: await commitFiles(repo, assertOid(oid)) }))),
    remoteTip ? count(repo, `${s.head}..${remoteTip}`) : Promise.resolve(0)]);
  return { repo, local: s.branch, head: s.head, remote, remotes: all, target, exists, remoteTip, tracked, commits, more: rows.length > LIMIT, behind, unknownTip };
}

/**
 * Push exactly the reviewed commit to the reviewed destination. A normal push must be a fast-forward; Force Push uses
 * --force-with-lease against the remote tip that was shown, so nobody else's newer commits are overwritten.
 */
export async function runPush(plan: PushPlan, o: PushOptions): Promise<{ pushed: boolean; note: string }> {
  const repo = plan.repo;
  // Only cheap local checks before the one network call. The server rejects a non-fast-forward push by itself.
  const [branch, head] = await Promise.all([
    repo.result(['symbolic-ref', '--quiet', 'HEAD'], { accept: [1] }), repo.result(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { accept: [1] })]);
  if (branch.stdout.toString('utf8').trim() !== plan.local || head.stdout.toString('utf8').trim() !== plan.head) throw new Error('The local branch or its tip changed. Review the push again; nothing was pushed.');
  if (!o.force && (plan.behind > 0 || plan.unknownTip)) throw new Error('The remote branch has commits that are not in your branch. Update first, or use Force Push. Nothing was pushed.');
  // Force Push: lease against the tip that was shown (or "must not exist yet" for a new branch).
  const lease = o.force ? [`--force-with-lease=${plan.target}:${plan.remoteTip ?? ''}`] : [];
  const tags = o.tags === 'all' ? ['--tags'] : o.tags === 'follow' ? ['--follow-tags'] : ['--no-follow-tags'];
  const pushed = await repo.result(['--no-replace-objects', '-c', 'push.pushOption=', 'push', '--porcelain', '--no-progress', '--recurse-submodules=no', '--verify', ...lease, ...tags,
    '--', plan.remote, `${plan.head}^{commit}:${plan.target}`], { maxBytes: 262144, timeoutMs: 300000, accept: [1] }).catch((cause: unknown) => {
    throw new Error('Push was rejected or did not complete. Check branch protection, Git hooks and remote access, then try again.', { cause });
  });
  const output = pushed.stdout.toString('utf8');
  if (pushed.code !== 0) {
    // --porcelain writes the reason to stdout ("!\tsrc:dst\t[rejected] (stale info)"), so say which rejection it was.
    const why = `${output}\n${pushed.stderr}`;
    if (/stale info/i.test(why)) throw new Error('The remote branch changed since the dialog was opened. Fetch, review and push again; nothing was pushed.');
    if (/non-fast-forward|fetch first|\[rejected\]/i.test(why)) throw new Error('The remote branch has commits that are not in your branch. Update first, or use Force Push. Nothing was pushed.');
    throw new Error('Push was rejected or did not complete. Check branch protection, Git hooks and remote access, then try again.', { cause: new Error(pushed.stderr.trim() || output.trim()) });
  }
  const record = output.split(/\r?\n/).filter(l => /^[ =*+!-]\t/.test(l)).map(l => l.split('\t')).find(r => r[1]?.split(':')[1] === plan.target);
  if (!record || !' =*+'.includes(record[0])) throw new Error('Git did not report the reviewed branch as pushed. Inspect the remote branch before retrying.');
  let note = '';
  if (o.setUpstream && !plan.tracked) {
    const name = plan.target.slice('refs/heads/'.length), local = plan.local.slice('refs/heads/'.length);
    const r = await repo.result(['branch', `--set-upstream-to=${plan.remote}/${name}`, '--', local], { accept: [1, 128] });
    note = r.code ? ' The upstream could not be set; set it with git branch --set-upstream-to.' : ` ${local} now tracks ${plan.remote}/${name}.`;
  }
  return { pushed: record[0] !== '=', note };
}
