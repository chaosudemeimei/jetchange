import * as vscode from 'vscode';
import type { ComposerLocale } from './commit/composerProtocol';

/**
 * The operating system's language: Windows' display language, macOS' and Linux' locale. Node's Intl reads it from
 * the OS (in VS Code, Cursor and Kiro alike, independent of the editor's display language). On Windows the LANG
 * variable is not used: Git for Windows sets it to en_US for its own tools. JETCHANGE_SYSTEM_LANGUAGE overrides the
 * detection (tests pin it; also useful when the OS reports something unexpected).
 */
export function systemLanguage(env: NodeJS.ProcessEnv = process.env, platform = process.platform): string {
  if (env.JETCHANGE_SYSTEM_LANGUAGE) return env.JETCHANGE_SYSTEM_LANGUAGE;
  if (platform !== 'win32') for (const k of ['LC_ALL', 'LC_MESSAGES', 'LANG']) { const v = env[k]; if (v && v !== 'C' && v !== 'POSIX') return v; }
  try { return Intl.DateTimeFormat().resolvedOptions().locale || ''; } catch { return ''; }
}
/**
 * `jetchange.language`: "auto" (default) follows the computer's language, "editor" follows the editor's display
 * language, "en" / "zh-cn" force one. Command and menu titles are translated by the editor itself and always
 * follow its display language.
 */
export function uiLocale(): ComposerLocale {
  let chosen: unknown = 'auto';
  try { chosen = vscode.workspace?.getConfiguration?.('jetchange')?.get?.<string>('language', 'auto') ?? 'auto'; } catch { /* auto */ }
  const language = chosen === 'en' || chosen === 'zh-cn' ? chosen : chosen === 'editor' ? vscode.env?.language : systemLanguage();
  return /^zh/i.test(language ?? '') ? 'zh-cn' : 'en';
}
type Entry = readonly [string | RegExp, string | ((...groups: string[]) => string)];
/**
 * Chinese for the host's notifications, modal dialogs and errors. Each entry replaces a phrase wherever it
 * occurs, so composed messages ("Committed … Push completed.") translate piece by piece. Repository data
 * (paths, branch names, Git output) is never in a pattern and stays as it is. Longer phrases come first.
 */
const zh: readonly Entry[] = [
  // ---- Git menu (whole labels only) ----
  [/^Commit$/, '提交'],
  [/^Remote$/, '远程'],
  [/^Branches and Tags$/, '分支和标签'],
  [/^Changes and History$/, '改动和历史'],
  [/^Patches and Remotes$/, '补丁和远程'],
  [/^Shelf and Stash$/, '搁置和贮藏'],
  [/^Repositories$/, '仓库'],
  [/^Commit…$/, '提交…'],
  [/^Open Commit Dialog…$/, '打开提交对话框…'],
  [/^Push…$/, '推送…'],
  [/^Update Project…$/, '更新项目…'],
  [/^Pull…$/, '拉取…'],
  [/^Fetch…$/, '获取…'],
  [/^Branches…$/, '分支…'],
  [/^New Branch…$/, '新建分支…'],
  [/^Choose the source branch to merge into (.+)$/, '选择要合并到$1的来源分支'],
  [/^Merge into Current Branch: Choose Repository$/, '合并到当前分支：选择仓库'],
  [/^New Branch: Choose Repository$/, '新建分支：选择仓库'],
  [/^Rebase: Choose Repository$/, '变基：选择仓库'],
  [/^Git Stashes: Choose Repository$/, 'Git 贮藏：选择仓库'],
  [/^Choose the repository path$/, '选择仓库路径'],
  [/^Merge into Current…$/, '合并到当前分支…'],
  [/^Rebase Current onto…$/, '把当前分支变基到…'],
  [/^Tags…$/, '标签…'],
  [/^Create Tag…$/, '新建标签…'],
  [/^Worktrees…$/, '工作树…'],
  [/^New Worktree…$/, '新建工作树…'],
  [/^Git Log$/, 'Git 日志'],
  [/^Open Working Diff$/, '打开工作区差异'],
  [/^Show History$/, '显示历史'],
  [/^Compare with Branch…$/, '与分支比较…'],
  [/^Annotate with Git Blame$/, '用 Git Blame 注释'],
  [/^Show Local History$/, '显示本地历史'],
  [/^Resolve Conflicts…$/, '解决冲突…'],
  [/^Find Lost Commits \(Reflog\)…$/, '找回丢失的提交（Reflog）…'],
  [/^Browse Files at Revision…$/, '查看某个修订版的文件…'],
  [/^Create Patch…$/, '创建补丁…'],
  [/^Apply Patch…$/, '应用补丁…'],
  [/^Manage Remotes…$/, '管理远程…'],
  [/^Show Shelf$/, '显示搁置'],
  [/^Shelve Checked Files…$/, '搁置勾选的文件…'],
  [/^Restore Shelf…$/, '恢复搁置…'],
  [/^Git Stashes…$/, 'Git 贮藏…'],
  [/^Select Repository…$/, '选择仓库…'],
  [/^Clone Repository…$/, '克隆仓库…'],
  [/^Choose remote, branch and options \(--rebase, --ff-only, --no-ff, --squash\)$/, '选择远程、分支和选项（--rebase、--ff-only、--no-ff、--squash）'],
  [/^Update the configured tracking ref only$/, '只更新配置的跟踪分支'],
  [/^New, push, delete$/, '新建、推送、删除'],
  [/^Selected Changes row$/, '选中的改动行'],
  [/^Active file$/, '当前文件'],
  [/^From local changes$/, '来自本地修改'],
  [/^After a reset, rebase, amend or deleted branch$/, '重置、变基、修改上次提交或删除分支之后'],
  [/^(Ctrl|Cmd)\+T · Choose repositories · pull each current branch \(merge or rebase\)$/, '$1+T · 选择仓库 · 拉取每个仓库的当前分支（合并或变基）'],
  [/^ Git (\S+) in progress: Conflicts, Continue, Skip, Abort…$/, ' 正在进行 Git $1：冲突、继续、跳过、中止…'],
  // ---- branch popup (whole labels only, so a word like "Update" never changes inside other text) ----
  [/^\$\(add\) New Branch and Switch…$/, '$(add) 新建分支并切换…'],
  [/^\$\(add\) New Branch from Here…$/, '$(add) 从这里新建分支…'],
  [/^\$\(arrow-down\) Update$/, '$(arrow-down) 更新'],
  [/^\$\(arrow-down\) Update Project…$/, '$(arrow-down) 更新项目…'],
  [/^\$\(circle-slash\) Stop Tracking$/, '$(circle-slash) 不跟踪'],
  [/^\$\(git-branch\) Also update other local branches \(fast-forward only\)$/, '$(git-branch) 同时更新其他本地分支（仅快进）'],
  [/^\$\(git-commit\) Show in Git Log$/, '$(git-commit) 在 Git 日志中显示'],
  [/^\$\(repo-pull\) Pull…$/, '$(repo-pull) 拉取…'],
  [/^\$\(repo-push\) Push…$/, '$(repo-push) 推送…'],
  [/^\$\(trash\) Delete$/, '$(trash) 删除'],
  [/^\$\(trash\) Delete Remote Branch…$/, '$(trash) 删除远程分支…'],
  [/^Checkout$/, '签出'], [/^Rename…$/, '重命名…'], [/^Options$/, '选项'], [/^Track Branch…$/, '跟踪分支…'],
  [/^Show Diff with Working Tree$/, '显示与工作树的差异'],
  [/^Switch to this local branch$/, '切换到这个本地分支'],
  [/^Create a new local branch here and switch to it$/, '在这里新建本地分支并切换过去'],
  [/^Check it out \(or a new branch from it\) in another folder$/, '在另一个文件夹里签出它（或从它新建分支）'],
  [/^Create at the displayed HEAD$/, '在当前 HEAD 创建'],
  [/^All repositories · fetch, then fast-forward, merge or rebase$/, '所有仓库 · 先获取，再快进、合并或变基'],
  [/^Like IDEA \(git fetch origin master:master\)\. No checkout; a diverged branch is left alone\.$/, '和 IDEA 一样（git fetch origin master:master）。不签出；已分叉的分支保持不动。'],
  [/^Like IDEA's Update on a branch that is not checked out \(git fetch origin master:master\)\. No checkout, no merge; diverged branches are left alone\.$/, '和 IDEA 对未签出分支的“更新”一样（git fetch origin master:master）。不签出、不合并；已分叉的分支保持不动。'],
  [/^Open Git Menu$/, '打开 Git 菜单'], [/^Recovery steps and Resolve Conflicts$/, '恢复步骤和解决冲突'],
  [/^Not tracking a remote branch$/, '没有跟踪远程分支'], [/^New branch name$/, '新分支名'],
  [/^Choose the parent folder of the new worktree$/, '选择新工作树所在的上级文件夹'], [/^Use This Folder$/, '使用这个文件夹'], [/^Open in New Window$/, '在新窗口中打开'],
  [/^Choose a Git action$/, '选择 Git 操作'], [/^Select or clone a repository$/, '选择或克隆仓库'],
  [/^New Branch from '(.+)'…$/, "从 '$1' 新建分支…"], [/^New Branch from '(.+)'$/, "从 '$1' 新建分支"],
  [/^New branch from '(.+)'…$/, "从 '$1' 新建分支…"], [/^Check out '(.+)'$/, "签出 '$1'"],
  [/^Checkout and Rebase onto '(.+)'$/, "签出并变基到 '$1'"],
  [/^Switch to (.+), then replay its commits onto (.+)$/, '切换到 $1，再把它的提交变基到 $2 上'],
  [/^New Worktree from '(.+)'…$/, "来自 '$1' 的新工作树…"], [/^New Worktree from '(.+)'$/, "来自 '$1' 的新工作树"],
  [/^Track Branch: (.+)$/, '跟踪分支：$1'], [/^Now: (.+)$/, '当前：$1'],
  [/^Update '(.+)', then Merge into '(.+)'$/, "更新 '$1'，然后合并到 '$2' 中"],
  [/^The usual "sync my branch with (.+)" in one step$/, '一步完成“用 $1 同步我的分支”'],
  [/^Merge '(.+)' into '(.+)'$/, "将 '$1' 合并到 '$2' 中"], [/^Rebase '(.+)' onto '(.+)'$/, "将 '$1' 变基到 '$2'"],
  [/^Compare with '(.+)'$/, "与 '$1' 比较"],
  [/^Pull into '(.+)' Using Merge$/, "用合并拉取到 '$1'"], [/^Pull into '(.+)' Using Rebase$/, "用变基拉取到 '$1'"],
  [/^New local branch '(.+)' that tracks (.+)$/, "新建跟踪 $2 的本地分支 '$1'"],
  [/^Fetch (.+?), then fast-forward (.+)$/, '获取 $1，然后快进 $2'], [/^Fetch (.+), then merge it$/, '获取 $1，然后合并'], [/^Fetch (.+), then rebase onto it$/, '获取 $1，然后变基到它上面'],
  [/^Current checkout: (.+)$/, '当前签出：$1'],
  [/ \(left\) /g, '（左）'], [/ \(right\)$/, '（右）'], [/your working files \(right, editable\)$/, '你的工作区文件（右，可编辑）'], [/ \(last fetch\)/g, '（上次获取）'],
  // ---- new branch actions ----
  [/^Create (.+) from (.+) and switch to it\?$/, '从 $2 新建 $1 并切换过去？'], [/^Create and Switch$/, '新建并切换'],
  [/^New local branch (.+) at (.+), then check it out \(leaving (.+)\)\. No existing branch is reset\./, '在 $2 新建本地分支 $1 并签出它（离开 $3）。不会重置任何已有分支。'],
  [/^Check out (.+) and rebase it onto (.+)\?$/, '签出 $1 并把它变基到 $2？'], [/^Checkout and Rebase$/, '签出并变基'],
  [/^Switch to (.+), then replay its own commits onto (.+)\. This rewrites the commit IDs of (.+) and may pause for conflicts\. Do not rewrite shared history without coordinating\. No push\./, '切换到 $1，再把它自己的提交变基到 $2 上。这会改写 $3 的提交 ID，遇到冲突会暂停。共享的历史请先和别人商量好再改写。不会推送。'],
  [/^Switched to new local branch (.+) \(from (.+)\)\./, '已切换到新的本地分支 $1（来自 $2）。'],
  [/^Checkout and Rebase completed in (.+?)\./, '签出并变基已完成：$1。'],
  [/^(.+) now tracks (.+)\.$/, '$1 现在跟踪 $2。'], [/^(.+) no longer tracks a remote branch\.$/, '$1 不再跟踪远程分支。'],
  [/^Created worktree (.+)$/, '已创建工作树 $1'], [/^Could not change the tracked branch\.$/, '无法修改跟踪的分支。'],
  // ---- selection, staleness, trust ----
  ['The worktree, changelist or selection changed. Review the current files and try again.', '工作树、更改列表或勾选已经变了，请看一下当前文件后再试。'],
  ['The view changed. Select the file, worktree or shelf again.', '界面内容已经变了，请重新选择文件、工作树或搁置。'],
  ['The commit message changed. Review it before committing.', '提交说明已经变了，请确认后再提交。'],
  ['The draft changed in another commit form. Its newer message was kept.', '另一个提交窗口改了提交说明，已保留较新的内容。'],
  ['Check at least one file in this changelist.', '请至少勾选这个更改列表里的一个文件。'],
  ['Check files in the active changelist first. Highlighting a row does not check it.', '请先在当前更改列表里勾选文件。只选中（高亮）一行不算勾选。'],
  ['Check files in the active changelist first.', '请先在当前更改列表里勾选文件。'],
  ['Check at least one changed file.', '请至少勾选一个改动的文件。'],
  ['Check files to commit.', '请勾选要提交的文件。'],
  ['Enter a non-empty commit message without NUL.', '请输入提交说明（不能为空）。'],
  ['A commit is already in progress for this worktree.', '这个工作树正在提交中。'],
  [/Select (.+?) as the active worktree first\./g, (r: string) => `请先把 ${r} 选为当前工作树。`],
  ['Select a file, not a directory, group or worktree.', '请选择文件，不要选目录、分组或工作树。'],
  ['Select exactly one file for this action.', '这个操作只能选一个文件。'],
  ['Select files from one worktree at a time.', '一次只能选同一个工作树里的文件。'],
  ['Select a Git repository first.', '请先选择一个 Git 仓库。'],
  ['Select this repository again before writing.', '请重新选择这个仓库后再操作。'],
  ['Select the displayed file again.', '请重新选择显示的文件。'],
  ['This change is no longer current. Select the file again.', '这个改动已经过期，请重新选择文件。'],
  ['The file, index or ignore rules changed. Select the file again.', '文件、暂存区或忽略规则已经变了，请重新选择文件。'],
  ['Choose a repository.', '请选择一个仓库。'],
  ['Trust this workspace first.', '请先信任这个工作区。'],
  ['Open this workspace in trusted mode first.', '请先以受信任模式打开这个工作区。'],
  ['Open this local repository as a trusted workspace folder first.', '请先把这个本地仓库作为受信任的工作区文件夹打开。'],
  ['A trusted, open workspace is required.', '需要先打开并信任工作区。'],
  ['This repository is no longer open.', '这个仓库已经关闭了。'],
  ['The active repository changed. Reopen the command in the intended repository.', '当前仓库已经变了，请在要操作的仓库里重新执行。'],
  ['The active repository changed; no action was taken.', '当前仓库已经变了，什么都没做。'],
  ['HEAD changed. Refresh before retrying.', 'HEAD 已经变了，请刷新后再试。'],
  ['HEAD or the current branch changed. Refresh and review the operation again.', 'HEAD 或当前分支已经变了，请刷新后重新确认操作。'],
  ['HEAD or the current branch changed. Reopen the command and review the new checkout.', 'HEAD 或当前分支已经变了，请重新打开命令确认新的检出。'],
  ['Repository, HEAD or current branch changed. Reopen Branches and review the new state.', '仓库、HEAD 或当前分支已经变了，请重新打开“分支”查看新的状态。'],
  ['Your local changes changed while the confirmation was open. Review the operation again.', '确认窗口打开期间本地修改又变了，请重新确认操作。'],
  ['The log was refreshed and this commit is no longer shown. Select it again.', 'Git 日志已经刷新，这个提交不再显示，请重新选择。'],
  ['The log was refreshed while this filter was being applied. Apply it again.', '应用筛选时 Git 日志刷新了，请重新筛选。'],
  ['This comparison expired. Reopen it from JetChange.', '这个比较已经过期，请从 JetChange 重新打开。'],
  ['Select a file from the displayed commit.', '请从显示的提交里选择文件。'],
  // ---- unsaved editors ----
  ['Save the selected dirty editor buffers before changing these files.', '请先保存这些文件在编辑器里未保存的修改。'],
  ['Cannot proceed with unsaved editor changes. Save or close dirty editors in this repository and try again.', '编辑器里还有未保存的修改，请保存或关闭这个仓库里的这些编辑器后再试。'],
  ['Save or discard unsaved editor changes in this repository before changing branches.', '切换分支前，请先保存或放弃这个仓库里未保存的编辑器修改。'],
  ['Save or close unsaved editors in this worktree before changing a stash.', '修改贮藏前，请先保存或关闭这个工作树里未保存的编辑器。'],
  [/Save or close (?:unsaved )?untitled editors first; their (?:repository|worktree) cannot be determined\./g, '请先保存或关闭未命名的编辑器，无法判断它们属于哪个仓库。'],
  ['Cannot safely resolve a dirty editor path. Save or close that editor first.', '这个文件在编辑器里有未保存的修改，请先保存或关闭。'],
  // ---- busy / locks ----
  ['Another JetChange write is running in this worktree. Wait for it to finish.', '这个工作树里还有一个 JetChange 操作在进行，请等它完成。'],
  ['The Git index is locked. Wait for the other Git operation; no changes were made.', 'Git 暂存区被锁定了，请等另一个 Git 操作完成。没有做任何改动。'],
  ['Another Git operation holds the index lock. Nothing was staged.', '另一个 Git 操作锁住了暂存区，什么都没暂存。'],
  ['Git timed out; inspect repository status before retrying.', 'Git 超时了，请先检查仓库状态再重试。'],
  ['Git output exceeds the size limit; narrow your query.', 'Git 输出超出大小限制，请缩小查询范围。'],
  // ---- commit / rollback ----
  [/Committed (\d+) checked change\(s\) in (.+?): ([0-9a-f]{7,40})/g, (n: string, r: string, oid: string) => `已在 ${r} 提交勾选的 ${n} 个改动：${oid}`],
  [/Amended the last commit in (.+?): ([0-9a-f]{7,40})/g, (r: string, oid: string) => `已修改 ${r} 的上一次提交：${oid}`],
  ['. Push completed.', '。推送完成。'],
  ['. The local commit is kept; no successful push was confirmed.', '。本地提交已保留，没有确认推送成功。'],
  ['. The local commit is kept. Push did not complete: ', '。本地提交已保留。推送没有完成：'],
  [/Rolled back (\d+) change\(s\) in (.+?)\./g, (n: string, r: string) => `已回滚 ${r} 中的 ${n} 个改动。`],
  [' Previous versions: ', ' 之前的版本：'],
  [' Previous working file: ', ' 之前的工作区文件：'],
  [/Restored (.+?) from the index\./g, (f: string) => `已从暂存区恢复 ${f}。`],
  ['Commit Checked Files', '提交勾选的文件'],
  ['Rollback', '回滚'],
  [/Worktree: /g, '工作树：'],
  [/Changelist: /g, '更改列表：'],
  ['Select at least one changed file to roll back.', '请至少选择一个要回滚的改动文件。'],
  ['Select the changed files to roll back.', '请选择要回滚的改动文件。'],
  ['Open a changed file of the active worktree in the editor first.', '请先在编辑器里打开当前工作树中一个有改动的文件。'],
  ['This file has no local changes to roll back.', '这个文件没有可以回滚的本地修改。'],
  ['Resolve the conflict first (Resolve Conflicts), then roll back if you still want to.', '请先解决冲突（解决冲突），之后如果还需要再回滚。'],
  ['Create another changelist first.', '请先新建另一个更改列表。'],
  ['No changes to shelve.', '没有可以搁置的改动。'],
  ['No JetChange shelves in this repository.', '这个仓库里没有 JetChange 搁置。'],
  ['No shelfable changes in the selection.', '选中的内容里没有可以搁置的改动。'],
  ['There is no commit to amend yet.', '还没有可以修改的提交。'],
  ['Undo Commit works on the newest commit of the current branch. Use Reset for older commits.', '“撤销提交”只能用于当前分支最新的提交。更早的提交请用“重置”。'],
  ['Undo Commit needs a commit with exactly one parent (not a merge or the first commit).', '“撤销提交”要求提交只有一个父提交（不能是合并提交或第一个提交）。'],
  ['Selected paths changed while preparing the commit. No commit was made.', '准备提交期间选中的文件变了，没有提交。'],
  ['Invalid partial commit selection. No commit was made.', '部分提交的选择无效，没有提交。'],
  [/Author must look like "Name <email>"\./g, '作者格式应为“名字 <邮箱>”。'],
  ['Finish the merge, rebase, cherry-pick or revert before using checkbox commits or shelves.', '请先完成合并、变基、拣选或还原，再使用勾选提交或搁置。'],
  [/Untracked files are not under version control, so there is nothing to roll back to\./g, '未跟踪的文件不在版本控制里，没有可以回滚到的版本。'],
  // ---- update / pull / fetch / push ----
  ['Update Project: no repository was selected. Nothing was changed.', '更新项目：没有选择仓库，什么都没改。'],
  ['Update Project: no Git repository is open in this workspace.', '更新项目：这个工作区里没有打开 Git 仓库。'],
  ['Update Project: nothing to update. ', '更新项目：没有需要更新的。'],
  [/^Update (\d+) repositories\?$/g, (n: string) => `更新 ${n} 个仓库？`],
  [/^Update (.+)\?$/g, (n: string) => `更新 ${n}？`],
  ['Reset to the remote branch?', '重置为远程分支？'],
  ['This is the current branch. Use Update Project to update it.', '这是当前分支，请用“更新项目”来更新。'],
  ['This repository has no remote to pull from.', '这个仓库没有可以拉取的远程。'],
  ['This repository has no remote to push to. Add one with Git (git remote add origin <url>).', '这个仓库没有可以推送的远程。请先用 Git 添加（git remote add origin <url>）。'],
  ['Fetch did not complete. Check remote access, the branch name and your Git credentials. Nothing was changed.', '获取（fetch）没有完成。请检查远程能否访问、分支名和 Git 凭据。什么都没改。'],
  [/Fetch did not complete\. Check remote access, the configured branch, and your Git credentials, then review the /g, '获取（fetch）没有完成。请检查远程能否访问、配置的分支和 Git 凭据，然后查看 '],
  ['Push was rejected or did not complete. Check branch protection, Git hooks and remote access, then try again.', '推送被拒绝或没有完成。请检查分支保护、Git 钩子和远程访问后再试。'],
  [/Push was rejected or did not complete\. Check branch protection, Git hooks and remote access\. Fetch and review /g, '推送被拒绝或没有完成。请检查分支保护、Git 钩子和远程访问。请先获取并查看 '],
  ['The remote branch has commits that are not in your branch. Update first, or use Force Push. Nothing was pushed.', '远程分支有你本地没有的提交。请先更新，或者使用强制推送。什么都没推送。'],
  ['The remote branch changed since the dialog was opened. Review the push again; nothing was pushed.', '窗口打开后远程分支变了，请重新确认推送。什么都没推送。'],
  ['The remote branch changed since the dialog was opened. Fetch, review and push again; nothing was pushed.', '窗口打开后远程分支变了，请先获取（fetch）、确认后再推送。什么都没推送。'],
  ['The local branch or its tip changed. Review the push again; nothing was pushed.', '本地分支或它的最新提交变了，请重新确认推送。什么都没推送。'],
  ['The local branch or its tip changed. Review the operation again.', '本地分支或它的最新提交变了，请重新确认操作。'],
  ['Could not read the remote branch. Check remote access and Git credentials. Nothing was pushed.', '读不到远程分支。请检查远程访问和 Git 凭据。什么都没推送。'],
  ['Could not read the upstream branch. Check remote access and Git credentials. Nothing was pushed.', '读不到上游分支。请检查远程访问和 Git 凭据。什么都没推送。'],
  ['Check out a local branch with a commit to push.', '请先检出一个有提交的本地分支再推送。'],
  ['Check out a local branch with a commit first.', '请先检出一个有提交的本地分支。'],
  ['Check out a local branch before changing its history.', '修改历史前请先检出一个本地分支。'],
  [/Finish the (.+?) before pushing\./g, (op: string) => `推送前请先完成 ${op}。`],
  ['This branch tracks another local branch. Update needs a remote upstream.', '这个分支跟踪的是另一个本地分支。更新需要一个远程上游分支。'],
  [/^No upstream is configured for this branch\./g, '这个分支没有配置上游分支。'],
  [/^Update stopped: the branches have diverged\. A fast-forward is not possible\. The local branch was not moved\./g, '更新已停止：两个分支已经分叉，无法快进，本地分支没有移动。'],
  [/(.+?) and (.+?) have diverged; --ff-only refuses to merge\. Nothing was changed\./g, (a: string, b: string) => `${a} 和 ${b} 已经分叉，--ff-only 拒绝合并。什么都没改。`],
  // ---- branches ----
  [/^Delete branch (.+)\?$/g, (b: string) => `删除分支 ${b}？`],
  [/^(.+) is not fully merged\. Delete it anyway\?$/g, (b: string) => `${b} 没有完全合并。仍然删除？`],
  [/^Delete (.+) on (.+)\?$/g, (b: string, r: string) => `删除 ${r} 上的 ${b}？`],
  ['Only the local branch is deleted. Its commits stay reachable from other branches and the reflog.', '只删除本地分支。它的提交仍然可以从其他分支和 reflog 找到。'],
  ['The current branch cannot be deleted. Check out another branch first.', '不能删除当前分支，请先检出另一个分支。'],
  ['No action is available for this branch until HEAD has a commit.', 'HEAD 有提交之前，这个分支没有可用的操作。'],
  ['Select a branch other than the current branch.', '请选择当前分支以外的分支。'],
  [/A (?:local )?branch named (.+?) already exists\./g, (b: string) => `已经有名为 ${b} 的分支。`],
  ['A local branch with that name already exists.', '已经有同名的本地分支。'],
  ['Enter a valid branch name.', '请输入有效的分支名。'],
  ['Enter a valid new branch name.', '请输入有效的新分支名。'],
  ['Enter a valid remote branch name.', '请输入有效的远程分支名。'],
  ['Make an initial commit before comparing branches.', '比较分支前请先做第一次提交。'],
  ['Make an initial commit before creating a branch from HEAD.', '从 HEAD 新建分支前请先做第一次提交。'],
  ['Selected branch changed or disappeared. Reopen Branches and review its new tip.', '选中的分支变了或不存在了，请重新打开“分支”查看。'],
  ['Current branch changed or is not a local branch. Reopen Branches.', '当前分支变了或不是本地分支，请重新打开“分支”。'],
  [/^Git did not switch: local changes or untracked files would be overwritten\. Commit, shelve or move them first\./g, 'Git 没有切换：本地修改或未跟踪文件会被覆盖。请先提交、搁置或移走它们。'],
  [/^Stopped before changing anything: switching would overwrite your local changes in /g, '还没做任何改动就停下了：切换会覆盖你在这些文件里的本地修改：'],
  ['No changed files: ', '没有改动的文件：'],
  // ---- merge / conflicts ----
  ['Git paused. Inspect the conflict, then use Continue or Abort in Git Log.', 'Git 已暂停。请查看冲突，然后在 Git 日志里选择“继续”或“中止”。'],
  [/Marked (.+?) resolved\. No commit or continue was run\./g, (f: string) => `已把 ${f} 标记为已解决。没有提交，也没有继续。`],
  ['Remove the remaining Git conflict marker lines before marking this file resolved.', '标记为已解决前，请先删掉剩下的 Git 冲突标记行。'],
  ['Resolve and stage all conflicted paths before continuing.', '继续前请先解决并暂存所有冲突文件。'],
  ['Resolve unmerged index entries first.', '请先解决未合并的文件。'],
  ['Resolve Conflicts', '解决冲突'],
  ['This operation could overwrite an ignored file or directory. Move it to safety and try again.', '这个操作可能覆盖一个被忽略的文件或目录，请先把它移到安全位置再试。'],
  ['An ignored or excluded untracked path could be overwritten. Move it to safety first.', '一个被忽略的未跟踪文件可能被覆盖，请先把它移到安全位置。'],
  ['Too many conflict regions for the text editor. Use Git to resolve this file.', '冲突块太多，文本编辑器处理不了，请用 Git 解决这个文件。'],
  // ---- stash / worktree / tag / shelf ----
  ['Cleared all Git stashes.', '已清空所有 Git 贮藏。'],
  ['Created a native Git stash.', '已创建 Git 贮藏。'],
  ['Applied the changes. The Git stash was kept.', '已应用改动，Git 贮藏保留。'],
  [/Switched to (.+?) with the stashed changes\. The stash was dropped\./g, (b: string) => `已切换到 ${b} 并带上贮藏的改动，贮藏已删除。`],
  ['Dropped the selected Git stash.', '已删除选中的 Git 贮藏。'],
  ['There are no stashes to clear.', '没有可以清空的贮藏。'],
  ['No changes in the selected stash scope.', '选中的贮藏范围里没有改动。'],
  ['Create an initial commit before stashing or applying changes.', '贮藏或应用改动前请先做第一次提交。'],
  ['Apply requires a clean working tree and index, including untracked files. The stash was kept.', '应用贮藏需要干净的工作区和暂存区（包括未跟踪文件）。贮藏已保留。'],
  ['The stash stack changed. Reopen Git Stashes; the old position is not safe to use.', '贮藏列表变了，请重新打开“Git 贮藏”，原来的位置已经不可靠。'],
  ['This worktree has uncommitted changes or untracked files.', '这个工作树有未提交的修改或未跟踪的文件。'],
  ['Pruned the stale worktree entry.', '已清理失效的工作树记录。'],
  [/Removed the worktree (.+?)\./g, (w: string) => `已删除工作树 ${w}。`],
  ['This worktree is locked. Unlock it with git worktree unlock first.', '这个工作树被锁定了，请先用 git worktree unlock 解锁。'],
  ['The selected worktree changed. Reopen Worktrees before acting.', '选中的工作树变了，请重新打开“工作树”再操作。'],
  ['Choose a folder for the worktree.', '请为工作树选择一个文件夹。'],
  [/Created local lightweight tag (.+?)\. Nothing was pushed\./g, (n: string) => `已创建本地轻量标签 ${n}，没有推送。`],
  [/Tag (.+?) already exists\./g, (n: string) => `标签 ${n} 已存在。`],
  ['That tag already exists. Nothing will be replaced.', '这个标签已存在，不会被替换。'],
  ['Create an initial commit before tagging HEAD.', '给 HEAD 打标签前请先做第一次提交。'],
  ['Shelf changed; refresh before retrying.', '搁置变了，请刷新后再试。'],
  ['Enter a shelf name of 1 to 200 characters.', '请输入 1 到 200 个字符的搁置名称。'],
  ['Choose at least one file of the shelf.', '请至少选择搁置里的一个文件。'],
  ['Use a unique, non-empty changelist name of up to 80 characters on one line.', '更改列表名称不能为空、不能重复，单行且最多 80 个字符。'],
  ['Enter a single-line stash message of at most 320 characters.', '贮藏说明请写成单行，最多 320 个字符。'],
  ['Git: Clone is unavailable. Enable the built-in Git extension and install Git, then retry.', 'Git：克隆不可用。请启用内置的 Git 扩展并安装 Git 后再试。'],
  // ---- history / diff ----
  ['Restore canceled: save or discard pending changes, then reopen local history.', '恢复已取消：请先保存或放弃未保存的修改，再重新打开本地历史。'],
  ['Snapshot restored. The previous contents are in local history.', '快照已恢复，之前的内容保存在本地历史里。'],
  ['The snapshot already matches the file.', '快照和文件内容一样。'],
  ['Local history requires an eligible local workspace file and enabled history.', '本地历史需要工作区里符合条件的本地文件，并且已开启本地历史。'],
  ['No saved snapshots for this file.', '这个文件没有保存的快照。'],
  ['Could not complete the local history action. Check for changes, file limits, or unavailable storage and reopen history.', '本地历史操作没有完成。请检查文件改动、大小限制或存储是否可用，然后重新打开历史。'],
  ['Could not update the JetChange setting.', '无法修改 JetChange 设置。'],
  ['No current committed line to compare.', '当前没有可以比较的已提交行。'],
  ['Open a file of a Git worktree first.', '请先打开一个 Git 工作树里的文件。'],
  ['This file is not inside an open Git worktree.', '这个文件不在已打开的 Git 工作树里。'],
  ['Select lines of the file first.', '请先在文件里选中几行。'],
  ['Cannot open this commit diff. Both sides must be available locally as small text blobs.', '无法打开这个提交的差异。两边都必须是本地可用的小文本文件。'],
  [/Binary or non-UTF-8 (?:file|blob): (?:a native )?text diff is not available\./g, '二进制或非 UTF-8 文件，无法显示文本差异。'],
  [/Text (?:comparison is|diffs are) limited to 1 MiB per blob\./g, '文本比较每个文件最多 1 MiB。'],
  ['History filtering reached the candidate budget. Narrow by branch, path, or author.', '筛选历史达到上限，请按分支、路径或作者缩小范围。'],
  ['Expected a calendar date in YYYY-MM-DD format.', '日期格式应为 YYYY-MM-DD。'],
  [/(.+?) does not exist on disk \(deleted\)\. Use Show Diff to see its last committed version\./g, (f: string) => `${f} 在磁盘上不存在（已删除）。请用“显示差异”查看它最后提交的版本。`],
  // ---- onboarding ----
  [/^Getting Started$/, '新手入门'],
  [/^Turn Off Shortcuts$/, '关闭快捷键'],
  [/^Show Shortcuts$/, '查看快捷键'],
  [/JetChange uses IntelliJ IDEA's shortcuts in Git folders: (.+?) They replace the editor's own keys there\./, (keys: string) => `JetChange 在 Git 文件夹里使用 IntelliJ IDEA 的快捷键：${keys.replace(/ commit/, ' 提交').replace(/ push/, ' 推送').replace(/ update project/, ' 更新项目').replace(/ Git log/, ' Git 日志')} 它们在这些文件夹里会替换编辑器自带的快捷键。`],
  ['Version details copied.', '版本信息已复制。'],
  ['Open the JetChange icon in the Activity Bar to start: check files, then press Ctrl+K.', '点活动栏里的 JetChange 图标开始：勾选文件，然后按 Ctrl+K。'],
  ['Only the Default changelist exists. Create another one first.', '只有 Default 更改列表。请先新建一个。'],
  ['Only the Default changelist exists.', '只有 Default 更改列表。'],
  ['Choose a changelist other than Default.', '请选择 Default 以外的更改列表。'],
  // ---- generic tails ----
  [/ Nothing was changed\./g, ' 什么都没改。'],
  [/ Nothing was pushed\./g, ' 什么都没推送。'],
  [/ No commit was made\./g, ' 没有提交。'],
  [/ Inspect it with native Git\./g, ' 请用 Git 命令行查看。'],
  [/ Use native Git\./g, ' 请用 Git 命令行处理。'],
];

/** Translate a host message for the current UI language (unknown text is returned as it is). */
export function localize(text: string): string {
  if (!text || uiLocale() !== 'zh-cn') return text;
  let out = text;
  for (const [from, to] of zh) {
    if (typeof from === 'string') { if (out.includes(from)) out = out.split(from).join(to as string); }
    else { from.lastIndex = 0; out = typeof to === 'string' ? out.replace(from, to) : out.replace(from, (_m: string, ...g: unknown[]) => to(...g.filter((x): x is string => typeof x === 'string'))); }
  }
  return out;
}

type Kind = 'showInformationMessage' | 'showWarningMessage' | 'showErrorMessage';
async function show(kind: Kind, message: string, ...rest: unknown[]): Promise<string | undefined> {
  const call = vscode.window[kind] as unknown as (m: string, ...r: unknown[]) => Thenable<unknown>;
  if (uiLocale() !== 'zh-cn') return await call(message, ...rest) as string | undefined;
  const shown = rest.map(x => typeof x === 'string' ? localize(x)
    : x && typeof x === 'object' && !('title' in x) && typeof (x as { detail?: unknown }).detail === 'string' ? { ...x, detail: localize((x as { detail: string }).detail) } : x);
  const result = await call(localize(message), ...shown);
  // Callers compare the answer with the English label they passed.
  const index = typeof result === 'string' ? shown.indexOf(result) : -1;
  return (index >= 0 ? rest[index] : result) as string | undefined;
}
/** Notifications and modal dialogs in the UI language. Buttons come back as the labels the caller passed. */
export const say = {
  info: <T extends string>(message: string, ...rest: (T | vscode.MessageOptions)[]) => show('showInformationMessage', message, ...rest) as Promise<T | undefined>,
  warn: <T extends string>(message: string, ...rest: (T | vscode.MessageOptions)[]) => show('showWarningMessage', message, ...rest) as Promise<T | undefined>,
  error: <T extends string>(message: string, ...rest: (T | vscode.MessageOptions)[]) => show('showErrorMessage', message, ...rest) as Promise<T | undefined>,
};
