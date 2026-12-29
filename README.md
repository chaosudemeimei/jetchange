[English](./README.md) | [简体中文](./README.zh-CN.md)

<p align="center"><img src="media/icon.png" width="96" alt="JetChange icon"></p>

<h1 align="center">JetChange</h1>

<p align="center"><b>The IntelliJ IDEA Git workflow for VS Code, Cursor and Kiro.</b><br>
Commit tool window with checkboxes and changelists, Shelf, the Git Log graph, the three-pane merge window, Update Project, IDEA's Push and Pull dialogs, the branches popup and IDEA's shortcuts, in the editors built on VS Code.</p>

<p align="center">
  <a href="https://github.com/chaosudemeimei/jetchange/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/chaosudemeimei/jetchange?color=7B3FE4"></a>
  <a href="https://github.com/chaosudemeimei/jetchange/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/chaosudemeimei/jetchange/actions/workflows/ci.yml/badge.svg"></a>
  <a href="./LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg"></a>
  <img alt="VS Code 1.90+" src="https://img.shields.io/badge/VS%20Code-1.90%2B-007ACC">
  <img alt="Cursor" src="https://img.shields.io/badge/Cursor-supported-000000">
  <img alt="Kiro" src="https://img.shields.io/badge/Kiro-supported-7B3FE4">
  <img alt="Runtime dependencies: 0" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen">
  <img alt="Languages: English, Simplified Chinese" src="https://img.shields.io/badge/UI-English%20%7C%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-orange">
</p>

<p align="center"><img src="docs/images/where-jetchange.png" alt="JetChange in VS Code: Commit view in the sidebar, Git Log in the bottom panel, Git buttons in the editor title and the status bar"></p>

<p align="center"><a href="https://marketplace.visualstudio.com/items?itemName=chaosudemeimei.jetchange"><b>VS Code Marketplace</b></a> · <a href="https://open-vsx.org/extension/chaosudemeimei/jetchange"><b>Open VSX (Kiro, Cursor)</b></a> · <a href="https://github.com/chaosudemeimei/jetchange/releases/latest">.vsix download</a> · <a href="#quick-start">Quick start</a> · <a href="#where-is-it-intellij-idea--jetchange">Where is it?</a> · <a href="#keyboard-shortcuts">Shortcuts</a> · <a href="CHANGELOG.md">Changelog</a></p>

---

## Contents

- [Why JetChange](#why-jetchange)
- [Where is it? IntelliJ IDEA → JetChange](#where-is-it-intellij-idea--jetchange)
- [Quick start](#quick-start)
- [Feature tour](#feature-tour)
  - [Commit tool window](#1-commit-tool-window)
  - [Show Diff and partial commit](#2-show-diff-and-partial-commit)
  - [Changelists, Shelf and Stash](#3-changelists-shelf-and-stash)
  - [Git Log](#4-git-log)
  - [File history, Blame and comparisons](#5-file-history-blame-and-comparisons)
  - [Update Project and Update Info](#6-update-project-and-update-info)
  - [Push, Pull and Fetch](#7-push-pull-and-fetch)
  - [Branches popup](#8-branches-popup)
  - [Conflicts and the three-pane merge window](#9-conflicts-and-the-three-pane-merge-window)
  - [Find lost commits (Reflog)](#10-find-lost-commits-reflog)
  - [Tags, remotes, patches, worktrees, clone](#11-tags-remotes-patches-worktrees-clone)
  - [Local History](#12-local-history)
  - [Git menu, editor button and status bar](#13-git-menu-editor-button-and-status-bar)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Settings](#settings)
- [JetChange, built-in Git and IntelliJ IDEA compared](#jetchange-built-in-git-and-intellij-idea-compared)
- [Safety](#safety)
- [Performance](#performance)
- [Privacy](#privacy)
- [Upgrading from Branchwork / Git Workbench](#upgrading-from-branchwork--git-workbench)
- [FAQ](#faq)
- [Limits and roadmap](#limits-and-roadmap)
- [Feedback and contact](#feedback-and-contact)
- [Build from source](#build-from-source)
- [Related projects](#related-projects) · [License](#license)

## Why JetChange

Many developers spent years in IntelliJ IDEA, WebStorm, PyCharm, GoLand or Android Studio and now write code in an AI editor such as Cursor or Kiro, or in VS Code with an AI extension. Those editors are all built on VS Code, so they share its Git UI:

- A **staging area** (`git add`) instead of checking the files you want to commit.
- One flat **Source Control** list, and no changelists or Shelf.
- No **Git Log** window with a graph, filters and commit details.
- No **three-pane merge window**, no **Update Project**, no **Push dialog** that shows the outgoing commits.
- Different shortcuts: `Ctrl+K` and `Alt+9` do nothing Git-related.

JetChange puts the IDEA workflow back. It uses IDEA's names, layout and shortcuts, so muscle memory keeps working: `Ctrl+K` commits the checked files, `Ctrl+Shift+K` pushes, `Ctrl+T` updates the project and `Alt+9` opens the log.

It is a normal VS Code extension. One `.vsix` file works in **VS Code, Cursor, Kiro, VSCodium, Windsurf** and other editors on VS Code API 1.90 or newer. It calls the `git` on your PATH, needs no account, sends no telemetry and has no runtime dependencies. It runs next to the built-in Git extension, and you don't have to turn anything off.

## Where is it? IntelliJ IDEA → JetChange

The two pictures show the same project. **Matching numbers mark matching places.** Both use a fictional demo project.

<table>
<tr><th>IntelliJ IDEA (new UI)</th><th>VS Code / Cursor / Kiro with JetChange</th></tr>
<tr><td><img src="docs/images/where-idea.png" alt="IntelliJ IDEA layout with numbered places"></td><td><img src="docs/images/where-jetchange.png" alt="JetChange layout with the same numbers"></td></tr>
</table>

| # | In IntelliJ IDEA | In JetChange | Shortcut (Windows / Linux · macOS) |
| --- | --- | --- | --- |
| 1 | **Commit** tool window button on the left | **JetChange** icon in the Activity Bar (left edge) | — |
| 2 | Commit tool window: Changes, Unversioned Files, message, Commit / Commit and Push | **Commit** view at the top of the JetChange sidebar, same layout | `Ctrl+K` · `Cmd+K` |
| 3 | **Shelf** tab, changelists | **Changes by Repository** and **Shelves** views under the Commit view | — |
| 4 | Main menu **Git** | **Git** button in the editor title bar (top right of every open file) | ``Alt+` `` · `Ctrl+V` |
| 5 | Inline blame / **Annotate with Git Blame** | Blame on the current line; right-click → **Git: Annotate with Git Blame** | — |
| 6 | **Git** tool window | **JETCHANGE** tab in the bottom panel | `Alt+9` · `Cmd+9` |
| 7 | **Log** tab: branches, graph, filters, changed files | **Git Log** in that tab, same three panes | `Alt+9` · `Cmd+9` |
| 8 | VCS Operations popup | **⑂ Git** in the status bar: the grouped Git menu | ``Alt+` `` · `Ctrl+V` |
| 9 | Branch widget in the toolbar / status bar | **⑂ branch ↑ahead ↓behind · repository** in the status bar: the branches popup | ``Ctrl+Shift+` `` |

More actions you know from IDEA:

| In IntelliJ IDEA | In JetChange |
| --- | --- |
| Commit dialog (in a window) | Git menu → **Open Commit Dialog…** (the same form in an editor tab) |
| Show Diff (`Ctrl+D`) | Double-click a changed file, or `Ctrl+D` / `Enter` on it |
| Rollback (`Ctrl+Alt+Z`) | Right-click a changed file → **Rollback…**, or `Ctrl+Alt+Z` |
| Jump to Source (`F4`) | Right-click → **Open File (Jump to Source)**, or the inline icon |
| Update Project (`Ctrl+T`) | `Ctrl+T`, or Git menu → **Update Project…** |
| Push (`Ctrl+Shift+K`) | `Ctrl+Shift+K`, or **Commit and Push…** |
| Git → Show History | Right-click a file in the editor or the Explorer → **Git: Show History** / **Show Git History** |
| Git → Show History for Selection | Select lines → right-click → **Show Git History for Selection** |
| Git → Compare with Branch / Revision | Right-click → **Git: Compare with Branch…** / **Git: Compare with Revision…** |
| Resolve Conflicts | The conflict count in the status bar, or Git menu → **Resolve Conflicts…** |
| Git → Uncommitted Changes → Shelve Changes | Commit view toolbar / Changes view → **Shelve Checked Files…** |
| Git → Uncommitted Changes → Stash / Unstash | Git menu → **Git Stashes…** |
| Local History → Show History | Editor title or right-click → **Show Local History** |
| Settings → Version Control → Git | Settings → search `jetchange` |

## Quick start

1. **Install from the store.** Open Extensions (`Ctrl+Shift+X`), search for **JetChange** and click Install.
   - **Kiro, Cursor, VSCodium, Windsurf:** from [Open VSX](https://open-vsx.org/extension/chaosudemeimei/jetchange).
   - **VS Code:** from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=chaosudemeimei.jetchange). Search can take a day to list a new extension; use this link until then.
   - **Or install the file:** download `jetchange-<version>.vsix` from [Releases](https://github.com/chaosudemeimei/jetchange/releases/latest), then Extensions → `…` → **Install from VSIX…**. From a terminal: `code --install-extension jetchange-<version>.vsix` (use `cursor` or `kiro` instead of `code`).
2. Reload the window when asked, then open a folder that contains a Git repository (or several).
3. Click the **JetChange** icon in the Activity Bar. The **Commit** view lists your changes; the **Git Log** opens in the bottom panel.
4. Check the files you want, type a message and press **Commit** (`Ctrl+Enter` in the message box), or **Commit and Push…**.

Requirements: an editor on VS Code API 1.90 or newer, and Git on PATH (2.38 or newer for interactive rebase). JetChange only works in trusted local folders (Restricted Mode turns it off).

> **Tip:** If you don't use the built-in Source Control view any more, right-click its Activity Bar icon → **Hide**. Both can stay installed.

## Feature tour

All screenshots come from JetChange's real UI code, filled with a fictional demo project (`npm run screenshots`).

### 1. Commit tool window

<p align="center"><img src="docs/images/commit-form.png" width="400" alt="Commit form"></p>

- **Commit without staging.** Check the files you want and press **Commit** or **Commit and Push…**. You never run `git add`. Unchecked files and their staging are left as they are.
- **IDEA's layout.** A slim toolbar (repository and worktree, branch · changelist, Group by Directory, Expand / Collapse All, Open in Tab), then **Changes** and **Unversioned Files** groups, each with a check-all box. Files are shown as name + grey folder + a one-letter status (A, M, D, R) in IDEA's colours. Ignored files stay hidden.
- **All repositories in one form.** With several repositories open, pick **All repositories** in the worktree picker. Every repository's changes appear in one list, grouped by repository, each with its own check-all box. Commit makes one commit per repository, one after another.
- **Amend** (*Amend*, Chinese *修改上次提交*): fills in the last commit's message and replaces that commit. It warns first if that commit is already pushed.
- **Commit message history** (`Ctrl+M`, or **History**): recent messages of this workspace and branch.
- **Commit type dropdown** (Conventional Commits): feat, fix, docs, style, refactor, test, chore, each with its meaning. It writes `type(scope): ` at the start and keeps a scope you already typed. An empty scope (`fix(): x`) is committed as `fix: x`.
- **Subject counter**: *Subject n/50* turns orange past 50 characters.
- **Author and Sign-off** behind ⚙: commit as another author (`Name <email>`, with suggestions from history), and add a `Signed-off-by` trailer.
- **Before Commit checks** (IDEA): unsaved checked files are offered **Save and Commit**. The lines the commit *adds* are checked for leftover conflict markers, debug output (`console.log`, `System.out.println`, `printStackTrace()`, `debugger`…) and TODO/FIXME. Each finding is listed with file and line before **Commit Anyway**. Code that was already committed is not reported.
- **More Before Commit options** (all off by default, `jetchange.commit.*` in Settings): `reformat` runs the editor's formatter on the checked files (IDEA's *Reformat code*), `optimizeImports` organizes their imports (*Optimize imports*), `checkProblems` asks when the checked files have errors, or errors and warnings, that the editor already knows (*Analyze code*), and `beforeCommitCommand` runs a command such as `npm test` or `mvn -q compile` first, so a failing build or test can stop the commit (or you choose **Commit Anyway**). The command can be cancelled, has a timeout, and can only be set in your *user* settings, so a repository can never make your editor run a command.
- **Draggable divider** between the file list and the message (drag, arrow keys, double-click to reset). The height is remembered.
- **Open Commit Dialog…** opens the same form in an editor tab when you want more room. Checks and drafts are shared with the sidebar.
- **Right-click a file**: Show Diff, Open File (Jump to Source), Rollback…, Reveal in Explorer View, Reveal in File Explorer. The **Changes by Repository** view adds Move to Changelist… and Add to .gitignore….
- **IDEA file icons**: Java files show IDEA's class icons (C class, I interface, E enum, exception, test, abstract, Kotlin K). Other files get a type badge (TS, JS, XML, Maven, Gradle, JSON, YAML…). Folders show their role (module, sources root, test root, resources). Kinds are guessed from file names; file contents are not read.

**Rollback…** follows IDEA: modified, staged, deleted and renamed files go back to HEAD; added files leave version control but stay on disk. A copy of every current version is saved first.

### 2. Show Diff and partial commit

<p align="center"><img src="docs/images/commit-diff-en.png" alt="IDEA-style compare window with a checkbox per change and per line"></p>

- Double-click a changed file (or `Ctrl+D` / `Enter`) for **IDEA's compare window**: HEAD on the left, **your real file on the right**, and you can edit it there.
- Colours like IDEA: blue = modified, green = added, grey = deleted. Changed words are highlighted and unchanged parts are folded.
- `F7` / `Shift+F7` jump between differences. **»** takes a change from HEAD into your file. **Undo** and **Save** (`Ctrl+S`) are in the toolbar. Saving is refused if the file changed on disk or has unsaved edits in another editor.
- **Partial commit**: each change has a checkbox, and so does each changed line. Only the checked lines are committed; the file row then shows *partial 2/3*. The commit is built in a scratch index (normal hooks run), and your working file is never touched.
- **Viewer settings**: side-by-side or **unified** viewer, the whitespace policy (do not ignore / trim / ignore), and **Wrap long lines** (remembered) so long lines are not clipped.

<p align="center"><img src="docs/images/compare-unified-en.png" alt="Unified viewer"></p>

`jetchange.diff.viewer` = `editor` switches back to the editor's own diff. Binary, very large, deleted and non-UTF-8 files always use the editor's diff.

### 3. Changelists, Shelf and Stash

- **Changelists**: group unrelated work, switch the active list, move files between lists, **rename** or **delete** a list (its files go back to Default), and commit one list at a time. The Commit view's toolbar shows the active list.
- **Shelf** (IDEA): **Shelve Checked Files…** or **Shelve All Changelists…** puts changes aside and removes them from the working tree. In the **Shelves** view, expand a shelf to see its files; click one for a diff preview. **Restore Shelf (Keep Copy)…** asks which files to restore (partial unshelve), or restores one file from its row. The shelf is kept until you delete it.
- Shelves are stored as Git refs in your repository (`refs/branchwork/shelves/…`), so they survive editor reinstalls.
- **Git Stashes…**: create a stash (optionally with untracked files), preview it, **Apply and Keep**, **Drop This Stash**, **Unstash as New Branch** (`git stash branch`: a new branch where the stash was made, staging restored) and **Clear All Stashes**.

### 4. Git Log

<p align="center"><img src="docs/images/git-log.png" alt="Git Log with graph, filters and commit details"></p>

The bottom panel tab **JETCHANGE** (`Alt+9`) holds IDEA's Log in three panes:

**Branches (left)**
- *Branch or tag* search, then HEAD (current branch), Local, Remote grouped by remote, and Tags.
- Click a branch to show only its history. **Ctrl/Cmd+click** several branches to see them together. `Escape` goes back to all refs.

**Commit list (middle)**
- A coloured **commit graph**, like IDEA's.
- **Ref labels** on the right of the subject, with tag icons: yellow = current branch, green = local, purple = remote, orange = tag. A local branch and its remote twin are joined as *origin & main*.
- **Your own commits in bold** (author e-mail equals the repository's `user.email`). Merge commits are grey. Times are relative (*8 minutes ago*, *Today 12:18*).
- **Filters**: one *Text or hash* box (full or short hash), **User** (pick authors), **Date** (Today, Yesterday, last 7 / 30 days, a custom range) and **Path** (pick folders or files). Filters can be combined and are shown as removable chips.
- **Find in history by code** (`{ }` next to the search box, `git log -S`): finds the commits that added or removed a piece of code, not only words in messages. It takes about a second on a repository with years of history.
- **Several repositories at once**: Repository → choose several. Commits are merged newest first, with a coloured stripe per repository.
- Only the rows on screen are drawn, so a log with thousands of commits stays smooth.

**Commit details (right)**
- The changes as a tree: repository → **module** (with its path in grey) → joined folder chain → files with IDEA icons and counts, coloured by change type. Click a file for its diff.
- Subject, body, merge-request reference, hash, author, local time, parents (choose which parent to compare with), *In N branches: …*, and the commit's refs with tag icons.

**Right-click a commit** (or `Shift+F10` / the Menu key)
- **Copy Revision Number**, **Checkout** (detached HEAD), **New Branch Here…**, **New Tag Here…** (annotated or lightweight).
- **Cherry-Pick…**, **Revert Commit…**.
- **Reset: Soft… / Mixed… / Hard…** of the current branch to that commit.
- **Undo Commit…** (newest commit only; its changes stay in the working tree and index; warns if it is already pushed).
- **Interactive Rebase From Here…**: IDEA's dialog to pick, reword (edit the message), squash, fixup, drop and reorder commits, with checks before it starts.
- **Compare with Local…** and **Create Patch…** (mail-style, with author and message).

All dividers can be dragged, and their widths are remembered. The Log opens once at startup (`jetchange.log.openOnStartup`).

### 5. File history, Blame and comparisons

<p align="center"><img src="docs/images/history-en.png" alt="File history"></p>

- **Git: Show History** (right-click in the editor or the Explorer): the commits that changed a file, following renames. Each has **Show Diff** (that commit's change), **Compare with Local** (editable) and **Get This Version**.
- **Show Git History** opens the Git Log filtered to that file. With lines selected, **Show Git History for Selection** lists only the commits that touched those lines (`git log -L`).
- **Git: Compare with Branch…** compares the file on any branch with your local file. **Git: Compare with Revision…** lets you pick a commit.
- **Show Git History works on folders too**: right-click a folder in the Explorer.
- **Browse Files at Revision…** (Git menu → Changes and History): pick a branch, tag or commit id, then open any file as it was there, read-only (IDEA's *Show repository at revision*).
- **Inline blame** on the current line: author, time and subject. Hover for the full commit with **Open commit diff** and **Show in Git Log**.
- **Git: Annotate with Git Blame**: author and date for every line in the gutter, shaded by age, with the commit on hover. Click an annotation to open its commit.

### 6. Update Project and Update Info

`Ctrl+T` works like IDEA's **Update Project**:

1. Pick the repositories to update (all by default; the choice is remembered per workspace).
2. Each repository is fetched. Then its **current branch** is brought up to date with **its own upstream** (feature ← origin/feature): fast-forward, or **Merge** / **Rebase** when it also has local commits (`jetchange.update.method`; the dialog always offers both).
3. Optionally, other local branches such as `master` are fast-forwarded too (IDEA's branch *Update*; `jetchange.update.otherBranches`). They are never merged, rebased or reset.
4. Your local changes stay. Files the update doesn't touch keep their changes and staging. Tracked files it does touch are stashed and re-applied (*Using Stash*). If re-applying conflicts, your version stays in the stash list.
5. A summary lists every repository: updated, up to date, skipped and why, or conflicts. Details are in the *JetChange* output channel.

<p align="center"><img src="docs/images/updateinfo-en.png" alt="Update Info"></p>

**Update Info** (IDEA's tab) then lists the commits that arrived in each repository, newest first, with the files of the selected commit. Double-click a file for a before/after comparison. It opens automatically (`jetchange.update.showInfo`) or from the summary's *View Incoming Commits*.

**Untracked Files Preventing Merge** (IDEA's dialog): when a merge, rebase, checkout or update would overwrite untracked files, nothing changes yet. A dialog lists them in a tree grouped by repository, module and folder. You can **Delete** them (to the Recycle Bin / Trash), double-click to compare one with the incoming version, or **Move Aside and Continue** (a copy is kept under `.git/branchwork-untracked/<time>/`).

<p align="center"><img src="docs/images/untracked.png" width="560" alt="Untracked Files Preventing Merge"></p>

**Reset to the Remote Branch** is offered when you really want to drop your local commits. It asks twice and names how many commits each repository drops. The old tip is kept under `refs/branchwork/backup/`, and local file changes are kept (`git reset --keep`).

### 7. Push, Pull and Fetch

<p align="center"><img src="docs/images/push-en.png" alt="Push dialog for several repositories"></p>

**Push** (`Ctrl+Shift+K`, or **Commit and Push…**) opens IDEA's Push dialog:
- Every repository with outgoing commits, each with its own checkbox and target (remote : branch, editable). A new branch is created on the remote and can become the upstream.
- The outgoing commits, and the files of the selected commit as a folder tree.
- **Push Tags** (current branch / all).
- **Push** never forces. **Force Push** is in the button's dropdown and uses `--force-with-lease` against the remote tip you were shown. A diverged branch is explained.
- The dialog compares with the last-fetched remote branch, as IDEA does, so it opens in about a second. While pushing it shows the step (*Pushing dev → origin/dev…*) and the elapsed time, and a second click does nothing.

<p align="center"><img src="docs/images/pull-en.png" width="560" alt="Pull dialog"></p>

**Pull…** is IDEA's Pull dialog: repository, remote, the branch to pull (default: the tracked one; any branch can be typed) and the options `--rebase`, `--ff-only`, `--no-ff`, `--squash`, `--no-commit`, `--no-verify`. Options that contradict each other are disabled. Local changes are handled like Update Project, and conflicts lead to the Conflicts dialog.

**Fetch** updates the tracking refs. **Background fetch** (`jetchange.git.autofetchMinutes`, default 15) fetches every remote quietly and updates the ahead/behind counts; failures are only logged.

### 8. Branches popup

``Ctrl+Shift+` `` or a click on the branch in the status bar opens IDEA's branches popup, with IDEA's action names:

- **Current branch**: Push…, Pull…, New Branch from Here…, Rename…, Show in Git Log.
- **Merge into Current… with several repositories open**: first pick the repository (folder name, full path and current branch are shown), then pick the source branch. The current checked-out branch is the target. `master` appears first when available, then `main`; neither is merged unless you choose it. The same repository picker is used for **New Branch…**, **Rebase Current onto…** and **Git Stashes…**.
- **Local branch**: Checkout, **New Branch from 'X'…**, **Checkout and Rebase onto 'current'**, Compare with Current, **Show Diff with Working Tree**, **Update** (fetch and fast-forward a branch that isn't checked out), **Update 'master', then Merge into 'feature'**, Merge 'X' into 'current', Rebase 'current' onto 'X', **New Worktree from 'X'…**, **Track Branch…**, Rename…, Delete (an unmerged branch asks again).
- **Remote branch**: Checkout (a new local branch that tracks it), Pull into Current Using Merge / Using Rebase, Compare, Delete Remote Branch….
- Merge warns when the local branch is behind its upstream.

Safe operations (new branch, checkout, a merge with nothing to stash) run without asking, as in IDEA (`jetchange.confirm.safeOperations`). Rebase, reset, force push, deletes and anything that must stash your changes always ask.

### 9. Conflicts and the three-pane merge window

<p align="center"><img src="docs/images/conflicts-en.png" width="560" alt="Conflicts dialog"></p>

**Resolve Conflicts** (IDEA's Conflicts dialog) lists every conflicted file with what each side did (modified / added / deleted). For the selected files: **Accept Yours**, **Accept Theirs** (also when a side deleted the file) or **Merge…**. It also offers **Continue**, **Skip** (rebase, cherry-pick, revert) and **Abort** for the operation in progress. The Git menu shows the operation in progress at the top.

<p align="center"><img src="docs/images/merge.png" alt="Three-pane merge window"></p>

The **Merge Revisions** window: Yours · Result (editable) · Theirs, each side coloured against the common ancestor, with conflicts in red.
- **»** / **«** take a side into the result (the other arrow afterwards appends the second side). **×** ignores a side's change. **Both** and **Neither** (keep the ancestor) are there too.
- **Accept Yours** / **Accept Theirs** for the whole file, **Apply All Non-Conflicting Changes**.
- `F7` / `Shift+F7` between conflicts, and a counter of conflicts left.

### 10. Find lost commits (Reflog)

Git menu → **Find Lost Commits (Reflog)…** shows where HEAD has been, newest first, with Git's description of each move. Commits that no branch, tag or remote branch contains any more are marked ⚠. For a picked commit: **New Branch Here** (the safe way back), **Compare with Local**, **Reset Current Branch Here** (`git reset --keep`, refuses if a local change would be lost) or **Copy Revision Number**. Use it after a wrong reset, rebase, amend or a deleted branch.

### 11. Tags, remotes, patches, worktrees, clone

- **Tags…**: a new annotated or lightweight tag at HEAD (or at any commit from the Log), push a tag, delete it locally or on the remote.
- **Manage Remotes…**: add, rename, change URL, remove. Credentials in URLs are never shown.
- **Create Patch…** from local changes or from a Log commit (mail-style with author and message), and **Apply Patch…** (checked first, with a `--3way` fallback).
- **Worktrees…**: list, open, **New Worktree…** (new or existing branch), **Remove Worktree** (never the main or current one; asks again if it has changes) and **Prune**.
- **Clone Repository with Git…** hands off to the editor's clone flow.

### 12. Local History

Every save keeps a private snapshot of the file in the workspace storage, outside your repository. **Show Local History** (editor title or right-click) lists the versions; compare any of them with the current file, or restore one (the current file is backed up first). Credentials, dependencies, binaries and `.git` are always excluded. Limits are configurable (`jetchange.localHistory.*`).

### 13. Git menu, editor button and status bar

- **Git menu** (``Alt+` ``, the **⑂ Git** status bar item, or the **Git button in the editor title bar**): IDEA's VCS popup, grouped into Commit, Remote, Branches and Tags, Changes and History, Patches and Remotes, Shelf and Stash, and Repositories. Each entry shows its shortcut.
- Editors can't add a top-level menu to the menu bar, so the Git menu is a popup. The editor title button puts it one click away from any open file.
- **Status bar**: **⑂ Git** (the Git menu), **⑂ branch ↑ahead ↓behind · repository** (the branches popup), a conflict count during a merge, and a spinner while a commit, merge, pull, push, checkout or update runs.
- The branch item never disappears: its reads have a reserved Git slot and retry on failure.

- **Getting Started**: a short walkthrough (Welcome page, or *JetChange: Getting Started (for IntelliJ IDEA Users)*) shows the five things to try first.
- **First-run notice**: once, the first time a Git folder is open, JetChange says which keys it takes over and offers *Show Shortcuts* or *Turn Off Shortcuts*.
- **Feedback**: *JetChange: Report an Issue or Suggest a Feature…* opens the GitHub form with your editor, JetChange, Git and OS versions already filled in. It can also copy those details to the clipboard. Nothing is sent anywhere by JetChange itself.

**Language.** The windows, forms, messages and the Git menu are in English or Simplified Chinese. `jetchange.language` = `auto` follows the computer's language; `editor` follows the editor; `en` / `zh-cn` force one. Command, menu and walkthrough names are translated by the editor (Simplified and Traditional Chinese, Japanese and Korean) and follow its display language.

<p align="center"><img src="docs/images/git-log-zh.png" alt="Git Log in Chinese"></p>

## Keyboard shortcuts

The shortcuts follow IntelliJ IDEA's default keymap. They are active only in trusted Git workspaces, and not while a terminal or text input has focus. Turn them all off with `"jetchange.ideaShortcuts": false`.

**Global**

| Action | Windows / Linux | macOS | IDEA equivalent |
| --- | --- | --- | --- |
| Commit (focus the Commit form) | `Ctrl+K` | `Cmd+K` | Commit |
| Push… | `Ctrl+Shift+K` | `Cmd+Shift+K` | Push |
| Update Project… | `Ctrl+T` | `Cmd+T` | Update Project |
| Show Git Log | `Alt+9` | `Cmd+9` | Git tool window |
| Branches… popup | ``Ctrl+Shift+` `` | ``Ctrl+Shift+` `` | Branches |
| Git menu (VCS Operations popup) | ``Alt+` `` | `Ctrl+V` | VCS Operations popup |
| Show Diff of the selected change | `Ctrl+D` | `Cmd+D` | Show Diff |
| Rollback… (selected change, or the open file) | `Ctrl+Alt+Z` | `Cmd+Alt+Z` | Rollback |

`Ctrl+D` and `Ctrl+Alt+Z` work in the Changes view, the Commit form and (Rollback only) the open editor.

**Inside JetChange's windows**

| Where | Key | Action |
| --- | --- | --- |
| Commit message | `Ctrl+Enter` / `Cmd+Enter` | Commit |
| Commit message | `Ctrl+M` / `Cmd+M` | Commit message history |
| Commit form file list | `Enter`, `Ctrl+D` | Show Diff |
| Compare window | `F7` / `Shift+F7` | Next / previous difference |
| Compare window | `Ctrl+S` / `Cmd+S` | Save your file |
| Compare window | `Ctrl+Z` / `Cmd+Z` | Undo the last change taken |
| Merge window | `F7` / `Shift+F7` | Next / previous conflict |
| Git Log | `Shift+F10`, Menu key | Context menu of the selected commit |
| Git Log branches | `Ctrl+click` / `Cmd+click` | Show several branches |
| Git Log branches | `Escape` | Back to all refs |
| Git Log filters | `Enter` | Apply the typed author or path |
| Conflicts dialog | `↑` `↓`, `Ctrl` / `Shift` + click, `Enter` | Move, select several, Merge… |
| File history | `↑` `↓`, `Enter` | Move, Show Diff |
| Untracked files dialog | `↑` `↓` `←` `→`, `Enter`, `Delete`, `Ctrl+A` | Move, expand / compare, delete, select all |
| Any divider | Drag, `←` `→` / `↑` `↓`, `Home` / `End`, double-click or `Enter` | Resize, reset |

## Settings

Open Settings and search for `jetchange`.

| Setting | Default | What it does |
| --- | --- | --- |
| `jetchange.ideaShortcuts` | `true` | IntelliJ IDEA key bindings. `false` keeps the editor's own keys. |
| `jetchange.language` | `auto` | Language of the windows, forms and messages: `auto` (the computer's), `editor`, `en`, `zh-cn`. |
| `jetchange.commit.presentation` | `sidebar` | Where `Ctrl+K` opens the commit form: `sidebar` or `dialog` (editor tab). |
| `jetchange.commit.beforeCommitChecks` | `true` | Ask before committing added lines with conflict markers, debug output or TODO/FIXME. |
| `jetchange.commit.reformat` | `false` | Reformat the checked files with the editor's formatter before committing. |
| `jetchange.commit.optimizeImports` | `false` | Organize the imports of the checked files before committing (needs a language extension that provides it). |
| `jetchange.commit.checkProblems` | `off` | Ask when the checked files have `errors` (or `warnings`) the editor already knows. |
| `jetchange.commit.beforeCommitCommand` | `""` | A command to run before each commit, for example `npm test`. User settings only. |
| `jetchange.commit.beforeCommitCommandTimeout` | `300` | Seconds before that command is stopped. User settings only. |
| `jetchange.diff.viewer` | `idea` | Show Diff uses IDEA's compare window (`idea`) or the editor's diff (`editor`). |
| `jetchange.log.openOnStartup` | `true` | Show the Git Log once at startup (without taking focus). |
| `jetchange.inlineBlame.enabled` | `true` | Blame on the current line. |
| `jetchange.git.autofetchMinutes` | `15` | Background fetch interval in minutes; `0` turns it off. |
| `jetchange.git.readPath` | `""` | Git used for read-only commands. Empty = automatic (skips slow Git wrappers on PATH); `off` = always the PATH git. |
| `jetchange.confirm.safeOperations` | `false` | Also ask before safe branch operations (IDEA doesn't). |
| `jetchange.update.method` | `merge` | Update Project when a branch has local and incoming commits: `merge` or `rebase`. |
| `jetchange.update.otherBranches` | `true` | Update Project also fast-forwards other local branches to their upstream. |
| `jetchange.update.showInfo` | `true` | Open Update Info after Update Project. |
| `jetchange.push.dialog` | `idea` | `idea` = IDEA's Push dialog; `compact` = a single confirmation. |
| `jetchange.localHistory.enabled` | `true` | Snapshot files on save. |
| `jetchange.localHistory.exclude` | `[]` | Extra paths to exclude from Local History. |
| `jetchange.localHistory.maxFileBytes` | `1048576` | Largest file to snapshot (bytes). |
| `jetchange.localHistory.maxVersions` | `20` | Versions kept per file. |
| `jetchange.localHistory.maxTotalBytes` | `33554432` | Total snapshot budget per workspace (bytes). |

## JetChange, built-in Git and IntelliJ IDEA compared

| | VS Code built-in Git | JetChange | IntelliJ IDEA |
| --- | --- | --- | --- |
| Commit by checking files (no staging) | — | ✅ | ✅ |
| Changelists | — | ✅ | ✅ |
| Shelf | — | ✅ | ✅ |
| Partial commit (per change / per line) | Stage selected ranges | ✅ | ✅ |
| Amend, message history, author, sign-off | Partly | ✅ | ✅ |
| Before Commit checks | — | ✅ | ✅ |
| Reformat, optimize imports, analyze, run a command before commit | — | ✅ (off by default) | ✅ |
| Several repositories in one commit form | — | ✅ | ✅ |
| Git Log with graph, filters and details | Timeline / graph view only | ✅ | ✅ |
| Find in history by code (`git log -S`) | — | ✅ | ✅ |
| Interactive rebase dialog | — | ✅ | ✅ |
| Three-pane merge window | ✅ | ✅ (IDEA style) | ✅ |
| Conflicts dialog (Accept Yours / Theirs) | — | ✅ | ✅ |
| Update Project (all roots, merge / rebase, autostash) | Sync | ✅ | ✅ |
| Update Info | — | ✅ | ✅ |
| Push dialog with outgoing commits | — | ✅ | ✅ |
| Pull dialog with options | — | ✅ | ✅ |
| Branches popup with IDEA actions | Branch picker | ✅ | ✅ |
| Untracked Files Preventing Merge | — | ✅ | ✅ |
| File / selection history, compare with branch | Timeline | ✅ | ✅ |
| Browse files at a revision | Only through other extensions | ✅ | ✅ |
| Inline blame, annotate | Inline blame (recent versions) | ✅ | ✅ |
| Local History | Timeline | ✅ | ✅ |
| Reflog rescue | — | ✅ | — (Local History) |
| IDEA shortcuts | — | ✅ | ✅ |

## Safety

- **Push never forces.** Force Push is a separate choice and uses `--force-with-lease` against the remote tip you saw.
- **Every history rewrite asks first**: reset, rebase, interactive rebase, drop, force push, branch and tag deletes.
- **Your local changes are kept** during update, pull, merge, rebase and checkout: unaffected files stay untouched, affected ones are stashed and re-applied, and a failed re-apply leaves your version in the stash list.
- **Backups before destructive steps**: Rollback saves a copy of each file; Reset to the Remote Branch keeps the old tip under `refs/branchwork/backup/`; Move Aside keeps untracked files under `.git/branchwork-untracked/`; deletes go to the Recycle Bin / Trash.
- **Find Lost Commits** brings back commits after a mistake.
- Back up before rewriting shared history anyway. Git can't undo a force push on someone else's machine.

## Performance

JetChange was tuned on Windows, where each Git process costs 120–200 ms:

- Read-only commands skip Git wrappers on PATH (for example git-ai) and Git for Windows' `cmd\git.exe` launcher, and call the real binary.
- A commit's message, files and branches are read in parallel; both sides of a diff come from one `git cat-file --batch`; details are cached and the next commit is read ahead.
- User actions get a reserved Git slot ahead of background refreshes.
- Inline blame computes the whole file once per edit, so moving the cursor runs no Git.
- The Git Log draws only the visible rows.

Measured on the test machine: open the log 825 → 330 ms, click a commit 990 → 225 ms, open a file diff 480 → 115 ms; a merge went from 23 Git calls (7.9 s) to 14 (3.5 s).

## Privacy

- No telemetry, no account, no network calls of its own. Network access happens only through the Git commands you trigger (fetch, pull, push, clone) and background fetch, which you can turn off.
- Local History snapshots stay in the editor's workspace storage on your machine.
- Credentials in remote URLs are never shown.
- The repository has a privacy check (`npm run privacy`) that scans for tokens, private keys, real user paths and e-mail addresses before anything is pushed. Screenshots use a fictional project.

## Upgrading from Branchwork / Git Workbench

JetChange 1.0 is the new name of **Branchwork / Git Workbench** (extension ID `branchwork.branchwork-git`). The old repository [`chaosudemeimei/git-workbench`](https://github.com/chaosudemeimei/git-workbench) is archived.

1. Optional, to keep changelists and commit message history: run Branchwork 0.5.1 once (Reload Window). It leaves its stored state for JetChange.
2. Install JetChange, uninstall Branchwork, and reload.
3. On first start JetChange copies your `branchwork.*` settings to `jetchange.*` (user, workspace and folder level), your Local History snapshots, changelists, message history and the selected repository.
4. Shelves and backups stay in your repositories (`refs/branchwork/…`) and keep working.
5. Custom keybindings that call `branchwork.*` commands must be changed to `jetchange.*`. The old `branchwork.*` settings stay in settings.json and do nothing; you may delete them.

## FAQ

**Does it replace the built-in Git extension?**
No. Both run side by side and read the same repository. Hide the built-in Source Control icon if you like (right-click it → Hide).

**Which status bar items belong to JetChange?**
`⑂ Git` (Git menu) and `⑂ <branch> ↑n ↓n · <repo>` (branches popup). The repository name, `branch*` and the sync icon next to them belong to the editor's built-in Git.

**Commit… vs Open Commit Dialog…?**
The same form with the same checked files and message. **Commit…** (`Ctrl+K`) focuses it in the sidebar; **Open Commit Dialog…** opens it in an editor tab when you want more room.

**What does Update Project do with my local changes?**
Files the update doesn't touch keep their changes and staging. Tracked files it does touch are stashed and re-applied. If re-applying conflicts, your version stays in the stash list (Git → Git Stashes…). An untracked file in the way stops the update before anything changes and opens *Untracked Files Preventing Merge*.

**Does Update Project merge `master` into my feature branch?**
No. Like IDEA, it updates each branch from **its own upstream**. Use **Update 'master', then Merge into 'feature'** in the branches popup for that.

**Shortcut conflicts?**
`Ctrl+K` is the prefix of many built-in chords and `Ctrl+T` opens symbol search. JetChange only takes them in trusted Git workspaces, outside terminals and text inputs. Set `jetchange.ideaShortcuts` to `false` to keep the editor's keys, or remap single commands in Keyboard Shortcuts (search `jetchange`).

**Can the Git menu go into the top menu bar?**
No. Extensions can't add top-level menus. Use the Git button in the editor title bar, `⑂ Git` in the status bar, or ``Alt+` ``.

**Does it work over Remote SSH, WSL or Dev Containers?**
JetChange is a workspace extension, so it runs on the machine where the files are. Install it in the remote window and make sure Git is installed there. Most testing was done on local folders.

**Why is everything in Chinese / English?**
`jetchange.language` = `auto` follows your computer's language. Set `en` or `zh-cn` to choose one.

## Limits and roadmap

- Interactive rebase works on a linear range of up to 50 commits.
- The merge window applies the non-conflicting changes of both sides together, not per side.
- Long lines in the compare window are clipped unless *Wrap long lines* is on.
- The Git Log can't select several commits at once. Use interactive rebase to squash or reorder a range, and Cherry-Pick one commit at a time.
- Submodules and Git LFS have no special UI; their files appear as ordinary changes.
- Open VSX shows the namespace as unverified until its ownership request is approved.

The full IDEA feature checklist is in [docs/idea-parity.md](docs/idea-parity.md). Ideas and bug reports are welcome in [Issues](https://github.com/chaosudemeimei/jetchange/issues).

## Feedback and contact

- **A bug or an idea:** [open an issue](https://github.com/chaosudemeimei/jetchange/issues/new/choose). The quickest way is the command **JetChange: Report an Issue or Suggest a Feature…** (`Ctrl+Shift+P`), which opens the form with your editor, JetChange, Git and OS versions already filled in.
- **A question, or "how do I…?":** [GitHub Discussions](https://github.com/chaosudemeimei/jetchange/discussions).
- **Want to help:** issues labelled [good first issue](https://github.com/chaosudemeimei/jetchange/labels/good%20first%20issue) are small and self-contained; see [CONTRIBUTING.md](CONTRIBUTING.md). Translations of the command names (`package.nls.*.json`) are always welcome.
- **A security problem:** use [private vulnerability reporting](https://github.com/chaosudemeimei/jetchange/security/advisories/new) (see [SECURITY.md](SECURITY.md)).
- Reviews on Open VSX and the Marketplace are read too, but issues and discussions get the fastest answer.

## Build from source

```sh
npm ci
npm run compile        # check the manifest, compile TypeScript, bundle the webviews
npm run lint
npm test               # 243 tests against real Git in temporary repositories
npm run package        # dist/jetchange-<version>.vsix
npm run inspect:vsix   # check what went into the package
npm run screenshots    # re-render docs/images from the UI code (needs Chrome or Edge)
```

Press `F5` in VS Code to try it in an Extension Development Host. Source layout:

| Folder | What's inside |
| --- | --- |
| `src/commit` | Commit form, changelists, shelves, Changes view, Before Commit checks |
| `src/log` | Git Log: history reading, graph, filters, details, history actions, interactive rebase |
| `src/branch` | Branches popup, Git menu, Update Project, Pull, Push, Fetch, status bar |
| `src/merge` | Conflicts dialog, three-pane merge window |
| `src/diff` | IDEA-style compare window, partial commit |
| `src/history` | File history, compare with branch / revision |
| `src/insight` | Inline blame, annotate, Local History |
| `src/repo`, `src/tools` | Tags, remotes, patches, worktrees, stashes, reflog, clone |
| `src/workbench` | Repository discovery, Git process runner, fast reads, background fetch, migration |
| `src/web` | The webview UIs (plain TypeScript, no framework) |
| `test` | Unit and integration tests; `test/host` launches a real editor |

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## Related projects

- [IdeaGitTool](https://github.com/PGshen/vs-idea-gittool) recreates the IntelliJ Git UI with a wide feature set.
- [GitLens](https://github.com/gitkraken/vscode-gitlens) is the most complete blame and history explorer.
- [Git Graph](https://github.com/mhutchie/vscode-git-graph) draws the commit graph.

JetChange is an independent implementation (see [NOTICE](NOTICE)).

## License

[Apache License 2.0](LICENSE). Not affiliated with JetBrains, Microsoft, Anysphere (Cursor) or Amazon (Kiro). IntelliJ IDEA is a trademark of JetBrains s.r.o.
