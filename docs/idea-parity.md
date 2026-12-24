# IntelliJ IDEA Git parity checklist

Source of truth: the IntelliJ IDEA Git documentation (jetbrains.com/help/idea, "Version control → Git").
Status: ✅ done · 🟡 partial · ❌ missing. Priority: P1 = daily work, P2 = regular, P3 = occasional.

| # | IDEA feature | Status | Gap | Priority |
|---|---|---|---|---|
| 1 | Commit tool window: changelists, check files, commit / commit and push, amend, author, sign-off, message history | ✅ | — | — |
| 2 | Partial commit: check individual changes in the diff | ✅ | Line-level (not only change-level) checkboxes | P2 |
| 3 | Compare window (Show Diff): blue / green / grey, changed words, arrows, edit, whitespace policy, unified viewer | ✅ | Synchronized scrolling of long side-by-side files | P3 |
| 4 | Merge Revisions window: yours / result / theirs, red conflicts, arrows | 🟡 | × ignore a side's change; apply non-conflicting changes from one side only | P2 |
| 5 | Conflicts dialog: all conflicted files, Accept Yours / Accept Theirs / Merge… | ✅ | — | — |
| 6 | Untracked Files Preventing Merge / Checkout dialog | ✅ | — | — |
| 7 | Update Project (merge / rebase / reset to the remote branch), all roots | ✅ | — | — |
| 8 | Update Info tab: the commits that arrived with the update | ✅ | — | — |
| 9 | Push dialog: commits per repository, files, push tags, force-with-lease, new branch, several repositories | ✅ | — | — |
| 10 | Pull dialog: remote, branch, --rebase / --ff-only / --no-ff / --squash / --no-commit / --no-verify | ✅ | — | — |
| 11 | Branches popup: checkout, new branch from here, checkout remote as tracked local branch | ✅ | — | — |
| 12 | Branches popup: rename, delete local / remote, push, pull into current (merge / rebase), compare, show diff with working tree | ✅ | — | — |
| 13 | Merge / rebase / cherry-pick in progress: Continue, Skip, Abort | ✅ | In the Conflicts dialog and at the top of the Git menu | — |
| 14 | File history (Show History) | ✅ | History of a selection | P3 |
| 15 | Annotate with Git Blame (whole file), open the commit from an annotation | ✅ | — | — |
| 16 | Compare with Branch… / Compare with Revision… / Get This Version | ✅ | — | — |
| 17 | Git Log: graph, filters, search, cherry-pick, revert, reset, reword, squash, fixup, drop, copy hash | ✅ | | — |
| 18 | Git Log: create patch, checkout revision, new tag / branch here, undo commit, compare with local | ✅ | Show repository at revision | P3 |
| 19 | Interactive rebase dialog | ✅ | | — |
| 20 | Shelf: shelve, unshelve, delete, diff preview, partial unshelve | ✅ | — | — |
| 21 | Stash: stash, apply, unstash as new branch, drop, clear | ✅ | — | — |
| 22 | Create Patch / Apply Patch | ✅ | Patch from a Git Log commit | P3 |
| 23 | Tags: create annotated, delete, push | ✅ | — | — |
| 24 | Manage Remotes | ✅ | — | — |
| 25 | Worktrees: list, create, open, remove, prune | ✅ | — | — |
| 26 | Rollback (revert local changes), Show Diff, jump to source, reveal | ✅ | | — |
| 27 | Local History | ✅ | | — |
| 28 | Git console: the commands that ran | ✅ | Output channel | — |
| 29 | Before Commit: Reformat code, Optimize imports, Analyze code, Run tests | ✅ | Off by default; the command setting is user-scoped | — |
| 30 | Changelists: rename, delete | ✅ | Per-list commit message template | P3 |
| 31 | Show repository at revision | 🟡 | Browse and open files of any revision (read-only); no checkout-like project tree | P3 |
| 32 | Show History for a folder | ✅ | — | — |
| 33 | Compare window: wrap long lines | ✅ | — | — |
| 34 | Git Log: select several commits (cherry-pick, squash) | ❌ | One commit at a time; interactive rebase covers a range | P2 |
| 35 | Annotate: show the previous revision of a line | ❌ | Open the commit diff, then annotate again | P3 |
| 36 | Submodules, Git LFS | ❌ | Shown as ordinary changes | P3 |
