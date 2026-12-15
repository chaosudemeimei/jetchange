import { bridge, el } from './bridge';
import { isToView, type ConflictsModel, type ConflictSideState, type FromView, type ToView } from '../merge/conflictsProtocol';

/** IntelliJ IDEA's "Conflicts" dialog: a file table (Name · Yours · Theirs) with Accept Yours / Accept Theirs / Merge… */
const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-cf');
const zh = {
  title: (repo: string, branch: string) => `${repo}${branch ? ` · ${branch}` : ''} 中的冲突`, name: '名称', yours: '你的', theirs: '他们的',
  state: { modified: '已修改', added: '已添加', deleted: '已删除' } as Record<ConflictSideState, string>,
  acceptYours: '接受你的', acceptTheirs: '接受他们的', merge: '合并…', close: '关闭', none: '没有冲突了。',
  op: { merge: '合并', rebase: '变基', 'cherry-pick': '拣选', revert: '还原' } as Record<string, string>,
  progress: (op: string) => `${op}正在进行中。`, cont: (op: string) => `继续${op}`, skip: '跳过此提交', abort: (op: string) => `中止${op}`,
  hint: '双击文件打开三栏合并窗口。可按住 Ctrl / Shift 选择多个文件。', rebaseHint: '变基时，“你的”是正在变基到的目标分支，“他们的”是你正在重放的提交。',
  resolveFirst: '先解决所有冲突，才能继续。'
};
const en: typeof zh = {
  title: (repo, branch) => `Conflicts in ${repo}${branch ? ` · ${branch}` : ''}`, name: 'Name', yours: 'Yours', theirs: 'Theirs',
  state: { modified: 'Modified', added: 'Added', deleted: 'Deleted' }, acceptYours: 'Accept Yours', acceptTheirs: 'Accept Theirs', merge: 'Merge…', close: 'Close', none: 'No conflicts left.',
  op: { merge: 'merge', rebase: 'rebase', 'cherry-pick': 'cherry-pick', revert: 'revert' }, progress: op => `A ${op} is in progress.`,
  cont: op => `Continue ${op[0].toUpperCase()}${op.slice(1)}`, skip: 'Skip This Commit', abort: op => `Abort ${op[0].toUpperCase()}${op.slice(1)}`,
  hint: 'Double-click a file to open the three-pane merge window. Use Ctrl / Shift to select several files.', rebaseHint: 'During a rebase, "Yours" is the branch you rebase onto and "Theirs" is the commit being replayed.',
  resolveFirst: 'Resolve every conflict before continuing.'
};
let model: ConflictsModel | undefined, anchor = -1;
const selected = new Set<number>();
const title = el('h1'), table = el('div'), side = el('div'), footer = el('div'), notice = el('p'), info = el('p');
table.className = 'bw-cf-table'; table.setAttribute('role', 'grid'); table.tabIndex = 0;
side.className = 'bw-cf-side'; footer.className = 'bw-cf-footer'; notice.className = 'bw-cf-notice'; notice.setAttribute('role', 'status'); info.className = 'bw-cf-info';
const body = el('div'); body.className = 'bw-cf-body'; body.append(table, side);
root.append(title, body, info, notice, footer);
const button = (label: string, action: () => void, cls = '') => { const b = el('button', label); b.type = 'button'; if (cls) b.className = cls; b.addEventListener('click', action); return b; };
const send = (m: FromView) => { if (model && !model.busy) api.send(m); };
const accept = (side: 'yours' | 'theirs') => { if (model && selected.size) send({ type: 'accept', revision: model.revision, side, files: [...selected] }); };
const merge = () => { const [first] = [...selected]; if (model && first !== undefined) send({ type: 'merge', revision: model.revision, file: first }); };
function render() {
  if (!model) return;
  const s = model.locale === 'zh-cn' ? zh : en, m = model;
  document.documentElement?.setAttribute?.('lang', m.locale === 'zh-cn' ? 'zh-CN' : 'en');
  title.textContent = s.title(m.repo, m.branch);
  for (const i of [...selected]) if (i >= m.files.length) selected.delete(i);
  if (!selected.size && m.files.length) selected.add(0);
  const head = el('div'); head.className = 'bw-cf-row bw-cf-head'; head.append(el('span', s.name), el('span', s.yours), el('span', s.theirs));
  const rows = m.files.map((f, i) => {
    const row = el('div'); row.className = 'bw-cf-row'; row.setAttribute('role', 'row'); row.setAttribute('aria-selected', String(selected.has(i)));
    if (selected.has(i)) row.classList.add('bw-cf-selected');
    const slash = f.path.lastIndexOf('/'), name = el('span'); name.className = 'bw-cf-name';
    const base = el('span', f.path.slice(slash + 1)), dir = el('span', slash > 0 ? f.path.slice(0, slash) : ''); dir.className = 'bw-cf-dir';
    name.append(base, dir);
    const cell = (st: ConflictSideState) => { const c = el('span', s.state[st]); c.className = `bw-cf-${st}`; return c; };
    row.append(name, cell(f.yours), cell(f.theirs));
    row.addEventListener('click', e => {
      if (e.shiftKey && anchor >= 0) { selected.clear(); for (let k = Math.min(anchor, i); k <= Math.max(anchor, i); k++) selected.add(k); }
      else if (e.ctrlKey || e.metaKey) { if (selected.has(i)) selected.delete(i); else selected.add(i); anchor = i; }
      else { selected.clear(); selected.add(i); anchor = i; }
      render();
    });
    row.addEventListener('dblclick', () => { selected.clear(); selected.add(i); merge(); });
    return row;
  });
  table.replaceChildren(head, ...(rows.length ? rows : [Object.assign(el('p', s.none), { className: 'bw-cf-empty' })]));
  const none = !selected.size || m.busy;
  const yours = button(s.acceptYours, () => accept('yours')), theirs = button(s.acceptTheirs, () => accept('theirs')), mergeB = button(s.merge, merge, 'bw-cf-primary');
  yours.disabled = theirs.disabled = none; mergeB.disabled = none || selected.size !== 1;
  side.replaceChildren(yours, theirs, mergeB);
  const op = m.operation && s.op[m.operation];
  info.textContent = [op ? s.progress(op) : '', m.operation === 'rebase' ? s.rebaseHint : '', m.files.length ? s.hint : ''].filter(Boolean).join(' ');
  notice.textContent = m.notice;
  const actions: HTMLButtonElement[] = [];
  if (m.operation && op) {
    const cont = button(s.cont(op), () => send({ type: 'operation', revision: m.revision, action: 'continue' }), 'bw-cf-primary');
    cont.disabled = m.busy || m.files.length > 0; if (m.files.length) cont.title = s.resolveFirst;
    actions.push(cont);
    if (m.operation !== 'merge') actions.push(button(s.skip, () => send({ type: 'operation', revision: m.revision, action: 'skip' })));
    actions.push(button(s.abort(op), () => send({ type: 'operation', revision: m.revision, action: 'abort' }), 'bw-cf-danger'));
  }
  const spacer = el('span'); spacer.className = 'bw-cf-spacer';
  footer.replaceChildren(...actions, spacer, button(s.close, () => api.send({ type: 'close' })));
  for (const b of footer.querySelectorAll('button')) if (m.busy) (b as HTMLButtonElement).disabled = true;
}
table.addEventListener('keydown', e => {
  if (!model?.files.length) return;
  const cur = [...selected].pop() ?? 0;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const n = Math.max(0, Math.min(model.files.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1))); selected.clear(); selected.add(n); anchor = n; render(); e.preventDefault(); }
  else if (e.key === 'Enter') { merge(); e.preventDefault(); }
});
api.listen(raw => { if (!isToView(raw)) return; model = raw.model; render(); });
api.send({ type: 'ready' });
