import { isReply, messageLimit, validText, type ComposerFile, type ComposerLocale, type ComposerReply, type ComposerRequest, type ComposerState } from '../commit/composerProtocol';
import { bridge, el, viewState } from './bridge';
import { dirIcon, dirKind, fileIcon } from './fileIcons';
import { applyType, commitTypes, detectType, generatedMessage, subjectLength, typeLabels, type CommitType } from '../commit/commitType';
import { splitter } from './splitter';

/**
 * IntelliJ IDEA's Commit tool window: a slim toolbar, the changes tree ("Changes" and "Unversioned Files", each with a
 * check-all box, files as name + grey folder, colored by status, optionally grouped by directory), Amend and the
 * message history above the message, Commit / Commit and Push at the bottom. Repository data is never translated.
 */
const strings = {
  en: {
    worktree: 'Worktree', message: 'Commit message', placeholder: 'Commit message',
    signoff: 'Sign-off', signoffTip: 'Add a Signed-off-by line (git commit --signoff)', author: 'Author: Name <email>', authorTip: 'Commit as another author: Name <email>. Empty = your Git identity', authorBad: 'Author must look like Name <email>.',
    options: 'Commit options', amend: 'Amend', type: 'Type', typeTip: 'Conventional Commits type: sets the start of the first line, type(scope): subject', subject: (n: number) => `First line: ${n} characters (keep it to 50)`, subjectLong: 'Git convention: a short first line (50 characters or fewer) reads well in logs and one-line views. The type(scope): prefix is not counted.', resize: 'Drag to resize the file list and the message', amendTip: 'Instead of a new commit, rewrite the last one: replace its message and add the checked files (git commit --amend). If it was already pushed, you must force push afterwards.', history: 'Message history (Ctrl+M)', historyShort: 'History',
    amendCommit: 'Amend Commit', amendPush: 'Amend and Push…',
    commit: 'Commit', push: 'Commit and Push…', dialog: 'Open Commit Dialog…', tracked: 'Changes', untracked: 'Unversioned Files',
    previous: 'Previous', next: 'Next', loading: 'Loading changes…', pickWorktree: 'Select a worktree…', noWorktrees: 'No worktrees', allRepos: 'All repositories', repoAll: (r: string) => `Check all in repository ${r}`,
    noChanges: 'No changes.', noFiles: 'No files available.', worktreeNo: 'Worktree #', branch: 'Branch', list: 'Changelist',
    unavailable: 'Unavailable', noList: 'No active changelist', waiting: 'Waiting for the current action…',
    selectWorktree: 'Select a worktree with an available changelist.', openRepo: 'Open a trusted local Git worktree to commit.',
    emptyList: 'No changed files in this changelist.', updating: 'Updating file selection…',
    needBoth: 'Check at least one file and enter a commit message.', needFile: 'Check at least one file to commit.',
    needMessage: (n: number) => `${n} checked. Enter a commit message.`, tooLong: 'Use at most 32,768 characters and no NUL in the commit message.',
    ready: (n: number, t: number) => `${n} of ${t} files checked.`, commitTip: 'Commit the checked files locally (Ctrl+Enter or Cmd+Enter)',
    pushTip: 'Commit locally, then review the push', changed: 'Files changed. Review the current selection.',
    include: (f: string, s: string) => `Include ${f} in commit, ${s}`, diffTip: 'Double-click or Enter: show diff · Right-click: rollback, open, reveal',
    pages: (t: string) => `${t} pages`, prevPage: (t: string) => `Previous page of ${t}`, nextPage: (t: string) => `Next page of ${t}`,
    files: 'Files to include in this commit', count: (n: number) => `${n} file${n === 1 ? '' : 's'}`, all: (t: string) => `Check all: ${t}`,
    groupBy: 'Group by directory', expand: 'Expand All', collapse: 'Collapse All', folder: (d: string) => `Check all in ${d}`
  },
  'zh-cn': {
    worktree: '工作树', message: '提交说明', placeholder: '提交说明',
    signoff: '签名（Sign-off）', signoffTip: '在说明末尾加 Signed-off-by 行（git commit --signoff）', author: '作者：姓名 <邮箱>', authorTip: '以其他作者身份提交：姓名 <邮箱>。留空则用你的 Git 身份', authorBad: '作者格式应为：姓名 <邮箱>。',
    options: '提交选项', amend: '修改上次提交', type: '类型', typeTip: '提交类型：设置第一行开头的 type(scope):，例如 fix(订单): 修复金额', subject: (n: number) => `第一行 ${n} 字（建议 ≤ 50）`, subjectLong: 'Git 的习惯：提交说明第一行尽量不超过 50 个字，日志和单行视图里才看得全。开头的 type(scope): 不算在内。', resize: '拖动调整文件列表和提交说明的高度', amendTip: '勾选后，这次不新建提交，而是改写上一次提交：用新的提交说明替换它，并把勾选的文件加进去（Git 的 amend）。上一次提交已经推送过的话，之后要强制推送。', history: '提交说明历史（Ctrl+M）', historyShort: '历史',
    amendCommit: '修改提交', amendPush: '修改并推送…',
    commit: '提交', push: '提交并推送…', dialog: '在标签页中打开…', tracked: '更改', untracked: '未受版本控制的文件',
    previous: '上一页', next: '下一页', loading: '正在读取改动…', pickWorktree: '选择工作树…', noWorktrees: '没有工作树', allRepos: '全部仓库', repoAll: (r: string) => `全选仓库 ${r} 中的文件`,
    noChanges: '没有改动。', noFiles: '没有可提交的文件。', worktreeNo: '工作树 #', branch: '分支', list: '更改列表',
    unavailable: '不可用', noList: '没有活动的更改列表', waiting: '正在等待当前操作完成…',
    selectWorktree: '请选择一个有可用更改列表的工作树。', openRepo: '请打开受信任的本地 Git 工作树后再提交。',
    emptyList: '这个更改列表里没有改动的文件。', updating: '正在更新勾选…',
    needBoth: '请至少勾选一个文件，并填写提交说明。', needFile: '请至少勾选一个文件。',
    needMessage: (n: number) => `已勾选 ${n} 个，请填写提交说明。`, tooLong: '提交说明最多 32768 个字符，且不能包含 NUL。',
    ready: (n: number, t: number) => `已勾选 ${n} / ${t} 个文件。`, commitTip: '在本地提交勾选的文件（Ctrl+Enter 或 Cmd+Enter）',
    pushTip: '先在本地提交，再预览并确认推送', changed: '文件有变化，请重新检查勾选。',
    include: (f: string, s: string) => `提交时包含 ${f}，${s}`, diffTip: '双击或回车：显示差异 · 右键：回滚、打开、定位',
    pages: (t: string) => `${t}分页`, prevPage: (t: string) => `${t}上一页`, nextPage: (t: string) => `${t}下一页`,
    files: '要包含在本次提交中的文件', count: (n: number) => `${n} 个文件`, all: (t: string) => `全选：${t}`,
    groupBy: '按目录分组', expand: '全部展开', collapse: '全部折叠', folder: (d: string) => `全选 ${d} 中的文件`
  }
} satisfies Record<ComposerLocale, Record<string, unknown>>;
let t: typeof strings.en = strings.en;

const channel = bridge<ComposerRequest, ComposerReply>(), app = document.getElementById('app')!;
app.className = 'bw-composer';
const form = el('form'), fields = el('div'), header = el('header');
fields.className = 'bw-fields'; header.className = 'bw-heading';
function button(title: string, click?: () => void) {
  const b = el('button', title); b.type = click ? 'button' : 'submit'; if (click) b.addEventListener('click', click); return b;
}
function tool(glyph: string, label: string, click: () => void) {
  const b = button(glyph, click); b.className = 'bw-tool'; b.title = label; b.setAttribute('aria-label', label); return b;
}
// ---- toolbar: worktree, branch · changelist, then IDEA's tree actions ----
const repo = el('select'); repo.id = 'commit-worktree'; repo.className = 'bw-repo-select'; repo.setAttribute('aria-label', t.worktree);
const identity = el('span'); identity.className = 'bw-identity';
const spacer = el('span'); spacer.className = 'bw-spacer';
const treePref = viewState<boolean>('commit.groupByDirectory');
let byDirectory = treePref.get() === true;
const groupBy = tool('⊞', t.groupBy, () => { byDirectory = !byDirectory; treePref.set(byDirectory); groupBy.setAttribute('aria-pressed', String(byDirectory)); tracked.render(); untracked.render(); });
groupBy.setAttribute('aria-pressed', String(byDirectory));
const expandAll = tool('⊕', t.expand, () => { collapsedDirs.clear(); tracked.expand(true); untracked.expand(true); });
const collapseAll = tool('⊖', t.collapse, () => { tracked.expand(false); untracked.expand(false); });
const popup = tool('⧉', t.dialog, () => channel.send({ type: 'dialog' }));
header.append(repo, identity, spacer, groupBy, expandAll, collapseAll, popup);
const fileArea = el('section'); fileArea.className = 'bw-files'; fileArea.setAttribute('aria-label', t.files);
// ---- commit options above the message (IDEA): Amend, history, ⚙ (Author, Sign-off) ----
const messageLabel = el('label', t.message), message = el('textarea'); messageLabel.htmlFor = message.id = 'commit-message'; messageLabel.className = 'bw-sr';
message.rows = 6; message.maxLength = messageLimit; message.placeholder = t.placeholder;
const options = el('div'), amendBox = el('input'), amendLabel = el('label', t.amend), history = el('select');
// IDEA-style commit type: one pick sets "type(scope): " at the start of the first line; it also follows what you type.
const typeSelect = el('select'), subjectCount = el('span');
typeSelect.className = 'bw-type'; typeSelect.id = 'commit-type'; subjectCount.className = 'bw-subject-count'; subjectCount.setAttribute('aria-live', 'polite');
function renderTypes() {
  const head = el('option', t.type); head.value = '';
  const labels = typeLabels[t === strings['zh-cn'] ? 'zh-cn' : 'en'];
  typeSelect.replaceChildren(head, ...commitTypes.map(k => { const o = el('option', `${k}：${labels[k]}`); o.value = k; o.title = labels[k]; return o; }));
  typeSelect.title = t.typeTip; typeSelect.setAttribute('aria-label', t.typeTip); syncType();
}
/** The dropdown shows the type the message starts with, and the 50-character subject hint. */
function syncType() {
  typeSelect.value = detectType(message.value);
  // Only a hint when it matters: over 50 characters, and never for a message Git generated (merge, revert…).
  const n = subjectLength(message.value), long = n > 50 && !generatedMessage(message.value);
  subjectCount.textContent = long ? t.subject(n) : ''; subjectCount.hidden = !long; subjectCount.classList.toggle('bw-long', long); subjectCount.title = long ? t.subjectLong : '';
}
options.className = 'bw-commit-options'; amendBox.type = 'checkbox'; amendBox.id = amendLabel.htmlFor = 'commit-amend'; amendLabel.title = t.amendTip;
history.className = 'bw-history'; history.setAttribute('aria-label', t.history); history.title = t.history;
const signBox = el('input'), signLabel = el('label', t.signoff), author = el('input'), authors = el('datalist');
signBox.type = 'checkbox'; signBox.id = signLabel.htmlFor = 'commit-signoff'; signLabel.title = t.signoffTip;
author.type = 'text'; author.className = 'bw-author'; author.placeholder = t.author; author.title = t.authorTip; author.setAttribute('aria-label', t.author);
authors.id = 'commit-authors'; author.setAttribute('list', authors.id); author.spellcheck = false;
author.addEventListener('input', () => updateControls());
const authorOk = () => !author.value.trim() || /^[^<>\r\n\0-][^<>\r\n\0]* <[^<>\s\0]+>$/.test(author.value.trim());
const more = el('div'); more.className = 'bw-more-options'; more.hidden = true; more.append(signBox, signLabel, author, authors);
const gear = tool('⚙', t.options, () => { more.hidden = !more.hidden; gear.setAttribute('aria-expanded', String(!more.hidden)); });
gear.setAttribute('aria-expanded', 'false');
const optionsSpacer = el('span'); optionsSpacer.className = 'bw-spacer';
options.append(amendBox, amendLabel, typeSelect, subjectCount, optionsSpacer, history, gear);
renderTypes();
let beforeAmend: string | undefined;
function setMessage(text: string) { message.value = text; messageChanged(); }
typeSelect.addEventListener('change', () => {
  const k = typeSelect.value as CommitType; if (!k || locked()) { syncType(); return; }
  const next = applyType(message.value, k); setMessage(next.text);
  message.focus(); message.setSelectionRange?.(next.cursor, next.cursor);
});
amendBox.addEventListener('change', () => {
  // IDEA fills in the last commit's message when Amend is ticked, and restores your text when it is unticked.
  if (amendBox.checked) { beforeAmend = message.value; if (!message.value.trim() && state?.headMessage) setMessage(state.headMessage); }
  else if (beforeAmend !== undefined && message.value === state?.headMessage) { setMessage(beforeAmend); beforeAmend = undefined; }
  updateControls();
});
history.addEventListener('change', () => { const m = state?.recent?.[Number(history.value)]; history.value = ''; if (history.selectedIndex < 0) history.selectedIndex = 0; if (m !== undefined) { setMessage(m); message.focus(); } });
function renderHistory() {
  const head = el('option', t.historyShort); head.value = '';
  history.replaceChildren(head, ...(state?.recent ?? []).map((m, i) => { const o = el('option', m.split('\n')[0].slice(0, 90)); o.value = String(i); o.title = m; return o; }));
  history.disabled = !state?.recent?.length; history.value = '';
}
const footer = el('footer'), status = el('p'), notice = el('p'), buttons = el('div');
status.id = 'commit-hint'; status.setAttribute('role', 'status'); notice.className = 'bw-notice'; notice.setAttribute('role', 'alert'); notice.hidden = true;
buttons.className = 'bw-actions'; const commit = button(t.commit), push = button(t.push, () => submit(true)); commit.className = 'primary';
for (const b of [commit, push]) b.setAttribute('aria-describedby', status.id);
commit.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter'); buttons.append(commit, push);

let state: ComposerState | undefined, edit = 0, localEdit = 0, op = 0, draftVersion = 0, total = 0;
let checked = new Set<number>();
// Keep checkboxes usable during the round trip. Only one intent is in flight per document;
// later clicks (including a second click on the same file) apply to the same inventory or not at all.
let pending: Extract<ComposerRequest, { op: number }> | undefined;
const queued = new Map<number, boolean>();
function locked() { return !state?.scope || state.busy || pending?.type === 'repo' || pending?.type === 'submit'; }
function wanted(id: number) {
  if (queued.has(id)) return queued.get(id)!;
  if (pending?.type === 'toggle' && pending.frame === state?.frame && (pending.files ?? [pending.file]).includes(id)) return pending.checked;
  return checked.has(id);
}
function nextOp(s: ComposerState) { return op = Math.max(op, s.ack) + 1; }
/** One request carries every queued file that wants the same state (a group or folder box), one file otherwise. */
function sendNextCheck() {
  if (!state || locked() || pending) return;
  for (const [file, value] of [...queued]) if (checked.has(file) === value) queued.delete(file);
  const first = queued.entries().next().value; if (!first) return;
  const value = first[1], files = [...queued].filter(([, v]) => v === value).map(([f]) => f);
  for (const f of files) queued.delete(f);
  pending = { type: 'toggle', file: files[0], checked: value, op: nextOp(state), frame: state.frame, ...(files.length > 1 ? { files } : {}) };
  channel.send(pending);
}
function submit(andPush: boolean) {
  const amend = amendBox.checked && !!state?.headMessage;
  if (!state || locked() || pending || queued.size || (!checked.size && !amend) || !validText(message.value) || !message.value.trim()) return;
  if (!authorOk()) return;
  const who = author.value.trim();
  pending = { type: 'submit', op: nextOp(state), revision: state.revision, text: message.value, push: andPush, ...(amend ? { amend: true } : {}), ...(who ? { author: who } : {}), ...(signBox.checked ? { signoff: true } : {}) };
  updateControls(); channel.send(pending);
}
form.addEventListener('submit', e => { e.preventDefault(); submit(false); });
repo.addEventListener('change', () => {
  if (!state || repo.disabled || repo.value === '') return;
  const index = Number(repo.value); const all = index === state.repos.length && state.repos.length > 1;
  if ((index === state.activeRepo && !state.all) || !Number.isSafeInteger(index) || index < 0 || (index >= state.repos.length && !all) || (all && state.all)) return;
  pending = { type: 'repo', op: nextOp(state), revision: state.revision, repo: index }; updateControls(); channel.send(pending);
});
/** Typing, a history pick, Amend and the type dropdown all save the draft the same way. */
function messageChanged() {
  if (state?.scope && !locked() && validText(message.value)) {
    localEdit = ++edit;
    channel.send({ type: 'draft', scope: state.scope, text: message.value, edit: localEdit, draftVersion });
  }
  syncType(); updateControls();
}
message.addEventListener('input', messageChanged);
message.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); submit(false); }
  else if (e.key.toLowerCase() === 'm' && (e.ctrlKey || e.metaKey) && !history.disabled) {
    e.preventDefault(); history.focus(); (history as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
  }
});

/** Display parts of a file label ("dir/name" or "old → dir/new"): IDEA shows the name, then the folder in grey. */
function labelParts(label: string): { name: string; dir: string } {
  const target = label.split(' → ').pop() ?? label, slash = target.lastIndexOf('/');
  return { name: target.slice(slash + 1), dir: slash > 0 ? target.slice(0, slash) : '' };
}
const badge = (status: string) => /^\[(.)\]/.exec(status)?.[1] ?? '';
const collapsedDirs = new Set<string>();
const pageSize = 100;
function group(untracked: boolean) {
  const details = el('details'), summary = el('summary'), rows = el('div'), pager = el('nav'), range = el('span');
  const all = el('input'), heading = el('span'), count = el('span');
  all.type = 'checkbox'; all.className = 'bw-group-check'; heading.className = 'bw-group-title'; count.className = 'bw-group-count';
  const title = () => untracked ? t.untracked : t.tracked;
  details.open = !untracked; details.hidden = true; details.className = 'bw-group'; rows.className = 'bw-rows';
  summary.append(all, heading, count);
  let files: readonly ComposerFile[] = [], page = 0;
  const controls = new Map<HTMLInputElement, number>(), folders = new Map<HTMLInputElement, number[]>();
  const previous = button(t.previous, () => move(-1)), next = button(t.next, () => move(1));
  pager.className = 'bw-pages'; range.setAttribute('aria-live', 'polite');
  pager.append(previous, range, next); details.append(summary, rows, pager); fileArea.append(details);
  // IDEA: the group's box checks or unchecks every file in it, across pages, in one request.
  all.addEventListener('change', () => {
    if (locked() || !files.length) return;
    for (const f of files) queued.set(f.id, all.checked);
    sendNextCheck(); updateControls();
  });
  function move(direction: number) {
    page = Math.max(0, Math.min(Math.ceil(files.length / pageSize) - 1, page + direction)); render();
    if ((direction > 0 ? next : previous).disabled) (direction > 0 ? previous : next).focus();
  }
  function tri(box: HTMLInputElement, ids: readonly number[]) {
    const on = ids.filter(wanted).length;
    box.checked = !!ids.length && on === ids.length; box.indeterminate = on > 0 && on < ids.length; box.disabled = locked() || !ids.length;
  }
  function sync() {
    for (const [box, id] of controls) { box.disabled = locked(); box.checked = wanted(id); }
    for (const [box, ids] of folders) tri(box, ids);
    tri(all, files.map(f => f.id));
  }
  function fileRow(file: ComposerFile, frame: number | undefined, depth: number) {
    // The checkbox is the only toggle. Like IDEA, a double-click (or Enter) on the file name opens its diff.
    const parts = labelParts(file.name), letter = badge(file.status);
    const row = el('div'), box = el('input'), icon = fileIcon(parts.name), name = el('span', parts.name), dir = el('span', byDirectory ? '' : parts.dir), status = el('span', letter);
    row.className = 'bw-file'; row.setAttribute('data-color', file.color); row.setAttribute('data-file', file.name); row.setAttribute('data-depth', String(Math.min(depth, 12)));
    row.title = `${file.name}\n${file.status}\n${t.diffTip}`;
    // Native right-click menu (Show Diff, Open File, Rollback, Reveal…). Only opaque handles, never a path.
    if (frame !== undefined) row.setAttribute('data-vscode-context', JSON.stringify({ bwFrame: frame, bwFile: file.id, bwUntracked: file.untracked, preventDefaultContextMenuItems: true }));
    name.className = 'bw-file-name'; dir.className = 'bw-file-dir'; status.className = 'bw-file-status'; status.title = file.status;
    box.type = 'checkbox'; name.tabIndex = 0;
    name.setAttribute('role', 'button'); name.setAttribute('aria-label', `${file.name}: ${t.diffTip}`);
    box.setAttribute('aria-label', t.include(file.name, file.status)); controls.set(box, file.id);
    box.addEventListener('change', () => {
      if (locked() || frame !== state?.frame || !controls.has(box)) return;
      queued.set(file.id, box.checked); sendNextCheck(); updateControls();
    });
    const diff = () => { if (state && frame === state.frame) channel.send({ type: 'diff', frame: state.frame, file: file.id }); };
    // The whole row opens the diff on double-click (IDEA), except on the checkbox; the name handles its own.
    name.addEventListener('dblclick', diff);
    row.addEventListener('dblclick', (e: Event) => { if (e.target !== name && e.target !== box) diff(); });
    // IDEA: Enter or Ctrl+D shows the diff, Ctrl+Alt+Z rolls the file back (after the host's confirmation).
    name.addEventListener('keydown', e => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (e.key === 'Enter' || (mod && !e.altKey && k === 'd')) { e.preventDefault(); diff(); }
      else if (mod && e.altKey && k === 'z' && !file.untracked && state && frame === state.frame) { e.preventDefault(); channel.send({ type: 'diff', frame: state.frame, file: file.id, rollback: true }); }
    });
    row.append(box, icon, name, dir, status); return row;
  }
  /** IDEA's "Group by Directory": folders (single-child chains joined), each with a box for the files under it. */
  function tree(list: readonly ComposerFile[], frame: number | undefined, base = 0, scope = '') {
    interface Dir { dirs: Map<string, Dir>; files: ComposerFile[] }
    const top: Dir = { dirs: new Map(), files: [] };
    for (const f of list) {
      const { dir } = labelParts(f.name); let d = top;
      for (const p of dir ? dir.split('/') : []) { let n = d.dirs.get(p); if (!n) { n = { dirs: new Map(), files: [] }; d.dirs.set(p, n); } d = n; }
      d.files.push(f);
    }
    const ids = (d: Dir): number[] => [...d.files.map(f => f.id), ...[...d.dirs.values()].flatMap(ids)];
    const walk = (d: Dir, prefix: string, depth: number) => {
      for (const [name0, sub0] of [...d.dirs].sort(([a], [b]) => a.localeCompare(b))) {
        let name = name0, sub = sub0;
        while (!sub.files.length && sub.dirs.size === 1) { const [[n, s]] = [...sub.dirs]; name = `${name}/${n}`; sub = s; }
        const path = prefix ? `${prefix}/${name}` : name, key = `${untracked ? 'u' : 't'}:${scope}${path}`, under = ids(sub);
        const row = el('div'), box = el('input'), twisty = el('span', collapsedDirs.has(key) ? '▸' : '▾'), icon = dirIcon(dirKind(path)), label = el('span', name), n = el('span', t.count(under.length));
        row.className = 'bw-dir'; row.setAttribute('data-depth', String(Math.min(depth, 12))); row.title = path;
        twisty.className = 'bw-twisty'; label.className = 'bw-dir-name'; n.className = 'bw-file-dir';
        box.type = 'checkbox'; box.setAttribute('aria-label', t.folder(path)); folders.set(box, under);
        box.addEventListener('change', () => { if (locked()) return; for (const id of under) queued.set(id, box.checked); sendNextCheck(); updateControls(); });
        const toggle = () => { if (collapsedDirs.has(key)) collapsedDirs.delete(key); else collapsedDirs.add(key); render(); };
        twisty.addEventListener('click', toggle); label.addEventListener('dblclick', toggle);
        row.append(twisty, box, icon, label, n); rows.append(row);
        if (!collapsedDirs.has(key)) walk(sub, path, depth + 1);
      }
      for (const f of [...d.files].sort((a, b) => labelParts(a.name).name.localeCompare(labelParts(b.name).name))) rows.append(fileRow(f, frame, depth));
    };
    walk(top, '', base);
  }
  function render() {
    controls.clear(); folders.clear(); rows.replaceChildren(); pager.hidden = !details.open || files.length <= pageSize;
    heading.textContent = title(); count.textContent = t.count(files.length);
    summary.setAttribute('aria-label', `${title()} (${files.length})`); all.setAttribute('aria-label', t.all(title()));
    previous.textContent = t.previous; next.textContent = t.next;
    pager.setAttribute('aria-label', t.pages(title())); previous.setAttribute('aria-label', t.prevPage(title())); next.setAttribute('aria-label', t.nextPage(title()));
    if (!details.open) { sync(); return; }
    const frame = state?.frame, start = page * pageSize, end = Math.min(files.length, start + pageSize);
    range.textContent = `${start + 1}–${end} / ${files.length}`; previous.disabled = page === 0; next.disabled = end === files.length;
    const visible = files.slice(start, end);
    const show = (list: readonly ComposerFile[], depth: number, scope: string) => {
      if (byDirectory) tree(list, frame, depth, scope); else for (const file of list) rows.append(fileRow(file, frame, depth));
    };
    if (!visible.some(f => f.group !== undefined)) show(visible, 0, '');
    else {
      // All repositories (IDEA): one heading per repository, with a box for its files on this page.
      const byRepo = new Map<string, ComposerFile[]>();
      for (const f of visible) { const g = f.group ?? ''; let list = byRepo.get(g); if (!list) byRepo.set(g, list = []); list.push(f); }
      for (const [name, list] of byRepo) {
        const key = `${untracked ? 'u' : 't'}:repo:${name}`, under = list.map(f => f.id);
        const row = el('div'), box = el('input'), twisty = el('span', collapsedDirs.has(key) ? '▸' : '▾'), icon = dirIcon('repo'), label = el('span', name), n = el('span', t.count(list.length));
        row.className = 'bw-dir bw-repo'; row.setAttribute('data-depth', '0'); row.title = name;
        twisty.className = 'bw-twisty'; label.className = 'bw-dir-name'; n.className = 'bw-file-dir';
        box.type = 'checkbox'; box.setAttribute('aria-label', t.repoAll(name)); folders.set(box, under);
        box.addEventListener('change', () => { if (locked()) return; for (const id of under) queued.set(id, box.checked); sendNextCheck(); updateControls(); });
        const toggle = () => { if (collapsedDirs.has(key)) collapsedDirs.delete(key); else collapsedDirs.add(key); render(); };
        twisty.addEventListener('click', toggle); label.addEventListener('dblclick', toggle);
        row.append(twisty, box, icon, label, n); rows.append(row);
        if (!collapsedDirs.has(key)) show(list, 1, `${name}/`);
      }
    }
    sync();
  }
  details.addEventListener('toggle', render);
  return { sync, render, expand(open: boolean) { if (!details.hidden) { details.open = open; render(); } },
    focus() { (controls.keys().next().value ?? summary).focus(); }, load(all: readonly ComposerFile[], reset: boolean) {
    files = all.filter(f => f.untracked === untracked); details.hidden = !files.length;
    if (reset) { page = 0; details.open = !untracked || all.every(f => f.untracked); }
    page = Math.min(page, Math.max(0, Math.ceil(files.length / pageSize) - 1)); render();
  }, get visible() { return !details.hidden; } };
}
const tracked = group(false), untracked = group(true);
const empty = el('p', t.loading); empty.className = 'bw-empty'; fileArea.append(empty);
// IDEA: a draggable divider between the changes and the commit message (drag, arrow keys, double-click = default).
const messageSplit = splitter({ name: 'commit.message', property: '--bw-message-height', host: app, pane: message, side: 'end', axis: 'y',
  min: 56, max: h => Math.max(56, h - 170), label: t.resize });
fields.append(header, fileArea, messageSplit, options, more, messageLabel, message, notice); footer.append(buttons, status); form.append(fields, footer); app.append(form);
function updateControls() {
  const waiting = !!pending || !!queued.size, blank = !message.value.trim();
  repo.disabled = !state || state.busy || waiting || state.repos.length === 0 || (state.repos.length === 1 && state.activeRepo !== null);
  if (!state?.headMessage) amendBox.checked = false;
  const amend = amendBox.checked; amendBox.disabled = locked() || !state?.headMessage; typeSelect.disabled = locked();
  message.disabled = signBox.disabled = author.disabled = locked();
  author.className = authorOk() ? 'bw-author' : 'bw-author bw-invalid'; author.title = authorOk() ? t.authorTip : t.authorBad;
  if (!authorOk()) more.hidden = false;
  push.disabled = commit.disabled = locked() || waiting || (!checked.size && !amend) || blank || !validText(message.value) || !authorOk();
  commit.textContent = amend ? t.amendCommit : t.commit; push.textContent = amend ? t.amendPush : t.push;
  let hint: string;
  if (!state) hint = t.loading;
  else if (state.busy || pending?.type === 'submit' || pending?.type === 'repo') hint = t.waiting;
  else if (!state.scope) hint = state.repos.length ? t.selectWorktree : t.openRepo;
  else if (!total) hint = t.emptyList;
  else if (waiting) hint = t.updating;
  else if (!checked.size && !amend) hint = blank ? t.needBoth : t.needFile;
  else if (blank) hint = t.needMessage(checked.size);
  else if (!validText(message.value)) hint = t.tooLong;
  else hint = t.ready(checked.size, total);
  if (status.textContent !== hint) status.textContent = hint;
  commit.title = commit.disabled ? hint : t.commitTip;
  push.title = push.disabled ? hint : t.pushTip; tracked.sync(); untracked.sync();
}
/** Swap static labels when the host reports a different UI language. */
function applyLocale(locale: ComposerLocale | undefined) {
  const next = strings[locale ?? 'en'] ?? strings.en; if (next === t) return;
  t = next; document.documentElement?.setAttribute?.('lang', locale === 'zh-cn' ? 'zh-CN' : 'en');
  amendLabel.textContent = t.amend; amendLabel.title = t.amendTip; renderTypes(); history.setAttribute('aria-label', t.history); history.title = t.history; renderHistory();
  signLabel.textContent = t.signoff; signLabel.title = t.signoffTip; author.placeholder = t.author; author.setAttribute('aria-label', t.author);
  for (const [b, label] of [[popup, t.dialog], [groupBy, t.groupBy], [expandAll, t.expand], [collapseAll, t.collapse], [gear, t.options]] as const) { b.title = label; b.setAttribute('aria-label', label); }
  repo.setAttribute('aria-label', t.worktree); messageLabel.textContent = t.message; message.placeholder = t.placeholder;
  commit.textContent = t.commit; push.textContent = t.push; fileArea.setAttribute('aria-label', t.files);
  tracked.render(); untracked.render();
}
function acceptDraft(input: Extract<ComposerReply, { type: 'state' | 'draft' }>, switched = false) {
  // A background refresh or echo of an earlier keystroke must not move the caret or undo typing.
  if (!switched && (input.scope !== state?.scope || input.editAck < localEdit || input.draftVersion < draftVersion)) return;
  if (switched) localEdit = 0;
  draftVersion = input.draftVersion; if (message.value !== input.draft) message.value = input.draft;
}
function updateRepos(s: ComposerState, old?: ComposerState) {
  if (!old || old.locale !== s.locale || old.repos.length !== s.repos.length || (old.activeRepo === null) !== (s.activeRepo === null) || old.repos.some((p, i) => p !== s.repos[i])) {
    // IDEA shows the repository by folder name; the full path is the option's tooltip and accessible name.
    // Same folder name in two places: add the parent folder, e.g. "one — /work" and "one — /elsewhere".
    const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p, dup = (p: string) => s.repos.filter(q => base(q) === base(p)).length > 1;
    const parent = (p: string) => p.slice(0, Math.max(0, p.length - base(p).length)).replace(/[\\/]+$/, '') || p;
    const options = s.repos.map((p, i) => { const o = el('option', dup(p) ? `${base(p)} — ${parent(p)}` : base(p)); o.value = String(i); o.title = p; o.setAttribute('aria-label', p); return o; });
    if (s.activeRepo === null) { const o = el('option', options.length ? t.pickWorktree : t.noWorktrees); o.value = ''; options.unshift(o); }
    // IDEA: one commit form over every repository's changes, grouped by repository.
    else if (s.repos.length > 1) { const o = el('option', t.allRepos); o.value = String(s.repos.length); options.push(o); }
    repo.replaceChildren(...options);
  }
  repo.value = s.activeRepo === null ? '' : String(s.all && s.repos.length > 1 ? s.repos.length : s.activeRepo);
}
channel.listen(input => {
  if (!isReply(input)) return;
  if (input.type === 'focus') {
    if (!state?.scope) { if (!repo.disabled) repo.focus(); }
    else if (checked.size || !total) message.focus(); else (tracked.visible ? tracked : untracked).focus();
    return;
  }
  if (input.type === 'draft') { acceptDraft(input); updateControls(); return; }
  const old = state, switched = old?.scope !== input.scope, newFrame = old?.frame !== input.frame;
  if ((old && input.revision < old.revision) || (newFrame && !input.files)) return;
  const discarded = newFrame && (!!queued.size || pending?.type === 'toggle');
  if (newFrame || (pending && input.ack >= pending.op && input.notice)) queued.clear();
  if (pending && input.ack >= pending.op) pending = undefined;
  state = input; checked = new Set(input.checked); acceptDraft(input, switched); applyLocale(input.locale);
  updateRepos(input, old);
  header.title = `Branchwork Git${input.version ? ` v${input.version}` : ''}\n${input.root}`; repo.title = input.root;
  popup.hidden = input.surface === 'dialog';
  identity.textContent = input.scope && input.all ? t.allRepos : input.scope ? [input.slot === undefined ? '' : `${t.worktreeNo}${input.slot + 1}`, `${t.branch}: ${input.branch || t.unavailable}`, `${t.list}: ${input.list}`].filter(Boolean).join(' · ') : t.noList;
  if (input.files) {
    total = new Set(input.files.map(f => f.id)).size; tracked.load(input.files, switched); untracked.load(input.files, switched);
    empty.hidden = total > 0; empty.textContent = input.scope ? t.noChanges : t.noFiles;
  }
  const feedback = input.notice || (discarded ? t.changed : '');
  if (notice.textContent !== feedback) notice.textContent = feedback; notice.hidden = !feedback;
  if (old?.recent !== input.recent || old?.locale !== input.locale) renderHistory();
  if (old?.authors !== input.authors) authors.replaceChildren(...(input.authors ?? []).map(a => { const o = el('option'); o.value = a; return o; }));
  if (switched) amendBox.checked = false;
  syncType();
  sendNextCheck(); updateControls();
});
updateControls(); channel.send({ type: 'ready' });
