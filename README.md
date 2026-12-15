[English](./README.md) | [简体中文](./README.zh-CN.md)

<p align="center"><img src="media/icon.png" width="96" alt="JetChange icon"></p>

<h1 align="center">JetChange — IntelliJ IDEA Git for VS Code, Cursor and Kiro</h1>

<p align="center"><b>Moved from IntelliJ IDEA, WebStorm or PyCharm to an AI editor and miss its Git tools?</b><br>
JetChange brings the IDEA Git workflow you already know — commit without staging, changelists, shelf, the Git Log graph, the three-pane merge window, Update Project — to VS Code and the editors built on it.</p>

<p align="center">
  <a href="./LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg"></a>
  <img alt="VS Code 1.90+" src="https://img.shields.io/badge/VS%20Code-1.90%2B-007ACC">
  <img alt="Cursor" src="https://img.shields.io/badge/Cursor-supported-000000">
  <img alt="Kiro" src="https://img.shields.io/badge/Kiro-supported-7B3FE4">
  <img alt="No runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen">
</p>

<p align="center"><img src="docs/images/git-log.png" alt="Git Log with commit graph, filters and commit details"></p>

## Why

AI editors such as Cursor and Kiro are forks of VS Code, so they come with VS Code's Git UI: a staging area, a flat Source Control list and no real log window. If your fingers expect **Ctrl+K** to commit the checked files and **Alt+9** to open the log, JetChange gives that back, with the same names, layout and shortcuts as IntelliJ IDEA.

It is a standard VS Code extension: one `.vsix` works in VS Code, Cursor, Kiro and other VS Code-based editors. It runs the `git` on your PATH, needs no account, sends no telemetry and has no runtime dependencies. It works next to the built-in Git extension; nothing has to be disabled.

## Features

**Commit, IDEA style**
- Check the files you want and press **Commit** or **Commit and Push…** — no `git add`. Unchecked files and their staging stay untouched.
- Tracked changes and *Unversioned Files* are separate groups; ignored files stay hidden.
- Double-click a file for its diff: HEAD on the left, your real file on the right — edit it right there.
- Right-click a file: **Show Diff**, **Open File**, **Rollback…**, **Reveal in Explorer View**, **Reveal in File Explorer**.
- Several repositories in one window, each with its own colour, branch and path.

<p align="center"><img src="docs/images/commit-form.png" width="360" alt="Commit form"></p>

**Changelists and Shelf**
- Group unrelated work into changelists; commit or shelve one list at a time.
- **Shelve** checked files or everything and restore later; native `git stash` is available separately.

**Git Log**
- Bottom panel with a coloured commit graph, branch/tag scopes and text search.
- Filter by **Author**, **Date** (Today, Yesterday, last 7/30 days, custom range) and **Path** from drop-downs.
- Commit details with subject, body, author, time, parents and the changed files; click a file for its diff.
- Right-click a commit: Copy Revision, Checkout, New Branch, Cherry-Pick, Revert, Reset (Soft / Mixed / Hard), **Interactive Rebase** (pick, reword, squash, fixup, drop, reorder).

**Update, merge and branches**
- **Update Project** (Ctrl+T) works like IDEA: for each repository you tick (all by default), fetch, then bring the **current branch** up to date with **its own upstream** (feature ← origin/feature): fast-forward, or **Merge** / **Rebase** when it also has local commits. Optionally, other local branches such as `master` are fast-forwarded too (IDEA's branch *Update*). It never merges one branch into another; use **Update 'master', then Merge into 'feature'** in the branch popup for that. Local changes in other files stay as they are; changes in files the update touches are stashed and re-applied ("Using Stash"). A summary lists every repository.
- **Branches popup** (Ctrl+Shift+`): switch, new branch, compare, merge, rebase.
- **Push** (Ctrl+Shift+K) lists the outgoing commits first and never force-pushes. Fetch and Pull are there too.
- Status bar: branch with ↑ahead ↓behind, and a **Git** button for the grouped Git menu (like IDEA's VCS popup).

**Conflicts, blame and history**
- **Three-pane merge window** for merge, rebase and cherry-pick conflicts: Yours · editable Result · Theirs, accept per hunk, merge all non-conflicting changes.
- **Inline blame** on the current line, with the full commit and diff on hover.
- **Local History**: a snapshot on every save; compare and restore any version.

<p align="center"><img src="docs/images/merge.png" alt="Three-pane merge window"></p>

*All screenshots are rendered from the extension's own UI code with a fictional demo project (`npm run screenshots`).*

## IntelliJ IDEA → JetChange

| In IntelliJ IDEA | In JetChange | Shortcut |
| --- | --- | --- |
| Commit tool window | Activity Bar **G** icon → **Commit** | `Ctrl+K` |
| Commit dialog | **Open Commit Dialog…** (same form in an editor tab) | — |
| Local Changes / Unversioned Files | **Changes by Repository** view | — |
| Changelists, Shelf | Changes view toolbar, **Shelves** view | — |
| Git tool window → Log | Bottom panel **JetChange → Git Log** | `Alt+9` (`Cmd+9`) |
| Update Project | Status bar **Git** → Update Project | `Ctrl+T` |
| Push | Status bar **Git** → Push | `Ctrl+Shift+K` |
| Branches popup | Status bar branch item | ``Ctrl+Shift+` `` |
| VCS Operations popup | Status bar **Git** | ``Alt+` `` |
| Rollback | Right-click a changed file → **Rollback…** | `Ctrl+Alt+Z` (Changes, commit form, or the open file) |
| Jump to Source | Right-click → **Open File**, or the inline icon | — |
| Show Diff | Double-click a changed file | `Ctrl+D` (Changes, commit form) |
| Resolve Conflicts | Status bar conflict count, or Git menu | — |
| Annotate with Git Blame | Shown on the current line | — |
| Local History | Editor title → **Show Local History** | — |

On macOS use `Cmd` instead of `Ctrl`. Turn all shortcuts off with `"jetchange.ideaShortcuts": false`.

## Install

> **Upgrading from Branchwork / Git Workbench?** Install JetChange, then uninstall Branchwork. Your settings, local history, changelists and commit message history are taken over on first start; shelves keep working.

1. Download `jetchange-<version>.vsix` from [Releases](https://github.com/chaosudemeimei/jetchange/releases).
2. In VS Code, Cursor or Kiro: Extensions (`Ctrl+Shift+X`) → `…` → **Install from VSIX…** and pick the file.
   From a terminal: `code --install-extension jetchange-<version>.vsix` (use `cursor` or `kiro` instead of `code` for those editors).
3. Reload when asked, open a Git folder and click the **G** icon in the Activity Bar.

Requirements: an editor with VS Code API 1.90 or newer, and Git on PATH (2.38+ for interactive rebase). Trusted local folders only.

## FAQ

**Which status bar items are JetChange?** `⑂ Git` (Git menu) and `⑂ <branch> ↑n ↓n · <repo>` (branches popup). The repository name, `branch*` and sync icon next to them belong to the editor's built-in Git.

**Commit… vs Open Commit Dialog…?** The same form with the same checked files and message. **Commit…** (`Ctrl+K`) focuses it in the sidebar; **Open Commit Dialog…** opens it in an editor tab when you want more room.

**What does Update Project do with my local changes?** Files the update does not touch keep their changes and staging. Tracked files it does touch are stashed and re-applied; if re-applying conflicts, your version stays in the stash list (Git → Git Stashes…). An untracked file in the way stops the update before anything changes and opens IDEA's *Untracked Files Preventing Merge* dialog: delete the files (to the Recycle Bin), compare them with the incoming version, or move them aside, and the update continues.

**Does it replace the built-in Git?** No. Both run side by side. Hide the built-in Source Control icon if you like (right-click it → Hide).

**Shortcut conflicts?** `Ctrl+K` is the prefix of many built-in chords and `Ctrl+T` opens symbol search. They are only remapped in trusted Git workspaces, outside terminals and text inputs. Set `jetchange.ideaShortcuts` to `false` to keep the editor's own keys.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `jetchange.ideaShortcuts` | `true` | IDEA key bindings |
| `jetchange.language` | `auto` | Language of the windows, forms and messages: `auto` follows the computer (Windows display language, macOS / Linux locale), `editor` follows the editor, or `en` / `zh-cn`. Command and menu names always follow the editor language. |
| `jetchange.commit.beforeCommitChecks` | `true` | Before committing, ask when the added lines contain conflict markers, debug output or TODO/FIXME |
| `jetchange.git.autofetchMinutes` | `15` | Fetch the remotes in the background every N minutes (0 = off) |
| `jetchange.commit.presentation` | `sidebar` | Where `Ctrl+K` opens the commit form: `sidebar` or `dialog` |
| `jetchange.log.openOnStartup` | `true` | Show the Git Log once at startup |
| `jetchange.inlineBlame.enabled` | `true` | Blame on the current line |
| `jetchange.localHistory.enabled` | `true` | Snapshot files on save |

## Build from source

```sh
npm ci
npm run compile      # type-check, compile and bundle the webviews
npm test             # unit tests against real Git in temporary repositories
npm run package      # dist/jetchange-<version>.vsix
```

Press `F5` in VS Code to try it in an Extension Development Host. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Limits

- Whole files are committed; there is no partial (line-level) commit yet.
- Interactive rebase works on a linear range of up to 50 commits.
- Extensions cannot add a top-level menu to the editor's menu bar, so the Git menu is a popup.

Back up before rewriting history (Reset --hard, interactive rebase). Every such action asks first.

## Related projects

[IdeaGitTool](https://github.com/PGshen/vs-idea-gittool) recreates the Rebased/IntelliJ Git UI with an even wider feature set. [GitLens](https://github.com/gitkraken/vscode-gitlens) is the most complete blame and history explorer. JetChange is an independent implementation (see [NOTICE](NOTICE)).

## License

[Apache License 2.0](LICENSE). Not affiliated with JetBrains, Microsoft, Anysphere (Cursor) or Kiro.
