# 从 IntelliJ IDEA 换到 Cursor / Kiro，我的 Git 习惯怎么办？

> 这是一篇可以直接发到掘金、知乎、V2EX 的文章草稿。图片用的是 GitHub 上的地址，仓库推送后就能显示；换平台发布时，把图片另存再上传即可。

## 先说结论

如果你在 IDEA 里已经习惯了这几件事：

- **勾选文件就提交**，不用先 `git add`；
- 用**更改列表**和**搁置（Shelf）**同时处理几件事；
- 用 **Git 日志**看提交图、按人 / 日期 / 路径筛选；
- `Ctrl+T` **更新项目**，一键更新所有仓库；
- 冲突时用**三栏合并窗口**；

那么换到 Cursor、Kiro 或 VS Code 之后，这些都会"不见了"。我做了一个扩展 **JetChange**，把它们都搬了过来，名称、布局、快捷键都和 IDEA 一致。

- 仓库：https://github.com/chaosudemeimei/jetchange
- Kiro / Cursor：在扩展面板搜索 **JetChange**（来自 Open VSX）
- VS Code：https://marketplace.visualstudio.com/items?itemName=chaosudemeimei.jetchange

## 为什么换了编辑器，Git 体验就变差了

Cursor、Kiro、Windsurf 都是 VS Code 的分支，Git 界面也是 VS Code 的：

1. 提交前必须**暂存**，勾选文件提交的做法没有了。
2. 只有一个平铺的"源代码管理"列表，没有更改列表，也没有搁置。
3. 没有带提交图、能筛选的 **Git 日志**窗口。
4. 合并冲突是"当前更改 / 传入更改"的行内按钮，没有 IDEA 的三栏窗口。
5. 没有"更新项目"，也没有"推送前先看提交列表"的对话框。
6. 快捷键完全不同：`Ctrl+K` 在 VS Code 里是一串组合键的开头。

## IDEA 里的东西，现在在哪

下面是同一个项目的两张图，**编号相同的地方功能相同**：

| IntelliJ IDEA | JetChange |
| --- | --- |
| ![IDEA](https://raw.githubusercontent.com/chaosudemeimei/jetchange/main/docs/images/where-idea.png) | ![JetChange](https://raw.githubusercontent.com/chaosudemeimei/jetchange/main/docs/images/where-jetchange.png) |

最常用的几项：

| 你在 IDEA 里做的事 | 在 JetChange 里 | 快捷键 |
| --- | --- | --- |
| 打开提交窗口 | 左侧活动栏的 JetChange 图标 | `Ctrl+K` |
| 看 Git 日志 | 底部面板的 JETCHANGE 页签 | `Alt+9` |
| 更新项目 | Git 菜单 → 更新项目 | `Ctrl+T` |
| 推送（先看提交） | Git 菜单 → 推送 | `Ctrl+Shift+K` |
| 切换分支 | 状态栏的分支名 | ``Ctrl+Shift+` `` |
| VCS 操作菜单 | 状态栏的 Git，或编辑器右上角的 Git 按钮 | ``Alt+` `` |
| 回滚 | 右键改动的文件 → 回滚… | `Ctrl+Alt+Z` |

## 五分钟上手

1. **勾选提交。** 打开 JetChange 视图，勾选文件，写提交信息，点"提交"。没勾选的文件和它们的暂存状态都不会动。
2. **看历史。** 按 `Alt+9`，点分支只看它的历史，`Ctrl+点击` 同时看多个分支；搜索框旁的 `{ }` 可以按**代码**搜历史（`git log -S`）。
3. **更新项目。** 按 `Ctrl+T`，勾选要更新的仓库，它会把当前分支更新到自己的上游；你的本地改动会保留，更新完弹出"更新信息"窗口，列出这次进来的提交。
4. **解决冲突。** 打开"解决冲突"，在三栏窗口里用 `»` `«` 把一边的改动放进结果，再点"应用所有不冲突的改动"。
5. **提交前检查。** 新增的代码里有冲突标记、`console.log`、`System.out.println` 或 TODO 时，会先提醒你。还可以在设置里打开"提交前格式化 / 整理导入 / 检查错误 / 运行命令"。

## 几个我自己最常用的功能

- **部分提交**：在差异窗口里每处改动、每一行都有勾选框，只提交勾选的行。
- **搁置**：把一堆改动先放到一边，几天后再恢复，恢复时可以只恢复其中几个文件。
- **找回丢失的提交**：不小心 reset、改错了分支，从 Reflog 里找回来。
- **本地历史**：每次保存都有快照，不依赖 Git。
- **交互式变基**：右键提交 → 从这里交互式变基，可以保留、改写、压缩、合并、丢弃、调整顺序。

## 它安全吗

- 推送**永远不会强制**；强制推送是单独的选项，使用 `--force-with-lease`。
- 改写历史的操作（重置、变基、丢弃提交、强制推送、删分支）都会先问你。
- 更新、拉取、合并时，你的本地改动会先贮藏再恢复，恢复失败时你的版本留在贮藏列表里。
- 不收集数据，不需要账号，自己不发任何网络请求；没有运行时依赖。
- 开源，Apache-2.0 许可证。

## 怎么反馈

- 在编辑器里按 `Ctrl+Shift+P`，运行 **JetChange: 反馈问题或提建议…**，会打开 GitHub 的表单，并把你的版本信息自动填好。
- 或者直接到仓库的 Issues 提：https://github.com/chaosudemeimei/jetchange/issues

## 写在最后

这个项目一开始只是我自己换到 AI 编辑器后用不惯。如果你也是从 JetBrains 全家桶过来的，欢迎试试，也欢迎告诉我还缺什么。
