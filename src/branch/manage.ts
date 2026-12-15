/** Branch popup actions, Git side (IDEA: Rename, Delete, Checkout remote as tracked, Delete remote). No VS Code imports. */
import type { Repo } from '../git';

const REMOTE = /^[\p{L}\p{N}_][\p{L}\p{N}._-]*$/u;
async function validName(repo: Repo, name: string): Promise<string> {
  const n = name.trim();
  if (!n || n.startsWith('-') || n === 'HEAD' || n.includes('@{') || n.includes('\0')) throw new Error('Enter a valid branch name.');
  const r = await repo.result(['check-ref-format', '--branch', n], { accept: [1, 128] });
  if (r.code || r.stdout.toString('utf8').trim() !== n) throw new Error('Enter a valid branch name.');
  return n;
}
const exists = async (repo: Repo, ref: string) => (await repo.result(['rev-parse', '--verify', '--quiet', ref], { accept: [1] })).code === 0;

/** git branch -m: keeps the commits and the upstream; works for the current branch too. */
export async function renameBranch(repo: Repo, from: string, to: string): Promise<string> {
  const name = await validName(repo, to);
  if (!await exists(repo, `refs/heads/${from}`)) throw new Error(`Branch ${from} no longer exists.`);
  if (await exists(repo, `refs/heads/${name}`)) throw new Error(`A branch named ${name} already exists.`);
  await repo.run(['branch', '-m', '--', from, name]);
  return name;
}
/**
 * git branch -d (or -D with `force`). Without force Git refuses a branch whose commits are not merged anywhere;
 * the caller then asks before forcing, as IDEA does. The current branch is never deleted.
 */
export async function deleteBranch(repo: Repo, name: string, force: boolean): Promise<'deleted' | 'unmerged'> {
  const current = (await repo.run(['branch', '--show-current'])).trim();
  if (current === name) throw new Error('The current branch cannot be deleted. Check out another branch first.');
  const r = await repo.result(['branch', force ? '-D' : '-d', '--', name], { accept: [1] });
  if (!r.code) return 'deleted';
  if (/not fully merged/i.test(r.stderr)) return 'unmerged';
  throw new Error(r.stderr.trim() || `Could not delete ${name}.`);
}
/** IDEA "Checkout" on a remote branch: a new local branch that tracks it (git switch --track -c). Local changes come along. */
export async function checkoutRemote(repo: Repo, remoteBranch: string, local: string): Promise<string> {
  const name = await validName(repo, local);
  if (!await exists(repo, `refs/remotes/${remoteBranch}`)) throw new Error(`${remoteBranch} is not a fetched remote-tracking branch.`);
  if (await exists(repo, `refs/heads/${name}`)) throw new Error(`A local branch named ${name} already exists. Check it out instead, or choose another name.`);
  await repo.run(['switch', '--no-guess', '--no-overwrite-ignore', '--no-recurse-submodules', '--track', '-c', name, `refs/remotes/${remoteBranch}`]).catch((cause: unknown) => {
    throw new Error('Git did not switch: local changes or untracked files would be overwritten. Commit, shelve or move them first. Nothing was changed.', { cause });
  });
  return name;
}
/** Delete a branch on the server (git push --delete). The remote-tracking ref goes with it. */
export async function deleteRemoteBranch(repo: Repo, remote: string, branch: string): Promise<void> {
  if (!REMOTE.test(remote)) throw new Error('Unexpected remote name.');
  if ((await repo.result(['check-ref-format', `refs/heads/${branch}`], { accept: [1] })).code) throw new Error('Unexpected branch name.');
  await repo.run(['push', '--porcelain', '--no-progress', '--', remote, `:refs/heads/${branch}`], { timeoutMs: 180000 }).catch((cause: unknown) => {
    throw new Error('The remote did not delete the branch. Check branch protection and your access rights.', { cause });
  });
}
