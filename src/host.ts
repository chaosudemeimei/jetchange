import type * as vscode from 'vscode';
import type { Repo } from './git';

/** The single host boundary used by all feature modules. Never use the active
 * repo to finish an action that started in another repo. */
export interface Host {
  readonly context: vscode.ExtensionContext;
  readonly repo: Repo | undefined;
  readonly repos: readonly Repo[];
  readonly onDidChange: vscode.Event<void>;
  /** Commits, refs or repository selection may have changed (ordinary editor saves do not move refs). */
  readonly onDidChangeHistory?: vscode.Event<void>;
  /** A save in an inactive worktree must not cause all repositories to run status. */
  readonly onDidChangeFiles?: vscode.Event<Repo>;
  selectRepo(target?: Repo): Promise<Repo | undefined>;
  refresh(): void;
  /** Serialize writes per worktree. Normally only the active repository may be written;
   * `anyOpenRepo` lets a multi-repository action (Update Project) write any open one. */
  runWrite<T>(repo: Repo, job: () => Promise<T>, options?: { anyOpenRepo?: boolean; title?: string }): Promise<T>;
  /** Show the extension's output channel (operation details). */
  showOutput?(): void;
  /** An immutable, read-only virtual document, e.g. one side of a diff. */
  textUri(filename: string, text: string): vscode.Uri;
  log(message: string): void;
}
