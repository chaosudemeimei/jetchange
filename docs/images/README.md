# Screenshots / 截图

Every image here is rendered from the extension's real webview code with a **fictional** demo project (`acme-shop`, Alice Chen, Bob Li…). No real repository, name, path or e-mail address is involved.

这里的图片都由插件真实的界面代码配合**虚构**的示例项目渲染，不含任何真实仓库、姓名、路径或邮箱。

```sh
npm run compile
npm run screenshots              # UI screenshots (needs Chrome or Edge; pass --browser <path> otherwise)
node scripts/layout-map.cjs      # where-idea.png and where-jetchange.png (run after the screenshots)
```

| File | Shows |
| --- | --- |
| `where-idea.png` / `where-jetchange.png` | Where things are: IntelliJ IDEA (schematic) and JetChange, with matching numbers |
| `commit-form.png`, `commit-form-zh.png` | Commit form in the sidebar |
| `git-log.png`, `git-log-zh.png` | Git Log: branches, graph, filters, commit details |
| `commit-diff-*.png` | Compare window with partial-commit checkboxes |
| `compare-*.png`, `compare-unified-*.png` | Compare window, side-by-side and unified |
| `merge.png`, `merge-zh.png` | Three-pane merge window |
| `conflicts-*.png` | Conflicts dialog |
| `untracked.png`, `untracked-zh.png` | Untracked Files Preventing Merge |
| `updateinfo-*.png` | Update Info |
| `push-*.png`, `pull-*.png` | Push and Pull dialogs |
| `history-*.png` | File history |

`*-en.png` is the English UI and `*-zh.png` the Chinese UI. If you add real captures by hand, remove private names, paths, e-mail addresses and company code first.

`*-en.png` 是英文界面，`*-zh.png` 是中文界面。如果手动加真实截图，先去掉个人姓名、路径、邮箱和公司代码。
