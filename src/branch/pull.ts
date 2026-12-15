/** IntelliJ IDEA's Pull dialog, Git side. No VS Code imports, so it runs under plain Node tests. */
import { assertOid } from '../git';
import { ancestor, checkState, planLocal, protectIgnored, rebaseArgs, withAutostash, type Kind } from './operations';
import { current, inProgress, readBranches, type Branch, type Branches } from './refs';

export interface PullOptions {
  readonly remote: string; readonly branch: string;
  readonly rebase: boolean; readonly ffOnly: boolean; readonly noFf: boolean; readonly squash: boolean; readonly noCommit: boolean; readonly noVerify: boolean;
}
export interface PullChoices { readonly remotes: readonly string[]; readonly remote: string; readonly branches: readonly string[]; readonly branch: string }
export type PullResult = { readonly kind: 'done' | 'current' | 'conflict'; readonly text: string };
const REMOTE = /^[\p{L}\p{N}_][\p{L}\p{N}._-]*$/u;

/** Remotes, the remote-tracking branches of the chosen remote (from the last fetch), and the default: the tracked branch. */
export async function pullChoices(s: Branches, remote?: string): Promise<PullChoices> {
  const remotes = (await s.repo.run(['remote'])).split(/\r?\n/).map(x => x.trim()).filter(r => REMOTE.test(r));
  if (!remotes.length) throw new Error('This repository has no remote to pull from.');
  const up = s.refs.find(b => b.ref === s.branch)?.upstream;
  const chosen = remote ?? (up && up.remote !== '.' && remotes.includes(up.remote) ? up.remote : remotes.includes('origin') ? 'origin' : remotes[0]);
  if (!remotes.includes(chosen)) throw new Error('Choose one of the configured remotes.');
  const branches = s.refs.filter(b => b.kind === 'remote' && b.name.startsWith(`${chosen}/`)).map(b => b.name.slice(chosen.length + 1)).filter(n => n !== 'HEAD');
  const tracked = up && up.remote === chosen ? up.source.replace(/^refs\/heads\//, '') : undefined;
  const branch = tracked ?? (branches.includes(current(s)) ? current(s) : branches[0] ?? '');
  return { remotes, remote: chosen, branches, branch };
}
/** Contradicting options are refused, as Git and IDEA do. */
export function checkOptions(o: PullOptions): void {
  if (o.rebase && (o.ffOnly || o.noFf || o.squash || o.noCommit)) throw new Error('--rebase cannot be combined with --ff-only, --no-ff, --squash or --no-commit.');
  if (o.ffOnly && (o.noFf || o.squash)) throw new Error('--ff-only cannot be combined with --no-ff or --squash.');
  if (o.noFf && o.squash) throw new Error('--no-ff cannot be combined with --squash.');
}

/**
 * Fetch one branch of one remote, then merge it into (or rebase the current branch onto) it with the chosen options.
 * Local changes are kept like IDEA: unrelated ones stay, touched ones are stashed and re-applied, an untracked file
 * in the way stops the pull before anything changes. Never pushes.
 */
export async function runPull(s: Branches, o: PullOptions): Promise<PullResult> {
  checkOptions(o);
  if (!REMOTE.test(o.remote)) throw new Error('Choose one of the configured remotes.');
  const source = `refs/heads/${o.branch}`, tracking = `refs/remotes/${o.remote}/${o.branch}`, repo = s.repo;
  if ((await repo.result(['check-ref-format', source], { accept: [1] })).code) throw new Error('Choose a valid remote branch.');
  const live = await checkState(s);
  if (!live.head || !live.branch.startsWith('refs/heads/')) throw new Error('Check out a local branch with a commit first.');
  const raw = await repo.run(['fetch', '--porcelain', '--no-progress', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', '--', o.remote, `+${source}:${tracking}`], { maxBytes: 65536, timeoutMs: 180000 }).catch((cause: unknown) => {
    throw new Error('Fetch did not complete. Check remote access, the branch name and your Git credentials. Nothing was changed.', { cause });
  });
  const record = raw.split(/\r?\n/).map(l => /^[ =+*] [a-f0-9]+ ([a-f0-9]{40}|[a-f0-9]{64}) (.+)$/.exec(l)).find(m => m?.[2] === tracking);
  const oid = record ? assertOid(record[1]) : assertOid((await repo.run(['rev-parse', '--verify', `${tracking}^{commit}`])).trim());
  const target: Branch = { ref: tracking, name: `${o.remote}/${o.branch}`, kind: 'remote', oid };
  const fresh = await checkState(live, target), head = fresh.head, into = current(fresh);
  if (head === oid || await ancestor(repo, oid, head)) return { kind: 'current', text: `${into} already contains ${target.name}. Nothing to pull.` };
  const ff = await ancestor(repo, head, oid);
  if (o.ffOnly && !ff) throw new Error(`${into} and ${target.name} have diverged; --ff-only refuses to merge. Nothing was changed.`);
  const kind: Kind = o.rebase ? 'rebase' : ff && !o.noFf && !o.squash ? 'fast-forward' : 'merge';
  const plan = await planLocal(fresh, target, kind);
  await protectIgnored(fresh, target, kind === 'rebase');
  const msg = `Merge remote-tracking branch '${target.name}' into ${into}`;
  const args = kind === 'rebase' ? rebaseArgs(oid, plan.autostash) : ['-c', 'submodule.recurse=false', 'merge',
    o.ffOnly ? '--ff-only' : o.noFf ? '--no-ff' : '--ff', ...(o.squash ? ['--squash'] : []), ...(o.noCommit ? ['--no-commit'] : []),
    '--no-edit', plan.autostash ? '--autostash' : '--no-autostash', '--no-overwrite-ignore', o.noVerify ? '--no-verify' : '--verify', ...(o.squash || kind === 'fast-forward' ? [] : ['-m', msg]), '--', oid];
  let note: string;
  try { note = await withAutostash(repo, plan, () => repo.run(args, { env: { GIT_EDITOR: 'true' } })); }
  catch (e) {
    const op = await inProgress(repo).catch(() => undefined);
    if (op === 'merge' || op === 'rebase') return { kind: 'conflict', text: `Pulling ${target.name} into ${into} stopped with conflicts. Resolve them in the Conflicts dialog, then continue.` };
    throw e;
  }
  const after = await readBranches(repo);
  const how = o.squash ? 'squashed into the index (commit it yourself)' : o.noCommit && kind !== 'rebase' ? 'merged without committing (review, then commit)' : kind === 'rebase' ? 'rebased onto it' : kind === 'fast-forward' ? 'fast-forwarded' : 'merged';
  return { kind: 'done', text: `Pulled ${target.name}: ${into} ${how} (${after.head.slice(0, 10)}).${note}` };
}
