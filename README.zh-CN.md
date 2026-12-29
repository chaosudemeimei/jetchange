[English](./README.md) | [简体中文](./README.zh-CN.md)

<p align="center"><img src="media/icon.png" width="96" alt="JetChange 图标"></p>

<h1 align="center">JetChange</h1>

<p align="center"><b>把 IntelliJ IDEA 的 Git 用法搬到 VS Code、Cursor 和 Kiro。</b><br>
勾选提交、更改列表、搁置（Shelf）、带提交图的 Git 日志、三栏合并窗口、更新项目（Update Project）、IDEA 的推送和拉取对话框、分支弹窗，以及 IDEA 的快捷键，在基于 VS Code 的编辑器里都能用。</p>

<p align="center">
  <a href="https://github.com/chaosudemeimei/jetchange/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/chaosudemeimei/jetchange?color=7B3FE4"></a>
  <a href="https://github.com/chaosudemeimei/jetchange/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/chaosudemeimei/jetchange/actions/workflows/ci.yml/badge.svg"></a>
  <a href="./LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg"></a>
  <img alt="VS Code 1.90+" src="https://img.shields.io/badge/VS%20Code-1.90%2B-007ACC">
  <img alt="Cursor" src="https://img.shields.io/badge/Cursor-supported-000000">
  <img alt="Kiro" src="https://img.shields.io/badge/Kiro-supported-7B3FE4">
  <img alt="运行时依赖 0" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen">
  <img alt="界面语言：英文、简体中文" src="https://img.shields.io/badge/UI-English%20%7C%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-orange">
</p>

<p align="center"><img src="docs/images/where-jetchange.png" alt="JetChange 在 VS Code 里的样子：侧边栏是提交视图，底部面板是 Git 日志，编辑器标题栏和状态栏有 Git 按钮"></p>

<p align="center"><a href="https://marketplace.visualstudio.com/items?itemName=chaosudemeimei.jetchange"><b>VS Code 商店</b></a> · <a href="https://open-vsx.org/extension/chaosudemeimei/jetchange"><b>Open VSX（Kiro、Cursor）</b></a> · <a href="https://github.com/chaosudemeimei/jetchange/releases/latest">下载 .vsix</a> · <a href="#快速上手">快速上手</a> · <a href="#idea-里的功能在-jetchange-的哪里">功能在哪</a> · <a href="#快捷键">快捷键</a> · <a href="CHANGELOG.md">更新日志</a></p>

---

## 目录

- [为什么做 JetChange](#为什么做-jetchange)
- [IDEA 里的功能在 JetChange 的哪里](#idea-里的功能在-jetchange-的哪里)
- [快速上手](#快速上手)
- [功能详解](#功能详解)
  - [提交工具窗口](#1-提交工具窗口)
  - [显示差异和部分提交](#2-显示差异和部分提交)
  - [更改列表、搁置和贮藏](#3-更改列表搁置和贮藏)
  - [Git 日志](#4-git-日志)
  - [文件历史、Blame 和比较](#5-文件历史blame-和比较)
  - [更新项目和更新信息](#6-更新项目和更新信息)
  - [推送、拉取和提取](#7-推送拉取和提取)
  - [分支弹窗](#8-分支弹窗)
  - [冲突对话框和三栏合并窗口](#9-冲突对话框和三栏合并窗口)
  - [找回丢失的提交（Reflog）](#10-找回丢失的提交reflog)
  - [标签、远程、补丁、工作树、克隆](#11-标签远程补丁工作树克隆)
  - [本地历史](#12-本地历史)
  - [Git 菜单、编辑器按钮和状态栏](#13-git-菜单编辑器按钮和状态栏)
- [快捷键](#快捷键)
- [设置项](#设置项)
- [JetChange、内置 Git 和 IDEA 对比](#jetchange内置-git-和-idea-对比)
- [安全](#安全)
- [性能](#性能)
- [隐私](#隐私)
- [从 Branchwork / Git Workbench 升级](#从-branchwork--git-workbench-升级)
- [常见问题](#常见问题)
- [限制和计划](#限制和计划)
- [反馈和联系](#反馈和联系)
- [从源码构建](#从源码构建)
- [相关项目](#相关项目) · [许可证](#许可证)

## 为什么做 JetChange

很多人用了多年 IntelliJ IDEA、WebStorm、PyCharm、GoLand 或 Android Studio，现在改用 Cursor、Kiro 这类 AI 编辑器，或者装了 AI 插件的 VS Code。这些编辑器都基于 VS Code，Git 界面也一样：

- 要先**暂存**（`git add`），不能直接勾选要提交的文件。
- 只有一个平铺的**源代码管理**列表，没有更改列表，也没有搁置。
- 没有带提交图、筛选和提交详情的 **Git 日志**窗口。
- 没有**三栏合并窗口**，没有**更新项目**，也没有先列出待推送提交的**推送对话框**。
- 快捷键也不同：`Ctrl+K`、`Alt+9` 和 Git 无关。

JetChange 把 IDEA 的用法搬了回来。名称、布局和快捷键都跟 IDEA 一样，手感不用重新练：`Ctrl+K` 提交勾选的文件，`Ctrl+Shift+K` 推送，`Ctrl+T` 更新项目，`Alt+9` 打开日志。

它是一个普通的 VS Code 扩展。同一个 `.vsix` 可以装在 **VS Code、Cursor、Kiro、VSCodium、Windsurf** 等所有 VS Code API 1.90 及以上的编辑器里。它调用 PATH 里的 `git`，不需要账号，不收集任何数据，也没有运行时依赖。它和内置 Git 扩展同时运行，什么都不用关。

## IDEA 里的功能在 JetChange 的哪里

下面两张图是同一个项目，**编号相同的地方功能相同**。两张图用的都是虚构的示例项目。

<table>
<tr><th>IntelliJ IDEA（新界面）</th><th>装了 JetChange 的 VS Code / Cursor / Kiro</th></tr>
<tr><td><img src="docs/images/where-idea.png" alt="IntelliJ IDEA 布局，带编号"></td><td><img src="docs/images/where-jetchange.png" alt="JetChange 布局，编号对应"></td></tr>
</table>

| 编号 | IntelliJ IDEA 里 | JetChange 里 | 快捷键（Windows / Linux · macOS） |
| --- | --- | --- | --- |
| 1 | 左侧的 **Commit（提交）** 工具窗口按钮 | 最左边活动栏里的 **JetChange** 图标 | — |
| 2 | 提交工具窗口：更改、未受版本控制的文件、提交信息、提交 / 提交并推送 | JetChange 侧边栏顶部的 **提交** 视图，布局相同 | `Ctrl+K` · `Cmd+K` |
| 3 | **Shelf（搁置）** 页签、更改列表 | 提交视图下面的 **按仓库分组的改动** 和 **搁置** 视图 | — |
| 4 | 主菜单 **Git** | 编辑器标题栏（每个打开的文件右上角）的 **Git 按钮** | ``Alt+` `` · `Ctrl+V` |
| 5 | 行内 Blame / **使用 Git Blame 注解** | 当前行末尾的 Blame；右键 → **Git：使用 Git Blame 注解** | — |
| 6 | **Git** 工具窗口 | 底部面板的 **JETCHANGE** 页签 | `Alt+9` · `Cmd+9` |
| 7 | **Log（日志）** 页签：分支、提交图、筛选、改动的文件 | 这个页签里的 **Git 日志**，同样是三栏 | `Alt+9` · `Cmd+9` |
| 8 | VCS 操作弹窗 | 状态栏的 **⑂ Git**：分组的 Git 菜单 | ``Alt+` `` · `Ctrl+V` |
| 9 | 工具栏 / 状态栏的分支小部件 | 状态栏的 **⑂ 分支 ↑领先 ↓落后 · 仓库**：分支弹窗 | ``Ctrl+Shift+` `` |

其他常用操作的对应关系：

| IntelliJ IDEA 里 | JetChange 里 |
| --- | --- |
| 提交对话框（独立窗口） | Git 菜单 → **打开提交对话框…**（同一个表单，开在编辑器标签页里） |
| 显示差异（`Ctrl+D`） | 双击改动的文件，或者选中后按 `Ctrl+D` / `Enter` |
| 回滚（`Ctrl+Alt+Z`） | 右键改动的文件 → **回滚…**，或者 `Ctrl+Alt+Z` |
| 跳转到源码（`F4`） | 右键 → **打开文件（跳转到源码）**，或者行内图标 |
| 更新项目（`Ctrl+T`） | `Ctrl+T`，或者 Git 菜单 → **更新项目…** |
| 推送（`Ctrl+Shift+K`） | `Ctrl+Shift+K`，或者 **提交并推送…** |
| Git → 显示历史 | 在编辑器或资源管理器里右键文件 → **Git：显示历史** / **显示 Git 历史** |
| Git → 显示选中内容的历史 | 选中几行 → 右键 → **显示选中行的 Git 历史** |
| Git → 与分支比较 / 与修订版比较 | 右键 → **Git：与分支比较…** / **Git：与修订版比较…** |
| 解决冲突 | 状态栏的冲突数，或者 Git 菜单 → **解决冲突…** |
| Git → 未提交的更改 → 搁置更改 | 提交视图工具栏 / 改动视图 → **搁置勾选的文件…** |
| Git → 未提交的更改 → 贮藏 / 取消贮藏 | Git 菜单 → **Git 贮藏…** |
| 本地历史 → 显示历史 | 编辑器标题栏或右键 → **显示本地历史** |
| 设置 → 版本控制 → Git | 设置 → 搜索 `jetchange` |

## 快速上手

1. **从商店安装。** 打开扩展面板（`Ctrl+Shift+X`），搜索 **JetChange**，点安装。
   - **Kiro、Cursor、VSCodium、Windsurf：** 来自 [Open VSX](https://open-vsx.org/extension/chaosudemeimei/jetchange)。
   - **VS Code：** 来自 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=chaosudemeimei.jetchange)。新扩展在搜索里出现可能要等一天，期间可以直接用这个链接。
   - **或者装安装包：** 到 [Releases](https://github.com/chaosudemeimei/jetchange/releases/latest) 下载 `jetchange-<版本号>.vsix`，扩展面板 → 右上角 `…` → **从 VSIX 安装…**。也可以在终端运行：`code --install-extension jetchange-<版本号>.vsix`（Cursor 用 `cursor`，Kiro 用 `kiro`）。
2. 提示重新加载时点重新加载，然后打开一个包含 Git 仓库的文件夹（多个仓库也行）。
3. 点活动栏里的 **JetChange** 图标。**提交** 视图会列出你的改动，**Git 日志** 会在底部面板打开。
4. 勾选要提交的文件，写提交信息，点 **提交**（在信息框里按 `Ctrl+Enter` 也行），或者 **提交并推送…**。

要求：VS Code API 1.90 及以上的编辑器，PATH 里有 Git（交互式变基需要 Git 2.38 及以上）。JetChange 只在受信任的本地文件夹里工作，受限模式下不启用。

> **小技巧：** 如果不再用内置的源代码管理视图，可以右键它在活动栏的图标 → **隐藏**。两个可以同时装着。

## 功能详解

所有截图都由 JetChange 真实的界面代码渲染，数据是虚构的示例项目（`npm run screenshots`）。

### 1. 提交工具窗口

<p align="center"><img src="docs/images/commit-form-zh.png" width="400" alt="提交表单"></p>

- **不用暂存，直接勾选提交。** 勾选要提交的文件，点 **提交** 或 **提交并推送…**，不需要 `git add`。没勾选的文件和它们的暂存状态都不会动。
- **和 IDEA 一样的布局。** 顶部一行窄工具栏（仓库和工作树、分支 · 更改列表、按目录分组、全部展开 / 折叠、在标签页打开），下面是 **更改** 和 **未受版本控制的文件** 两组，每组有一个全选框。文件显示为"文件名 + 灰色目录 + 一个字母的状态（A、M、D、R）"，颜色和 IDEA 一致。被忽略的文件不显示。
- **多个仓库一起提交。** 打开多个仓库时，在工作树选择里选 **所有仓库**，所有仓库的改动显示在一个列表里，按仓库分组，每组有自己的全选框。提交时每个仓库各提交一次，依次进行。
- **修改上次提交**（Amend）：自动填入上次的提交信息，并替换上一个提交。如果那个提交已经推送过，会先提醒。
- **提交信息历史**（`Ctrl+M`，或点 **历史**）：这个工作区和分支最近用过的提交信息。
- **提交类型下拉框**（Conventional Commits 约定式提交）：feat、fix、docs、style、refactor、test、chore，每项都带中文说明。选中后在开头写入 `type(scope): `，已经写好的 scope 会保留。scope 留空（`fix(): x`）时会按 `fix: x` 提交。
- **标题字数提示**：*主题 n/50*，超过 50 个字符变橙色。
- **作者和 Sign-off**（⚙ 里）：用别的作者身份提交（`姓名 <邮箱>`，会从历史里给出候选），以及加上 `Signed-off-by` 尾注。
- **提交前检查**（IDEA 的 Before Commit）：勾选的文件有未保存的改动时，提供 **保存并提交**。本次提交**新增**的行里如果有冲突标记、调试输出（`console.log`、`System.out.println`、`printStackTrace()`、`debugger` 等）或 TODO/FIXME，会列出文件和行号，再让你选 **仍然提交**。已经提交过的旧代码不会报。
- **更多提交前选项**（默认都关闭，在设置里搜 `jetchange.commit`）：`reformat` 用编辑器的格式化功能整理勾选的文件（IDEA 的 *Reformat code*），`optimizeImports` 整理导入（*Optimize imports*），`checkProblems` 在勾选的文件里有编辑器已知的错误（或错误和警告）时提醒（*Analyze code*），`beforeCommitCommand` 在每次提交前先运行一条命令，比如 `npm test`、`mvn -q compile`，构建或测试失败时可以停下，也可以选 **仍然提交**。命令可以取消、有超时，并且只能写在你的*用户*设置里，所以任何仓库都没法让你的编辑器运行命令。
- **可拖动的分隔条**：在文件列表和提交信息之间（拖动、方向键、双击恢复默认），高度会记住。
- **打开提交对话框…**：在编辑器标签页里打开同一个表单，地方更大。勾选状态和草稿和侧边栏共用。
- **右键文件**：显示差异、打开文件（跳转到源码）、回滚…、在资源管理器视图中定位、在文件资源管理器中打开所在目录。**按仓库分组的改动** 视图里还有 移动到更改列表… 和 添加到 .gitignore…。
- **IDEA 风格的文件图标**：Java 文件显示 IDEA 的类图标（C 类、I 接口、E 枚举、异常、测试、抽象类、Kotlin K），其他文件显示类型标记（TS、JS、XML、Maven、Gradle、JSON、YAML 等），文件夹显示它的角色（模块、源码根、测试根、资源）。类型只根据文件名判断，不读取文件内容。

**回滚…** 和 IDEA 的规则一样：修改、暂存、删除、重命名的文件恢复到 HEAD；新增的文件取消版本控制，但文件留在磁盘上。回滚前会先把每个文件的当前版本另存一份。

### 2. 显示差异和部分提交

<p align="center"><img src="docs/images/commit-diff-zh.png" alt="IDEA 风格的比较窗口，每处改动和每一行都有勾选框"></p>

- 双击改动的文件（或按 `Ctrl+D` / `Enter`）打开 **IDEA 风格的比较窗口**：左边是 HEAD，**右边是你真实的文件**，可以直接在里面改。
- 颜色和 IDEA 一样：蓝色 = 修改，绿色 = 新增，灰色 = 删除。改动的词会高亮，没改的部分会折叠。
- `F7` / `Shift+F7` 在差异之间跳转。**»** 把 HEAD 里的内容拿回你的文件。工具栏有 **撤销** 和 **保存**（`Ctrl+S`）。如果文件在磁盘上被改过，或者在别的编辑器里有未保存的修改，会拒绝保存。
- **部分提交**：每处改动有一个勾选框，每个改动行也有一个。只提交勾选的行，文件那一行会显示 *部分 2/3*。提交在一个临时索引里完成（正常执行 hooks），你的工作区文件完全不动。
- **查看方式**：并排或**统一视图**、空白处理方式（不忽略 / 忽略首尾空白 / 忽略空白），以及 **长行自动换行**（会记住），长行不会再被截断。

<p align="center"><img src="docs/images/compare-unified-zh.png" alt="统一视图"></p>

把 `jetchange.diff.viewer` 设成 `editor` 就换回编辑器自带的差异视图。二进制、特别大、已删除和非 UTF-8 的文件总是用编辑器自带的差异视图。

### 3. 更改列表、搁置和贮藏

- **更改列表**：把不相关的改动分开放，切换当前列表，在列表之间移动文件，**重命名**或**删除**列表（里面的文件回到 Default），一次只提交一个列表。提交视图的工具栏会显示当前列表。
- **搁置**（IDEA 的 Shelf）：**搁置勾选的文件…** 或 **搁置全部更改列表…** 把改动先放到一边，并从工作区移走。在 **搁置** 视图里展开一条搁置能看到里面的文件，点一个文件能预览差异。**恢复搁置（保留副本）…** 会问你恢复哪些文件（部分恢复），也可以在某个文件那一行单独恢复它。删除之前，搁置一直保留。
- 搁置以 Git 引用的形式存在你的仓库里（`refs/branchwork/shelves/…`），重装编辑器也不会丢。
- **Git 贮藏…**：新建贮藏（可以包括未跟踪的文件）、预览、**应用并保留**、**删除这个贮藏**、**取消贮藏为新分支**（`git stash branch`：在当初贮藏的位置建新分支，并恢复暂存状态）、**清除全部贮藏**。

### 4. Git 日志

<p align="center"><img src="docs/images/git-log-zh.png" alt="Git 日志：提交图、筛选和提交详情"></p>

底部面板的 **JETCHANGE** 页签（`Alt+9`）就是 IDEA 的日志，分三栏：

**分支（左）**
- 顶部是 *分支或标签* 搜索框，下面是 HEAD（当前分支）、本地、按远程分组的远程分支、标签。
- 点一个分支只看它的历史。**按住 Ctrl/Cmd 点**多个分支可以一起看。按 `Escape` 回到全部引用。

**提交列表（中）**
- 彩色的**提交图**，和 IDEA 一样。
- 标题右边显示**引用标签**，带标签图标：黄色 = 当前分支，绿色 = 本地分支，紫色 = 远程分支，橙色 = 标签。本地分支和同名远程分支合并显示成 *origin & main*。
- **你自己的提交加粗显示**（作者邮箱等于仓库的 `user.email`）。合并提交显示为灰色。时间显示为相对时间（*8 分钟之前*、*今天 12:18*）。
- **筛选**：一个 *文本或哈希* 搜索框（完整或缩写哈希都行），**用户**（选作者）、**日期**（今天、昨天、最近 7 / 30 天、自定义范围）、**路径**（选文件夹或文件）。筛选可以组合，显示为可以单独删掉的标签。
- **按代码搜索历史**（搜索框旁边的 `{ }`，即 `git log -S`）：找出新增或删除某段代码的提交，不只是搜提交信息。在有好几年历史的仓库里大约 1 秒。
- **多个仓库一起看**：仓库 → 选多个。提交按时间合并，每个仓库有一条不同颜色的竖条。
- 只绘制屏幕上看得到的行，几千个提交也不卡。

**提交详情（右）**
- 改动以树形显示：仓库 → **模块**（灰色显示路径）→ 合并成一行的目录链 → 文件（IDEA 图标、数量、按改动类型着色）。点文件看差异。
- 标题、正文、合并请求编号、哈希、作者、本地时间、父提交（可以选和哪个父提交比较）、*包含在 N 个分支中：…*，以及这个提交上的引用。

**右键提交**（或 `Shift+F10` / 菜单键）
- **复制修订号**、**签出修订（分离 HEAD）**、**在此新建分支…**、**在此新建标签…**（附注标签或轻量标签）。
- **优选（Cherry-Pick）…**、**还原提交…**。
- **重置：Soft… / Mixed… / Hard…**：把当前分支重置到这个提交。
- **撤销提交…**（只能撤销最新的提交；改动留在工作区和暂存区；如果已经推送会提醒）。
- **从这里交互式变基…**：IDEA 的交互式变基对话框，可以保留、改写信息、压缩（squash）、合并（fixup）、丢弃、调整顺序，开始前会先检查。
- **与本地比较…**、**创建补丁…**（邮件格式，带作者和提交信息）。

所有分隔条都能拖动，宽度会记住。启动时会自动打开一次日志（`jetchange.log.openOnStartup`）。

### 5. 文件历史、Blame 和比较

<p align="center"><img src="docs/images/history-zh.png" alt="文件历史"></p>

- **Git：显示历史**（在编辑器或资源管理器里右键）：列出修改过这个文件的提交，会跟踪重命名。每一条都有 **显示差异**（那次提交改了什么）、**与本地比较**（可编辑）和 **获取这个版本**。
- **显示 Git 历史**：打开按这个文件筛选的 Git 日志。选中几行后，**显示选中行的 Git 历史** 只列出改过这几行的提交（`git log -L`）。
- **Git：与分支比较…**：把任意分支上的这个文件和你的本地文件比较。**Git：与修订版比较…**：选一个提交来比较。
- **文件夹也能看历史**：在资源管理器里右键文件夹 → 显示 Git 历史。
- **查看某个修订版的文件…**（Git 菜单 → 改动和历史）：选一个分支、标签或提交号，然后只读打开那个版本里的任意文件（IDEA 的 *Show repository at revision*）。
- **行内 Blame**：当前行末尾显示作者、时间和提交标题。鼠标悬停可以看完整的提交，并有 **打开提交差异** 和 **在 Git 日志中查看**。
- **Git：使用 Git Blame 注解**：在行号旁显示每一行的作者和日期，按新旧深浅着色，悬停显示提交。点注解打开那个提交。

### 6. 更新项目和更新信息

`Ctrl+T` 和 IDEA 的 **更新项目** 一样：

1. 选择要更新的仓库（默认全选，选择会按工作区记住）。
2. 每个仓库先 fetch，然后把**当前分支**更新到**它自己的上游**（feature ← origin/feature）：能快进就快进；本地也有新提交时，用 **合并** 或 **变基**（`jetchange.update.method`，对话框里两个都能选）。
3. 还可以顺便快进其他本地分支，比如你在 feature 上时把 `master` 也更新（IDEA 对未签出分支的 *Update*；`jetchange.update.otherBranches`）。这些分支只会快进，不会合并、变基或重置。
4. 你的本地改动会保留。更新不涉及的文件，改动和暂存都不动；更新涉及的已跟踪文件会先贮藏，更新完再恢复（*使用贮藏*）。如果恢复时冲突，你的版本留在贮藏列表里。
5. 最后的汇总会列出每个仓库：已更新、已是最新、跳过及原因、有冲突。详细过程在 *JetChange* 输出通道里。

<p align="center"><img src="docs/images/updateinfo-zh.png" alt="更新信息"></p>

然后 **更新信息**（IDEA 的 Update Info 页签）会列出每个仓库这次进来的提交（新的在前），以及选中提交改了哪些文件。双击文件可以比较更新前后。它会自动打开（`jetchange.update.showInfo`），也可以在汇总里点 *查看进来的提交*。

**未跟踪的文件阻止了合并**（IDEA 的同名对话框）：如果合并、变基、签出或更新会覆盖未跟踪的文件，会先停下，什么都不改。对话框把这些文件按仓库、模块、文件夹列成树。你可以 **删除**（移到回收站）、双击和即将进来的版本比较，或者 **移到一边并继续**（副本保存在 `.git/branchwork-untracked/<时间>/`）。

<p align="center"><img src="docs/images/untracked-zh.png" width="560" alt="未跟踪的文件阻止了合并"></p>

如果你确实想丢掉本地提交，可以选 **重置到远程分支**。它会确认两次，并写明每个仓库会丢掉几个提交。原来的位置保存在 `refs/branchwork/backup/` 下，本地文件改动保留（`git reset --keep`）。

### 7. 推送、拉取和提取

<p align="center"><img src="docs/images/push-zh.png" alt="多个仓库的推送对话框"></p>

**推送**（`Ctrl+Shift+K`，或 **提交并推送…**）打开 IDEA 的推送对话框：
- 每个有待推送提交的仓库一行，各有勾选框和目标（远程 : 分支，可以改）。远程没有的分支会新建，并可以设为上游。
- 列出待推送的提交，选中的提交改了哪些文件以文件夹树显示。
- **推送标签**（当前分支的 / 全部）。
- **推送** 永远不会强制推送。**强制推送** 在按钮的下拉菜单里，用 `--force-with-lease`，以你看到的远程位置为准。分支分叉时会说明原因。
- 对话框和上次 fetch 到的远程分支比较（IDEA 也是这样），大约 1 秒就能打开。推送过程中会显示当前步骤（*正在推送 dev → origin/dev…*）和已用时间，重复点击不会重复推送。

<p align="center"><img src="docs/images/pull-zh.png" width="560" alt="拉取对话框"></p>

**拉取…** 是 IDEA 的拉取对话框：仓库、远程、要拉取的分支（默认是跟踪的分支，也可以手动输入任意分支），以及选项 `--rebase`、`--ff-only`、`--no-ff`、`--squash`、`--no-commit`、`--no-verify`。互相矛盾的选项会自动禁用。本地改动的处理方式和更新项目一样，冲突时打开冲突对话框。

**提取（Fetch）** 只更新跟踪引用。**后台提取**（`jetchange.git.autofetchMinutes`，默认 15 分钟）会定期悄悄 fetch 所有远程，并更新领先 / 落后的数字；失败只记日志，不打扰你。

### 8. 分支弹窗

按 ``Ctrl+Shift+` ``，或点状态栏上的分支，打开 IDEA 的分支弹窗，操作名称和 IDEA 一样：

- **当前分支**：推送…、拉取…、从这里新建分支…、重命名…、在 Git 日志中显示。
- **多仓库合并**：打开多个仓库时，点“合并到当前分支…”会先选仓库（显示文件夹名、完整路径和当前分支），再选来源分支。目标是这个仓库当前检出的分支。存在 `master` 时它排第一，其次 `main`，但必须由你选中才会合并。**新建分支…**、**将当前分支变基到…** 和 **Git 贮藏…** 也会先选仓库。
- **本地分支**：签出、**从 'X' 新建分支…**、**签出并变基到 '当前分支'**、与当前分支比较、**与工作区比较差异**、**更新**（fetch 并快进一个没有签出的分支）、**先更新 'master'，再合并到 'feature'**、把 'X' 合并到当前分支、把当前分支变基到 'X'、**从 'X' 新建工作树…**、**跟踪分支…**、重命名…、删除（没合并的分支会再确认一次）。
- **远程分支**：签出（新建一个跟踪它的本地分支）、用合并 / 用变基拉取到当前分支、比较、删除远程分支…。
- 本地分支落后于上游时，合并前会提醒。

安全的操作（新建分支、签出、不需要贮藏的合并）直接执行，不弹确认，和 IDEA 一样（`jetchange.confirm.safeOperations`）。变基、重置、强制推送、删除，以及需要贮藏你改动的操作，总是会先问。

### 9. 冲突对话框和三栏合并窗口

<p align="center"><img src="docs/images/conflicts-zh.png" width="560" alt="冲突对话框"></p>

**解决冲突**（IDEA 的冲突对话框）列出所有冲突文件，以及两边各做了什么（修改 / 新增 / 删除）。对选中的文件可以 **接受你的**、**接受他们的**（包括一边删除了文件的情况）或 **合并…**。还可以对进行中的操作 **继续**、**跳过**（变基、优选、还原时）或 **中止**。Git 菜单顶部会显示正在进行的操作。

<p align="center"><img src="docs/images/merge-zh.png" alt="三栏合并窗口"></p>

**合并修订版** 窗口：你的 · 结果（可编辑）· 他们的。两边都和共同祖先比较着色，冲突显示为红色。
- **»** / **«** 把一边的内容放进结果（之后再点另一边的箭头，会把另一边追加进去）。**×** 忽略这一边的改动。还有 **两者都要** 和 **都不要**（保留共同祖先）。
- 整个文件 **接受你的** / **接受他们的**，以及 **应用所有不冲突的改动**。
- `F7` / `Shift+F7` 在冲突之间跳转，并显示还剩几个冲突。

### 10. 找回丢失的提交（Reflog）

Git 菜单 → **找回丢失的提交（Reflog）…**：按时间倒序列出 HEAD 去过的地方，带 Git 对每次移动的说明。已经没有任何分支、标签或远程分支包含的提交会标 ⚠。选中一个提交后可以：**在此新建分支**（最安全的找回方式）、**与本地比较**、**把当前分支重置到这里**（`git reset --keep`，会丢本地改动时 Git 会拒绝）或 **复制修订号**。适合在误操作 reset、rebase、amend 或删错分支之后用。

### 11. 标签、远程、补丁、工作树、克隆

- **标签…**：在 HEAD（或在日志里的任意提交）新建附注标签或轻量标签，推送标签，删除本地或远程的标签。
- **管理远程…**：添加、重命名、修改 URL、删除。URL 里的账号密码永远不会显示出来。
- **创建补丁…**：从本地改动或日志里的某个提交创建（邮件格式，带作者和提交信息）。**应用补丁…**：先检查能否应用，失败时用 `--3way` 再试。
- **工作树…**：列出、打开、**新建工作树…**（新分支或已有分支）、**删除工作树**（不会删主工作树和当前工作树；有改动时会再确认）、**清理（Prune）**。
- **用 Git 克隆仓库…**：交给编辑器自带的克隆流程。

### 12. 本地历史

每次保存都会在编辑器的工作区存储里给文件留一份快照，不在你的仓库里。**显示本地历史**（编辑器标题栏或右键）列出所有版本，可以和当前文件比较，也可以恢复某个版本（恢复前会先备份当前文件）。账号密钥类文件、依赖、二进制文件和 `.git` 永远不记录。数量和大小上限可以设置（`jetchange.localHistory.*`）。

### 13. Git 菜单、编辑器按钮和状态栏

- **Git 菜单**（``Alt+` ``、状态栏的 **⑂ Git**，或**编辑器标题栏的 Git 按钮**）：IDEA 的 VCS 操作弹窗，分成 提交、远程、分支和标签、改动和历史、补丁和远程、搁置和贮藏、仓库 几组，每项都标出快捷键。
- 扩展不能在编辑器的菜单栏里加一级菜单，所以 Git 菜单是弹窗。编辑器标题栏的按钮让你在任何打开的文件上一键打开它。
- **状态栏**：**⑂ Git**（Git 菜单）、**⑂ 分支 ↑领先 ↓落后 · 仓库**（分支弹窗）、合并中的冲突数，以及提交、合并、拉取、推送、签出、更新进行时的转圈图标。
- 分支那一项不会消失：读取它时有专门预留的 Git 通道，失败会自动重试。

- **新手入门**：一个简短的引导（欢迎页，或命令 *JetChange：新手入门（IntelliJ IDEA 用户）*），带你试五件最该先试的事。
- **首次提示**：第一次在 Git 文件夹里打开时提示一次 JetChange 接管了哪些快捷键，并提供 *查看快捷键* 和 *关闭快捷键*。
- **反馈**：命令 *JetChange：反馈问题或提建议…* 会打开 GitHub 表单，并自动填好编辑器、JetChange、Git 和系统的版本；也可以只把这些信息复制到剪贴板。JetChange 自己不会发送任何数据。

**界面语言。** 窗口、表单、提示和 Git 菜单有英文和简体中文两种。`jetchange.language` = `auto` 跟随电脑的语言；`editor` 跟随编辑器；`en` / `zh-cn` 固定一种。命令、菜单和新手引导的名字由编辑器翻译（简体中文、繁体中文、日语、韩语），跟随编辑器的显示语言。

## 快捷键

快捷键按 IntelliJ IDEA 默认键位设置。只在受信任的 Git 工作区里生效，焦点在终端或输入框里时不生效。设置 `"jetchange.ideaShortcuts": false` 可以全部关掉。

**全局**

| 操作 | Windows / Linux | macOS | 对应 IDEA |
| --- | --- | --- | --- |
| 提交（聚焦提交表单） | `Ctrl+K` | `Cmd+K` | Commit |
| 推送… | `Ctrl+Shift+K` | `Cmd+Shift+K` | Push |
| 更新项目… | `Ctrl+T` | `Cmd+T` | Update Project |
| 显示 Git 日志 | `Alt+9` | `Cmd+9` | Git 工具窗口 |
| 分支弹窗 | ``Ctrl+Shift+` `` | ``Ctrl+Shift+` `` | Branches |
| Git 菜单（VCS 操作弹窗） | ``Alt+` `` | `Ctrl+V` | VCS Operations Popup |
| 显示选中改动的差异 | `Ctrl+D` | `Cmd+D` | Show Diff |
| 回滚…（选中的改动，或当前打开的文件） | `Ctrl+Alt+Z` | `Cmd+Alt+Z` | Rollback |

`Ctrl+D` 和 `Ctrl+Alt+Z` 在改动视图、提交表单里有效；`Ctrl+Alt+Z` 在打开的编辑器里也有效。

**JetChange 窗口内**

| 位置 | 按键 | 作用 |
| --- | --- | --- |
| 提交信息框 | `Ctrl+Enter` / `Cmd+Enter` | 提交 |
| 提交信息框 | `Ctrl+M` / `Cmd+M` | 提交信息历史 |
| 提交表单的文件列表 | `Enter`、`Ctrl+D` | 显示差异 |
| 比较窗口 | `F7` / `Shift+F7` | 下一处 / 上一处差异 |
| 比较窗口 | `Ctrl+S` / `Cmd+S` | 保存你的文件 |
| 比较窗口 | `Ctrl+Z` / `Cmd+Z` | 撤销上一次拿回的改动 |
| 合并窗口 | `F7` / `Shift+F7` | 下一个 / 上一个冲突 |
| Git 日志 | `Shift+F10`、菜单键 | 打开选中提交的右键菜单 |
| Git 日志分支栏 | `Ctrl+点击` / `Cmd+点击` | 同时看多个分支 |
| Git 日志分支栏 | `Escape` | 回到全部引用 |
| Git 日志筛选框 | `Enter` | 应用输入的作者或路径 |
| 冲突对话框 | `↑` `↓`、`Ctrl` / `Shift` + 点击、`Enter` | 移动、多选、合并… |
| 文件历史 | `↑` `↓`、`Enter` | 移动、显示差异 |
| 未跟踪文件对话框 | `↑` `↓` `←` `→`、`Enter`、`Delete`、`Ctrl+A` | 移动、展开 / 比较、删除、全选 |
| 所有分隔条 | 拖动、`←` `→` / `↑` `↓`、`Home` / `End`、双击或 `Enter` | 调整大小、恢复默认 |

## 设置项

打开设置，搜索 `jetchange`。

| 设置项 | 默认值 | 作用 |
| --- | --- | --- |
| `jetchange.ideaShortcuts` | `true` | 使用 IDEA 快捷键。`false` 保留编辑器自己的快捷键。 |
| `jetchange.language` | `auto` | 窗口、表单和提示的语言：`auto`（跟随电脑）、`editor`、`en`、`zh-cn`。 |
| `jetchange.commit.presentation` | `sidebar` | `Ctrl+K` 在哪里打开提交表单：`sidebar`（侧边栏）或 `dialog`（编辑器标签页）。 |
| `jetchange.commit.beforeCommitChecks` | `true` | 提交新增的行里有冲突标记、调试输出或 TODO/FIXME 时先问一下。 |
| `jetchange.commit.reformat` | `false` | 提交前用编辑器的格式化功能整理勾选的文件。 |
| `jetchange.commit.optimizeImports` | `false` | 提交前整理勾选文件的导入（需要语言扩展支持）。 |
| `jetchange.commit.checkProblems` | `off` | 勾选的文件里有编辑器已知的 `errors`（错误）或 `warnings`（警告）时先问一下。 |
| `jetchange.commit.beforeCommitCommand` | `""` | 每次提交前运行的命令，比如 `npm test`。只能写在用户设置里。 |
| `jetchange.commit.beforeCommitCommandTimeout` | `300` | 这条命令最多等多少秒。只能写在用户设置里。 |
| `jetchange.diff.viewer` | `idea` | 显示差异用 IDEA 风格的比较窗口（`idea`）还是编辑器自带的（`editor`）。 |
| `jetchange.log.openOnStartup` | `true` | 启动时显示一次 Git 日志（不抢焦点）。 |
| `jetchange.inlineBlame.enabled` | `true` | 当前行显示 Blame。 |
| `jetchange.git.autofetchMinutes` | `15` | 后台提取的间隔（分钟），`0` 关闭。 |
| `jetchange.git.readPath` | `""` | 只读命令用的 Git。留空 = 自动（绕过 PATH 里较慢的 Git 包装器）；`off` = 始终用 PATH 里的 git。 |
| `jetchange.confirm.safeOperations` | `false` | 安全的分支操作也先确认（IDEA 不确认）。 |
| `jetchange.update.method` | `merge` | 更新项目时，分支两边都有新提交怎么办：`merge`（合并）或 `rebase`（变基）。 |
| `jetchange.update.otherBranches` | `true` | 更新项目时顺便把其他本地分支快进到它们的上游。 |
| `jetchange.update.showInfo` | `true` | 更新项目后打开更新信息。 |
| `jetchange.push.dialog` | `idea` | `idea` = IDEA 的推送对话框；`compact` = 只弹一次确认。 |
| `jetchange.localHistory.enabled` | `true` | 保存时给文件留快照。 |
| `jetchange.localHistory.exclude` | `[]` | 本地历史额外排除的路径。 |
| `jetchange.localHistory.maxFileBytes` | `1048576` | 记录快照的最大文件大小（字节）。 |
| `jetchange.localHistory.maxVersions` | `20` | 每个文件保留的版本数。 |
| `jetchange.localHistory.maxTotalBytes` | `33554432` | 每个工作区快照的总大小上限（字节）。 |

## JetChange、内置 Git 和 IDEA 对比

| | VS Code 内置 Git | JetChange | IntelliJ IDEA |
| --- | --- | --- | --- |
| 勾选文件直接提交（不用暂存） | — | ✅ | ✅ |
| 更改列表 | — | ✅ | ✅ |
| 搁置（Shelf） | — | ✅ | ✅ |
| 部分提交（按改动 / 按行） | 暂存选中的范围 | ✅ | ✅ |
| 修改上次提交、信息历史、作者、Sign-off | 部分支持 | ✅ | ✅ |
| 提交前检查 | — | ✅ | ✅ |
| 提交前格式化、整理导入、检查错误、运行命令 | — | ✅（默认关闭） | ✅ |
| 一个提交表单里提交多个仓库 | — | ✅ | ✅ |
| 带提交图、筛选和详情的 Git 日志 | 只有时间线 / 简单的图 | ✅ | ✅ |
| 按代码搜索历史（`git log -S`） | — | ✅ | ✅ |
| 交互式变基对话框 | — | ✅ | ✅ |
| 三栏合并窗口 | ✅ | ✅（IDEA 风格） | ✅ |
| 冲突对话框（接受你的 / 他们的） | — | ✅ | ✅ |
| 更新项目（所有仓库、合并 / 变基、自动贮藏） | 同步 | ✅ | ✅ |
| 更新信息 | — | ✅ | ✅ |
| 列出待推送提交的推送对话框 | — | ✅ | ✅ |
| 带选项的拉取对话框 | — | ✅ | ✅ |
| 带 IDEA 操作的分支弹窗 | 分支选择器 | ✅ | ✅ |
| 未跟踪的文件阻止了合并 | — | ✅ | ✅ |
| 文件 / 选中行历史、与分支比较 | 时间线 | ✅ | ✅ |
| 查看某个修订版的文件 | 只能靠其他扩展 | ✅ | ✅ |
| 行内 Blame、注解 | 行内 Blame（新版本） | ✅ | ✅ |
| 本地历史 | 时间线 | ✅ | ✅ |
| 从 Reflog 找回提交 | — | ✅ | —（靠本地历史） |
| IDEA 快捷键 | — | ✅ | ✅ |

## 安全

- **推送永远不会强制。** 强制推送是单独的选项，使用 `--force-with-lease`，以你看到的远程位置为准。
- **所有改写历史的操作都会先问**：重置、变基、交互式变基、丢弃提交、强制推送、删除分支和标签。
- **你的本地改动会保留**：更新、拉取、合并、变基、签出时，不涉及的文件不动，涉及的先贮藏再恢复，恢复失败时你的版本留在贮藏列表里。
- **危险操作前先备份**：回滚前另存每个文件；重置到远程分支时原位置保存在 `refs/branchwork/backup/`；"移到一边"把未跟踪的文件存到 `.git/branchwork-untracked/`；删除的文件进回收站。
- 出错之后可以用 **找回丢失的提交** 把提交找回来。
- 改写共享的历史前，最好还是先备份。别人机器上的强制推送，Git 撤销不了。

## 性能

JetChange 在 Windows 上专门做过优化，在测试机上每启动一次 Git 进程要 120–200 毫秒：

- 只读命令会绕过 PATH 里的 Git 包装器（比如 git-ai）和 Git for Windows 的 `cmd\git.exe` 启动器，直接调用真正的 git 程序。
- 一个提交的信息、文件和所在分支并行读取；差异的两边用一次 `git cat-file --batch` 读出；详情有缓存，并会预读下一个提交。
- 你手动触发的操作有预留的 Git 通道，排在后台刷新前面。
- 行内 Blame 每次编辑只算一次整个文件，移动光标不再调用 Git。
- Git 日志只绘制看得到的行。

测试机上的实测：打开日志 825 → 330 毫秒，点一个提交 990 → 225 毫秒，打开文件差异 480 → 115 毫秒；一次合并从 23 次 Git 调用（7.9 秒）降到 14 次（3.5 秒）。

## 隐私

- 不收集数据，不需要账号，自己不发任何网络请求。只有你触发的 Git 命令（fetch、pull、push、clone）和可以关闭的后台提取会联网。
- 本地历史快照保存在你电脑上编辑器的工作区存储里。
- 远程 URL 里的账号密码永远不会显示出来。
- 仓库有隐私检查脚本（`npm run privacy`），推送前扫描令牌、私钥、真实用户路径和邮箱。截图用的都是虚构项目。

## 从 Branchwork / Git Workbench 升级

JetChange 1.0 是 **Branchwork / Git Workbench**（扩展 ID `branchwork.branchwork-git`）改名后的版本。旧仓库 [`chaosudemeimei/git-workbench`](https://github.com/chaosudemeimei/git-workbench) 已归档。

1. 可选：想保留更改列表和提交信息历史的话，先让 Branchwork 0.5.1 运行一次（重新加载窗口），它会把存储的数据留给 JetChange。
2. 安装 JetChange，卸载 Branchwork，重新加载窗口。
3. 第一次启动时，JetChange 会把 `branchwork.*` 设置复制成 `jetchange.*`（用户、工作区、文件夹三级），并接管本地历史快照、更改列表、提交信息历史和选中的仓库。
4. 搁置和备份在你的仓库里（`refs/branchwork/…`），照常可用。
5. 自己设置过调用 `branchwork.*` 命令的快捷键，要改成 `jetchange.*`。settings.json 里旧的 `branchwork.*` 设置不再起作用，可以删掉。

## 常见问题

**会替换内置的 Git 扩展吗？**
不会。两个同时运行，读的是同一个仓库。不想看到内置的源代码管理图标，可以右键它 → 隐藏。

**状态栏上哪些是 JetChange 的？**
`⑂ Git`（Git 菜单）和 `⑂ <分支> ↑n ↓n · <仓库>`（分支弹窗）。旁边的仓库名、`分支*` 和同步图标是编辑器内置 Git 的。

**"提交…" 和 "打开提交对话框…" 有什么区别？**
是同一个表单，勾选的文件和提交信息也一样。**提交…**（`Ctrl+K`）聚焦侧边栏里的表单；**打开提交对话框…** 在编辑器标签页里打开，地方更大。

**更新项目会怎么处理我的本地改动？**
更新不涉及的文件，改动和暂存都不动。涉及的已跟踪文件会先贮藏，更新后再恢复。恢复冲突时，你的版本留在贮藏列表里（Git → Git 贮藏…）。如果有未跟踪的文件挡路，会在改动任何东西之前停下，并打开"未跟踪的文件阻止了合并"对话框。

**更新项目会把 `master` 合并进我的功能分支吗？**
不会。和 IDEA 一样，每个分支只从**它自己的上游**更新。想这样做的话，在分支弹窗里用 **先更新 'master'，再合并到 'feature'**。

**快捷键冲突怎么办？**
`Ctrl+K` 是很多内置组合键的前缀，`Ctrl+T` 是符号搜索。JetChange 只在受信任的 Git 工作区里、焦点不在终端和输入框时占用它们。把 `jetchange.ideaShortcuts` 设成 `false` 可以全部换回编辑器的快捷键，也可以在键盘快捷方式里搜 `jetchange` 单独改。

**Git 菜单能放到顶部菜单栏吗？**
不能，扩展没法加一级菜单。可以用编辑器标题栏的 Git 按钮、状态栏的 `⑂ Git`，或者 ``Alt+` ``。

**能在 Remote SSH、WSL、Dev Containers 里用吗？**
JetChange 是工作区扩展，运行在文件所在的那台机器上。在远程窗口里也安装一次，并确保那边装了 Git。目前主要在本地文件夹上测试过。

**为什么界面是中文 / 英文？**
`jetchange.language` = `auto` 跟随电脑的语言。设成 `en` 或 `zh-cn` 可以固定一种。

## 限制和计划

- 交互式变基只支持最多 50 个提交的线性范围。
- 合并窗口会把两边不冲突的改动一起应用，不能按某一边单独应用。
- 比较窗口里的长行默认会被截断，打开 *长行自动换行* 才能看全。
- Git 日志还不能同时选多个提交。要压缩或调整一段提交的顺序请用交互式变基，Cherry-Pick 一次选一个提交。
- 子模块和 Git LFS 没有专门的界面，它们的文件按普通改动显示。
- Open VSX 上的命名空间在所有权申请通过前会显示"未验证"，不影响安装和使用。

完整的 IDEA 功能对照清单在 [docs/idea-parity.md](docs/idea-parity.md)。欢迎在 [Issues](https://github.com/chaosudemeimei/jetchange/issues) 提建议和报 bug。

## 反馈和联系

- **报 bug 或提想法：** [提一个 Issue](https://github.com/chaosudemeimei/jetchange/issues/new/choose)。最快的办法是在编辑器里按 `Ctrl+Shift+P`，运行 **JetChange：反馈问题或提建议…**，它会打开表单，并自动填好你的编辑器、JetChange、Git 和系统版本。
- **提问，或者"这个怎么用"：** [GitHub Discussions（讨论区）](https://github.com/chaosudemeimei/jetchange/discussions)。
- **想参与：** 标了 [good first issue](https://github.com/chaosudemeimei/jetchange/labels/good%20first%20issue) 的 Issue 小而独立，见 [CONTRIBUTING.md](CONTRIBUTING.md)。命令名称的翻译（`package.nls.*.json`）随时欢迎。
- **安全问题：** 请用[私密漏洞报告](https://github.com/chaosudemeimei/jetchange/security/advisories/new)（见 [SECURITY.md](SECURITY.md)）。
- Open VSX 和微软商店上的评论我也会看，但 Issue 和讨论区回复最快。

## 从源码构建

```sh
npm ci
npm run compile        # 检查清单、编译 TypeScript、打包网页视图
npm run lint
npm test               # 243 个测试，在临时仓库里跑真实的 Git
npm run package        # 生成 dist/jetchange-<版本号>.vsix
npm run inspect:vsix   # 检查安装包里的内容
npm run screenshots    # 用界面代码重新生成 docs/images 里的截图（需要 Chrome 或 Edge）
```

在 VS Code 里按 `F5` 可以在扩展开发宿主里试用。代码结构：

| 目录 | 内容 |
| --- | --- |
| `src/commit` | 提交表单、更改列表、搁置、改动视图、提交前检查 |
| `src/log` | Git 日志：读取历史、提交图、筛选、详情、历史操作、交互式变基 |
| `src/branch` | 分支弹窗、Git 菜单、更新项目、拉取、推送、提取、状态栏 |
| `src/merge` | 冲突对话框、三栏合并窗口 |
| `src/diff` | IDEA 风格的比较窗口、部分提交 |
| `src/history` | 文件历史、与分支 / 修订版比较 |
| `src/insight` | 行内 Blame、注解、本地历史 |
| `src/repo`、`src/tools` | 标签、远程、补丁、工作树、贮藏、Reflog、克隆 |
| `src/workbench` | 仓库发现、Git 进程调度、快速读取、后台提取、数据迁移 |
| `src/web` | 网页视图界面（纯 TypeScript，没有框架） |
| `test` | 单元测试和集成测试；`test/host` 会启动真实的编辑器 |

参见 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [SECURITY.md](SECURITY.md)。

## 相关项目

- [IdeaGitTool](https://github.com/PGshen/vs-idea-gittool)：同样复刻 IntelliJ 的 Git 界面，功能也很全。
- [GitLens](https://github.com/gitkraken/vscode-gitlens)：功能最全的 Blame 和历史浏览工具。
- [Git Graph](https://github.com/mhutchie/vscode-git-graph)：画提交图。

JetChange 是独立实现的（见 [NOTICE](NOTICE)）。

## 许可证

[Apache License 2.0](LICENSE)。与 JetBrains、Microsoft、Anysphere（Cursor）、Amazon（Kiro）无关。IntelliJ IDEA 是 JetBrains s.r.o. 的商标。
