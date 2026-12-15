import { existsSync } from 'node:fs';
import * as nodePath from 'node:path';
/** Path rules of the target platform (tests run the Windows cases on Linux too). */
const rules = (platform: string) => platform === 'win32' ? nodePath.win32 : nodePath.posix;

/**
 * Find a direct Git for reads when PATH's `git` is a wrapper. Returns '' when PATH's git is already a real Git, or no
 * other Git is installed. `explicit` (setting jetchange.git.readPath) wins; "off" disables the detection.
 */
export function detectReadGit(explicit: string, env: NodeJS.ProcessEnv = process.env, platform = process.platform, exists: (file: string) => boolean = existsSync): string {
  const path = rules(platform);
  if (explicit === 'off') return '';
  if (explicit) return path.isAbsolute(explicit) && exists(explicit) ? explicit : '';
  const exe = platform === 'win32' ? 'git.exe' : 'git';
  const dirs = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean);
  const first = dirs.map(d => path.join(d, exe)).find(f => exists(f));
  if (!first) return '';
  // Real Git layouts: Git for Windows (…\Git\cmd, …\Git\bin, …\Git\mingw64\bin) or /usr/bin, /usr/local/bin, Homebrew, Xcode.
  const wrapper = /[\\/]\.git-ai[\\/]|[\\/]shims?[\\/]/i.test(first);
  if (!wrapper) return '';
  const candidates = platform === 'win32'
    ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter((d): d is string => !!d).map(d => path.join(d, 'Git', 'cmd', 'git.exe'))
    : ['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git'];
  for (const dir of dirs) { const f = path.join(dir, exe); if (f !== first && exists(f) && !/[\\/]\.git-ai[\\/]|[\\/]shims?[\\/]/i.test(f)) candidates.unshift(f); }
  return candidates.find(f => exists(f)) ?? '';
}

/**
 * Git for Windows' `cmd\git.exe` is a launcher that starts `mingw64\bin\git.exe`: two processes per call. Where
 * starting a process is expensive (endpoint scanning), calling the real binary saves 40–60 ms per read. Used
 * only for local reads (not ls-remote, which may need ssh from Git's usr\bin). '' when not applicable.
 */
export function localGit(readGit: string, env: NodeJS.ProcessEnv = process.env, platform = process.platform, exists: (file: string) => boolean = existsSync): string {
  if (platform !== 'win32') return '';
  const path = rules(platform);
  const dirs = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean);
  const base = readGit || dirs.map(d => path.join(d, 'git.exe')).find(f => exists(f)) || '';
  if (!/[\\/]cmd[\\/]git\.exe$/i.test(base)) return '';
  const real = path.join(path.dirname(path.dirname(base)), 'mingw64', 'bin', 'git.exe');
  return exists(real) ? real : '';
}