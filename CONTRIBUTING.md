# Contributing

Thanks for helping improve JetChange. Bug reports, ideas and pull requests are welcome.

## Set up

Requirements: Node.js 22+, npm, Git 2.38+ and VS Code, Cursor or Kiro (1.90+ extension API).

```sh
git clone https://github.com/chaosudemeimei/jetchange.git
cd jetchange
npm ci
npm run compile
```

## Debug with F5

1. Open the folder in VS Code (or Cursor / Kiro).
2. Press `F5` and choose **JetChange: Extension Development Host**. An Extension Development Host window opens with the extension loaded from `out/`.
3. Open a **test** Git repository in that window. Do not try history-rewriting actions on a repository you care about.
4. After editing TypeScript, run `npm run compile` and reload the host window (`Developer: Reload Window`).

## Checks before a pull request

```sh
npm run check      # manifest and translation drift + tsc --noEmit
npm run lint
npm test           # compile + unit tests against real Git in temporary repositories
npm run package    # dist/jetchange-<version>.vsix
npm run inspect:vsix
```

`npm run verify` runs all of them. Tests run serially on purpose and use a private temporary HOME and Git config; they never touch your own repositories.

Notes:

- Each module declares its UI contributions in `src/<module>/contributions.json`. Run `npm run manifest` after changing one; it regenerates `package.json` and `package.nls.json`.
- Every visible command or view string needs a Simplified Chinese entry in `package.nls.zh-cn.json`; `npm run check` fails otherwise. If you add another language file (`package.nls.<language>.json`), it must be complete too. Commit-form strings live in `src/web/commit.ts`.
- Webview code must not insert repository text as HTML; use `textContent`.
- Git is always spawned with an argument array (no shell). Writes go through `host.runWrite` and require a native confirmation when they change history or discard work.

## Issues

Use the issue templates. For bugs, include the editor (VS Code / Cursor / Kiro) and version, extension version, Git version, OS, steps to reproduce, and the **JetChange** output channel (`View → Output`). Remove private paths, remote URLs and tokens first.

## Pull requests

- Keep each PR focused on one change and add or update tests.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages, e.g. `feat(log): add author picker`, `fix(commit): keep draft after refresh`.
- Update `CHANGELOG.md` under **Unreleased**.
- By contributing you agree that your contribution is licensed under the Apache License 2.0.

## Releasing (maintainers)

1. Update `version` in `package.json` / `package-lock.json` and move the CHANGELOG entries under the new version.
2. Commit, then tag and push: `git tag v0.4.0 && git push origin main v0.4.0`.
3. The **Release** workflow tests, packages and attaches the `.vsix` to the GitHub Release.

## Where to start
Issues labelled [good first issue](https://github.com/chaosudemeimei/jetchange/labels/good%20first%20issue) are small and self-contained. Ask in the issue before you start so that nobody works twice on the same thing. Translations of the command names (package.nls.*.json) are always welcome.
