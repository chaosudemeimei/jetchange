import { isUtf8 } from 'node:buffer';
import { HEAD_SCOPE } from './panel';
import { Repo, assertOid, assertRelativePath } from '../git';
import { MAX_COMMITS, MAX_FILES, MAX_LANES, MAX_REFS, PAGE } from './protocol';
import { EMPTY_FILTERS, localDayStart, queryText, validFilters, type LogFilters } from './filters';
import type { Commit, Details, FileChange, Line, Ref, Row } from './protocol';

// Startup can request both a page and its first detail. A partial clone must not fetch
// missing objects just because a panel became visible (also block transports on older Git).
export const offline = { GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' };
/** me: this repository's user.name / user.email, to bold your own commits like IDEA. */
export interface Snapshot { refs: Ref[]; head: string; branch: string; me?: { name: string; email: string } }
export interface Anchor { head: string; branch: string }
export async function anchor(repo: Repo): Promise<Anchor> {
  const [head, branch] = await Promise.all([repo.run(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { accept: [1], env: offline }), repo.run(['symbolic-ref', '--quiet', 'HEAD'], { accept: [1], env: offline })]);
  return { head: head.trim() ? assertOid(head.trim()) : '', branch: branch.replace(/\r?\n$/, '') }; // Unicode whitespace can be part of a ref name.
}
export async function snapshot(repo: Repo): Promise<Snapshot> {
  const config = (key: string) => repo.result(['config', '--get', key], { accept: [1], env: offline }).then(r => r.code === 0 ? r.stdout.toString('utf8').trim().slice(0, 320) : '', () => '');
  const [current, output, name, email] = await Promise.all([anchor(repo), repo.run(['for-each-ref', `--count=${MAX_REFS + 1}`, '--sort=refname', '--format=%(refname)%00%(objectname)%00%(objecttype)%00%(*objectname)%00%(*objecttype)', 'refs/heads', 'refs/remotes', 'refs/tags'], { env: offline, maxBytes: 2 << 20 }), config('user.name'), config('user.email')]);
  const lines = output.split('\n').filter(Boolean);
  if (lines.length > MAX_REFS) throw new Error(`Log supports at most ${MAX_REFS} local, remote and tag refs per repository.`);
  const refs: Ref[] = [];
  for (const entry of lines) {
    const [name, object, type, peeled, peeledType] = entry.split('\0');
    if (name.length > 1024) throw new Error('Ref name exceeds the display limit.');
    let id = type === 'commit' ? object : peeledType === 'commit' ? peeled : '';
    if (peeledType === 'tag') id = (await repo.run(['rev-parse', '--quiet', '--verify', `${assertOid(object)}^{commit}`], { accept: [1], env: offline })).trim();
    if (id) refs.push({ name, oid: assertOid(id) }); // A tag can also name a blob/tree.
  }
  return { ...current, refs, ...(name || email ? { me: { name, email } } : {}) };
}
export function parents(raw: string): string[] {
  const ids = raw ? raw.split(' ').map(assertOid) : [];
  if (ids.length > MAX_LANES) throw new Error('Too many parents to display this commit.');
  return ids;
}
function fields(raw: string, count: number): string[] {
  if (!raw) return [];
  if (!raw.endsWith('\0')) throw new Error('Incomplete Git record.');
  const values = raw.slice(0, -1).split('\0');
  if (values.length % count) throw new Error('Unexpected fields in Git output.');
  return values;
}
export const pretty = ['--encoding=UTF-8', '--no-notes', '--no-show-signature', '--no-decorate', '--no-patch'];
/** The author's email is last: used to bold your own commits (IDEA), never shown in the row. */
const commitFormat = '--format=%H%x00%P%x00%an%x00%ct%x00%s%x00%ae';
function instant(seconds: string): Date {
  const d = new Date(Number(seconds) * 1000);
  if (!seconds || !Number.isFinite(d.getTime())) throw new Error('Commit timestamp is outside the supported calendar.');
  return d;
}
const two = (n: number) => String(n).padStart(2, '0');
function commitFields(raw: string, width = 5): string[] {
  const f = fields(raw, width);
  // Use the same host calendar for list rows, details and membership, independent of Git's C runtime/locale.
  for (let i = 3; i < f.length; i += width) {
    const d = instant(f[i]), offset = -d.getTimezoneOffset();
    f[i] = `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}${offset < 0 ? '-' : '+'}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`;
  }
  return f;
}
function readCommits(raw: string): Commit[] {
  const f = commitFields(raw, 6), commits: Commit[] = [];
  for (let i = 0; i < f.length; i += 6) commits.push({ oid: assertOid(f[i]), parents: parents(f[i + 1]), author: f[i + 2].slice(0, 1024), date: f[i + 3], subject: f[i + 4].slice(0, 4096), email: f[i + 5].slice(0, 320) });
  return commits;
}
export function scopeTips(snap: Snapshot, ref: string): string[] {
  if (ref === HEAD_SCOPE) return snap.head ? [snap.head] : [];
  if (!ref) return [...new Set([...snap.refs.map(r => r.oid), snap.head].filter(Boolean))];
  const tips: string[] = [];
  for (const name of ref.split('\n')) {
    const chosen = snap.refs.find(r => r.name === name);
    if (!chosen) throw new Error('The selected ref is not part of this repository snapshot.');
    tips.push(chosen.oid);
  }
  return [...new Set(tips)];
}
/** `code`: `search` is code, not a message: commits whose diff adds or removes that text (git log -S, IDEA's "Find in history"). */
export async function page(repo: Repo, snap: Snapshot, ref: string, search: string, skip: number, count = PAGE, filters: LogFilters = EMPTY_FILTERS, code = false): Promise<{ commits: Commit[]; more: boolean; capped: boolean }> {
  if (!queryText(search) || !validFilters(filters) || !Number.isInteger(count) || count < 1 || count > PAGE || !Number.isInteger(skip) || skip < 0 || skip >= MAX_COMMITS) throw new Error('Invalid history query or page.');
  const tips = scopeTips(snap, ref);
  const size = Math.min(count, MAX_COMMITS - skip);
  const { author, since, until, path } = filters;
  // Turns across midnight (even date-line jumps) can make a local day discontinuous.
  // Epoch bounds are only a coarse Git pruning aid; never use them alone for membership.
  const margin = 2 * 86400, start = since ? localDayStart(since) - margin : 0, end = until ? localDayStart(until, true) + margin : Infinity;
  if (!tips.length || end <= 0) return { commits: [], more: false, capped: false };
  const log = ['log', ...pretty, '--no-use-mailmap', '-z'];
  // -S compares every commit's diff: allow it more time than a message search.
  const input = (ids: string[]) => ({ env: offline, input: ids.map(assertOid).join('\n') + '\n', maxBytes: 4 << 20, timeoutMs: code && search ? 120000 : 15000 });
  // IDEA's search box also takes a commit hash: a full or abbreviated hash that names a commit reachable from
  // the scope shows that commit (other filters still apply to text searches only).
  if (!code && /^[0-9a-f]{4,64}$/i.test(search) && !author && !since && !until && !path) {
    const hit = (await repo.result(['rev-parse', '--verify', '--quiet', '--end-of-options', `${search}^{commit}`], { env: offline, accept: [1, 128] })).stdout.toString('utf8').trim();
    if (/^[0-9a-f]{40,64}$/.test(hit)) {
      const reachable = tips.includes(hit) || (await Promise.all(tips.slice(0, 64).map(t => repo.result(['merge-base', '--is-ancestor', hit, t], { env: offline, accept: [1, 128] })))).some(r => r.code === 0);
      if (reachable) {
        if (skip) return { commits: [], more: false, capped: false };
        const objects = await repo.run([...log, '--no-walk=unsorted', commitFormat, '--stdin', '--'], input([hit]));
        return { commits: readCommits(objects), more: false, capped: false };
      }
    }
  }
  const walk = (format: string, offset: number, limit: number) => repo.run([...log, '--topo-order', format,
    `--skip=${offset}`, `--max-count=${limit}`, '--fixed-strings', '--regexp-ignore-case',
    ...(search ? [code ? `-S${search}` : `--grep=${search}`] : []), ...(author ? [`--author=${author}`] : []),
    ...(start > 0 ? [`--since-as-filter=@${start} +0000`] : []), ...(until ? [`--until=@${end - 1} +0000`] : []),
    // Repo supplies global --literal-pathspecs. Neither a path nor user text can become an option.
    ...(path ? ['--no-follow'] : []), '--stdin', '--', ...(path ? [path] : [])], input(tips));
  // A complete recorded identity is a choice, not a substring: Ann <a> is distinct from JoAnn <a>.
  // Partial manual names/emails retain Git's case-insensitive fixed-string search.
  const exactIdentity = author.endsWith('>') && author.includes(' <');
  let commits: Commit[], extra: boolean;
  if (since || until || path || exactIdentity) {
    let ids: string[];
    if (since || until || exactIdentity) {
      ids = []; let matched = 0;
      const from = since ? Number(since.replaceAll('-', '')) : -Infinity, through = until ? Number(until.replaceAll('-', '')) : Infinity;
      const width = exactIdentity ? 3 : 2, format = '--format=%H%x00%ct' + (exactIdentity ? '%x00%an <%ae>' : '');
      const batch = since || until ? MAX_COMMITS : PAGE * 4;
      // Only exact matches count towards skip, the page, or its lookahead. No whole commit bodies here.
      for (let offset = 0; ; offset += batch) {
        if (offset >= MAX_COMMITS * 32) throw new Error('History filtering reached the candidate budget. Narrow by branch, path, or author.');
        const f = fields(await walk(format, offset, batch), width);
        for (let i = 0; i < f.length && ids.length <= size; i += width) {
          if (exactIdentity && f[i + 2] !== author) continue;
          const d = instant(f[i + 1]), day = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
          if (day >= from && day <= through && matched++ >= skip) ids.push(assertOid(f[i]));
        }
        if (ids.length > size || f.length < width * batch) break;
      }
    } else ids = fields(await walk('--format=%H', skip, size + 1), 1).map(assertOid);
    extra = ids.length > size;
    const visible = ids.slice(0, size), byId = new Map<string, Commit>();
    // Path simplification selects rows but must not rewrite comparison parents or graph edges.
    if (visible.length) {
      const objects = await repo.run([...log, '--no-walk=unsorted', commitFormat, '--stdin', '--'], input(visible));
      for (const c of readCommits(objects)) byId.set(c.oid, c);
    }
    commits = visible.map(id => { const c = byId.get(id); if (!c) throw new Error('Missing commit in history snapshot.'); return c; });
  } else {
    commits = readCommits(await walk(commitFormat, skip, size + 1)); extra = commits.length > size; commits = commits.slice(0, size);
  }
  return { commits, more: extra && skip + size < MAX_COMMITS, capped: extra && skip + size === MAX_COMMITS };
}

/** Each live lane names a real, not-yet-rendered parent. Multiple children targeting
 * the same parent converge on its existing lane. A new tip has no incoming edge. */
export function graph(commits: readonly Commit[], filtered = false): Row[] {
  const visible = filtered ? new Set(commits.map(c => c.oid)) : undefined;
  let lanes: { id: string; color: number }[] = [], nextColor = 0;
  const color = () => nextColor++ % 8;
  return commits.map(commit => {
    const before = lanes;
    let node = before.findIndex(l => l.id === commit.oid);
    const incoming = node !== -1;
    if (!incoming) node = before.length;
    const nodeColor = incoming ? before[node].color : color();
    lanes = before.filter(l => l.id !== commit.oid);
    const links = commit.parents.filter(p => !visible || visible.has(p));
    let insert = node;
    for (const [i, id] of links.entries()) if (!lanes.some(l => l.id === id)) lanes.splice(insert++, 0, { id, color: i === 0 ? nodeColor : color() });
    const width = Math.max(node + 1, before.length, lanes.length);
    if (width > MAX_LANES) throw new Error(`History exceeds ${MAX_LANES} simultaneous graph lanes. Narrow the ref or commit filters.`);
    const lines: Line[] = before.map((l, i) => i === node ? { kind: 'in', from: i, to: i, color: l.color } : { kind: 'through', from: i, to: lanes.findIndex(a => a.id === l.id), color: l.color });
    for (const p of links) { const to = lanes.findIndex(l => l.id === p); lines.push({ kind: 'out', from: node, to, color: lanes[to].color }); }
    return { ...commit, lane: node, color: nodeColor, width, lines };
  });
}

interface Side { mode: string; oid: string }
export interface Entry extends FileChange { old: Side; next: Side }
export interface Selection { detail: Details; entries: Entry[] }
/** `known`: the parents shown in the log row, so the message and the file list are read at the same time. */
export async function selectCommit(repo: Repo, id: string, parent = 0, known?: readonly string[]): Promise<Selection> {
  assertOid(id);
  const tree = (ps: readonly string[]) => repo.runBytes(['diff-tree', '--no-commit-id', '--no-ext-diff', '--no-textconv', '--raw', '--no-abbrev', '--find-renames', '-l256', '-r', '-z', ...(ps.length ? [ps[parent], id] : ['--root', id]), '--'], { env: offline, maxBytes: 4 << 20 });
  const early = known && Number.isInteger(parent) && parent >= 0 && parent < Math.max(1, known.length) ? tree(known) : undefined;
  early?.catch(() => { /* checked below */ });
  const raw = await repo.run(['show', ...pretty, '--format=format:%H%x00%P%x00%an <%ae>%x00%ct%x00%B%x00', id, '--'], { env: offline, maxBytes: 512 * 1024 });
  const f = commitFields(raw);
  if (f.length !== 5 || f[0] !== id) throw new Error('Expected exactly the selected commit.');
  const ps = parents(f[1]);
  if (!Number.isInteger(parent) || parent < 0 || parent >= Math.max(1, ps.length)) throw new Error('Invalid comparison parent.');
  // Only use the early read when the log's parents are the commit's real parents.
  const bytes = early && known!.join() === ps.join() ? await early : await tree(ps);
  if (!isUtf8(bytes)) throw new Error('This change contains a filename that is not UTF-8.');
  const tokens = fields(bytes.toString('utf8'), 1), entries: Entry[] = [];
  let pos = 0;
  while (pos < tokens.length && entries.length < MAX_FILES) {
    const m = /^:(\d{6}) (\d{6}) ([a-f0-9]+) ([a-f0-9]+) ([ACDMRT][0-9]*)$/.exec(tokens[pos++]);
    if (!m) throw new Error('Unexpected raw tree comparison.');
    const previous = tokens[pos++], name = /^[RC]/.test(m[5]) ? tokens[pos++] : previous;
    if (!name || !previous || name.length > 8192 || previous.length > 8192) throw new Error('Unsupported change path.');
    entries.push({ path: name, previous, status: m[5], old: { mode: m[1], oid: assertOid(m[3]) }, next: { mode: m[2], oid: assertOid(m[4]) } });
  }
  return { entries, detail: { oid: id, parents: ps, parent, author: f[2].slice(0, 4096), date: f[3], message: f[4], files: entries.map(({ path, previous, status }) => ({ path, previous, status })), truncated: pos < tokens.length } };
}
export async function diffSides(repo: Repo, selection: Selection, index: number): Promise<[string, string]> {
  const entry = selection.entries[index];
  if (!Number.isInteger(index) || !entry) throw new Error('Select a file from the displayed commit.');
  const special = (side: Side) => side.mode === '000000' ? '' : side.mode === '160000' ? `Subproject commit ${side.oid}\n` : undefined;
  const wanted = [entry.old, entry.next].filter(s => special(s) === undefined).map(s => assertOid(s.oid));
  // Both sides in one Git process (starting Git is the slow part on many Windows machines).
  const blobs = wanted.length ? await readBlobs(repo, wanted, 1 << 20) : new Map<string, Buffer>();
  const content = (side: Side) => {
    const fixed = special(side); if (fixed !== undefined) return fixed;
    const data = blobs.get(side.oid); if (!data) throw new Error('Not a regular text blob.');
    if (data.includes(0) || !isUtf8(data)) throw new Error('Binary or non-UTF-8 blob: text diff is not available.');
    return data.toString('utf8');
  };
  return [content(entry.old), content(entry.next)];
}
/** Read several blobs with one `git cat-file --batch`; any blob larger than `limit` is refused. */
export async function readBlobs(repo: Repo, oids: readonly string[], limit: number): Promise<Map<string, Buffer>> {
  const unique = [...new Set(oids.map(assertOid))];
  let out: Buffer;
  try { out = await repo.runBytes(['cat-file', '--batch'], { env: offline, input: unique.map(o => o + '\n').join(''), maxBytes: unique.length * (limit + 256) }); }
  catch (e) { if (e instanceof Error && /size limit/.test(e.message)) throw new Error('Text diffs are limited to 1 MiB per blob.'); throw e; }
  const found = new Map<string, Buffer>(); let pos = 0;
  for (let i = 0; i < unique.length; i++) {
    const nl = out.indexOf(10, pos); if (nl < 0) throw new Error('Incomplete Git record.');
    const m = /^([0-9a-f]{40,64}) (\S+) (\d+)$/.exec(out.subarray(pos, nl).toString('latin1'));
    if (!m || m[1] !== unique[i]) throw new Error('Not a regular text blob.');
    const size = Number(m[3]); if (m[2] !== 'blob') throw new Error('Not a regular text blob.');
    if (size > limit) throw new Error('Text diffs are limited to 1 MiB per blob.');
    if (nl + 1 + size > out.length) throw new Error('Incomplete Git record.');
    found.set(m[1], out.subarray(nl + 1, nl + 1 + size)); pos = nl + 1 + size + 1;
  }
  return found;
}

/** Branches (local, then remote) that contain a commit, plus HEAD when it does; symbolic remote HEADs are skipped. */
export async function containing(repo: Repo, oid: string): Promise<string[]> {
  const [raw, ancestor] = await Promise.all([
    repo.run(['for-each-ref', '--contains', oid, '--format=%(refname)%00%(symref)', 'refs/heads', 'refs/remotes'], { maxBytes: 1 << 20, timeoutMs: 20000 }),
    repo.result(['merge-base', '--is-ancestor', oid, 'HEAD'], { accept: [1, 128] })]);
  const names = raw.split('\n').map(l => l.split('\0')).filter(([ref, sym]) => ref && !sym).map(([ref]) => ref);
  const local = names.filter(n => n.startsWith('refs/heads/')).map(n => n.slice('refs/heads/'.length)).sort();
  const remote = names.filter(n => n.startsWith('refs/remotes/')).map(n => n.slice('refs/remotes/'.length)).sort();
  const head = ancestor.code === 0;
  return [...(head ? ['HEAD'] : []), ...local, ...remote].slice(0, 500);
}

/**
 * IDEA "Show History for Selection": commits that changed lines `from`..`to` of `path` (git log -L), newest first.
 * -L forces patch output; each commit is introduced by a \x1e marker, so the first line after a marker is the
 * header and everything until the next marker (the patch) is ignored.
 */
export async function lineHistory(repo: Repo, path: string, from: number, to: number): Promise<Commit[]> {
  assertRelativePath(path);
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 1 || to < from || to - from > 100000) throw new Error('Select lines of the file first.');
  const out = await repo.run(['log', '--encoding=UTF-8', '--no-notes', '--no-show-signature', `--max-count=${MAX_COMMITS}`,
    '--format=format:%x1e%H%x00%P%x00%an%x00%ct%x00%s%x00%ae', '-L', `${from},${to}:${path}`], { env: offline, maxBytes: 32 << 20 });
  const commits: Commit[] = [];
  for (const segment of out.split('\x1e')) {
    const end = segment.indexOf('\n'), header = end < 0 ? segment : segment.slice(0, end);
    if (!header) continue;
    const f = header.split('\x00');
    if (f.length === 6 && /^[0-9a-f]{40}$/.test(f[0])) commits.push({ oid: assertOid(f[0]), parents: parents(f[1]), author: f[2].slice(0, 1024), date: new Date(Number(f[3]) * 1000).toISOString(), subject: f[4].slice(0, 4096), email: f[5].slice(0, 320) });
  }
  return commits;
}
/**
 * IDEA's multi-root log: merge each repository's loaded commits, newest first. A repository that still has more
 * commits limits what can be shown: anything older than its oldest loaded commit waits for the next page.
 * Returns the merged commits (tagged with their repository index) and, per commit, the owning list index.
 */
export function mergeLogs(lists: readonly { commits: readonly Commit[]; more: boolean }[], max: number): { commits: Commit[]; owner: Map<string, number>; more: boolean } {
  let cutoff = -Infinity;
  for (const l of lists) if (l.more && l.commits.length) cutoff = Math.max(cutoff, Date.parse(l.commits[l.commits.length - 1].date));
  const merged: Commit[] = [], owner = new Map<string, number>();
  lists.forEach((l, i) => { for (const c of l.commits) if (!owner.has(c.oid) && Date.parse(c.date) >= cutoff) { owner.set(c.oid, i); merged.push({ ...c, repo: i }); } });
  merged.sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || (a.repo ?? 0) - (b.repo ?? 0));
  const commits = merged.slice(0, max);
  return { commits, owner, more: lists.some(l => l.more) && commits.length < max };
}