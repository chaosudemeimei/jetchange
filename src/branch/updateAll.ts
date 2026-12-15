import * as path from 'node:path';
import { assertOid, type Repo } from '../git';
import { ancestor, checkState, merge, planLocal, protectIgnored, rebaseArgs, withAutostash, type Kind } from './operations';
import { inProgress, readBranches, type Branch, type Branches } from './refs';
import { display, fetchTrackings, upstream, type Binding } from './upstream';

/** What Update Project does when a branch has local AND incoming commits (IntelliJ IDEA: Merge or Rebase). */
export type UpdateMethod = 'merge' | 'rebase' | 'reset';
export interface UpdateTarget {
  readonly repo: Repo; readonly name: string; readonly s: Branches; readonly u: Binding;
  /** Other local branches with a remote upstream, not checked out in any worktree: candidates for a fast-forward. */
  readonly others: readonly OtherBranch[];
}
/** A local branch (`local`, e.g. refs/heads/master) and its configured upstream. */
export interface OtherBranch { readonly local: string; readonly u: Binding }
export interface UpdateOptions { readonly method: UpdateMethod; /** Also fast-forward `others` (no checkout). */ readonly otherBranches: boolean }
export type OutcomeKind = 'updated' | 'current' | 'skipped' | 'failed' | 'conflict';
export interface UpdateOutcome {
  readonly repo: Repo; readonly name: string; readonly kind: OutcomeKind; readonly text: string; readonly cause?: unknown;
  /** One line per other local branch that was considered. */
  readonly branches?: readonly string[];
  /** The current branch moved from → to (Update Info shows the commits in between). */
  readonly range?: { readonly from: string; readonly to: string };
}
export interface UpdateControls {
  /** Serialize the write in this worktree (any open repository, not only the active one). */
  write<T>(repo: Repo, job: () => Promise<T>): Promise<T>;
  /** Throw if this worktree must not be changed now, e.g. it has unsaved editor changes. */
  guard(repo: Repo): void;
}

export const repoName = (repo: Repo) => path.basename(repo.root) || repo.root;
export const shortRef = (ref: string) => ref.replace(/^refs\/(heads|remotes)\//, '');
const firstSentence = (e: unknown) => { const m = e instanceof Error ? e.message : String(e); const i = m.indexOf('. '); return i > 0 ? m.slice(0, i + 1) : m; };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const count = async (repo: Repo, range: string) => Number((await repo.run(['rev-list', '--count', range])).trim());

/** Local branches checked out in any worktree of this repository (Git refuses to move those behind a worktree's back). */
export async function checkedOut(repo: Repo): Promise<Set<string>> {
  const raw = await repo.run(['worktree', 'list', '--porcelain'], { maxBytes: 1 << 20 });
  return new Set(raw.split(/\r?\n/).filter(l => l.startsWith('branch refs/heads/')).map(l => l.slice('branch '.length)));
}
/** Other local branches whose configured upstream is on a named remote and which no worktree has checked out. */
async function otherBindings(s: Branches): Promise<OtherBranch[]> {
  const busy = await checkedOut(s.repo), out: OtherBranch[] = [];
  for (const b of s.refs) {
    if (b.kind !== 'local' || b.ref === s.branch || busy.has(b.ref) || !b.upstream || b.upstream.remote === '.') continue;
    try { out.push({ local: b.ref, u: await upstream(s, 'update', b.ref) }); } catch { /* unusual upstream configuration: leave the branch alone */ }
  }
  return out;
}

/** Read every repository without changing anything: which ones can be updated, and why the others cannot. */
export async function prepareUpdate(repos: readonly Repo[]): Promise<{ ready: UpdateTarget[]; skipped: UpdateOutcome[] }> {
  const ready: UpdateTarget[] = [], skipped: UpdateOutcome[] = [];
  await Promise.all(repos.map(async repo => {
    const name = repoName(repo), skip = (text: string) => skipped.push({ repo, name, kind: 'skipped', text });
    try {
      const s = await readBranches(repo);
      if (s.operation) return skip(`a Git ${s.operation} is in progress; finish it first.`);
      if (!s.head || !s.branch.startsWith('refs/heads/')) return skip('not on a local branch (detached HEAD or no commits yet).');
      const [u, others] = await Promise.all([upstream(s, 'update'), otherBindings(s)]);
      ready.push({ repo, name, s, u, others });
    } catch (e) { skip(firstSentence(e)); }
  }));
  const order = (a: { repo: Repo }, b: { repo: Repo }) => repos.indexOf(a.repo) - repos.indexOf(b.repo);
  return { ready: ready.sort(order), skipped: skipped.sort(order) };
}

/** Fetch the given upstreams, one connection per remote. Returns the reported new tip per tracking ref. */
async function fetchAll(repo: Repo, bindings: readonly Binding[]): Promise<Map<string, Branch>> {
  const byRemote = new Map<string, Binding[]>();
  for (const b of bindings) if (b.remote !== '.') byRemote.set(b.remote, [...byRemote.get(b.remote) ?? [], b]);
  const tips = new Map<string, Branch>();
  for (const group of byRemote.values()) for (const [ref, tip] of await fetchTrackings(repo, group)) tips.set(ref, tip);
  return tips;
}

export interface BranchUpdate { readonly kind: 'updated' | 'current' | 'skipped'; readonly text: string }
/**
 * Fast-forward a local branch that is NOT checked out to its fetched upstream tip, like IntelliJ IDEA's Update on
 * such a branch (IDEA runs `git fetch origin master:master`). Only moves the ref with a compare-and-swap;
 * never merges, rebases, resets or touches files. Diverged or ahead branches are left alone and explained.
 */
export async function fastForwardRef(repo: Repo, b: OtherBranch, tip: Branch): Promise<BranchUpdate> {
  const local = shortRef(b.local), from = display(shortRef(tip.ref));
  if ((await checkedOut(repo)).has(b.local)) return { kind: 'skipped', text: `${local}: checked out in another worktree; update it there.` };
  const raw = (await repo.result(['rev-parse', '--verify', '--quiet', `${b.local}^{commit}`], { accept: [1] })).stdout.toString('utf8').trim();
  if (!raw) return { kind: 'skipped', text: `${local}: the branch no longer exists.` };
  const old = assertOid(raw);
  if (old === tip.oid) return { kind: 'current', text: `${local} is up to date with ${from}.` };
  if (await ancestor(repo, tip.oid, old)) return { kind: 'current', text: `${local} is up to date with ${from} (${plural(await count(repo, `${tip.oid}..${old}`), 'local commit')} not pushed yet).` };
  if (!await ancestor(repo, old, tip.oid)) return { kind: 'skipped', text: `${local} and ${from} have diverged; not changed. Check it out and run Update Project (merge or rebase).` };
  const incoming = await count(repo, `${old}..${tip.oid}`);
  // The old value makes this atomic: if anything moved the branch meanwhile, Git refuses and nothing changes.
  await repo.run(['update-ref', '-m', `branchwork update: fast-forward ${local} to ${shortRef(tip.ref)}`, '--', b.local, tip.oid, old]);
  return { kind: 'updated', text: `${local} fast-forwarded to ${from} (${plural(incoming, 'incoming commit')}).` };
}
/**
 * Update one repository like IntelliJ IDEA's Update Project:
 * fetch the upstream of the current branch (and, if chosen, of the other local branches) in one go,
 * fast-forward the other branches that are simply behind, then update the current branch: fast-forward,
 * or merge/rebase if it also has local commits.
 * Local changes in files the update does not touch stay in place; changes it must move are stashed and re-applied.
 * Never pushes, never force-updates a branch, and stops before changing anything if an untracked or
 * ignored file would be overwritten. Returns an outcome; it does not throw.
 */
export async function runUpdate(t: UpdateTarget, options: UpdateOptions | UpdateMethod, ui: UpdateControls): Promise<UpdateOutcome> {
  const o: UpdateOptions = typeof options === 'string' ? { method: options, otherBranches: false } : options;
  const { repo, name } = t, branch = shortRef(t.s.branch), branches: string[] = [];
  const result = (kind: OutcomeKind, text: string, cause?: unknown): UpdateOutcome => ({ repo, name, kind, text, cause, branches });
  let othersMoved = false;
  try {
    return await ui.write(repo, async () => {
      ui.guard(repo);
      const before = await readBranches(repo);
      if (before.operation || before.branch !== t.s.branch || before.head !== t.s.head) return result('skipped', 'the branch changed after the dialog was opened; run Update Project again.');
      const u = await upstream(before, 'update');
      const others = o.otherBranches ? (await otherBindings(before)).filter(b => t.others.some(x => x.local === b.local)) : [];
      const tips = await fetchAll(repo, [u, ...others.map(b => b.u)]);
      // Other branches first: they only move refs, so a conflict in the current branch below cannot block them.
      for (const b of others) {
        const tip = tips.get(b.u.ref);
        if (!tip) { branches.push(`${shortRef(b.local)}: the fetch did not report ${display(shortRef(b.u.ref))}; not changed.`); continue; }
        const r = await fastForwardRef(repo, b, tip).catch((e: unknown) => ({ kind: 'skipped' as const, text: `${shortRef(b.local)}: ${firstSentence(e)}` }));
        if (r.kind === 'updated') othersMoved = true;
        branches.push(r.text);
      }
      const tip = u.remote === '.' ? u.target : tips.get(u.ref);
      if (!tip) throw new Error('Fetch did not report the expected tracking ref. Inspect it before updating; the local branch was not moved.');
      ui.guard(repo);
      const live = await checkState(before, tip), head = live.head, from = display(shortRef(tip.ref));
      if (o.method === 'reset') {
        // IDEA "Reset to the Remote Branch": drop local commits and align the branch with the remote exactly.
        // A backup ref keeps the old tip reachable; --keep refuses instead of overwriting local changes.
        if (head === tip.oid) return result(othersMoved ? 'updated' : 'current', `${branch} is already identical to ${from}.`);
        const dropped = await count(repo, `${tip.oid}..${head}`), incoming = await count(repo, `${head}..${tip.oid}`);
        const backup = `refs/branchwork/backup/${shortRef(t.s.branch)}/${new Date().toISOString().replace(/[:.]/g, '-')}`;
        await repo.run(['update-ref', '-m', 'branchwork: backup before Reset to the Remote Branch', backup, head, '']);
        try { await repo.run(['reset', '--keep', tip.oid]); }
        catch (e) {
          await repo.run(['update-ref', '-d', backup, head]).catch(() => {});
          throw new Error(`Reset stopped: local changes are in files that differ from ${from}. Commit, shelve or stash them first. Nothing was changed.`, { cause: e });
        }
        return result('updated', `${branch} reset to ${from}: ${plural(incoming, 'incoming commit')}${dropped ? `, ${plural(dropped, 'local commit')} dropped (kept as ${backup})` : ''}. Local changes were kept.`);
      }
      if (head === tip.oid || await ancestor(repo, tip.oid, head)) {
        const ahead = head === tip.oid ? 0 : await count(repo, `${tip.oid}..${head}`);
        return result(othersMoved ? 'updated' : 'current', `${branch} is up to date with ${from}${ahead ? ` (${plural(ahead, 'local commit')} not pushed yet)` : ''}.`);
      }
      const kind: Kind = await ancestor(repo, head, tip.oid) ? 'fast-forward' : o.method;
      const plan = await planLocal(live, tip, kind);
      await protectIgnored(live, tip, kind === 'rebase');
      const incoming = await count(repo, `${head}..${tip.oid}`);
      let note: string;
      try {
        note = await withAutostash(repo, plan, kind === 'rebase' ? () => repo.run(rebaseArgs(tip.oid, plan.autostash)) : () => merge(live, tip, kind === 'fast-forward', plan.autostash));
      } catch (e) {
        const op = await inProgress(repo).catch(() => undefined);
        if (op === 'merge' || op === 'rebase') {
          const stash = plan.autostash ? ' Your stashed local changes are restored when the merge/rebase is finished or aborted.' : '';
          return result('conflict', `${kind} of ${from} into ${branch} stopped with conflicts. Use Resolve Conflicts, then ${op === 'rebase' ? 'continue the rebase' : 'commit the merge'}.${stash}`, e);
        }
        throw e;
      }
      const after = assertOid((await repo.run(['rev-parse', '--verify', 'HEAD'])).trim());
      const files = (await repo.run(['diff', '--name-only', '--no-renames', head, after, '--'])).split('\n').filter(Boolean).length;
      const verb = kind === 'fast-forward' ? 'fast-forwarded to' : kind === 'merge' ? 'merged' : 'rebased onto';
      return { ...result('updated', `${branch} ${verb} ${from}: ${plural(incoming, 'incoming commit')}, ${plural(files, 'file')} changed.${note}`), range: { from: head, to: after } };
    });
  } catch (e) { return result('failed', e instanceof Error ? e.message : String(e), e); }
}

/**
 * IntelliJ IDEA's Update on a single local branch that is not checked out: fetch its upstream, then fast-forward it.
 */
export async function updateOtherBranch(repo: Repo, ref: string, ui: UpdateControls): Promise<BranchUpdate> {
  return ui.write(repo, async () => {
    ui.guard(repo);
    const s = await readBranches(repo);
    if (ref === s.branch) throw new Error('This is the current branch. Use Update Project to update it.');
    const b: OtherBranch = { local: ref, u: await upstream(s, 'update', ref) };
    if (b.u.remote === '.') throw new Error('This branch tracks another local branch. Update needs a remote upstream.');
    const tip = (await fetchTrackings(repo, [b.u])).get(b.u.ref);
    if (!tip) throw new Error('Fetch did not report the expected tracking ref. The branch was not changed.');
    return fastForwardRef(repo, b, tip);
  });
}

/** One line per repository (plus its other branches), for the summary and the output channel. */
export function summarize(outcomes: readonly UpdateOutcome[]): { title: string; lines: string[]; worst: OutcomeKind } {
  const n = (k: OutcomeKind) => outcomes.filter(o => o.kind === k).length;
  const worst: OutcomeKind = n('conflict') ? 'conflict' : n('failed') ? 'failed' : n('updated') ? 'updated' : n('current') ? 'current' : 'skipped';
  const parts = [n('updated') && `${n('updated')} updated`, n('current') && `${n('current')} up to date`,
    n('conflict') && `${n('conflict')} with conflicts`, n('failed') && `${n('failed')} failed`, n('skipped') && `${n('skipped')} skipped`].filter(Boolean);
  const title = worst === 'conflict' ? 'Update Project stopped with conflicts' : worst === 'failed' ? 'Update Project finished with problems'
    : worst === 'updated' ? 'Project updated' : worst === 'current' ? 'All repositories are up to date' : 'Nothing was updated';
  const lines = outcomes.map(o => `${o.name}: ${o.text}${o.branches?.length ? ` Other branches: ${o.branches.join(' ')}` : ''}`);
  return { title: `${title} (${parts.join(', ')})`, lines, worst };
}
