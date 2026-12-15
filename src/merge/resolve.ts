/** Git actions of the Conflicts dialog. No VS Code imports, so they run under plain Node tests. */
import type { Repo } from '../git';
import type { Conflict } from './session';
import type { ConflictAction, ConflictOperation } from './conflictsProtocol';

/** No editor may block a continue: the message Git prepared is used as is. */
const quiet = { GIT_EDITOR: 'true', GIT_SEQUENCE_EDITOR: 'true' };
/** Take one side for each file: its version (git checkout --ours/--theirs), or delete the file when that side deleted it. */
export async function acceptSide(repo: Repo, list: readonly Conflict[], side: 'yours' | 'theirs'): Promise<void> {
  const stage = side === 'yours' ? 2 : 3, keep = list.filter(c => c.stages[stage]), drop = list.filter(c => !c.stages[stage]);
  if (keep.length) {
    const files = keep.map(c => c.file);
    await repo.run(['checkout', side === 'yours' ? '--ours' : '--theirs', '--', ...files]);
    await repo.run(['add', '--', ...files]);
  }
  if (drop.length) await repo.run(['rm', '--quiet', '--', ...drop.map(c => c.file)]);
}
/** Continue, skip or abort the merge, rebase, cherry-pick or revert in progress. */
export async function runOperation(repo: Repo, op: ConflictOperation, action: ConflictAction): Promise<void> {
  if (op === 'merge') {
    if (action === 'skip') throw new Error('A merge cannot be skipped.');
    await repo.run(action === 'abort' ? ['merge', '--abort'] : ['commit', '--no-edit'], { env: quiet });
    return;
  }
  await repo.run([op, `--${action}`], { env: quiet });
}

