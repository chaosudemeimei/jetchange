import { bridge, el } from './bridge';
import { isToView, type FromView, type InfoModel, type ToView } from '../branch/updateInfoProtocol';

/** IntelliJ IDEA's "Update Info" tab: incoming commits per repository on the left, the selected commit's files on the right. */
const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-ui');
const zh = { title: (w: string) => `更新信息 · ${w}`, commits: (n: number, more: boolean) => `${more ? '至少 ' : ''}${n} 个提交`, none: '这次更新没有拉下新的提交。',
  files: (n: number) => `${n} 个文件`, pick: '选择左边的提交，查看它改了哪些文件。双击文件对比修改前后。', log: '打开 Git 日志', more: '只显示最新的 200 个提交。' };
const en: typeof zh = { title: w => `Update Info · ${w}`, commits: (n, more) => `${more ? 'at least ' : ''}${n} commit${n === 1 ? '' : 's'}`, none: 'This update brought no new commits.',
  files: n => `${n} file${n === 1 ? '' : 's'}`, pick: 'Select a commit on the left to see its files. Double-click a file to compare it before and after.', log: 'Open Git Log', more: 'Only the newest 200 commits are shown.' };
const statusName: Record<string, [string, string]> = { A: ['新增', 'Added'], M: ['修改', 'Modified'], D: ['删除', 'Deleted'], R: ['重命名', 'Renamed'], C: ['复制', 'Copied'], T: ['类型', 'Type'] };
let model: InfoModel | undefined, sel: [number, number] | undefined;
const head = el('div'), title = el('h1'), logButton = el('button'); logButton.type = 'button'; logButton.addEventListener('click', () => api.send({ type: 'log' }));
head.className = 'bw-ui-head'; head.append(title, logButton);
const left = el('div'), right = el('div'); left.className = 'bw-ui-commits'; right.className = 'bw-ui-files'; left.tabIndex = 0;
const body = el('div'); body.className = 'bw-ui-body'; body.append(left, right);
root.append(head, body);
function render() {
  if (!model) return;
  const s = model.locale === 'zh-cn' ? zh : en, m = model, zhIdx = m.locale === 'zh-cn' ? 0 : 1;
  document.documentElement?.setAttribute?.('lang', m.locale === 'zh-cn' ? 'zh-CN' : 'en');
  title.textContent = s.title(m.when); logButton.textContent = s.log;
  if (!sel) { const g = m.groups.findIndex(x => x.commits.length); if (g >= 0) sel = [g, 0]; }
  const out: HTMLElement[] = [];
  m.groups.forEach((g, gi) => {
    const h = el('div'); h.className = 'bw-ui-group';
    const name = el('strong', g.repo), meta = el('span', ` ${g.branch} · ${s.commits(g.commits.length, g.more)} · ${g.range}`); meta.className = 'bw-ui-meta';
    h.append(name, meta); out.push(h);
    if (!g.commits.length) { const p = el('p', s.none); p.className = 'bw-ui-empty'; out.push(p); }
    g.commits.forEach((c, ci) => {
      const row = el('div'); row.className = 'bw-ui-commit'; if (sel && sel[0] === gi && sel[1] === ci) row.classList.add('bw-ui-selected');
      const subject = el('span', c.subject); subject.className = 'bw-ui-subject';
      const who = el('span', `${c.author} · ${new Date(c.date).toLocaleString()}`); who.className = 'bw-ui-meta';
      const hash = el('span', c.short); hash.className = 'bw-ui-hash';
      row.append(subject, who, hash);
      row.addEventListener('click', () => { sel = [gi, ci]; render(); });
      out.push(row);
    });
    if (g.more) { const p = el('p', s.more); p.className = 'bw-ui-empty'; out.push(p); }
  });
  left.replaceChildren(...out);
  const c = sel && m.groups[sel[0]]?.commits[sel[1]];
  if (!c || !sel) { right.replaceChildren(Object.assign(el('p', s.pick), { className: 'bw-ui-empty' })); return; }
  const [gi, ci] = sel;
  const top = el('div'); top.className = 'bw-ui-group'; top.append(el('strong', c.subject), Object.assign(el('span', ` ${c.short} · ${s.files(c.files.length)}`), { className: 'bw-ui-meta' }));
  const rows = c.files.map((f, fi) => {
    const row = el('div'); row.className = `bw-ui-file bw-ui-${f.status}`;
    const slash = f.path.lastIndexOf('/'), name = el('span', f.path.slice(slash + 1)), dir = el('span', slash > 0 ? f.path.slice(0, slash) : ''); dir.className = 'bw-ui-meta';
    const st = el('span', (statusName[f.status] ?? [f.status, f.status])[zhIdx]); st.className = 'bw-ui-status';
    row.append(st, name, dir); row.title = s.pick;
    row.addEventListener('dblclick', () => api.send({ type: 'open', group: gi, commit: ci, file: fi }));
    return row;
  });
  right.replaceChildren(top, ...rows, Object.assign(el('p', s.pick), { className: 'bw-ui-empty' }));
}
api.listen(raw => { if (!isToView(raw)) return; model = raw.model; render(); });
api.send({ type: 'ready' });
