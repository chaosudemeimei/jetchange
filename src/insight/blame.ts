import { assertOid, Repo } from '../git';
import { checkedFile, openChecked, safeRelative, utf8Text } from './paths';

export const BLAME_BYTES = 1024 * 1024;
const gitRead = { timeoutMs: 7000, env: { GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' } };

export interface Attribution { oid: string; file: string; author: string; time: number }

/** The final image is the editor text, not HEAD, the index, or a stale disk line number. */
export async function blameLine(repo: Repo, file: string, line: number, text: string, current = () => true): Promise<Attribution | undefined> {
  safeRelative(file);
  if (!Number.isSafeInteger(line) || line < 1 || Buffer.byteLength(text) > BLAME_BYTES || text.includes('\0')) return;
  if ((await checkedFile(repo.root, file)).stat.size > BigInt(BLAME_BYTES) || !current()) return;
  const index = await repo.run(['ls-files', '--stage', '-z', '--', file], { ...gitRead, maxBytes: 8192 });
  if (!/^100(?:644|755) [a-f0-9]+ 0\t/.test(index) || index.slice(index.indexOf('\t') + 1) !== `${file}\0` || !current()) return;
  // Ask Git for one line only. Its range check also handles the editor's virtual trailing line.
  if (!text) return;
  // VS Code removes the encoding BOM from getText(); Git includes it in the first line of a UTF-8 blob.
  if (line === 1 && !text.startsWith('\ufeff')) {
    const sample = await openChecked(repo.root, file, BLAME_BYTES, false, 3);
    try { if (sample.bytes.equals(Buffer.from([0xef, 0xbb, 0xbf]))) text = '\ufeff' + text; }
    finally { await sample.handle.close(); }
    if (!current()) return;
  }
  const output = await repo.result(['-c', 'core.quotePath=false', 'blame', '--no-textconv', '--encoding=UTF-8',
    '--line-porcelain', '-L', `${line},${line}`, '--contents', '-', '--', file],
  { ...gitRead, input: text, maxBytes: BLAME_BYTES + 64 * 1024, accept: [128] });
  if (output.code !== 0 || !current()) return; // e.g. newly staged file or unborn HEAD
  const fields = output.stdout.toString('utf8').split('\n');
  const header = /^([0-9a-f]+) \d+ (\d+)(?: \d+)?$/.exec(fields[0]);
  if (!header || Number(header[2]) !== line || /^0+$/.test(header[1])) return;
  const get = (key: string) => fields.find(s => s.startsWith(key + ' '))?.slice(key.length + 1);
  const origin = get('filename'), author = get('author'), time = Number(get('author-time')) * 1000;
  if (!origin || !author || !Number.isFinite(new Date(time).getTime())) return;
  return { oid: assertOid(header[1]), file: safeRelative(origin), author, time };
}

/**
 * Blame every line of the editor text in one Git call, so moving the cursor needs no further Git process.
 * Returns final line number (1-based) → attribution. Lines not committed yet are absent.
 */
export async function blameFile(repo: Repo, file: string, text: string, current = () => true): Promise<Map<number, Attribution> | undefined> {
  safeRelative(file);
  if (!text || Buffer.byteLength(text) > BLAME_BYTES || text.includes('\0')) return;
  if ((await checkedFile(repo.root, file)).stat.size > BigInt(BLAME_BYTES) || !current()) return;
  // VS Code removes the encoding BOM from getText(); Git includes it in the first line of a UTF-8 blob.
  const sample = await openChecked(repo.root, file, BLAME_BYTES, false, 3);
  try { if (!text.startsWith('\ufeff') && sample.bytes.equals(Buffer.from([0xef, 0xbb, 0xbf]))) text = '\ufeff' + text; }
  finally { await sample.handle.close(); }
  // Index check and blame run in parallel: one round trip of latency, not two.
  const [index, output] = await Promise.all([
    repo.run(['ls-files', '--stage', '-z', '--', file], { ...gitRead, maxBytes: 8192, priority: true }),
    repo.result(['-c', 'core.quotePath=false', 'blame', '--no-textconv', '--encoding=UTF-8', '--porcelain', '--contents', '-', '--', file],
      { ...gitRead, timeoutMs: 15000, input: text, maxBytes: 32 << 20, accept: [128], priority: true })
  ]);
  if (!/^100(?:644|755) [a-f0-9]+ 0\t/.test(index) || index.slice(index.indexOf('\t') + 1) !== `${file}\0` || output.code !== 0 || !current()) return;
  const lines = new Map<number, Attribution>(), commits = new Map<string, { author?: string; time?: number; file?: string }>();
  let oid = '', at = 0;
  for (const raw of output.stdout.toString('utf8').split('\n')) {
    if (raw.startsWith('\t')) {
      const info = commits.get(oid);
      if (at && info?.author && info.file && Number.isFinite(info.time) && !/^0+$/.test(oid)) lines.set(at, { oid, file: info.file, author: info.author, time: info.time! });
      continue;
    }
    const header = /^([0-9a-f]{40}|[0-9a-f]{64}) \d+ (\d+)(?: \d+)?$/.exec(raw);
    if (header) { oid = header[1]; at = Number(header[2]); if (!commits.has(oid)) commits.set(oid, {}); continue; }
    const space = raw.indexOf(' '), keyName = raw.slice(0, space), value = raw.slice(space + 1), info = commits.get(oid);
    if (!info || space < 0) continue;
    if (keyName === 'author') info.author = value;
    else if (keyName === 'author-time') info.time = Number(value) * 1000;
    else if (keyName === 'filename') info.file = safeRelative(value);
  }
  return lines;
}

interface Identity { name: string; email: string; date: string }
export interface CommitInfo { oid: string; author: Identity; committer: Identity; parents: string[]; message: string }
function identity(value: string): Identity {
  const m = /^(.*) <([^<>]*)> (-?\d+) ([+-]\d{4})$/.exec(value);
  if (!m) throw new Error('Invalid commit identity.');
  return { name: m[1], email: m[2], date: new Date(Number(m[3]) * 1000).toISOString() + ` (recorded offset ${m[4]})` };
}
export async function commitInfo(repo: Repo, oid: string): Promise<CommitInfo> {
  assertOid(oid);
  // Read the actual object, not formatted log output or a working-tree file. This also retains shallow parents.
  const raw = await repo.runBytes(['cat-file', 'commit', oid], { ...gitRead, maxBytes: 256 * 1024 });
  const end = raw.indexOf('\n\n');
  if (end < 0) throw new Error('Invalid commit object.');
  const encoding = /^encoding ([\w.-]+)$/m.exec(raw.subarray(0, end).toString('latin1'))?.[1] ?? 'utf-8';
  const decoder = new TextDecoder(encoding);
  const headers = decoder.decode(raw.subarray(0, end)).split('\n');
  const header = (key: string) => headers.find(s => s.startsWith(key + ' '))?.slice(key.length + 1) ?? '';
  return { oid, author: identity(header('author')), committer: identity(header('committer')),
    parents: headers.filter(s => s.startsWith('parent ')).map(s => assertOid(s.slice(7))), message: decoder.decode(raw.subarray(end + 2)) };
}

export interface FileDiff { before: string; after: string; beforeFile: string; afterFile: string; parent?: string }
/** First-parent commit diff. Raw -z rename records give both blob IDs and paths, including for a root/add. */
export async function commitDiff(repo: Repo, oid: string, file: string): Promise<FileDiff> {
  assertOid(oid); safeRelative(file);
  const parent = (await commitInfo(repo, oid)).parents[0];
  const records = (await repo.run(['diff-tree', '--no-commit-id', '--no-ext-diff', '--no-textconv', '-r', '-M', '-l512',
    '--raw', '--no-abbrev', '-z', ...(parent ? [parent, oid] : ['--root', oid]), '--'],
  { ...gitRead, maxBytes: 4 * 1024 * 1024 })).split('\0');
  for (let i = 0; i < records.length && records[i];) {
    const meta = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])\d*$/.exec(records[i++]);
    if (!meta) throw new Error('Invalid Git diff record.');
    const beforeFile = records[i++], afterFile = 'RC'.includes(meta[5]) ? records[i++] : beforeFile;
    if (afterFile !== file || meta[5] === 'D') continue;
    const readBlob = async (mode: string, blob: string) => {
      if (mode === '000000' && /^0+$/.test(blob)) return '';
      if (!/^100(?:644|755)$/.test(mode)) throw new Error('Not a regular text blob.');
      return utf8Text(await repo.runBytes(['cat-file', 'blob', assertOid(blob)], { ...gitRead, maxBytes: 4 * 1024 * 1024 }));
    };
    safeRelative(beforeFile);
    const [before, after] = await Promise.all([readBlob(meta[1], meta[3]), readBlob(meta[2], meta[4])]);
    return { before, after, beforeFile, afterFile, parent };
  }
  throw new Error('The file has no change against this commit’s first parent.');
}
