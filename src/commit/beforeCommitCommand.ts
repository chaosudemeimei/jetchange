/**
 * Run the user's "before commit" command (tests, a compile, a linter) in the repository and report how it ended.
 * No VS Code imports: runs in plain tests. The command comes from a machine-scoped user setting, never from a
 * repository's own settings, because running it executes code.
 */
import { spawn } from 'node:child_process';
export interface CommandResult { readonly code: number | null; readonly output: string; readonly timedOut: boolean; readonly cancelled: boolean; readonly seconds: number }
const KEEP = 64 * 1024;
/** Stop a command and everything it started (a shell, then `mvn`, then its JVM). */
function killTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => undefined);
    else process.kill(-pid, 'SIGKILL');
  } catch { /* already gone */ }
}
export function runCheckCommand(cwd: string, command: string, timeoutMs: number, signal?: AbortSignal): Promise<CommandResult> {
  return new Promise(resolve => {
    const started = Date.now();
    let output = '', timedOut = false, cancelled = false, done = false;
    const child = spawn(command, { cwd, shell: true, windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, JETCHANGE_BEFORE_COMMIT: '1' } });
    const take = (b: Buffer) => { output += b.toString('utf8'); if (output.length > KEEP * 2) output = output.slice(-KEEP); };
    child.stdout?.on('data', take); child.stderr?.on('data', take);
    const finish = (code: number | null) => {
      if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort);
      resolve({ code, output: output.slice(-KEEP).replace(/\r\n/g, '\n'), timedOut, cancelled, seconds: Math.round((Date.now() - started) / 100) / 10 });
    };
    const timer = setTimeout(() => { timedOut = true; killTree(child.pid); }, timeoutMs);
    const onAbort = () => { cancelled = true; killTree(child.pid); };
    if (signal?.aborted) onAbort(); else signal?.addEventListener('abort', onAbort, { once: true });
    child.on('error', error => { output += `\n${error.message}`; finish(null); });
    child.on('close', code => finish(code));
  });
}
/** The last lines of output, for a dialog. */
export function tail(output: string, lines = 15): string {
  const all = output.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').trimEnd().split('\n');
  return (all.length > lines ? [`… (${all.length - lines} earlier lines in the JetChange output channel)`, ...all.slice(-lines)] : all).join('\n');
}
