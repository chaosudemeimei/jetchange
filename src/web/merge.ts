import { bridge, el } from './bridge';
import { Draft, isToView, isFromView, type FromView, type MergeModel, type ToView } from '../merge/protocol';
import { diffLines, splitLines } from '../diff/lineDiff';

/**
 * IntelliJ IDEA's "Merge Revisions" window: Yours (left, read-only) · Result (middle, editable) · Theirs (right,
 * read-only). Each side's changes are colored against the common ancestor (blue = modified, green = added,
 * grey = deleted) and conflicts are red. "»" / "«" take a side's version of a conflict into the result (clicking
 * the other arrow afterwards appends it, like IDEA), F7 / Shift+F7 move between conflicts, the toolbar applies all
 * non-conflicting changes or accepts one side for the whole file, and Apply marks the file resolved.
 */
const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-merge');
const zhStrings = {
  title: '合并修订', yours: '你的版本（本地，阶段 2）', theirs: '他们的版本（合并进来的，阶段 3）', result: '结果（可编辑）',
  prev: '上一个冲突 (Shift+F7)', next: '下一个冲突 (F7)', left: (n: number) => n ? `还剩 ${n} 个冲突` : '所有冲突都已解决',
  clean: '应用所有不冲突的更改', acceptYours: '全部接受你的', acceptTheirs: '全部接受他们的', apply: '应用（标记为已解决）…',
  takeYours: '接受你的版本 »', takeTheirs: '« 接受他们的版本', both: '两者都要', neither: '都不要（用共同祖先）', ignoreYours: '忽略你的更改（保留他们的）', ignoreTheirs: '忽略他们的更改（保留你的）', undecided: '未解决', chosen: '已解决',
  conflict: '冲突', modified: '修改', inserted: '新增', deleted: '删除', hunk: (n: number) => `冲突 ${n}`,
  cleanDone: (n: number) => n ? `已应用 ${n} 处不冲突的更改，你改过的地方保留不变。` : '没有可以自动应用的更改，你的修改和选择都保留。',
  waiting: '等待确认。还没有写入或暂存任何内容。', picked: (n: number, w: string) => `冲突 ${n}：${w}。还没有写入。`,
  tooBig: '结果太大或包含无效字符，没有写入。'
};
const enStrings: typeof zhStrings = {
  title: 'Merge Revisions', yours: 'Your version (local, stage 2)', theirs: 'Their version (incoming, stage 3)', result: 'Result (editable)',
  prev: 'Previous Conflict (Shift+F7)', next: 'Next Conflict (F7)', left: (n: number) => n ? `${n} conflict${n === 1 ? '' : 's'} left` : 'All conflicts resolved',
  clean: 'Apply All Non-Conflicting Changes', acceptYours: 'Accept Yours', acceptTheirs: 'Accept Theirs', apply: 'Apply (Mark Resolved)…',
  takeYours: 'Accept yours »', takeTheirs: '« Accept theirs', both: 'Both', neither: 'Neither (common ancestor)', ignoreYours: 'Ignore your change (keep theirs)', ignoreTheirs: 'Ignore their change (keep yours)', undecided: 'Unresolved', chosen: 'Resolved',
  conflict: 'Conflict', modified: 'Modified', inserted: 'Added', deleted: 'Deleted', hunk: (n: number) => `Conflict ${n}`,
  cleanDone: (n: number) => n ? `Applied ${n} non-conflicting change(s). Edited regions were kept.` : 'No untouched non-conflicting changes to apply. Your edits and choices were kept.',
  waiting: 'Waiting for confirmation. Nothing has been written or staged yet.', picked: (n: number, w: string) => `Conflict ${n}: ${w}. Nothing has been written yet.`,
  tooBig: 'The result is too large or contains invalid text. Nothing was written.'
};
let notify: ((message: string) => void) | undefined;
function button(label: string, action: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', label); b.type = 'button'; if (cls) b.className = cls; b.addEventListener('click', action); return b;
}
type Kind = 'equal' | 'modified' | 'inserted' | 'deleted' | 'conflict';
/** Per line of `side`: how it changed against the common ancestor. A deletion marks the line after it. */
function classify(base: string, side: string): { kinds: Kind[]; deletedBefore: Set<number> } {
  const b = splitLines(base).lines, s = splitLines(side).lines, kinds: Kind[] = s.map(() => 'equal'), deletedBefore = new Set<number>();
  for (const blk of diffLines(b, s)) {
    if (blk.kind === 'equal') continue;
    if (blk.kind === 'deleted') { deletedBefore.add(blk.b0); continue; }
    for (let i = blk.b0; i < blk.b1; i++) kinds[i] = blk.kind;
  }
  return { kinds, deletedBefore };
}
/** Line ranges of each conflict hunk's text inside the full side text, found in order at line starts. */
function locate(full: string, hunks: string[]): ([number, number] | undefined)[] {
  let cursor = 0;
  const lineAt = (pos: number) => { let n = 0; for (let i = full.indexOf('\n'); i >= 0 && i < pos; i = full.indexOf('\n', i + 1)) n++; return n; };
  return hunks.map(h => {
    if (!h) return undefined;
    for (let at = full.indexOf(h, cursor); at >= 0; at = full.indexOf(h, at + 1)) {
      if (at === 0 || full[at - 1] === '\n') {
        cursor = at + h.length;
        const start = lineAt(at), lines = splitLines(h).lines.length || 1;
        return [start, start + lines];
      }
    }
    return undefined;
  });
}
function mount(model: MergeModel) {
  const s = model.locale === 'zh-cn' ? zhStrings : enStrings;
  document.documentElement?.setAttribute?.('lang', model.locale === 'zh-cn' ? 'zh-CN' : 'en');
  const draft = new Draft(model.regions), editors = new Map<number, HTMLTextAreaElement>(), labels = new Map<number, HTMLElement>(), blocks = new Map<number, HTMLElement>();
  const conflicts = model.regions.map((r, i) => r.kind === 'conflict' ? i : -1).filter(i => i >= 0);
  const number = new Map(conflicts.map((ri, n) => [ri, n + 1]));
  const actions: HTMLButtonElement[] = [];
  let busy = false, current = 0;

  // ---- toolbar ----
  const bar = el('div'); bar.className = 'bw-merge-bar'; bar.setAttribute('role', 'toolbar');
  const prev = button('↑', () => go(-1), 'bw-merge-tool'), next = button('↓', () => go(1), 'bw-merge-tool');
  prev.title = s.prev; next.title = s.next; prev.setAttribute('aria-label', s.prev); next.setAttribute('aria-label', s.next);
  const status = el('span'); status.className = 'bw-merge-status'; status.setAttribute('role', 'status');
  const clean = button(s.clean, () => {
    const changed = draft.mergeClean(); for (const i of changed) setEditor(i);
    message.textContent = s.cleanDone(changed.length); update();
  });
  const allYours = button(s.acceptYours, () => { for (const i of conflicts) take(i, 'yours', false); update(); });
  const allTheirs = button(s.acceptTheirs, () => { for (const i of conflicts) take(i, 'theirs', false); update(); });
  const legend = el('span'); legend.className = 'bw-merge-legend';
  for (const k of ['conflict', 'modified', 'inserted', 'deleted'] as const) { const key = el('span', s[k]); key.className = `bw-merge-key bw-merge-key-${k}`; legend.append(key); }
  const spacer = el('span'); spacer.className = 'bw-merge-spacer';
  const resolve = button(s.apply, () => {
    if (busy || draft.remaining) return;
    const request: FromView = { type: 'resolve', parts: [...draft.parts] };
    if (!isFromView(request)) { message.textContent = s.tooBig; return; }
    busy = true; update(); message.textContent = s.waiting; api.send(request);
  }, 'bw-merge-primary');
  bar.append(prev, next, status, clean, allYours, allTheirs, spacer, legend, resolve);
  const head = el('div'); head.className = 'bw-merge-head';
  const name = el('span', model.file); name.className = 'bw-merge-path'; head.append(el('h1', s.title), name);
  const note = el('p', model.note); note.className = 'bw-merge-note'; if (!model.note) note.hidden = true;
  const message = el('p'); message.setAttribute('role', 'status'); message.className = 'bw-merge-message';

  // ---- side panes ----
  const hunkTexts = (side: 'yours' | 'theirs') => conflicts.map(i => { const r = model.regions[i]; return r.kind === 'conflict' ? r[side] : ''; });
  const sideAnchors = { yours: new Map<number, HTMLElement>(), theirs: new Map<number, HTMLElement>() };
  function sidePane(side: 'yours' | 'theirs') {
    const pane = el('section'); pane.className = `bw-merge-pane bw-merge-side bw-merge-${side}`;
    const title = el('h2', side === 'yours' ? s.yours : s.theirs);
    const body = el('div'); body.className = 'bw-merge-lines'; body.tabIndex = 0; body.setAttribute('aria-label', title.textContent ?? '');
    const text = model[side], lines = splitLines(text).lines, { kinds, deletedBefore } = classify(model.base ?? '', text);
    const ranges = locate(text, hunkTexts(side)), inConflict = new Map<number, number>();
    ranges.forEach((r, n) => { if (r) for (let l = r[0]; l < r[1]; l++) inConflict.set(l, conflicts[n]); });
    const starts = new Map<number, number>(); ranges.forEach((r, n) => { if (r) starts.set(r[0], conflicts[n]); });
    lines.forEach((line, l) => {
      const row = el('div'), kind: Kind = inConflict.has(l) ? 'conflict' : kinds[l];
      row.className = `bw-merge-line bw-merge-${kind}${deletedBefore.has(l) ? ' bw-merge-delbefore' : ''}`;
      const num = el('span', String(l + 1)); num.className = 'bw-merge-num';
      const code = el('span', line || '\u200b'); code.className = 'bw-merge-code';
      const gutter = el('span'); gutter.className = 'bw-merge-arrow-cell';
      const ri = starts.get(l);
      if (ri !== undefined) {
        // IDEA: × ignores this side's change (the other side is kept); the arrow takes it into the result.
        const ignore = button('×', () => { current = conflicts.indexOf(ri); take(ri, side === 'yours' ? 'theirs' : 'yours', false); }, 'bw-merge-ignore');
        ignore.title = side === 'yours' ? s.ignoreYours : s.ignoreTheirs; ignore.setAttribute('aria-label', `${ignore.title}, ${s.hunk(number.get(ri)!)}`);
        const arrow = button(side === 'yours' ? '»' : '«', () => { current = conflicts.indexOf(ri); take(ri, side, true); }, 'bw-merge-arrow');
        arrow.title = side === 'yours' ? s.takeYours : s.takeTheirs; arrow.setAttribute('aria-label', `${arrow.title}, ${s.hunk(number.get(ri)!)}`);
        if (side === 'yours') gutter.append(ignore, arrow); else gutter.append(arrow, ignore);
        actions.push(arrow, ignore); sideAnchors[side].set(ri, row);
      }
      if (side === 'yours') row.append(num, code, gutter); else row.append(gutter, num, code);
      body.append(row);
    });
    if (deletedBefore.has(lines.length)) { const end = el('div'); end.className = 'bw-merge-line bw-merge-delbefore'; body.append(end); }
    pane.append(title, body);
    return pane;
  }

  // ---- result pane ----
  const center = el('section'); center.className = 'bw-merge-pane bw-merge-result';
  const body = el('div'); body.className = 'bw-merge-editors';
  center.append(el('h2', s.result), body);
  model.regions.forEach((r, i) => {
    const block = el('section'); block.className = 'bw-merge-region';
    const area = el('textarea'); area.value = r.initial; area.spellcheck = false; area.wrap = 'off';
    const fit = () => { area.rows = Math.max(1, Math.min(18, area.value.split('\n', 19).length)); }; fit(); // a final newline shows as an empty last row
    area.addEventListener('input', () => { draft.edit(i, area.value); fit(); update(); });
    editors.set(i, area);
    if (r.kind === 'conflict') {
      const n = number.get(i)!, header = el('div'); header.className = 'bw-merge-hunk';
      const state = el('span'); state.className = 'bw-merge-state'; labels.set(i, state);
      const yours = button(s.takeYours.replace(' »', ''), () => { current = n - 1; take(i, 'yours', false); }), theirs = button(s.takeTheirs.replace('« ', ''), () => { current = n - 1; take(i, 'theirs', false); });
      const both = button(s.both, () => { current = n - 1; draft.edit(i, joinBoth(r.yours, r.theirs)); draft.accept(i, 'edited'); setEditor(i); update(); message.textContent = s.picked(n, s.both); });
      actions.push(yours, theirs, both);
      header.append(el('strong', s.hunk(n)), state, yours, theirs, both);
      if (r.base !== undefined) {
        const base = r.base, neither = button(s.neither, () => { current = n - 1; draft.edit(i, base); draft.accept(i, 'edited'); setEditor(i); update(); message.textContent = s.picked(n, s.neither); });
        actions.push(neither); header.append(neither);
      }
      block.classList.add('bw-merge-conflict-block'); block.append(header); blocks.set(i, block);
      area.setAttribute('aria-label', s.hunk(n));
      block.addEventListener('focusin', () => { current = n - 1; update(); });
    }
    block.append(area); body.append(block);
  });
  const joinBoth = (a: string, b: string) => a && !a.endsWith('\n') && b ? `${a}\n${b}` : a + b;
  /** IDEA: an arrow takes that side; the other side's arrow afterwards appends it. */
  function take(i: number, side: 'yours' | 'theirs', append: boolean) {
    const r = model.regions[i]; if (r.kind !== 'conflict' || busy) return;
    const other = side === 'yours' ? r.theirs : r.yours;
    if (append && !draft.unresolved(i) && draft.parts[i] === other && other !== r[side]) { draft.edit(i, side === 'yours' ? joinBoth(r.yours, r.theirs) : joinBoth(r.theirs, r.yours)); draft.accept(i, 'edited'); }
    else draft.accept(i, side);
    setEditor(i); update(); message.textContent = s.picked(number.get(i)!, side === 'yours' ? s.takeYours : s.takeTheirs);
  }
  function setEditor(i: number) { const a = editors.get(i); if (a) { a.value = draft.parts[i]; a.rows = Math.max(1, Math.min(18, a.value.split('\n', 19).length)); } }
  function go(step: number) {
    if (!conflicts.length) return;
    current = (current + step + conflicts.length) % conflicts.length;
    const ri = conflicts[current];
    for (const el2 of [sideAnchors.yours.get(ri), blocks.get(ri), sideAnchors.theirs.get(ri)]) el2?.scrollIntoView?.({ block: 'center' });
    editors.get(ri)?.focus(); update();
  }
  function update() {
    for (const a of editors.values()) a.readOnly = busy;
    for (const b of actions) b.disabled = busy;
    clean.disabled = allYours.disabled = allTheirs.disabled = busy;
    resolve.disabled = busy || draft.remaining > 0;
    prev.disabled = next.disabled = !conflicts.length;
    status.textContent = s.left(draft.remaining);
    status.classList.toggle('bw-merge-done', !draft.remaining);
    for (const [i, label] of labels) {
      const open = draft.unresolved(i); label.textContent = open ? s.undecided : s.chosen;
      blocks.get(i)?.classList.toggle('bw-merge-open', open);
      blocks.get(i)?.classList.toggle('bw-merge-current', conflicts[current] === i);
      for (const side of ['yours', 'theirs'] as const) sideAnchors[side].get(i)?.classList.toggle('bw-merge-taken', !open);
    }
  }
  const grid = el('div'); grid.className = 'bw-merge-grid';
  grid.append(sidePane('yours'), center, sidePane('theirs'));
  root.replaceChildren(head, note, bar, message, grid);
  document.addEventListener('keydown', e => { if (e.key === 'F7') { go(e.shiftKey ? -1 : 1); e.preventDefault(); } });
  notify = msg => { busy = false; update(); message.textContent = msg; };
  update();
  if (conflicts.length) { current = -1; go(1); }
}
api.listen(raw => {
  if (!isToView(raw)) return;
  if (raw.type === 'model') { if (!notify) mount(raw.model); } // refreshes must never reset a live draft
  else notify?.(raw.message);
});
api.send({ type: 'ready' });
