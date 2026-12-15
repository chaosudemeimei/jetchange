import { bridge, el } from './bridge';
import { fileTree } from './commitDetail';
import { isToView, type FromView, type PushModel, type PushRepoView, type ToView } from '../branch/pushProtocol';
import { dirIcon, dirKind, fileIcon } from './fileIcons';

/**
 * IntelliJ IDEA's Push dialog: a tree on the left (each repository with its checkbox and branch → remote : branch,
 * the outgoing commits under the expanded one), the selected commit's files as a folder tree on the right,
 * Push Tags at the bottom, and Push with a dropdown that holds Force Push.
 */
const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-ps');
const zh = { title: (n: number, r: string) => n > 1 ? `推送 ${n} 个仓库的提交` : `推送提交到 ${r}`, commits: (n: number, more: boolean) => n ? `${more ? '至少 ' : ''}${n} 个提交` : '没有要推送的提交',
  newBranch: '新分支', files: (n: number) => `${n} 个文件`, pick: '选择左边的提交查看文件。', tags: '推送标签', tagFollow: '当前分支', tagAll: '全部',
  upstream: '设置上游（跟踪这个远程分支）', behind: (n: number) => `远程分支上有 ${n} 个你本地没有的提交：先“更新项目”，或者强制推送。`, unknown: '远程分支上有你还没拉取的提交：先“更新项目”或“拉取”，或者强制推送。',
  push: '推送', pushing: '正在推送…', working: '正在处理…', seconds: (n: number) => `已用 ${n} 秒`, force: '强制推送', more: '更多推送方式', cancel: '取消', forceOne: '强制推送一次只能勾选一个仓库', state: { A: '新增', M: '修改', D: '删除', R: '重命名', C: '复制', T: '类型' } as Record<string, string> };
const en: typeof zh = { title: (n, r) => n > 1 ? `Push Commits of ${n} Repositories` : `Push Commits to ${r}`, commits: (n, more) => n ? `${more ? 'at least ' : ''}${n} commit${n === 1 ? '' : 's'}` : 'No commits to push',
  newBranch: 'New', files: n => `${n} file${n === 1 ? '' : 's'}`, pick: 'Select a commit on the left to see its files.', tags: 'Push tags:', tagFollow: 'Current Branch', tagAll: 'All',
  upstream: 'Set upstream (track this remote branch)', behind: n => `The remote branch has ${n} commit(s) that are not in your branch: Update Project first, or Force Push.`,
  unknown: 'The remote branch has commits you have not fetched: Update Project or Fetch first, or Force Push.', push: 'Push', pushing: 'Pushing…', working: 'Working…', seconds: n => `${n}s`, force: 'Force Push', more: 'More push options', cancel: 'Cancel',
  forceOne: 'Force Push needs exactly one checked repository', state: { A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Type' } };
let model: PushModel | undefined, pending = false, busySince = 0, ticker: ReturnType<typeof setInterval> | undefined, active = 0, selected = 0, tags = false, tagMode: 'follow' | 'all' = 'follow', setUpstream = true, menuOpen = false;
const collapsed = new Set<number>();
const title = el('h1'), body = el('div'), left = el('div'), right = el('div'), options = el('div'), warn = el('p'), notice = el('p'), footer = el('div'), status = el('p');
body.className = 'bw-ps-body'; left.className = 'bw-ps-commits'; right.className = 'bw-ps-files'; options.className = 'bw-ps-options';
warn.className = 'bw-ps-warn'; notice.className = 'bw-ps-notice'; notice.setAttribute('role', 'status'); footer.className = 'bw-ps-footer';
left.tabIndex = 0; left.setAttribute('role', 'tree'); body.append(left, right); status.className = 'bw-ps-progress'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.hidden = true;
root.append(title, body, options, warn, notice, status, footer);
const button = (label: string, action: () => void, cls = '') => { const b = el('button', label); b.type = 'button'; if (cls) b.className = cls; b.addEventListener('click', action); return b; };
// One click sends one request: the button locks at once, before the host answers (a slow push used to look ignored).
const push = (force: boolean) => {
  menuOpen = false; if (!model || pending || model.busy) return;
  pending = true; busySince = Date.now(); render();
  api.send({ type: 'push', revision: model.revision, force, tags: tags ? tagMode : 'none', setUpstream });
};
/** IDEA shows a progress line while pushing: spinner, what runs now, and the time spent so far. */
function showProgress(m: PushModel, s: typeof zh) {
  const running = m.busy || pending;
  if (!running) { status.hidden = true; if (ticker) { clearInterval(ticker); ticker = undefined; } busySince = 0; return; }
  if (!busySince) busySince = Date.now();
  const spin = el('span'); spin.className = 'bw-ps-spinner'; spin.setAttribute('aria-hidden', 'true');
  const label = el('span', m.progress || (pending ? s.pushing : s.working));
  const secs = el('span', s.seconds(Math.floor((Date.now() - busySince) / 1000))); secs.className = 'bw-ps-meta';
  status.replaceChildren(spin, label, secs); status.hidden = false;
  if (!ticker) ticker = setInterval(() => { if (model) showProgress(model, model.locale === 'zh-cn' ? zh : en); }, 1000);
}
const rejected = (r: PushRepoView) => r.behind > 0 || r.unknownTip;
const date = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** Header row of one repository: twisty, checkbox, repo, branch → remote : branch (editable), New badge, commit count. */
function header(r: PushRepoView, i: number, m: PushModel, s: typeof zh): HTMLElement {
  const row = el('div'); row.className = 'bw-ps-dest'; row.setAttribute('role', 'treeitem'); if (i === active) row.classList.add('bw-ps-active');
  const open = !collapsed.has(i) && i === active; row.setAttribute('aria-expanded', String(open));
  const twisty = el('span', open ? '▾' : '▸'); twisty.className = 'bw-ps-twisty';
  const box = el('input'); box.type = 'checkbox'; box.checked = r.checked; box.disabled = m.busy || !!r.error; box.setAttribute('aria-label', r.repo);
  box.addEventListener('click', e => e.stopPropagation()); box.addEventListener('change', () => api.send({ type: 'check', repo: i, checked: box.checked }));
  const icon = el('span'); icon.className = 'bw-ps-repo-icon';
  const name = el('strong', r.repo);
  row.append(twisty, box, icon, name);
  if (r.error) { const err = el('span', r.error); err.className = 'bw-ps-warn-inline'; row.append(err); return row; }
  const branch = el('span', r.branch); branch.className = 'bw-ps-branch';
  const remoteSel = el('select'), nameInput = el('input'); nameInput.type = 'text'; nameInput.spellcheck = false; nameInput.value = r.target;
  remoteSel.replaceChildren(...r.remotes.map(x => { const o = el('option', x); o.value = x; o.selected = x === r.remote; return o; }));
  remoteSel.disabled = nameInput.disabled = m.busy;
  const retarget = () => { if (!m.busy && (remoteSel.value !== r.remote || nameInput.value.trim() !== r.target)) api.send({ type: 'retarget', repo: i, remote: remoteSel.value, name: nameInput.value.trim() }); };
  remoteSel.addEventListener('change', retarget); nameInput.addEventListener('change', retarget);
  nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { retarget(); e.preventDefault(); } });
  for (const c of [remoteSel, nameInput]) c.addEventListener('click', e => e.stopPropagation());
  const badge = el('span', s.newBranch); badge.className = 'bw-ps-new'; badge.hidden = r.exists;
  const count = el('span', s.commits(r.commits.length, r.more)); count.className = rejected(r) ? 'bw-ps-meta bw-ps-bad' : 'bw-ps-meta';
  row.append(branch, el('span', '→'), remoteSel, el('span', ':'), nameInput, badge, count);
  row.addEventListener('click', () => {
    if (active !== i) { active = i; selected = 0; collapsed.delete(i); }
    else if (collapsed.has(i)) collapsed.delete(i); else collapsed.add(i);
    render();
  });
  return row;
}
/** The selected commit's files as IDEA's changes tree (folder chains joined, counts), colored by change type. */
function filesPane(r: PushRepoView, s: typeof zh): HTMLElement[] {
  const c = r.commits[selected];
  if (!c) return [Object.assign(el('p', s.pick), { className: 'bw-ps-meta bw-ps-pick' })];
  const head = el('div', `${c.subject} · ${c.short} · ${s.files(c.files.length)}`); head.className = 'bw-ps-head';
  const out: HTMLElement[] = [head];
  const tree = fileTree(c.files.map(f => ({ path: f.path, previous: f.path, status: f.status })));
  const walk = (d: ReturnType<typeof fileTree>, depth: number) => {
    for (const sub of [...d.dirs.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      const row = el('div'); row.className = `bw-ps-dir bw-ps-d${Math.min(depth, 10)}`;
      const icon = dirIcon(sub.module ? 'module' : dirKind(sub.path));
      const n = el('span', s.files(sub.count)); n.className = 'bw-ps-meta';
      row.append(icon, el('span', sub.name.split('/').join('\\')), n); out.push(row); walk(sub, depth + 1);
    }
    for (const { f } of [...d.files].sort((a, b) => a.f.path.localeCompare(b.f.path))) {
      const row = el('div'); row.className = `bw-ps-file bw-ps-${f.status} bw-ps-d${Math.min(depth, 10)}`; row.title = `${s.state[f.status] ?? f.status}: ${f.path}`;
      const icon = fileIcon(f.path.slice(f.path.lastIndexOf('/') + 1));
      const st = el('span', f.status); st.className = 'bw-ps-status';
      row.append(icon, el('span', f.path.slice(f.path.lastIndexOf('/') + 1)), st); out.push(row);
    }
  };
  walk(tree, 0);
  return out;
}
function render() {
  if (!model) return;
  const m = model, s = m.locale === 'zh-cn' ? zh : en;
  document.documentElement?.setAttribute?.('lang', m.locale === 'zh-cn' ? 'zh-CN' : 'en');
  if (active >= m.repos.length) active = 0;
  title.textContent = s.title(m.repos.length, m.repos[0].repo);
  const r = m.repos[active];
  if (selected >= r.commits.length) selected = 0;
  const rows: HTMLElement[] = [];
  m.repos.forEach((x, i) => {
    rows.push(header(x, i, m, s));
    if (i !== active || collapsed.has(i)) return;
    x.commits.forEach((c, k) => {
      const row = el('div'); row.className = 'bw-ps-commit'; row.setAttribute('role', 'treeitem'); if (k === selected) row.classList.add('bw-ps-selected');
      const dot = el('span'); dot.className = 'bw-ps-dot';
      const sub = el('span', c.subject); sub.className = 'bw-ps-subject';
      const meta = el('span', `${c.author}  ${date(c.date)}`); meta.className = 'bw-ps-meta';
      row.append(dot, sub, meta); row.title = `${c.short}  ${c.subject}`;
      row.addEventListener('click', () => { selected = k; render(); });
      rows.push(row);
    });
  });
  left.replaceChildren(...rows);
  right.replaceChildren(...filesPane(r, s));
  const tagBox = el('input'); tagBox.type = 'checkbox'; tagBox.checked = tags; tagBox.id = 'bw-tags'; tagBox.addEventListener('change', () => { tags = tagBox.checked; render(); });
  const tagLabel = el('label', s.tags); tagLabel.htmlFor = 'bw-tags';
  const mode = el('select'); for (const [v, l] of [['follow', s.tagFollow], ['all', s.tagAll]] as const) { const o = el('option', l); o.value = v; o.selected = tagMode === v; mode.append(o); }
  mode.disabled = !tags; mode.addEventListener('change', () => { tagMode = mode.value === 'all' ? 'all' : 'follow'; });
  const parts: HTMLElement[] = [tagBox, tagLabel, mode];
  if (m.repos.some(x => x.checked && !x.tracked)) {
    const up = el('input'); up.type = 'checkbox'; up.checked = setUpstream; up.id = 'bw-up'; up.addEventListener('change', () => { setUpstream = up.checked; });
    const upLabel = el('label', s.upstream); upLabel.htmlFor = 'bw-up'; parts.push(up, upLabel);
  }
  options.replaceChildren(...parts);
  const checked = m.repos.filter(x => x.checked), blocked = checked.filter(rejected);
  warn.textContent = blocked.map(x => `${x.repo}: ${x.unknownTip ? s.unknown : s.behind(x.behind)}`).join('\n'); warn.hidden = !blocked.length;
  notice.textContent = m.notice;
  const one = checked.length === 1 ? checked[0] : undefined;
  // IDEA: "Push" with a dropdown arrow; Force Push lives in the dropdown (and is offered directly when a normal push is refused).
  const split = el('div'); split.className = 'bw-ps-split';
  const running = m.busy || pending;
  const pushB = button(running ? s.pushing : s.push, () => push(false), 'bw-ps-primary'), arrow = button('▾', () => { menuOpen = !menuOpen; render(); }, 'bw-ps-primary bw-ps-arrow');
  arrow.setAttribute('aria-label', s.more); arrow.setAttribute('aria-haspopup', 'menu'); arrow.setAttribute('aria-expanded', String(menuOpen)); arrow.title = s.more;
  pushB.disabled = running || !checked.length || blocked.length > 0 || checked.every(x => !x.commits.length && x.exists && !tags);
  const canForce = !running && !!one && one.exists; arrow.disabled = running;
  split.append(pushB, arrow);
  if (menuOpen) {
    const menu = el('div'); menu.className = 'bw-ps-menu'; menu.setAttribute('role', 'menu');
    const forceB = button(s.force, () => push(true)); forceB.setAttribute('role', 'menuitem'); forceB.disabled = !canForce; forceB.title = one ? '' : s.forceOne;
    menu.append(forceB); split.append(menu);
  }
  const spacer = el('span'); spacer.className = 'bw-ps-spacer';
  const parts2: HTMLElement[] = [spacer];
  if (blocked.length && canForce) { const f = button(s.force, () => push(true), 'bw-ps-danger'); parts2.push(f); }
  parts2.push(split, button(s.cancel, () => api.send({ type: 'cancel' })));
  footer.replaceChildren(...parts2);
  showProgress(m, s);
}
document.addEventListener('click', e => { if (menuOpen && !(e.target instanceof Element && e.target.closest('.bw-ps-split'))) { menuOpen = false; render(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen) { menuOpen = false; render(); } });
api.listen(raw => {
  if (!isToView(raw)) return;
  // The host's busy state takes over from the local lock; a finished or refused push unlocks the button.
  if (raw.model.busy || raw.model.revision !== model?.revision || raw.model.notice) pending = false;
  model = raw.model; render();
});
api.send({ type: 'ready' });
