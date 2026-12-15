import { bridge, el } from './bridge';
import { isToView, type FromView, type HistoryAction, type HistoryModel, type ToView } from '../history/protocol';

/** IntelliJ IDEA's file History tab: the commits that changed one file, with Show Diff / Compare with Local / Get. */
const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-hi');
const zh = { title: (f: string, r: string) => `${f} 的历史 · ${r}`, hash: '提交', subject: '说明', author: '作者', date: '日期', diff: '显示差异', local: '与本地比较', get: '取此版本', more: '只显示最新的 500 个提交。', hint: '双击提交查看这次改了什么。' };
const en: typeof zh = { title: (f, r) => `History of ${f} · ${r}`, hash: 'Commit', subject: 'Message', author: 'Author', date: 'Date', diff: 'Show Diff', local: 'Compare with Local', get: 'Get This Version', more: 'Only the newest 500 commits are shown.', hint: 'Double-click a commit to see what it changed.' };
let model: HistoryModel | undefined, selected = 0;
const title = el('h1'), bar = el('div'), table = el('div'), info = el('p'), notice = el('p');
bar.className = 'bw-hi-bar'; table.className = 'bw-hi-table'; table.tabIndex = 0; info.className = 'bw-hi-info'; notice.className = 'bw-hi-notice'; notice.setAttribute('role', 'status');
root.append(title, bar, table, info, notice);
const act = (action: HistoryAction) => { if (model && !model.busy) api.send({ type: 'act', action, row: selected }); };
function render() {
  if (!model) return;
  const m = model, s = m.locale === 'zh-cn' ? zh : en;
  document.documentElement?.setAttribute?.('lang', m.locale === 'zh-cn' ? 'zh-CN' : 'en');
  title.textContent = s.title(m.file, m.repo);
  bar.replaceChildren(...(['diff', 'local', 'get'] as const).map(a => { const b = el('button', s[a]); b.type = 'button'; b.disabled = m.busy; if (a === 'diff') b.className = 'bw-hi-primary'; b.addEventListener('click', () => act(a)); return b; }));
  const head = el('div'); head.className = 'bw-hi-row bw-hi-head'; head.append(el('span', s.hash), el('span', s.subject), el('span', s.author), el('span', s.date));
  table.replaceChildren(head, ...m.rows.map((r, i) => {
    const row = el('div'); row.className = 'bw-hi-row'; if (i === selected) row.classList.add('bw-hi-selected');
    const hash = el('span', r.short); hash.className = 'bw-hi-hash';
    const subject = el('span', r.subject); subject.className = 'bw-hi-subject';
    if (r.path !== m.file) { const p = el('span', ` (${r.path})`); p.className = 'bw-hi-path'; subject.append(p); }
    row.append(hash, subject, el('span', r.author), el('span', new Date(r.date).toLocaleString()));
    row.addEventListener('click', () => { selected = i; render(); });
    row.addEventListener('dblclick', () => { selected = i; act('diff'); });
    return row;
  }));
  info.textContent = [s.hint, m.more ? s.more : ''].filter(Boolean).join(' ');
  notice.textContent = m.notice;
}
table.addEventListener('keydown', e => {
  if (!model) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { selected = Math.max(0, Math.min(model.rows.length - 1, selected + (e.key === 'ArrowDown' ? 1 : -1))); render(); e.preventDefault(); }
  else if (e.key === 'Enter') { act('diff'); e.preventDefault(); }
});
api.listen(raw => { if (!isToView(raw)) return; model = raw.model; render(); });
api.send({ type: 'ready' });
