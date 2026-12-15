[English](./README.md) | [简体中文](./README.zh-CN.md)

<p align="center"><img src="media/icon.png" width="96" alt="JetChange 图标"></p>

<h1 align="center">JetChange：把 IntelliJ IDEA 的 Git 搬到 VS Code、Cursor 和 Kiro</h1>

<p align="center"><b>从 IntelliJ IDEA、WebStorm、PyCharm 换到 AI 编辑器后，最想念的是不是它的 Git？</b><br>
JetChange 把你熟悉的 IDEA Git 用法搬到 VS Code 及基于它的编辑器上：免暂存提交、更改列表、搁置、Git 日志提交图、三栏合并窗口、更新项目。</p>

<p align="center">
  <a href="./LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg"></a>
  <img alt="VS Code 1.90+" src="https://img.shields.io/badge/VS%20Code-1.90%2B-007ACC">
  <img alt="Cursor" src="https://img.shields.io/badge/Cursor-supported-000000">
  <img alt="Kiro" src="https://img.shields.io/badge/Kiro-supported-7B3FE4">
  <img alt="No runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen">
</p>

<p align="center"><img src="docs/images/git-log.png" alt="带提交图、筛选和提交详情的 Git 日志"></p>

## 为什么做这个

Cursor、Kiro 这类 AI 编辑器都基于 VS Code，Git 界面也沿用 VS Code 那一套：有暂存区，源代码管理是一个平铺列表，没有像样的日志窗口。如果你习惯了 **Ctrl+K** 提交勾选的文件、**Alt+9** 打开日志，JetChange 能把这些找回来，名称、布局和快捷键都和 IntelliJ IDEA 一致。

它是一个标准的 VS Code 扩展：同一个 `.vsix` 可以装在 VS Code、Cursor、Kiro 以及其他基于 VS Code 的编辑器里。它调用你 PATH 里的 `git`，不需要账号，不收集任何数据，没有运行时依赖。它和内置 Git 扩展可以同时使用，不需要禁用任何东西。

## 功能

**IDEA 式提交**
- 勾选要提交的文件，点 **提交** 或 **提交并推送…**，不用 `git add`。没勾选的文件和它们的暂存状态都不会动。
- 已跟踪的改动和“未跟踪的文件”分组显示，被忽略的文件不出现。
- 双击文件查看差异：左边是 HEAD，右边就是你的真实文件，可以直接修改。
- 右键文件：**显示差异**、**打开文件**、**回滚…**、**在资源管理器视图中定位**、**在文件资源管理器中打开所在目录**。
- 一个窗口里可以有多个仓库，每个仓库有自己的颜色、分支和路径。

<p align="center"><img src="docs/images/commit-form.png" width="360" alt="提交表单"></p>

**更改列表与搁置**
- 把不相关的工作分到不同的更改列表，一次提交或搁置一个列表。
- **搁置**勾选的文件或全部改动，之后再恢复；原生 `git stash` 也单独提供。

**Git 日志**
- 底部面板显示彩色提交图，可按分支 / 标签切换范围、按文字搜索。
- 通过下拉框按 **作者**、**日期**（今天、昨天、近 7 / 30 天、自定义范围）和 **路径** 筛选。
- 提交详情包含标题、正文、作者、时间、父提交和变更文件，点文件看差异。
- 右键提交：复制修订号、检出、新建分支、拣选、还原、重置（Soft / Mixed / Hard）、**交互式变基**（pick、reword、squash、fixup、drop、调整顺序）。

**更新、合并与分支**
- **更新项目**（Ctrl+T）与 IDEA 相同：对勾选的每个仓库（默认全选）先提取，再把**当前分支**更新到**它自己的上游**（feature ← origin/feature）：能快进就快进，同时有本地提交时可选 **合并** 或 **变基**。可选同时快进其他本地分支（如 `master`，相当于 IDEA 分支菜单里的“更新”）。它不会把一个分支合并进另一个分支；这件事用分支弹窗里的 **Update 'master', then Merge into 'feature'**。其他文件的本地改动原样保留；更新会改到的文件，改动先存起来、更新完再放回去（“使用 Stash”）。完成后会列出每个仓库的结果。
- **分支弹窗**（Ctrl+Shift+`）：切换、新建、比较、合并、变基。
- **推送**（Ctrl+Shift+K）先列出待推送的提交，从不强制推送；也提供提取和拉取。
- 状态栏：显示分支和 ↑领先 ↓落后，旁边的 **Git** 按钮打开分组的 Git 菜单（相当于 IDEA 的 VCS 弹窗）。

**冲突、Blame 与本地历史**
- 合并、变基、拣选出现冲突时打开 **三栏合并窗口**：我的 · 可编辑的结果 · 他们的，可逐块接受，一键合并所有无冲突改动。
- 当前行显示 **行内 Blame**，悬停查看完整提交和差异。
- **本地历史**：每次保存自动快照，可以对比和恢复任意版本。

<p align="center"><img src="docs/images/merge.png" alt="三栏合并窗口"></p>

*所有截图都用插件自己的界面代码和一个虚构的示例项目渲染（`npm run screenshots`）。*

## IntelliJ IDEA 功能在哪

| IntelliJ IDEA | JetChange 中的位置 | 快捷键 |
| --- | --- | --- |
| 提交工具窗口 | 活动栏 **G** 图标 → **提交** | `Ctrl+K` |
| 提交对话框 | **打开提交对话框…**（同一个表单，在编辑器标签页中） | — |
| 本地更改 / 未版本化文件 | **按仓库分组的改动** 视图 | — |
| 更改列表、搁置 | 改动视图工具栏、**搁置** 视图 | — |
| Git 工具窗口 → 日志 | 底部面板 **JetChange → Git 日志** | `Alt+9`（`Cmd+9`） |
| 更新项目 | 状态栏 **Git** → 更新项目 | `Ctrl+T` |
| 推送 | 状态栏 **Git** → 推送 | `Ctrl+Shift+K` |
| 分支弹窗 | 状态栏分支项 | ``Ctrl+Shift+` `` |
| VCS 操作弹窗 | 状态栏 **Git** | ``Alt+` `` |
| 回滚 | 右键改动的文件 → **回滚…** | `Ctrl+Alt+Z`（改动列表、提交表单或当前打开的文件） |
| 跳转到源码 | 右键 → **打开文件**，或行内图标 | — |
| 显示差异 | 双击改动的文件 | `Ctrl+D`（改动列表、提交表单） |
| 解决冲突 | 状态栏冲突数，或 Git 菜单 | — |
| Git Blame 注解 | 显示在当前行 | — |
| 本地历史 | 编辑器标题栏 → **显示本地历史** | — |

macOS 上用 `Cmd` 代替 `Ctrl`。要关闭全部快捷键，设置 `"jetchange.ideaShortcuts": false`。

## 安装

> **从 Branchwork / Git Workbench 升级？** 安装 JetChange 后卸载 Branchwork。第一次启动时会接管你的设置、本地历史、更改列表和提交说明历史，搁置照常可用。

1. 从 [Releases](https://github.com/chaosudemeimei/jetchange/releases) 下载 `jetchange-<版本>.vsix`。
2. 在 VS Code、Cursor 或 Kiro 中：扩展面板（`Ctrl+Shift+X`）→ `…` → **从 VSIX 安装…**，选择这个文件。
   也可以在终端执行 `code --install-extension jetchange-<版本>.vsix`（Cursor 和 Kiro 把 `code` 换成 `cursor` 或 `kiro`）。
3. 按提示重新加载，打开一个 Git 文件夹，点活动栏里的 **G** 图标。

要求：编辑器支持 VS Code API 1.90 及以上，PATH 里有 Git（交互式变基需要 2.38+），只在受信任的本地文件夹中工作。

## 常见问题

**状态栏里哪些是 JetChange 的？** `⑂ Git`（Git 菜单）和 `⑂ <分支> ↑n ↓n · <仓库>`（分支弹窗）。旁边的仓库名、`分支*` 和同步图标属于编辑器内置的 Git。

**“提交…”和“打开提交对话框…”有什么区别？** 是同一个表单，勾选的文件和提交说明完全共享。**提交…**（`Ctrl+K`）聚焦侧边栏里的表单；**打开提交对话框…** 在编辑器标签页里打开，适合需要更大空间的时候。

**更新项目会怎么处理我的本地改动？** 更新不涉及的文件，改动和暂存状态都保留。更新会改到的已跟踪文件，改动先存起来、更新完再放回去；如果放回时冲突，你的版本会留在贮藏列表里（Git → Git 贮藏…）。如果有未跟踪文件挡在路上，更新会在改动任何东西之前停下，并打开和 IDEA 一样的“阻止合并的未跟踪文件”对话框：可以删除（移到回收站）、和合并进来的版本对比，或移到备份，然后继续更新。

**会替代内置 Git 吗？** 不会，两者并存。不想看到内置的源代码管理图标，可以右键它 → 隐藏。

**快捷键冲突怎么办？** `Ctrl+K` 是很多内置组合键的前缀，`Ctrl+T` 原本是符号搜索。插件只在受信任的 Git 工作区里、并且不在终端和输入框时改用 IDEA 快捷键。把 `jetchange.ideaShortcuts` 设为 `false` 可恢复编辑器自己的按键。

## 设置项

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `jetchange.ideaShortcuts` | `true` | IDEA 快捷键 |
| `jetchange.language` | `auto` | 窗口、表单和提示的语言：`auto` 跟随电脑（Windows 显示语言、macOS / Linux 区域设置），`editor` 跟随编辑器，或固定为 `en` / `zh-cn`。命令和菜单名称由编辑器翻译，始终跟随编辑器语言。 |
| `jetchange.commit.beforeCommitChecks` | `true` | 提交前检查新增的代码：有冲突标记、调试输出或 TODO/FIXME 时先提醒 |
| `jetchange.git.autofetchMinutes` | `15` | 每隔 N 分钟在后台获取远程（0 = 关闭） |
| `jetchange.commit.presentation` | `sidebar` | `Ctrl+K` 打开侧边栏表单（`sidebar`）还是对话框（`dialog`） |
| `jetchange.log.openOnStartup` | `true` | 启动时显示一次 Git 日志 |
| `jetchange.inlineBlame.enabled` | `true` | 当前行 Blame |
| `jetchange.localHistory.enabled` | `true` | 保存时快照 |

## 从源码构建

```sh
npm ci
npm run compile      # 类型检查、编译并打包 webview
npm test             # 在临时仓库里用真实 Git 跑单元测试
npm run package      # 生成 dist/jetchange-<版本>.vsix
```

在 VS Code 里按 `F5` 可以在扩展开发宿主中试用。详见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 限制

- 按整个文件提交，暂不支持只提交部分行。
- 交互式变基支持不超过 50 个提交的线性范围。
- 扩展无法往编辑器顶部菜单栏加菜单，所以 Git 菜单做成了弹窗。

改写历史（Reset --hard、交互式变基）前请先备份，这类操作都会先确认。

## 相关项目

[IdeaGitTool](https://github.com/PGshen/vs-idea-gittool) 复刻 Rebased / IntelliJ 的 Git 界面，功能面更广。[GitLens](https://github.com/gitkraken/vscode-gitlens) 是最完整的 Blame 和历史浏览工具。JetChange 是独立实现（见 [NOTICE](NOTICE)）。

## 许可证

[Apache License 2.0](LICENSE)。与 JetBrains、Microsoft、Anysphere（Cursor）、Kiro 无关联。
