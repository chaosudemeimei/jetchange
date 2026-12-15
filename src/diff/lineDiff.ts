/** Line and word diff for the IDEA-style compare window. Shared with webviews: no Node or VS Code imports. */
export type ChangeKind = 'inserted' | 'deleted' | 'modified';
/** Lines [a0, a1) of the left text correspond to lines [b0, b1) of the right text. */
export interface Block { readonly kind: 'equal' | ChangeKind; readonly a0: number; readonly a1: number; readonly b0: number; readonly b1: number }
export interface Lines { lines: string[]; eol: '\n' | '\r\n'; finalNewline: boolean }
export type Range = readonly [start: number, end: number];

export function splitLines(text: string): Lines {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  if (!text) return { lines: [], eol, finalNewline: false };
  const lines = text.split('\n').map(l => l.endsWith('\r') ? l.slice(0, -1) : l);
  const finalNewline = lines.length > 1 && lines[lines.length - 1] === '';
  if (finalNewline) lines.pop();
  return { lines, eol, finalNewline };
}
export const joinLines = (l: Lines) => l.lines.join(l.eol) + (l.finalNewline && l.lines.length ? l.eol : '');

/**
 * Myers' O(ND) shortest edit script. Returns matched index pairs in order, or undefined when the
 * edit distance exceeds `maxD` (the caller then treats the range as one modified block).
 */
function myers(a: Int32Array, b: Int32Array, maxD: number): [number, number][] | undefined {
  const n = a.length, m = b.length, max = Math.min(maxD, n + m), off = max + 1;
  const v = new Int32Array(2 * max + 3), trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1, y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) return backtrack(trace, d, n, m);
    }
    trace.push(v.slice(off - d, off + d + 1));
  }
  return undefined;
}
function backtrack(trace: Int32Array[], dEnd: number, n: number, m: number): [number, number][] {
  const pairs: [number, number][] = [];
  let x = n, y = m;
  for (let d = dEnd; d > 0; d--) {
    const prev = trace[d - 1], k = x - y, at = (kk: number) => prev[kk + d - 1];
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const px = at(prevK), py = px - prevK;
    while (x > px && y > py) { pairs.push([--x, --y]); }
    x = px; y = py;
  }
  while (x > 0 && y > 0) pairs.push([--x, --y]);
  return pairs.reverse();
}
function ids(a: readonly string[], b: readonly string[]): [Int32Array, Int32Array] {
  const map = new Map<string, number>(), id = (s: string) => { let v = map.get(s); if (v === undefined) { v = map.size; map.set(s, v); } return v; };
  return [Int32Array.from(a, id), Int32Array.from(b, id)];
}
const kind = (a: number, b: number): ChangeKind => a && b ? 'modified' : a ? 'deleted' : 'inserted';

/**
 * Blocks covering both texts in order. A change with lines on both sides is "modified" (IDEA: blue), only on the
 * right "inserted" (green), only on the left "deleted" (grey).
 */
export function diffLines(a: readonly string[], b: readonly string[], maxD = 2000): Block[] {
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const blocks: Block[] = [];
  const push = (k: Block['kind'], a0: number, a1: number, b0: number, b1: number) => {
    if (a1 === a0 && b1 === b0) return;
    const last = blocks[blocks.length - 1];
    if (last && last.kind === k && k === 'equal') blocks[blocks.length - 1] = { ...last, a1, b1 };
    else blocks.push({ kind: k, a0, a1, b0, b1 });
  };
  push('equal', 0, start, 0, start);
  const [ia, ib] = ids(a.slice(start, endA), b.slice(start, endB));
  const pairs = myers(ia, ib, maxD);
  if (!pairs) push(kind(endA - start, endB - start), start, endA, start, endB);
  else {
    let i = 0, j = 0;
    for (const [pi, pj] of pairs) {
      if (pi > i || pj > j) push(kind(pi - i, pj - j), start + i, start + pi, start + j, start + pj);
      push('equal', start + pi, start + pi + 1, start + pj, start + pj + 1);
      i = pi + 1; j = pj + 1;
    }
    if (i < endA - start || j < endB - start) push(kind(endA - start - i, endB - start - j), start + i, endA, start + j, endB);
  }
  push('equal', endA, a.length, endB, b.length);
  return blocks;
}

const TOKEN = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu;
function merge(ranges: Range[]): Range[] {
  const out: [number, number][] = [];
  for (const [s, e] of ranges) { const last = out[out.length - 1]; if (last && last[1] >= s) last[1] = Math.max(last[1], e); else out.push([s, e]); }
  return out;
}
/** Changed character ranges inside a modified line pair (IDEA's stronger highlight of the changed words). */
export function diffWords(a: string, b: string): { a: Range[]; b: Range[] } {
  const ta = a.match(TOKEN) ?? [], tb = b.match(TOKEN) ?? [];
  const whole = { a: a ? [[0, a.length] as Range] : [], b: b ? [[0, b.length] as Range] : [] };
  if (ta.length + tb.length > 4000) return whole;
  const [ia, ib] = ids(ta, tb), pairs = myers(ia, ib, 400);
  if (!pairs) return whole;
  const pos = (tokens: string[]) => { const p = [0]; for (const t of tokens) p.push(p[p.length - 1] + t.length); return p; };
  const pa = pos(ta), pb = pos(tb), ra: Range[] = [], rb: Range[] = [];
  let i = 0, j = 0;
  for (const [pi, pj] of [...pairs, [ta.length, tb.length] as [number, number]]) {
    if (pi > i) ra.push([pa[i], pa[pi]]);
    if (pj > j) rb.push([pb[j], pb[pj]]);
    i = pi + 1; j = pj + 1;
  }
  return { a: merge(ra), b: merge(rb) };
}
/** The changes (non-equal blocks) between two texts, in order. Their index is how a selection names them. */
export function changesBetween(before: string, after: string): Block[] {
  return diffLines(splitLines(before).lines, splitLines(after).lines).filter(b => b.kind !== 'equal');
}
/**
 * IDEA's partial commit: the text to commit for a file when only the `selected` changes (indexes into
 * {@link changesBetween}(head, work)) are included. Every other line keeps its HEAD version.
 */
export function partialText(head: string, work: string, selected: ReadonlySet<number>): string {
  const ids = new Set<number>();
  changesBetween(head, work).forEach((b, i) => { if (selected.has(i)) for (const id of blockLineIds(b)) ids.add(id); });
  return partialLines(head, work, ids);
}
/**
 * Changed lines are named by one number each: line `j` of the working file (added or new text) is 2j,
 * line `i` of HEAD (removed or old text) is 2i + 1. This lets a partial commit pick single lines, like IDEA.
 */
export const workLineId = (j: number) => 2 * j, headLineId = (i: number) => 2 * i + 1;
export function blockLineIds(b: Block): number[] {
  const out: number[] = [];
  for (let i = b.a0; i < b.a1; i++) out.push(headLineId(i));
  for (let j = b.b0; j < b.b1; j++) out.push(workLineId(j));
  return out;
}
/** Every changed line of HEAD → work, in order. */
export const changedLineIds = (head: string, work: string) => changesBetween(head, work).flatMap(blockLineIds);
/**
 * IDEA's line-level partial commit: start from HEAD; a selected removed line is removed, a selected new line is added.
 * Inside one change, kept old lines come first, then the chosen new lines.
 */
export function partialLines(head: string, work: string, selected: ReadonlySet<number>): string {
  const h = splitLines(head), w = splitLines(work), out: string[] = [];
  let lastFromWork = false;
  for (const b of diffLines(h.lines, w.lines)) {
    if (b.kind === 'equal') { out.push(...h.lines.slice(b.a0, b.a1)); lastFromWork = false; continue; }
    const kept: string[] = [], added: string[] = [];
    for (let i = b.a0; i < b.a1; i++) if (!selected.has(headLineId(i))) kept.push(h.lines[i]);
    for (let j = b.b0; j < b.b1; j++) if (selected.has(workLineId(j))) added.push(w.lines[j]);
    out.push(...kept, ...added);
    if (kept.length || added.length) lastFromWork = added.length > 0;
  }
  // The final newline belongs to the last line: it follows the version of that line that was kept.
  const finalNewline = !out.length ? false : lastFromWork ? w.finalNewline : h.lines.length ? h.finalNewline : w.finalNewline;
  return joinLines({ lines: out, eol: h.lines.length ? h.eol : w.eol, finalNewline });
}
/** Replace the left lines of one block with its right lines: IDEA's "accept" arrow. */
export function applyBlock(left: readonly string[], right: readonly string[], block: Block): string[] {
  return [...left.slice(0, block.a0), ...right.slice(block.b0, block.b1), ...left.slice(block.a1)];
}
