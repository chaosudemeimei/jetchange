import { bridge, el } from './bridge';
import { isToView, type FromView, type PullFlags, type PullModel, type ToView } from '../branch/pullProtocol';

/** IntelliJ IDEA's Pull dialog: repository, remote, branch, Modify options, Pull. */
const api = bridge<FromView, ToView>();
const root = document.getElementById('app')!;
root.classList.add('bw-pl');
const zh = { title: '拉取更改', repo: '仓库', into: (b: string) => `拉取到 ${b}`, remote: '远程', branch: '要拉取的分支', none: '（这个远程还没有拉取过任何分支）', options: '修改选项',
  flags: { rebase: ['--rebase', '变基：把你本地未推送的提交接到拉取下来的提交后面'], ffOnly: ['--ff-only', '只在能快进时合并'], noFf: ['--no-ff', '总是创建合并提交'],
    squash: ['--squash', '把拉取的更改压成一份放进暂存区，由你自己提交'], noCommit: ['--no-commit', '合并但不自动提交，先检查结果'], noVerify: ['--no-verify', '跳过 pre-merge 和 commit-msg 钩子'] } as Record<keyof PullFlags, [string, string]>,
  pull: '拉取', cancel: '取消' };
const en: typeof zh = { title: 'Pull Changes', repo: 'Repository', into: b => `Pull into ${b}`, remote: 'Remote', branch: 'Branch to pull', none: '(no branch of this remote has been fetched yet)', options: 'Modify options',
  flags: { rebase: ['--rebase', 'Rebase your unpushed commits onto the fetched changes'], ffOnly: ['--ff-only', 'Merge only if it is a fast-forward'], noFf: ['--no-ff', 'Always create a merge commit'],
    squash: ['--squash', 'Put the pulled changes in the index as one change for you to commit'], noCommit: ['--no-commit', 'Merge but do not commit, to review the result first'], noVerify: ['--no-verify', 'Bypass the pre-merge and commit-msg hooks'] },
  pull: 'Pull', cancel: 'Cancel' };
const conflicts: Record<keyof PullFlags, (keyof PullFlags)[]> = { rebase: ['ffOnly', 'noFf', 'squash', 'noCommit'], ffOnly: ['rebase', 'noFf', 'squash'], noFf: ['rebase', 'ffOnly', 'squash'], squash: ['rebase', 'ffOnly', 'noFf'], noCommit: ['rebase'], noVerify: [] };
let model: PullModel | undefined, branch = '';
const flags: { -readonly [K in keyof PullFlags]: boolean } = { rebase: false, ffOnly: false, noFf: false, squash: false, noCommit: false, noVerify: false };
const title = el('h1'), form = el('div'), opts = el('fieldset'), notice = el('p'), footer = el('div');
form.className = 'bw-pl-form'; opts.className = 'bw-pl-options'; notice.className = 'bw-pl-notice'; notice.setAttribute('role', 'status'); footer.className = 'bw-pl-footer';
root.append(title, form, opts, notice, footer);
const repoSel = el('select'), remoteSel = el('select'), branchInput = el('input'), list = el('datalist');
branchInput.type = 'text'; branchInput.spellcheck = false; list.id = 'bw-pl-branches'; branchInput.setAttribute('list', list.id);
branchInput.addEventListener('input', () => { branch = branchInput.value.trim(); render(); });
repoSel.addEventListener('change', () => { if (model) api.send({ type: 'choose', repo: Number(repoSel.value), remote: model.remote }); });
remoteSel.addEventListener('change', () => { if (model) api.send({ type: 'choose', repo: model.repo, remote: remoteSel.value }); });
const button = (label: string, action: () => void, cls = '') => { const b = el('button', label); b.type = 'button'; if (cls) b.className = cls; b.addEventListener('click', action); return b; };
let lastRevision = -1;
function render() {
  if (!model) return;
  const m = model, s = m.locale === 'zh-cn' ? zh : en;
  document.documentElement?.setAttribute?.('lang', m.locale === 'zh-cn' ? 'zh-CN' : 'en');
  if (m.revision !== lastRevision) { branch = m.branch; branchInput.value = m.branch; lastRevision = m.revision; }
  title.textContent = s.title;
  repoSel.replaceChildren(...m.repos.map((r, i) => { const o = el('option', r); o.value = String(i); o.selected = i === m.repo; return o; }));
  remoteSel.replaceChildren(...m.remotes.map(r => { const o = el('option', r); o.value = r; o.selected = r === m.remote; return o; }));
  list.replaceChildren(...m.branches.map(b => { const o = el('option'); o.value = b; return o; }));
  for (const c of [repoSel, remoteSel, branchInput]) c.disabled = m.busy;
  const row = (label: string, ...controls: HTMLElement[]) => { const r = el('label'); r.className = 'bw-pl-row'; const l = el('span', label); l.className = 'bw-pl-label'; r.append(l, ...controls); return r; };
  const into = el('span', s.into(m.into)); into.className = 'bw-pl-into';
  const hint = el('span', m.branches.length ? '' : s.none); hint.className = 'bw-pl-hint';
  form.replaceChildren(...(m.repos.length > 1 ? [row(s.repo, repoSel, into)] : [row(s.repo, Object.assign(el('strong', m.repos[0] ?? ''), {}), into)]), row(s.remote, remoteSel), row(s.branch, branchInput, list, hint));
  const legend = el('legend', s.options);
  opts.replaceChildren(legend, ...(Object.keys(flags) as (keyof PullFlags)[]).map(k => {
    const id = `bw-pl-${k}`, box = el('input'); box.type = 'checkbox'; box.id = id; box.checked = flags[k];
    box.disabled = m.busy || conflicts[k].some(c => flags[c]);
    box.addEventListener('change', () => { flags[k] = box.checked; render(); });
    const label = el('label'); label.htmlFor = id; const code = el('code', s.flags[k][0]); label.append(code, el('span', ` ${s.flags[k][1]}`));
    const wrap = el('div'); wrap.className = 'bw-pl-flag'; wrap.append(box, label); return wrap;
  }));
  notice.textContent = m.notice;
  const pull = button(s.pull, () => api.send({ type: 'pull', revision: m.revision, branch, flags: { ...flags } }), 'bw-pl-primary');
  pull.disabled = m.busy || !branch;
  const spacer = el('span'); spacer.className = 'bw-pl-spacer';
  footer.replaceChildren(spacer, button(s.cancel, () => api.send({ type: 'cancel' })), pull);
}
api.listen(raw => { if (!isToView(raw)) return; model = raw.model; render(); });
api.send({ type: 'ready' });
