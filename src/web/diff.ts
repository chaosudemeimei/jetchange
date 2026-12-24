import { bridge, el, viewState } from './bridge';
import { applyBlock, diffLines, diffWords, headLineId, joinLines, splitLines, workLineId, type Block, type Lines, type Range } from '../diff/lineDiff';
import { isToView, type DiffModel, type FromView, type ToView } from '../diff/protocol';

/**
 * IntelliJ IDEA-style side-by-side compare: blue = modified, green = inserted, grey = deleted (from the left side's
 * point of view), changed words highlighted, unchanged fragments collapsed, "«" arrows to take a change from the
 * right into the editable left side, undo, F7 / Shift+F7 navigation, Ctrl+S to save.
 */
const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-df');
const CONTEXT = 3;
const strings = {
  en: { prev: 'Previous Difference (Shift+F7)', next: 'Next Difference (F7)', count: (i: number, n: number) => n ? `${i ? `${i} of ` : ''}${n} difference${n === 1 ? '' : 's'}` : 'Contents are identical',
    collapse: 'Collapse Unchanged Fragments', wrap: 'Wrap long lines', undo: 'Undo (Ctrl+Z)', save: 'Save (Ctrl+S)', open: 'Open in Editor', accept: 'Accept this change from the other side',
    folded: (n: number) => `${n} unchanged line${n === 1 ? '' : 's'}`, modified: 'Modified', inserted: 'Added', deleted: 'Deleted', unsaved: 'Unsaved changes',
    include: 'Include this change in the commit', includeLine: 'Include line', picked: (x: number, n: number) => `Commit ${x} of ${n} changed line${n === 1 ? '' : 's'}`, saveFirst: 'Save your edits to choose which changes to commit.',
    ws: ['Do not ignore', 'Trim whitespace', 'Ignore whitespace'], wsLabel: 'Whitespace', wsPartial: 'Whitespace is compared while choosing lines to commit', viewer: ['Side-by-side viewer', 'Unified viewer'], viewerLabel: 'Viewer',
    readOnly: 'Read-only', eofL: 'no newline at end of file', changedOnDisk: 'The file changed on disk. Your unsaved edits are kept; Save is refused until you reopen the comparison.' },
  'zh-cn': { prev: '上一处差异 (Shift+F7)', next: '下一处差异 (F7)', count: (i: number, n: number) => n ? `${i ? `第 ${i} 处，` : ''}共 ${n} 处差异` : '内容相同',
    collapse: '折叠未更改的片段', wrap: '长行自动换行', undo: '撤销 (Ctrl+Z)', save: '保存 (Ctrl+S)', open: '在编辑器中打开', accept: '接受另一侧的这处更改',
    folded: (n: number) => `${n} 行未更改`, modified: '修改', inserted: '新增', deleted: '删除', unsaved: '有未保存的修改',
    include: '把这处更改包含在提交中', includeLine: '包含此行', picked: (x: number, n: number) => `提交其中 ${x}/${n} 行更改`, saveFirst: '先保存修改，才能勾选要提交的更改。',
    ws: ['不忽略', '忽略首尾空白', '忽略所有空白'], wsLabel: '空白', wsPartial: '勾选要提交的行时会比较空白', viewer: ['并排查看', '统一查看'], viewerLabel: '查看方式',
    readOnly: '只读', eofL: '文件末尾没有换行', changedOnDisk: '磁盘上的文件已被修改。你未保存的修改仍保留；重新打开对比前无法保存。' }
};

let model: DiffModel | undefined, base: Lines = splitLines(''), draft: Lines = splitLines(''), other: Lines = splitLines('');
/** The editable working file is `draft`; it is shown on the model's `fileSide`. */
const fileLeft = () => model?.fileSide !== 'right';
const L = () => fileLeft() ? draft : other, R = () => fileLeft() ? other : draft;
let blocks: Block[] = [], changes: Block[] = [], current = -1, collapse = true, stale = false, sentDirty = false;
/** IDEA viewer settings: whitespace policy (0 none, 1 trim, 2 all) and side-by-side or unified. */
let ws = 0, unified = false, wrap = viewState<boolean>('wrapLines').get() === true;
const picking = () => !!model?.selected && !dirty();
const wsMode = () => picking() ? 0 : ws;
const normalize = (mode: number) => mode === 1 ? (s: string) => s.replace(/\s+/g, ' ').trim() : (s: string) => s.replace(/\s+/g, '');
const history: string[][] = [], expanded = new Set<string>(), anchors = new Map<number, HTMLElement>();
const t = () => strings[model?.locale ?? 'en'];

// ---- inline icons (no fonts or remote assets under the CSP) ----
const NS = 'http://www.w3.org/2000/svg';
const shapes: Record<string, string> = { up: 'M8 3.5v9 M4 7.5l4-4 4 4', down: 'M8 12.5v-9 M4 8.5l4 4 4-4', fold: 'M4 3l4 3.5 4-3.5 M4 13l4-3.5 4 3.5 M3 8h10',
  wrap: 'M2 3.5h12 M2 8h9.5a2.5 2.5 0 0 1 0 5H8 M9.5 11l-2 2 2 2', undo: 'M5.5 4l-3 3 3 3 M2.5 7h7a3.5 3.5 0 0 1 0 7h-2', save: 'M3 2.5h8l2.5 2.5v8.5h-10.5z M5.5 2.5v3.5h5v-3.5 M5 13.5v-4h6v4', open: 'M9.5 2.5h4v4 M13.5 2.5l-6 6 M11.5 9v4.5h-9v-9h4.5' };
function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'bw-df-icon');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', shapes[name]); svg.append(p); return svg;
}
function tool(name: string, action: () => void, label?: string): HTMLButtonElement {
  const b = el('button'); b.type = 'button'; b.className = label ? 'bw-df-btn' : 'bw-df-tool'; b.append(icon(name)); if (label) b.append(el('span', label));
  b.addEventListener('click', action); return b;
}

const bar = el('div'); bar.className = 'bw-df-bar'; bar.setAttribute('role', 'toolbar');
const prevButton = tool('up', () => go(-1)), nextButton = tool('down', () => go(1));
const countText = el('span'); countText.className = 'bw-df-count';
const foldButton = tool('fold', () => { collapse = !collapse; expanded.clear(); render(); });
const wrapButton = tool('wrap', () => { wrap = !wrap; viewState<boolean>('wrapLines').set(wrap); render(); });
const undoButton = tool('undo', undo);
const legend = el('span'); legend.className = 'bw-df-legend';
const wsSelect = el('select'), viewSelect = el('select'); wsSelect.className = viewSelect.className = 'bw-df-select';
wsSelect.addEventListener('change', () => { ws = Number(wsSelect.value) || 0; recompute(); render(); });
viewSelect.addEventListener('change', () => { unified = viewSelect.value === '1'; render(); });
const spacer = el('span'); spacer.className = 'bw-df-spacer';
const openButton = tool('open', () => api.send({ type: 'open' }), ' ');
const saveButton = tool('save', save, ' '); saveButton.classList.add('bw-df-primary');
bar.append(prevButton, nextButton, countText, sep(), foldButton, wrapButton, undoButton, sep(), viewSelect, wsSelect, spacer, legend, openButton, saveButton);
function sep() { const s = el('span'); s.className = 'bw-df-sep'; return s; }
const titles = el('div'); titles.className = 'bw-df-titles';
const leftTitle = el('div'), rightTitle = el('div'); leftTitle.className = rightTitle.className = 'bw-df-title'; titles.append(leftTitle, el('div'), rightTitle);
const grid = el('div'); grid.className = 'bw-df-grid'; grid.tabIndex = 0;
const notice = el('p'); notice.className = 'bw-df-notice'; notice.setAttribute('role', 'status');
root.append(bar, titles, grid, notice);

const dirty = () => joinLines(draft) !== joinLines(base);
function recompute() {
  const mode = wsMode(), n = mode ? normalize(mode) : undefined;
  blocks = n ? diffLines(L().lines.map(n), R().lines.map(n)) : diffLines(L().lines, R().lines); changes = blocks.filter(b => b.kind !== 'equal'); if (current >= changes.length) current = changes.length - 1; }
function reportDirty() { const d = dirty(); if (d !== sentDirty) { sentDirty = d; api.send({ type: 'dirty', dirty: d }); } }
function accept(i: number) {
  if (!model?.editable || model.busy) return;
  const block = changes[i]; if (!block) return;
  history.push(draft.lines);
  const lines = fileLeft() ? applyBlock(draft.lines, other.lines, block)
    : [...draft.lines.slice(0, block.b0), ...other.lines.slice(block.a0, block.a1), ...draft.lines.slice(block.b1)];
  draft = { ...draft, lines };
  recompute(); current = Math.min(i, changes.length - 1); render(); reportDirty();
}
function undo() { const prev = history.pop(); if (!prev) return; draft = { ...draft, lines: prev }; recompute(); render(); reportDirty(); }
function save() {
  if (!model || !model.editable || model.busy || stale || !dirty()) return;
  api.send({ type: 'save', revision: model.revision, text: joinLines(draft) });
}
function go(step: number) {
  if (!changes.length) return;
  current = current < 0 ? (step > 0 ? 0 : changes.length - 1) : (current + step + changes.length) % changes.length;
  render(); anchors.get(current)?.scrollIntoView?.({ block: 'center' });
}

function text(line: string, ranges: readonly Range[]): HTMLElement {
  const cell = el('span'); cell.className = 'bw-df-text';
  let at = 0;
  for (const [s, e] of ranges) { if (s > at) cell.append(document.createTextNode(line.slice(at, s))); const w = el('span', line.slice(s, e)); w.className = 'bw-df-word'; cell.append(w); at = e; }
  if (at < line.length) cell.append(document.createTextNode(line.slice(at)));
  if (!line.length) cell.append(document.createTextNode('\u200b'));
  return cell;
}
function num(n: number | undefined, box?: HTMLElement) {
  const c = el('span'); c.className = 'bw-df-num'; if (box) c.append(box); c.append(document.createTextNode(n === undefined ? '' : String(n + 1))); return c;
}
type Side = { n: number; s: string; r: Range[]; box?: HTMLElement };
function row(kind: Block['kind'], l?: Side, r?: Side, gutter?: HTMLElement): HTMLElement {
  const div = el('div'); div.className = `bw-df-row bw-df-${kind}`;
  const lt = l ? text(l.s, l.r) : el('span'), rt = r ? text(r.s, r.r) : el('span');
  if (!l) lt.className = 'bw-df-text bw-df-pad'; if (!r) rt.className = 'bw-df-text bw-df-pad';
  const g = gutter ?? el('span'); g.classList.add('bw-df-gutter');
  div.append(num(l?.n, l?.box), lt, g, num(r?.n, r?.box), rt);
  return div;
}
/** IDEA's unified viewer: one column; both line numbers, then the old (−) and the new (+) lines of each change. */
function urow(kind: Block['kind'], side: 'old' | 'new' | 'both', ln: number | undefined, rn: number | undefined, line: string, ranges: readonly Range[], box?: HTMLElement, gutter?: HTMLElement): HTMLElement {
  const div = el('div'); div.className = `bw-df-row bw-df-urow bw-df-${kind} bw-df-u${side}`;
  const mark = el('span', side === 'old' ? '−' : side === 'new' ? '+' : ''); mark.className = 'bw-df-mark';
  const g = gutter ?? el('span'); g.classList.add('bw-df-gutter');
  div.append(num(ln, side === 'new' ? undefined : box), num(rn, side === 'old' ? undefined : box), mark, text(line, ranges), g);
  return div;
}
/** Partial commit line ids (see lineDiff): the file's line j is 2j, the other version's line i is 2i + 1. */
const leftId = (i: number) => fileLeft() ? workLineId(i) : headLineId(i), rightId = (j: number) => fileLeft() ? headLineId(j) : workLineId(j);
function blockIds(b: Block): number[] {
  const out: number[] = [];
  for (let i = b.a0; i < b.a1; i++) out.push(leftId(i));
  for (let j = b.b0; j < b.b1; j++) out.push(rightId(j));
  return out;
}
function choose(m: DiffModel, ids: readonly number[], on: boolean) {
  const next = new Set(m.selected); for (const id of ids) { if (on) next.add(id); else next.delete(id); }
  api.send({ type: 'select', revision: m.revision, selected: [...next].sort((a, b) => a - b) });
}
function lineBox(m: DiffModel, id: number, label: string): HTMLInputElement {
  const box = el('input'); box.type = 'checkbox'; box.className = 'bw-df-line-check'; box.checked = !!m.selected?.includes(id);
  box.title = label; box.setAttribute('aria-label', label); box.disabled = m.busy;
  box.addEventListener('click', e => e.stopPropagation()); box.addEventListener('change', () => choose(m, [id], box.checked));
  return box;
}
function render() {
  const m = model; if (!m) return;
  const s = t(), out: HTMLElement[] = [];
  anchors.clear();
  let change = -1;
  blocks.forEach((b, bi) => {
    if (b.kind === 'equal') {
      const n = b.a1 - b.a0, key = `${b.a0}:${b.b0}:${n}`;
      const head = bi === 0 ? 0 : CONTEXT, tail = bi === blocks.length - 1 ? 0 : CONTEXT;
      const fold = collapse && !expanded.has(key) && n > head + tail + 1;
      const line = (i: number) => unified ? urow('equal', 'both', b.a0 + i, b.b0 + i, R().lines[b.b0 + i], [])
        : row('equal', { n: b.a0 + i, s: L().lines[b.a0 + i], r: [] }, { n: b.b0 + i, s: R().lines[b.b0 + i], r: [] });
      if (!fold) { for (let i = 0; i < n; i++) out.push(line(i)); return; }
      for (let i = 0; i < head; i++) out.push(line(i));
      const f = el('button', `⋯ ${s.folded(n - head - tail)}`); f.type = 'button'; f.className = 'bw-df-fold';
      f.addEventListener('click', () => { expanded.add(key); render(); }); out.push(f);
      for (let i = n - tail; i < n; i++) out.push(line(i));
      return;
    }
    change++;
    const ci = change, rows = Math.max(b.a1 - b.a0, b.b1 - b.b0);
    if (unified) {
      const picks = !!m.selected && !dirty(), group: HTMLElement[] = [];
      const gutter = el('span');
      if (picks) {
        const ids = blockIds(b), on = ids.filter(id => m.selected!.includes(id)).length;
        const box = el('input'); box.type = 'checkbox'; box.className = 'bw-df-check'; box.checked = on === ids.length; box.indeterminate = on > 0 && on < ids.length;
        box.title = s.include; box.setAttribute('aria-label', `${s.include} (${ci + 1})`); box.disabled = m.busy;
        box.addEventListener('click', e => e.stopPropagation()); box.addEventListener('change', () => choose(m, ids, box.checked)); gutter.append(box);
      }
      if (m.editable) {
        const arrow = el('button', fileLeft() ? '«' : '»'); arrow.type = 'button'; arrow.className = 'bw-df-accept'; arrow.title = s.accept; arrow.setAttribute('aria-label', s.accept);
        arrow.disabled = m.busy; arrow.addEventListener('click', e => { e.stopPropagation(); accept(ci); }); gutter.append(arrow);
      }
      const pair = (i: number) => b.kind === 'modified' && b.b0 + i < b.b1 && b.a0 + i < b.a1 ? diffWords(L().lines[b.a0 + i], R().lines[b.b0 + i]) : undefined;
      for (let i = b.a0; i < b.a1; i++) group.push(urow(b.kind, 'old', i, undefined, L().lines[i], pair(i - b.a0)?.a ?? [], picks ? lineBox(m, leftId(i), `${s.includeLine} ${i + 1}`) : undefined, group.length ? undefined : gutter));
      for (let j = b.b0; j < b.b1; j++) group.push(urow(b.kind, 'new', undefined, j, R().lines[j], pair(j - b.b0)?.b ?? [], picks ? lineBox(m, rightId(j), `${s.includeLine} ${j + 1}`) : undefined, group.length ? undefined : gutter));
      group[0]?.classList.add('bw-df-first'); group.at(-1)?.classList.add('bw-df-last'); if (group[0]) anchors.set(ci, group[0]);
      for (const r of group) { if (ci === current) r.classList.add('bw-df-current'); r.addEventListener('click', () => { current = ci; render(); }); out.push(r); }
      return;
    }
    for (let i = 0; i < rows; i++) {
      const ai = b.a0 + i < b.a1 ? b.a0 + i : undefined, bj = b.b0 + i < b.b1 ? b.b0 + i : undefined;
      const words = b.kind === 'modified' && ai !== undefined && bj !== undefined ? diffWords(L().lines[ai], R().lines[bj]) : undefined;
      let gutter: HTMLElement | undefined;
      const picking = !!m.selected && !dirty();
      if (i === 0) {
        gutter = el('span');
        if (picking) {
          // The change's box includes or excludes all its lines; half-ticked when only some lines are chosen.
          const ids = blockIds(b), on = ids.filter(id => m.selected!.includes(id)).length;
          const box = el('input'); box.type = 'checkbox'; box.className = 'bw-df-check'; box.checked = on === ids.length; box.indeterminate = on > 0 && on < ids.length;
          box.title = s.include; box.setAttribute('aria-label', `${s.include} (${ci + 1})`); box.disabled = m.busy;
          box.addEventListener('click', e => e.stopPropagation());
          box.addEventListener('change', () => choose(m, ids, box.checked));
          gutter.append(box);
        }
        if (m.editable) {
          const arrow = el('button', fileLeft() ? '«' : '»'); arrow.type = 'button'; arrow.className = 'bw-df-accept'; arrow.title = s.accept; arrow.setAttribute('aria-label', s.accept);
          arrow.disabled = m.busy; arrow.addEventListener('click', e => { e.stopPropagation(); accept(ci); }); gutter.append(arrow);
        }
      }
      const r = row(b.kind,
        ai === undefined ? undefined : { n: ai, s: L().lines[ai], r: words?.a ?? [], box: picking ? lineBox(m, leftId(ai), `${s.includeLine} ${ai + 1}`) : undefined },
        bj === undefined ? undefined : { n: bj, s: R().lines[bj], r: words?.b ?? [], box: picking ? lineBox(m, rightId(bj), `${s.includeLine} ${bj + 1}`) : undefined }, gutter);
      if (i === 0) { r.classList.add('bw-df-first'); anchors.set(ci, r); }
      if (i === rows - 1) r.classList.add('bw-df-last');
      if (ci === current) r.classList.add('bw-df-current');
      r.addEventListener('click', () => { current = ci; render(); });
      out.push(r);
    }
  });
  if (L().finalNewline !== R().finalNewline && (L().lines.length || R().lines.length)) {
    const n = el('p', `${L().finalNewline ? m.right.title : m.left.title}: ${s.eofL}`);
    n.className = 'bw-df-eof'; out.push(n);
  }
  grid.replaceChildren(...out);
  grid.classList.toggle('bw-df-unified', unified); titles.classList.toggle('bw-df-unified', unified);
  const options = (select: HTMLSelectElement, labels: readonly string[], value: number) => {
    if (select.options.length !== labels.length || [...select.options].some((o, i) => o.textContent !== labels[i])) select.replaceChildren(...labels.map((l, i) => { const o = el('option', l); o.value = String(i); return o; }));
    select.value = String(value);
  };
  options(viewSelect, s.viewer, unified ? 1 : 0); options(wsSelect, s.ws, wsMode());
  viewSelect.setAttribute('aria-label', s.viewerLabel); wsSelect.setAttribute('aria-label', s.wsLabel);
  wsSelect.disabled = picking(); wsSelect.title = picking() ? s.wsPartial : s.wsLabel;
  const fileTitle = `${fileLeft() ? m.left.title : m.right.title}${m.editable ? '' : ` · ${s.readOnly}`}${dirty() ? ` · ${s.unsaved}` : ''}`;
  const otherTitle = `${fileLeft() ? m.right.title : m.left.title} · ${s.readOnly}`;
  leftTitle.textContent = fileLeft() ? fileTitle : otherTitle; rightTitle.textContent = fileLeft() ? otherTitle : fileTitle;
  countText.textContent = s.count(current >= 0 ? current + 1 : 0, changes.length) + (m.selected && changes.length ? `  ·  ${dirty() ? s.saveFirst : s.picked(m.selected.length, changes.reduce((n, c) => n + blockIds(c).length, 0))}` : '');
  for (const [b, label] of [[prevButton, s.prev], [nextButton, s.next], [foldButton, s.collapse], [wrapButton, s.wrap], [undoButton, s.undo]] as const) { b.title = label; b.setAttribute('aria-label', label); }
  foldButton.classList.toggle('bw-df-on', collapse); foldButton.setAttribute('aria-pressed', String(collapse));
  wrapButton.classList.toggle('bw-df-on', wrap); wrapButton.setAttribute('aria-pressed', String(wrap)); grid.classList.toggle('bw-df-wrap', wrap);
  prevButton.disabled = nextButton.disabled = !changes.length;
  undoButton.disabled = !history.length || m.busy;
  (openButton.lastChild as HTMLElement).textContent = s.open;
  (saveButton.lastChild as HTMLElement).textContent = s.save;
  openButton.hidden = undoButton.hidden = !m.editable;
  saveButton.hidden = !m.editable; saveButton.disabled = m.busy || stale || !dirty();
  legend.replaceChildren(...(['modified', 'inserted', 'deleted'] as const).map(k => { const i = el('span', s[k]); i.className = `bw-df-key bw-df-key-${k}`; return i; }));
  notice.textContent = [m.notice, stale ? s.changedOnDisk : ''].filter(Boolean).join(' ');
}

document.addEventListener('keydown', e => {
  if (e.key === 'F7') { go(e.shiftKey ? -1 : 1); e.preventDefault(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { save(); e.preventDefault(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { undo(); e.preventDefault(); }
});
api.listen(raw => {
  if (!isToView(raw)) return;
  const next = raw.model, first = !model, newText = !model || next.revision !== model.revision;
  model = next; document.documentElement?.setAttribute?.('lang', next.locale === 'zh-cn' ? 'zh-CN' : 'en');
  const fileText = next.fileSide === 'right' ? next.right.text : next.left.text;
  other = splitLines(next.fileSide === 'right' ? next.left.text : next.right.text);
  if (newText) {
    const keepEdits = !first && dirty() && joinLines(draft) !== fileText; // a save reports exactly the draft
    base = splitLines(fileText);
    // An outside change replaces a clean view; unsaved edits are kept but can no longer be saved.
    if (!keepEdits) { draft = { ...base, lines: [...base.lines] }; history.length = 0; stale = false; } else stale = true;
  }
  recompute();
  if (first && changes.length) current = 0;
  render(); reportDirty();
  if (first) { anchors.get(0)?.scrollIntoView?.({ block: 'center' }); grid.focus(); }
});
api.send({ type: 'ready' });
