import { copyFile, lstat, mkdir } from 'node:fs/promises';
import * as path from 'node:path';
import type { Repo } from '../git';
import { batches, fields, nul, parts, printable, validatePath, type Change } from './repository';

const local = { GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' };
export interface RollbackPlan {
  readonly repo: Repo;
  /** Paths that exist in HEAD: index and working file are restored to the HEAD version. */
  readonly restore: string[];
  /** Paths added since HEAD: removed from the index only. The file stays on disk as untracked. */
  readonly unversion: string[];
}

/**
 * IntelliJ IDEA "Rollback": put the selected changes back to HEAD. Untracked files are not under version
 * control and conflicts must be resolved, so both are refused. No Git process changes anything here.
 */
export async function planRollback(repo: Repo, rows: readonly Change[]): Promise<RollbackPlan> {
  if (!rows.length) throw new Error('Select at least one changed file to roll back.');
  if (rows.some(r => r.xy === '??')) throw new Error('Untracked files are not under version control, so there is nothing to roll back to. Delete them yourself or use Add to .gitignore….');
  if (rows.some(r => r.xy.includes('U') || r.xy === 'AA' || r.xy === 'DD')) throw new Error('Resolve the conflict first (Resolve Conflicts), then roll back if you still want to.');
  const paths = [...new Set(rows.flatMap(parts))];
  for (const p of paths) validatePath(p);
  const inHead = new Set<string>();
  const head = await repo.result(['rev-parse', '--verify', '-q', 'HEAD'], { env: local, accept: [1] });
  if (!head.code) for (const batch of batches(paths)) {
    for (const row of fields(await repo.runBytes(['ls-tree', '--full-tree', '-z', '--name-only', 'HEAD', '--', ...batch], { env: local, maxBytes: 4 << 20 }))) inHead.add(row);
  }
  return { repo, restore: paths.filter(p => inHead.has(p)), unversion: paths.filter(p => !inHead.has(p)) };
}

/** Copy every existing working file of the plan to `<git dir>/branchwork-rollback/<time>/` before anything changes. */
async function backup(plan: RollbackPlan): Promise<string | undefined> {
  const gitDir = (await plan.repo.run(['rev-parse', '--path-format=absolute', '--git-dir'], { env: local })).replace(/\r?\n$/, '');
  const dir = path.join(gitDir, 'branchwork-rollback', new Date().toISOString().replace(/[:.]/g, '-'));
  let copied = 0;
  for (const file of [...plan.restore, ...plan.unversion]) {
    const source = plan.repo.workPath(file);
    const s = await lstat(source).catch(() => undefined);
    if (!s?.isFile()) continue; // deleted on disk, a directory or a link: nothing to keep
    const target = path.join(dir, ...file.split('/'));
    await mkdir(path.dirname(target), { recursive: true }); await copyFile(source, target); copied++;
  }
  return copied ? dir : undefined;
}

/** Run inside the host write gate. Returns the backup directory, if any working file was copied. */
export async function applyRollback(plan: RollbackPlan, guard: () => void): Promise<string | undefined> {
  guard(); const saved = await backup(plan); guard();
  if (plan.restore.length) {
    await plan.repo.run(['restore', '--source=HEAD', '--staged', '--worktree', '--pathspec-from-file=-', '--pathspec-file-nul'], { env: local, input: nul(plan.restore) });
  }
  if (plan.unversion.length) {
    // --cached keeps the file on disk; -f also accepts staged content that differs from the working file.
    await plan.repo.run(['rm', '--cached', '-q', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], { env: local, input: nul(plan.unversion) });
  }
  return saved;
}

export function describeRollback(plan: RollbackPlan): string {
  const list = (paths: string[]) => paths.slice(0, 10).map(printable).join('\n') + (paths.length > 10 ? `\n…and ${paths.length - 10} more` : '');
  return [
    plan.restore.length ? `Restore to HEAD (your edits in these files are discarded):\n${list(plan.restore)}` : '',
    plan.unversion.length ? `Remove from version control, keep the file on disk (added since HEAD):\n${list(plan.unversion)}` : '',
    'A copy of each current working file is saved first in the Git directory (branchwork-rollback), and the location is shown afterwards.'
  ].filter(Boolean).join('\n\n');
}
