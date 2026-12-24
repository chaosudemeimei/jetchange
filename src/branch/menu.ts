export interface MenuAction { label: string; value: string; description?: string }
export interface MenuSection { label: string; actions: MenuAction[] }
/** Command IDs are the public entry points, including the composer and repository tools. */
export function gitSections(hasRepo: boolean, mac: boolean): MenuSection[] {
  const mod = mac ? 'Cmd' : 'Ctrl';
  const action = (label: string, command: string, description?: string): MenuAction => ({ label, value: `jetchange.${command}`, description });
  const repos = { label: 'Repositories', actions: [action('Select Repository…', 'selectRepository'), action('Clone Repository…', 'clone')] };
  if (!hasRepo) return [repos];
  return [
    { label: 'Commit', actions: [action('Commit…', 'commit', `${mod}+K`), action('Open Commit Dialog…', 'openCommitDialog')] },
    { label: 'Remote', actions: [action('Push…', 'push', `${mod}+Shift+K`), action('Update Project…', 'updateProject', `${mod}+T · Choose repositories · pull each current branch (merge or rebase)`),
      action('Pull…', 'pull', 'Choose remote, branch and options (--rebase, --ff-only, --no-ff, --squash)'), action('Fetch…', 'fetch', 'Update the configured tracking ref only')] },
    { label: 'Branches and Tags', actions: [action('Branches…', 'branches', 'Ctrl+Shift+`'), action('New Branch…', 'newBranch'),
      action('Merge into Current…', 'mergeBranch'), action('Rebase Current onto…', 'rebaseBranch'), action('Tags…', 'tags', 'New, push, delete'), action('Create Tag…', 'createTag'), action('Worktrees…', 'worktrees'), action('New Worktree…', 'newWorktree')] },
    { label: 'Changes and History', actions: [action('Git Log', 'showLog', mac ? 'Cmd+9' : 'Alt+9'), action('Open Working Diff', 'openWorkingDiff', 'Selected Changes row'),
      action('Show History', 'fileHistory', 'Active file'), action('Compare with Branch…', 'compareWithBranch', 'Active file'), action('Annotate with Git Blame', 'annotate', 'Active file'),
      action('Show Local History', 'insight.showLocalHistory', 'Active file'), action('Resolve Conflicts…', 'resolveConflicts'),
      action('Browse Files at Revision…', 'browseRevision', 'Any branch, tag or commit; opens files read-only'),
      action('Find Lost Commits (Reflog)…', 'reflog', 'After a reset, rebase, amend or deleted branch')] },
    { label: 'Patches and Remotes', actions: [action('Create Patch…', 'createPatch', 'From local changes'), action('Apply Patch…', 'applyPatch'), action('Manage Remotes…', 'remotes')] },
    { label: 'Shelf and Stash', actions: [action('Show Shelf', 'shelves.focus'), action('Shelve Checked Files…', 'shelveSelected'),
      action('Restore Shelf…', 'restoreShelf'), action('Git Stashes…', 'stashes')] }, repos
  ];
}
