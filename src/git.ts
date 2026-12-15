import { spawn } from 'node:child_process';
import * as path from 'node:path';

export interface RunOptions {
  input?: string | Buffer;
  env?: NodeJS.ProcessEnv;
  /** Expected nonzero statuses, e.g. 1 for merge-file conflicts. */
  accept?: readonly number[];
  maxBytes?: number;
  timeoutMs?: number;
  /** A read the user is waiting for (opening a diff, blame of the visible line). Served before background refreshes. */
  priority?: boolean;
}
export class GitError extends Error {
  constructor(readonly code: number, readonly stderr: string) {
    super(stderr.trim() || `Git exited with status ${code}`);
  }
}
export function assertOid(value: string): string {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value)) throw new Error('Expected a full commit or object ID.');
  return value;
}
/** Slash-separated paths from Git, not shell syntax or process paths. */
export function assertRelativePath(value: string): string {
  if (!value || value.includes('\0') || path.isAbsolute(value) || path.win32.isAbsolute(value) || /^[A-Za-z]:/.test(value) || (process.platform === 'win32' && value.includes('\\')) || value.split('/').some(p => !p || p === '.' || p === '..' || p.toLowerCase() === '.git')) throw new Error('Invalid repository-relative path.');
  return value;
}
/**
 * All panels share these slots, so restoring a multi-root window cannot fan out into one OS process per view and root.
 * Four slots serve everything (short reads; enough to run one operation's checks side by side without flooding the machine); one extra slot is reserved for priority reads, and priority waiters are served first,
 * so a diff the user just clicked never queues behind a background status refresh.
 */
export class GitSlots {
  private free = 4; private reserved = 1;
  private readonly waiters: (() => void)[] = []; private readonly urgent: (() => void)[] = [];
  async run<T>(job: () => Promise<T>, priority = false): Promise<T> {
    let usedReserve = false;
    if (this.free) this.free--;
    else if (priority && this.reserved) { this.reserved--; usedReserve = true; }
    else await new Promise<void>(resolve => (priority ? this.urgent : this.waiters).push(resolve));
    try { return await job(); }
    finally {
      if (usedReserve) this.reserved++;
      else { const next = this.urgent.shift() ?? this.waiters.shift(); if (next) next(); else this.free++; }
    }
  }
}
const slots = new GitSlots();
/**
 * Read-only commands may use a faster Git than the one on PATH. On machines where PATH's git is a wrapper (for
 * example an AI-attribution shim that adds ~130 ms per call), reads go straight to Git for Windows while every
 * write (commit, merge, checkout, push…) still runs through the wrapper. Set from the host; empty = PATH git.
 */
let readGit = '', localRead = '';
/** local: an even faster binary for reads that never contact a remote (see workbench/fastGit localGit). */
export function setReadGit(file: string, local = ''): void { readGit = file; localRead = local; }
export const readGitPath = () => readGit;
const reads = new Set(['status', 'rev-parse', 'for-each-ref', 'log', 'ls-tree', 'ls-files', 'cat-file', 'rev-list', 'show', 'diff', 'blame', 'merge-base', 'describe', 'name-rev', 'ls-remote', 'check-ref-format', 'check-ignore', 'diff-tree', 'stash-list']);
/** Is this invocation read-only? Leading global options (-c k=v, --config-env=…, --no-optional-locks) are skipped. */
export const readOnly = (args: readonly string[]) => {
  let i = 0;
  while (i < args.length) {
    if (args[i] === '-c') i += 2;
    else if (args[i] === '--no-optional-locks' || args[i] === '--literal-pathspecs' || args[i].startsWith('--config-env=')) i++;
    else break;
  }
  const cmd = args[i], rest = args.slice(i + 1), positional = rest.filter(a => !a.startsWith('-'));
  // "git diff --output" or "git show --output" write files; never treat those as reads.
  if (rest.some(a => a.startsWith('--output'))) return false;
  if (reads.has(cmd)) return true;
  switch (cmd) {
    case 'symbolic-ref': return positional.length === 1 && !rest.some(a => a === '-d' || a === '--delete'); // one name = read, two = write
    case 'config': return rest.some(a => /^--(get|get-all|get-regexp|list)$/.test(a) || a === '-l');
    case 'remote': return !positional.length || positional[0] === 'get-url' || (positional[0] === 'show' && rest.includes('-n'));
    case 'worktree': return positional[0] === 'list';
    case 'stash': return positional[0] === 'list' || positional[0] === 'show';
    case 'branch': return rest.some(a => /^--(contains|merged|no-merged|list|show-current)$/.test(a) || a === '-r' || a === '-a') && !rest.some(a => /^(-[dDmMcC]|--delete|--move|--copy|--set-upstream-to|--unset-upstream|--edit-description|-u)/.test(a));
    case 'merge-file': return rest.includes('-p') || rest.includes('--stdout');
    default: return false;
  }
};
const diagnostics = new Set(['status', 'rev-parse', 'for-each-ref', 'log', 'ls-tree', 'ls-files', 'cat-file', 'rev-list']);
export class Repo {
  constructor(readonly root: string, readonly gitPath = 'git') {}
  workPath(file: string): string { return path.join(this.root, assertRelativePath(file)); }
  async run(args: readonly string[], options: RunOptions = {}): Promise<string> {
    return (await this.runBytes(args, options)).toString('utf8');
  }
  async runBytes(args: readonly string[], options: RunOptions = {}): Promise<Buffer> {
    return (await this.result(args, options)).stdout;
  }
  async result(args: readonly string[], options: RunOptions = {}): Promise<{ code: number; stdout: Buffer; stderr: string }> {
    if (args.some(a => a.includes('\0'))) throw new Error('Invalid argument to Git.');
    // A wrapper or hook can propagate a child process's exit status after performing a write.
    // Never retry commits, pushes or other mutations based on that status.
    const retryRead = process.platform === 'win32' && diagnostics.has(args[0]);
    for (let attempt = 0; ; attempt++) {
      try { return await slots.run(() => this.once(args, options), options.priority); }
      catch (error) {
        if (!retryRead || attempt >= 2 || !(error instanceof GitError) || error.code !== 0xC0000142 || error.stderr) throw error;
        await new Promise(r => setTimeout(r, 100 * (attempt + 1)));
      }
    }
  }
  private once(args: readonly string[], options: RunOptions): Promise<{ code: number; stdout: Buffer; stderr: string }> {
    return new Promise((resolve, reject) => {
      const read = this.gitPath === 'git' && (readGit || localRead) && readOnly(args);
      const exe = !read ? this.gitPath : localRead && !args.includes('ls-remote') ? localRead : readGit || this.gitPath;
      const child = spawn(exe, ['--no-pager', '--literal-pathspecs', '-c', 'color.ui=false', ...args], { cwd: this.root, shell: false, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...options.env }, stdio: 'pipe' });
      const out: Buffer[] = [], errs: Buffer[] = []; let size = 0; let failure: Error | undefined;
      const timer = setTimeout(() => { failure = new Error('Git timed out; inspect repository status before retrying.'); child.kill(); }, options.timeoutMs ?? 120000);
      const collect = (store: Buffer[], chunk: Buffer) => {
        size += chunk.length;
        if (size > (options.maxBytes ?? 32 * 1024 * 1024)) {
          if (!failure) { failure = new Error('Git output exceeds the size limit; narrow your query.'); child.kill(); }
        } else store.push(chunk);
      };
      child.stdout.on('data', chunk => collect(out, chunk)); child.stderr.on('data', chunk => collect(errs, chunk));
      child.on('error', error => { clearTimeout(timer); reject(error); });
      child.on('close', code => {
        clearTimeout(timer); const stderr = Buffer.concat(errs).toString('utf8');
        if (failure) reject(failure);
        else if (code === 0 || (code !== null && options.accept?.includes(code))) resolve({ code: code!, stdout: Buffer.concat(out), stderr });
        else reject(new GitError(code ?? -1, stderr));
      });
      child.stdin.on('error', () => { /* A child can exit before it reads stdin. Its exit status is authoritative. */ });
      child.stdin.end(options.input);
    });
  }
}
