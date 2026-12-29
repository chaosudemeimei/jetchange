# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]
### Changed
- **Merge into Current… with several repositories open** now asks which repository first (folder name, full path and current branch), then which source branch. The checked-out branch is the target; `master` and then `main` are listed first when available. **New Branch…**, **Rebase Current onto…** and **Git Stashes…** use the same repository picker.

## [1.1.0] - 2026-12-24
### Added
- **Getting Started walkthrough** (Welcome page, or *JetChange: Getting Started*) with five steps for IntelliJ IDEA users, and a one-time notice that says which shortcuts JetChange takes over (with *Show Shortcuts* and *Turn Off Shortcuts*).
- **Report an Issue or Suggest a Feature…**: opens the GitHub form with the editor, JetChange, Git and OS versions filled in, or copies those details. Nothing is sent by JetChange.
- **More Before Commit options**, all off by default: `jetchange.commit.reformat`, `jetchange.commit.optimizeImports`, `jetchange.commit.checkProblems` (`errors` / `warnings`) and `jetchange.commit.beforeCommitCommand` with `jetchange.commit.beforeCommitCommandTimeout`. The command setting is machine-scoped (user settings only), so a repository cannot make the editor run commands. Files with partly chosen lines are never reformatted.
- **Browse Files at Revision…** (Git menu): pick a branch, tag or commit, then open any file of that revision, read-only.
- **Rename Changelist…** and **Delete Changelist…** (its files go back to Default).
- **Wrap long lines** in the compare window (remembered), so long lines are no longer clipped.
- Command, view and walkthrough names in **Traditional Chinese, Japanese and Korean**.
- `scripts/social-preview.cjs` draws the repository's social preview card.
### Changed
- The README lists Open VSX and the Marketplace as the way to install.

## [1.0.2] - 2026-12-16
### Changed
- README: install from Open VSX (Kiro, Cursor, VSCodium) or the Visual Studio Marketplace (VS Code); store links at the top.
- Republished on Open VSX after the `chaosudemeimei` namespace was granted, so it no longer shows as unverified.

## [1.0.1] - 2026-12-16
### Documentation
- READMEs rewritten: an IntelliJ IDEA → JetChange "where is it" map with numbered pictures, a tour of every feature with screenshots (English and Chinese UI), all shortcuts, all settings, a comparison with the built-in Git and IDEA, safety, performance, privacy, upgrade notes and FAQ.
### Fixed
- Git detection used the host OS path rules for Windows paths (found by the Linux CI run).
- CI pins the macOS runner to `macos-15`.
### Other
- `scripts/layout-map.cjs` draws the two "where is it" pictures; `npm run screenshots` now also renders the dialogs in English and Chinese.

## [1.0.0] - 2026-12-15
### Renamed
- **Branchwork / Git Workbench is now JetChange** (extension ID `chaosudemeimei.jetchange`, repository `chaosudemeimei/jetchange`). Commands, views and settings are now `jetchange.*` instead of `branchwork.*`.
- **Upgrading from Branchwork**: install JetChange, then uninstall Branchwork. On first start JetChange copies your `branchwork.*` settings (user, workspace and folder level), local history snapshots, changelists, commit message history and selected repository. To take over changelists and message history, start Branchwork 0.5.1 once first (it leaves them for JetChange). Shelves and Reset-to-Remote backups stay where they are in your repositories (`refs/branchwork/…`) and keep working. Custom keybindings that call `branchwork.*` commands need to be changed to `jetchange.*`.
### Added
- **Git button in the editor title bar**: opens the Git menu from any open file.
- **Before Commit checks** (IDEA): unsaved changes in the checked files are offered *Save and Commit* instead of refusing the commit; and the lines the commit adds are checked for leftover conflict markers, debug output (`console.log`, `System.out.println`, `printStackTrace()`, `debugger`…) and TODO/FIXME, listed with file and line before *Commit Anyway*. Code that was already committed is not reported. Setting `branchwork.commit.beforeCommitChecks` (default on).
- **Find Lost Commits (reflog)** (Git menu → Changes and History, or the command palette): where HEAD has been, newest first, with Git's description of each move; commits that no branch, tag or remote branch contains any more are marked ⚠. For a picked commit: *New Branch Here* (the safe way back), *Compare with Local*, *Reset Current Branch Here* (`git reset --keep`: local changes are kept, Git refuses if one would be lost) or *Copy Revision Number*.
- The **Git menu** is shown in Chinese when the UI language is Chinese.
- **Find in history by code** (IDEA: Find in history, `git log -S`): the `{ }` button next to the Git Log search box searches the code instead of commit messages and lists the commits that added or removed that text (about 1 s on a repository with years of history). Branch, author, date and path filters still apply.
- **Commit type dropdown** (Conventional Commits): the commit form's **Type** list (feat, fix, docs, style, refactor, test, chore, each with its meaning) sets `type(scope): ` at the start of the first line and keeps a scope you already typed; it also shows the type the message starts with. An empty scope (`fix(): x`) is committed as `fix: x`. A *Subject n/50* counter turns orange past 50 characters.
- **Draggable divider** between the changed files and the commit message (drag, arrow keys, double-click for the default height; remembered).
- **Branch popup like IDEA**: *New Branch from 'X'…*, *Checkout and Rebase onto 'current'* (one `git rebase current X`), *New Worktree from 'X'…* (check X out, or a new branch from X, in another folder) and *Track Branch…* (choose the remote branch, or stop tracking). The popup's entries are shown in Chinese when the UI language is Chinese.
- **Your own commits in bold** in the Git Log (IDEA): rows whose author e-mail is the repository's `user.email` (or, without an e-mail, the same `user.name`); other subjects are no longer semi-bold.
- **Show Git History** (IDEA: Git > Show History): right-click a file in the editor or the Explorer to open the Git Log filtered to that file; with lines selected, **Show Git History for Selection** lists only the commits that touched those lines (`git log -L`), labelled in the log's caption.
- **Blame hover: Show in Git Log** next to Open commit diff — jumps to that commit in the log.
- **Background fetch** (IDEA): `branchwork.git.autofetchMinutes` (default 15, 0 = off) silently fetches every remote of the open repositories and updates the status bar's ahead/behind counts. Failures are only logged.
- **IDEA icons**: Java files show IDEA's class icons (C class, I interface, E enum, exception, test, abstract, Kotlin K), other files a type badge (TS, JS, XML, Maven m, Gradle, JSON, YAML, …), folders their role (module, sources root blue, test root green, resources). Used in the Git Log details, the commit form and the Push dialog. Kinds are guessed from file names; contents are not read.
- **Git Log details like IDEA**: modules are their own level (`pricing-service` with its path in grey), then the joined folder chain; under the author line the commit's refs with tag icons (HEAD, local branches, remote branches, tags).
- **Commit form: All repositories** (IDEA): the worktree picker has an "All repositories" entry that shows every open repository's changes in one form, grouped by repository with a check-all box per repository. Commit runs one commit per repository, one after another; if a later one fails, the message says which repositories were already committed.
- **Git Log: several repositories at once**: when more than one repository is open, Repository → choose several; commits are merged newest first, with a colored stripe per repository.
- **Git Log: several branches in the filter**: Ctrl/Cmd+click branches in the branch tree to show the history of all of them.
- **IDEA shortcuts**: Ctrl+D shows the diff (Changes view and commit form), Ctrl+Alt+Z rolls back (Changes view, commit form, or the file open in the editor).
- **Chinese notifications and dialogs**: host messages, modal details and buttons follow `branchwork.language`. Rare internal Git checks still show English.
### Changed
- **The status bar branch never disappears**: its reads use the reserved Git slot (never queued behind Update Project or a background fetch) with a 5 s limit instead of 3 s; a read that still fails keeps the item on screen, is logged, and is retried after 5 s; another repository shows its name at once while its branch is read.
- **Commit details no longer hang on "Loading…"**: the details cache was keyed by nothing, so every click got the first commit read and the view (correctly) refused it; it is now keyed by repository, commit and parent, and only the newest click is answered. Also: a Git metadata event that moved no ref (a fetch that brought nothing, another tool touching `.git/refs`) no longer reloads the whole log, so a click in flight is not dropped; a click on a shown commit is answered at once instead of waiting behind a queued refresh; details of the selected commit are shown even if the log revision moved; and the pane shows the commit's subject, author and time immediately with a small spinner until the files arrive.
- **Language follows the computer by default**: `branchwork.language` = `auto` now uses the operating system's language (Windows display language, macOS / Linux locale) instead of the editor's; the new `editor` value keeps the old behavior. Command and menu names are translated by the editor and still follow its display language.
- The commit form's **Amend** checkbox reads *修改上次提交* in Chinese (it was the ambiguous *修改*), with a tooltip that explains it.
- **Privacy check** (`npm run privacy`, `--history` before pushing): tokens, private keys, real user paths and real e-mail addresses; private names go in the git-ignored `.privacy-denylist`.
- **Push is faster and shows its progress**: the dialog compares with the last-fetched remote branch (like IDEA) instead of asking the server, so it opens in about 1 s instead of 4 s; a push makes one network call instead of three. While pushing, the dialog shows a spinner, the step (`Pushing dev → origin/dev…`) and the elapsed seconds, the button reads *Pushing…* and a second click does nothing; a notification shows the same. A push refused because the remote moved says so (fetch and review again) instead of a generic error.
- **Faster Git Log**: local reads call Git for Windows' real binary (`mingw64\bin\git.exe`) instead of the `cmd\git.exe` launcher; a commit's message, files and containing branches are read at the same time; both sides of a diff come from one `git cat-file --batch`; details are cached per commit and the next commit is read ahead. On the test machine (each Git process costs 120–200 ms): open log 825→330 ms, click a commit 990→225 ms, open a file diff 480→115 ms.
- **Faster writes**: read-only Git calls bypass Git wrappers, more reads run in parallel, and safe operations skip a second state check. A merge went from 23 Git calls (7.9 s) to 14 (3.5 s) on the test machine.
- **Git Log draws only the rows on screen** (plus a margin): a 1000-commit log keeps about 40 rows in the page.
- README screenshots show the current UI.

## 0.5.0 - 2026-12-10 (not published)

### Added
- **Commit panel redesigned after IDEA's Commit tool window**: a slim toolbar (worktree by folder name, branch · changelist, Group by Directory, Expand / Collapse All, Open in Tab), "Changes" and "Unversioned Files" groups each with a check-all box (one request for the whole group), files shown as name + grey folder with a one-letter status, Amend and the message history above the message, Author and Sign-off behind ⚙, Commit / Commit and Push at the bottom.
- **Push dialog redesigned after IDEA's**: collapsible repository rows, the selected commit's files as a folder tree, and Push with a dropdown that holds Force Push.
- **Git Log redesigned after IntelliJ IDEA**: ref labels with tag icons on the right of the subject (yellow = current branch, green = local, purple = remote, orange = tag; a local branch and its remote twin show as "origin & main"), relative times ("8 minutes ago", "Today 12:18"), no Actions column (right-click opens the menu at the pointer; Shift+F10 / the Menu key from the keyboard), greyed merge commits, a compact filter bar (one "Text or hash" search box, then User / Date / Path chips), and a branch tree with a "Branch or tag" search, HEAD (current branch), Local, Remote grouped by remote, and Tags.
- **Search the Git Log by commit hash** (full or abbreviated).
- **Commit details like IDEA**: a changes tree on top (repository → folder chains joined into one row → files, with file counts; names colored by change type), the message, hash, author and time below, and "In N branches: …".
- **Faster**: when the git on PATH is a wrapper (for example git-ai), read-only Git commands use Git for Windows directly (about 90 ms instead of 250 ms per call here); commits, merges, checkouts and pushes still use the git on PATH. Setting `branchwork.git.readPath`.
- **Progress for every Git operation**: a spinner in the status bar while a commit, merge, pull, push, checkout or update runs.
- **No confirmation for safe operations**, like IDEA: create branch, checkout, a merge or fast-forward with nothing to stash. Rebase, reset, force push, deletes and anything that must stash your changes still ask. Setting `branchwork.confirm.safeOperations`.
- **Git Log: draggable dividers** between Branches, the commit list and the commit details, like IDEA. Drag, use the arrow keys, or double-click to restore the default; the widths are remembered.
- **Commit options Author and Sign-off**: commit as another author (`Name <email>`, with suggestions from the repository's history) and add a `Signed-off-by` trailer.
- **Git Log: Undo Commit** (newest commit only; its changes stay in the working tree and index; warns when it is already pushed) and **Compare with Local**.
- **Git Stashes: Unstash as New Branch** (`git stash branch`: a new branch where the stash was made, staging restored, the stash dropped) and **Clear All Stashes**.
- **Worktrees: Remove Worktree** (never the main or the current one; asks again before removing one with changes) and **Prune** for stale entries.
- **Update Project: Reset to the Remote Branch**, after a second confirmation that names how many local commits each repository drops; the old tip is kept under `refs/branchwork/backup/`, and local file changes are kept (`git reset --keep`).
- **Compare window viewer settings**: whitespace policy (do not ignore / trim / ignore) and a **unified viewer** next to side-by-side.
- **Push dialog for several repositories**, like IDEA: every open repository with outgoing commits, each with its own checkbox and destination; Push sends all checked ones and reports each result.
- **Merge Revisions window: × ignores a side's change** and **Neither** keeps the common ancestor.
- **Branches popup: Show Diff with Working Tree**, and **annotations open their commit** from the hover.
- **Rollback…** (IntelliJ IDEA semantics) for one or many changed files, from the Changes view and the commit form: modified, staged, deleted and renamed files return to HEAD; added files leave version control but stay on disk. A copy of every current version is saved first.
- **Open File**, **Reveal in Explorer View** and **Reveal in File Explorer** on changed files, folders and repositories, plus a native right-click menu on the commit form's file rows.
- Screenshots in the READMEs, rendered from the real UI with a fictional demo project (`npm run screenshots`).

### Changed
- **Update Project now works like IntelliJ IDEA's**: it updates the repositories you tick in a picker (all by default; the choice is remembered per workspace), each current branch from its own upstream. It can also fast-forward the other local branches, e.g. `master` while `feature` is checked out (`branchwork.update.otherBranches`, IDEA's branch *Update*; one fetch per remote, compare-and-swap ref update, diverged branches are left alone). One dialog lists each repository and its upstream and offers **Merge** or **Rebase** (`branchwork.update.method` sets the default). Each upstream is fetched, then the branch is fast-forwarded, or merged/rebased when it also has local commits (previously a diverged branch was refused). A progress notification is shown while fetching, and a summary names every repository (updated, up to date, skipped and why, conflicts), with details in the *Branchwork Git* output channel. Unsaved files in those repositories are saved first.
- **Annotate with Git Blame** (editor context menu, Git menu): author and date for every line in the gutter, shaded by age, with the commit on hover; edits clear it. **Tags…**: new annotated or lightweight tag at HEAD, push a tag, delete it locally or on the remote. **Manage Remotes…**: add, rename, change URL, remove (credentials in URLs are never shown). **Create Patch…** from local changes and **Apply Patch…** (checked first, --3way fallback). **New Worktree…** with a new or existing branch.
- **File history and comparisons, like IDEA**: Git: Show History (editor and Explorer context menus) lists the commits that changed a file, following renames, with Show Diff (that commit's change), Compare with Local (editable) and Get This Version. Git: Compare with Branch… compares the file on any branch with the local file. Git: Compare with Revision… opens the history to choose a commit.
- **Branch popup like IDEA**: local branches get Rename… and Delete (an unmerged branch asks again before forcing); remote branches get Checkout (a new local branch that tracks it), Pull into Current Using Merge / Using Rebase, and Delete Remote Branch…; the current branch gets Push…, Pull…, New Branch from Here…, Rename… and Show in Git Log.
- **IDEA's Pull dialog**: repository (multi-repository projects), remote, the branch to pull (default: the tracked one; any branch can be typed), and Modify options --rebase, --ff-only, --no-ff, --squash, --no-commit, --no-verify (contradicting options are disabled). Local changes are handled like Update Project; conflicts lead to the Conflicts dialog.
- **IDEA's Push dialog** (Ctrl+Shift+K, Commit and Push): remote and branch (editable, a new branch is created and can become the upstream), outgoing commits with the files of the selected one, Push Tags (current branch / all), Push, and Force Push with --force-with-lease against the remote tip that was shown. A diverged branch is explained and only Force Push is offered. `branchwork.push.dialog` = `compact` keeps the previous single confirmation.
- **Update Info, like IDEA**: after Update Project a window lists the commits that arrived in each repository (newest first) and the files of the selected commit; double-click a file for a read-only IDEA-style comparison before and after. Opens automatically (`branchwork.update.showInfo`) and from the summary's View Incoming Commits.
- **IDEA's Conflicts dialog**: Resolve Conflicts lists every conflicted file with what each side did (modified / added / deleted), and offers Accept Yours, Accept Theirs (including a side that deleted the file) and Merge… (the three-pane window) for the selected files, plus Continue, Skip (rebase, cherry-pick, revert) and Abort for the operation in progress. The Git menu shows the operation in progress at the top.
- **Shelf like IDEA**: expand a shelf to see its files; click one for a diff preview (before shelving ↔ shelved version). Restore Shelf asks which files to restore (partial unshelve), or restores one file from its row; the shelf is kept.
- **Git Log: New Tag Here… and Create Patch…** on any commit (annotated or lightweight tag; mail-style patch with author and message).
- **Amend and commit message history, like IDEA**: an Amend checkbox under the message fills in the last commit's message; Amend Commit replaces the last commit (message only when no file is checked, or with the checked files and partial changes) and warns first if that commit is already pushed. The message history (Ctrl+M) lists recent messages of this workspace and the branch.
- **Partial commit, like IDEA**: in Show Diff of a modified file, each change has a checkbox and each changed line has its own; only the checked lines are committed (a change box is half-ticked when only some of its lines are chosen). The file row shows "partial 2/3". The commit is built in a scratch index (normal hooks run) and working files are never touched; the unchecked changes stay as local changes. If the file changed after choosing, the commit is refused.
- **IDEA-style Merge Revisions window**: Yours · Result (editable) · Theirs, each side colored against the common ancestor (blue = modified, green = added, grey = deleted) and conflicts in red; » / « arrows take a side into the result (the other arrow afterwards appends it), Both, Accept Yours / Accept Theirs for the whole file, Apply All Non-Conflicting Changes, F7 / Shift+F7 between conflicts, conflicts-left counter, Chinese UI.
- **Show Diff in the commit panel uses the IDEA-style compare window**: HEAD on the left, your file on the right (editable, » reverts a change to HEAD, Save). `branchwork.diff.viewer` = `editor` restores the built-in diff editor.
- **IDEA-style compare window**: blue = modified, green = added, grey = deleted, changed words highlighted, unchanged fragments collapsed, line numbers, F7 / Shift+F7 between differences, a **«** arrow per change to take it into your file, Undo, Save (Ctrl+S, refused if the file changed on disk or has unsaved editor edits) and Open in Editor. Used when you double-click a file in the untracked-files dialog. Untracked file names are shown red like in IDEA.
- **IDEA's "Untracked Files Preventing Merge" dialog**: when a merge, rebase, checkout or update would overwrite untracked files (for example a build-generated version file that someone committed), a dialog lists them in a tree grouped by repository, module and folder (Group By, Expand / Collapse All). **Delete** moves the selected files to the Recycle Bin / Trash, double-click compares a file with the incoming version, and **Move Aside and Continue** keeps a copy in `.git/branchwork-untracked/<time>/`. Once no file is in the way, the operation runs again.
- **Branch popup actions use IDEA's names**: Checkout, **Update** (fetch and fast-forward a branch that is not checked out), **Update 'master', then Merge into 'feature'**, Merge 'x' into 'y', Rebase 'y' onto 'x', Compare. Merge warns when the local branch is behind its upstream.
- **Update Project, Pull, merge, rebase and switch work with local changes**, like IDEA: changes in files the operation does not touch stay in place (staging included); tracked changes in files it touches are stashed and re-applied (`--autostash`), and a conflicting re-apply keeps your version in the stash list. An untracked or ignored file in the way stops the operation before anything changes. Previously any local change blocked these operations.
- **Show Diff** now opens your real working file on the right side, so you can edit it in the diff.
- Faster on Windows: opening a diff needs half the Git calls; inline blame computes the whole file once per edit, so moving the cursor runs no Git; user-triggered reads get a reserved slot ahead of background refreshes; returning to the window refreshes local status at most every 4 s and no longer reloads history.
- README rewritten around the main use: IntelliJ IDEA's Git workflow for VS Code, Cursor and Kiro.

- Git Log: the branch pane is called **Branches** (as in IDEA), and the toolbar shows which repository the log is for.

### Fixed
- Git Log no longer shows "The log changed. Review the current view before trying again." after an update or any other refresh; superseded selection and paging requests are dropped silently.
- CI on Windows (CRLF checkouts, slow PowerShell helper start-up) and macOS (`/var` symlinked temp directory).

## [0.4.0] - 2026-12-09

First public release.

### Added
- Commit form as the first **Git Workbench** view: check files, write a multiline message, then **Commit** or **Commit and Push…** on one screen. The same form can open in an editor tab (**Open Commit Dialog…**) and shares checks and drafts with the sidebar.
- Double-click (or Enter) on a file name in the commit form opens its HEAD ↔ working-tree diff, like the Changes view.
- English and Simplified Chinese for command, view and panel names (follows the editor display language), and a `branchwork.language` setting (`auto` / `en` / `zh-cn`) for the commit form.
- Git Log filters with selectable **Author**, **Date** (Today, Yesterday, Last 7 / 30 days, custom calendars) and **Path** (snapshot browser); structured commit details with subject, body, merge-request reference, author, local time, comparison parent and colour-coded changed files.
- Changes grouped by repository with stable colours, branch and path; tracked and unversioned groups; matching status colours for file names and icons.
- Grouped **Git** menu, status-bar branch with ahead/behind counts, previewed non-force Push, Fetch, fast-forward Pull and Update Project.
- Native Git stashes, local lightweight tags, worktree list and clone hand-off.
- Extension icon, Apache-2.0 `LICENSE`, `NOTICE`, contributing and security guides, issue templates, CI and tag-driven release workflow.

### Changed
- License changed from MIT to **Apache License 2.0**.
- The bottom panel is titled **Git Workbench**, the same as the sidebar.
- An ordinary commit no longer asks for a second confirmation; it still asks when a checked file has different staged and unstaged versions.

### Fixed
- Native Git decorations no longer colour folder names green or modified file names yellow in the Changes view.
- Creating a stash that includes untracked files now really removes them from the working tree.
- Windows test reliability: serial test execution, retries for process start-up failures of read-only Git commands, private temporary directories.

## [0.2.0] - 2026-12-08 (internal)

- Multi-repository Changes view, multiline commit composer, Log author/date/path filters, Git menu, Push/Fetch/Pull, stashes, tags and worktrees.

## [0.1.0] - 2026-12-08 (internal)

- Checkbox commits, changelists, shelves, Git Log graph with history actions and interactive rebase, three-pane merge, inline blame, local history, branches popup, IDEA shortcuts.

[Unreleased]: https://github.com/chaosudemeimei/jetchange/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/chaosudemeimei/jetchange/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/chaosudemeimei/jetchange/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/chaosudemeimei/jetchange/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/chaosudemeimei/jetchange/compare/v0.4.0...v1.0.0
[0.4.0]: https://github.com/chaosudemeimei/jetchange/releases/tag/v0.4.0
