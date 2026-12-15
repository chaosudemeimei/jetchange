/** File history (IDEA: Git → Show History), Git side. No VS Code imports, so it runs under plain Node tests. */
import { assertOid, assertRelativePath, type Repo } from '../git';

export interface HistoryEntry { readonly oid: string; readonly short: string; readonly author: string; readonly date: string; readonly subject: string; readonly path: string }
const LIMIT = 500;

/** Commits that changed the file, newest first, following renames; `path` is the file's name in that commit. */
export async function fileHistory(repo: Repo, file: string): Promise<{ entries: HistoryEntry[]; more: boolean }> {
  assertRelativePath(file);
  const raw = await repo.run(['-c', 'core.quotePath=false', 'log', '--no-color', '--follow', '-M', `--max-count=${LIMIT + 1}`, '--format=%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s', '--name-only', '--', file], { maxBytes: 8 << 20 });
  const entries: HistoryEntry[] = [];
  for (const chunk of raw.split('\x1e')) {
    const [meta, ...rest] = chunk.split('\n');
    if (!meta?.trim()) continue;
    const [oid, short, author, date, subject] = meta.split('\x1f');
    const name = rest.map(s => s.trim()).filter(Boolean).pop() ?? file;
    entries.push({ oid: assertOid(oid), short, author, date, subject: subject ?? '', path: name });
  }
  return { entries: entries.slice(0, LIMIT), more: entries.length > LIMIT };
}
/** A file's text at a revision; undefined when it does not exist there. */
export async function textAt(repo: Repo, rev: string, file: string): Promise<string | undefined> {
  assertRelativePath(file);
  if (rev.startsWith('-') || rev.includes('\0') || rev.includes(':')) throw new Error('Unexpected revision.');
  const r = await repo.result(['show', `${rev}:${file}`], { accept: [128], maxBytes: 4 << 20 });
  return r.code ? undefined : r.stdout.toString('utf8');
}
/** The version just before `entry` (its parent, under the name the file had there). */
export async function previousText(repo: Repo, list: readonly HistoryEntry[], index: number): Promise<string> {
  const e = list[index], older = list[index + 1];
  return (await textAt(repo, `${e.oid}^`, older?.path ?? e.path).catch(() => undefined)) ?? '';
}
