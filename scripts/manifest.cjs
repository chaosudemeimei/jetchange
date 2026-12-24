// Assemble package.json "contributes" from module-local contributions.json files.
// Visible strings (command titles, categories, view names, welcome text) are replaced by
// %key% references and collected into package.nls.json; package.nls.zh-cn.json must translate
// every key. `--check` verifies that package.json, package.nls.json and translations are current.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..'), file = path.join(root, 'package.json');
const p = JSON.parse(fs.readFileSync(file, 'utf8'));
const check = process.argv.includes('--check');
const keyboard = 'isWorkspaceTrusted && jetchange.hasRepo && config.jetchange.ideaShortcuts && !terminalFocus && (!inputFocus || editorTextFocus)';
const c = {
  viewsContainers: {
    activitybar: [{ id: 'jetchange', title: '%jetchange.workbench.title%', icon: 'media/branch.svg' }],
    panel: [{ id: 'jetchange-history', title: '%jetchange.workbench.title%', icon: 'media/branch.svg' }]
  },
  commands: [
    { command: 'jetchange.selectRepository', title: 'Select Repository…', category: 'JetChange', icon: '$(repo)' },
    { command: 'jetchange.refresh', title: 'Refresh Repositories', category: 'JetChange', icon: '$(refresh)' }
  ],
  views: {}, viewsWelcome: [], walkthroughs: [],
  menus: { 'view/title': [
    { command: 'jetchange.selectRepository', when: 'view == jetchange.changes || view == jetchange.log', group: 'navigation@8' },
    { command: 'jetchange.refresh', when: 'view == jetchange.changes || view == jetchange.shelves', group: 'navigation@9' }
  ] },
  configuration: { title: 'JetChange', properties: {
    'jetchange.ideaShortcuts': { type: 'boolean', default: true, description: 'Enable IntelliJ-inspired keyboard shortcuts in trusted Git workspaces. Turn off to restore native key chords.' }
  } },
  keybindings: [['jetchange.commit', 'ctrl+k', 'cmd+k'], ['jetchange.push', 'ctrl+shift+k', 'cmd+shift+k'], ['jetchange.updateProject', 'ctrl+t', 'cmd+t'],
    ['jetchange.showLog', 'alt+9', 'cmd+9'], ['jetchange.branches', 'ctrl+shift+`', 'ctrl+shift+`'], ['jetchange.gitMenu', 'alt+`', 'ctrl+v']]
    .map(([command, key, mac]) => ({ command, key, mac, when: keyboard })).concat(
    // IDEA in the Changes view: Ctrl+D Show Diff, Ctrl+Alt+Z Rollback. In the editor, Ctrl+Alt+Z rolls back the open file.
    // (The commit form handles both keys itself; the editor keeps its own Ctrl+D.)
    { command: 'jetchange.openWorkingDiff', key: 'ctrl+d', mac: 'cmd+d', when: `${keyboard} && focusedView == 'jetchange.changes'` },
    { command: 'jetchange.rollback', key: 'ctrl+alt+z', mac: 'cmd+alt+z', when: `${keyboard} && focusedView == 'jetchange.changes'` },
    { command: 'jetchange.rollback', key: 'ctrl+alt+z', mac: 'cmd+alt+z', args: { editor: true }, when: `${keyboard} && editorTextFocus && resourceScheme == 'file' && !editorReadonly` })
};
for (const mod of ['commit', 'log', 'merge', 'insight', 'branch', 'tools', 'history', 'repo', 'workbench']) {
  const f = JSON.parse(fs.readFileSync(path.join(root, 'src', mod, 'contributions.json'), 'utf8'));
  c.commands.push(...f.commands); c.viewsWelcome.push(...(f.viewsWelcome || [])); c.walkthroughs.push(...(f.walkthroughs || []));
  for (const k of ['views', 'menus']) for (const [id, items] of Object.entries(f[k] || {})) (c[k][id] ??= []).push(...items);
  Object.assign(c.configuration.properties, f.configuration?.properties || {});
}
const ids = c.commands.map(x => x.command);
if (new Set(ids).size !== ids.length) throw Error('Duplicate contributed command');

// Externalize visible strings. Keys are stable identifiers, not English text.
const nls = { 'jetchange.workbench.title': 'JetChange' };
const ref = (key, text) => { if (nls[key] !== undefined && nls[key] !== text) throw Error(`Conflicting text for ${key}`); nls[key] = text; return `%${key}%`; };
for (const cmd of c.commands) {
  cmd.title = ref(`command.${cmd.command}`, cmd.title);
  if (cmd.category) cmd.category = ref('category.jetchange', cmd.category);
}
for (const items of Object.values(c.views)) for (const v of items) {
  v.name = ref(`view.${v.id}.name`, v.name);
  if (v.contextualTitle) v.contextualTitle = ref(`view.${v.id}.title`, v.contextualTitle);
}
for (const w of c.viewsWelcome) w.contents = ref(`welcome.${w.view}`, w.contents);
for (const w of c.walkthroughs) {
  const id = w.id.replace(/^jetchange\./, '');
  w.title = ref(`walkthrough.${id}.title`, w.title); w.description = ref(`walkthrough.${id}.description`, w.description);
  for (const step of w.steps) {
    step.title = ref(`walkthrough.${id}.${step.id}.title`, step.title); step.description = ref(`walkthrough.${id}.${step.id}.description`, step.description);
    if (step.media?.altText) step.media.altText = ref(`walkthrough.${id}.${step.id}.alt`, step.media.altText);
  }
}

const nlsFile = path.join(root, 'package.nls.json'), zhFile = path.join(root, 'package.nls.zh-cn.json');
const zh = JSON.parse(fs.readFileSync(zhFile, 'utf8'));
const missing = Object.keys(nls).filter(k => typeof zh[k] !== 'string' || !zh[k].trim());
const extra = Object.keys(zh).filter(k => !(k in nls));
if (missing.length || extra.length) throw Error(`package.nls.zh-cn.json is out of date. Missing: ${missing.join(', ') || '-'}; unused: ${extra.join(', ') || '-'}`);
// Every other translation (package.nls.<language>.json) must be complete too: the editor falls back to English per key, which would hide a forgotten string.
for (const name of fs.readdirSync(root).filter(n => /^package\.nls\.[a-z-]+\.json$/.test(n) && n !== 'package.nls.zh-cn.json')) {
  const t = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
  const gone = Object.keys(nls).filter(k => !['jetchange.workbench.title', 'category.jetchange'].includes(k) && (typeof t[k] !== 'string' || !t[k].trim())), stale = Object.keys(t).filter(k => !(k in nls));
  if (gone.length || stale.length) throw Error(`${name} is out of date. Missing: ${gone.join(', ') || '-'}; unused: ${stale.join(', ') || '-'}`);
}
const text = JSON.stringify(nls, null, 2) + '\n';
if (check) {
  if (JSON.stringify(c) !== JSON.stringify(p.contributes)) throw Error('package.json contributions are stale: run npm run manifest');
  // Compare content, not line endings: a checkout may convert LF to CRLF.
  if (fs.readFileSync(nlsFile, 'utf8').replace(/\r\n/g, '\n') !== text) throw Error('package.nls.json is stale: run npm run manifest');
} else {
  p.contributes = c; fs.writeFileSync(file, JSON.stringify(p, null, 2) + '\n'); fs.writeFileSync(nlsFile, text);
}
