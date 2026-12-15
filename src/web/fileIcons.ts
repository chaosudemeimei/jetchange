/**
 * IntelliJ IDEA's project-view icons, drawn inline (no fonts or remote assets under the webview CSP):
 * Java/Kotlin classes as a colored circle with a letter (C class, I interface, E enum, @ annotation,
 * a lightning class for exceptions, a test mark for tests), file types by extension, and folders by role
 * (module, sources root, test sources root, resources, plain folder).
 */
const NS = 'http://www.w3.org/2000/svg';
function svg(cls: string, title?: string): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', '16'); s.setAttribute('height', '16');
  s.setAttribute('class', `bw-icon ${cls}`); s.setAttribute('aria-hidden', 'true');
  if (title) s.setAttribute('data-kind', title);
  return s;
}
function add(parent: SVGElement, tag: string, attrs: Record<string, string>, text?: string) {
  const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text; parent.append(n); return n;
}
export type FileKind = 'class' | 'interface' | 'enum' | 'annotation' | 'exception' | 'test' | 'kotlin' | 'abstract'
  | 'ts' | 'js' | 'json' | 'xml' | 'maven' | 'gradle' | 'md' | 'yaml' | 'properties' | 'py' | 'sql' | 'html' | 'css' | 'shell' | 'image' | 'text' | 'file';
/** Guess IDEA's icon from the file name alone (contents are never read). */
export function fileKind(name: string): FileKind {
  const lower = name.toLowerCase(), ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  const stem = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
  if (lower === 'pom.xml') return 'maven';
  if (/^build\.gradle(\.kts)?$|^settings\.gradle(\.kts)?$/.test(lower)) return 'gradle';
  if (ext === 'java' || ext === 'groovy' || ext === 'scala') {
    if (/(Test|Tests|IT|Spec)$/.test(stem) || /^Test[A-Z]/.test(stem)) return 'test';
    if (/(Exception|Error)$/.test(stem)) return 'exception';
    if (/^I[A-Z][a-z]/.test(stem)) return 'interface';
    if (/Enum$/.test(stem)) return 'enum';
    if (/^Abstract[A-Z]/.test(stem)) return 'abstract';
    return 'class';
  }
  if (ext === 'kt' || ext === 'kts') return 'kotlin';
  if (ext === 'ts' || ext === 'tsx' || ext === 'mts' || ext === 'cts') return 'ts';
  if (ext === 'js' || ext === 'jsx' || ext === 'mjs' || ext === 'cjs' || ext === 'vue') return 'js';
  if (ext === 'json' || ext === 'json5' || ext === 'jsonc') return 'json';
  if (ext === 'xml' || ext === 'xsd' || ext === 'wsdl' || ext === 'plist') return 'xml';
  if (ext === 'md' || ext === 'markdown') return 'md';
  if (ext === 'yml' || ext === 'yaml' || ext === 'toml') return 'yaml';
  if (ext === 'properties' || ext === 'ini' || ext === 'conf' || ext === 'cfg' || ext === 'env' || lower.startsWith('.')) return 'properties';
  if (ext === 'py') return 'py';
  if (ext === 'sql') return 'sql';
  if (ext === 'html' || ext === 'htm' || ext === 'ftl' || ext === 'jsp' || ext === 'vm') return 'html';
  if (ext === 'css' || ext === 'scss' || ext === 'less') return 'css';
  if (ext === 'sh' || ext === 'bat' || ext === 'cmd' || ext === 'ps1') return 'shell';
  if (/^(png|jpe?g|gif|svg|webp|ico|bmp)$/.test(ext)) return 'image';
  if (ext === 'txt' || ext === 'log' || ext === 'csv') return 'text';
  return 'file';
}
const letters: Partial<Record<FileKind, [string, string]>> = {
  class: ['C', 'class'], abstract: ['C', 'abstract'], interface: ['I', 'interface'], enum: ['E', 'enum'], annotation: ['@', 'annotation'],
  exception: ['C', 'exception'], test: ['C', 'test'], kotlin: ['K', 'kotlin']
};
const badges: Partial<Record<FileKind, string>> = {
  ts: 'TS', js: 'JS', json: '{}', xml: '<>', maven: 'm', gradle: 'G', md: 'M', yaml: 'Y', properties: '=', py: 'Py', sql: 'DB', html: '<>', css: '#', shell: '>_'
};
/** The icon of a changed file by name. */
export function fileIcon(name: string): SVGSVGElement {
  const kind = fileKind(name), s = svg(`bw-icon-${kind}`, kind), letter = letters[kind];
  if (letter) {
    add(s, 'circle', { cx: '8', cy: '8', r: '6.5', class: 'bw-icon-disc' + (kind === 'abstract' ? ' bw-icon-hollow' : '') });
    add(s, 'text', { x: '8', y: '11.2', 'text-anchor': 'middle', class: 'bw-icon-letter' }, letter[0]);
    if (kind === 'exception') add(s, 'path', { d: 'M12.6 9.2l-2.1 3.3h1.5l-.9 3 2.6-3.7h-1.5l.9-2.6z', class: 'bw-icon-bolt' });
    if (kind === 'test') add(s, 'path', { d: 'M10.6 10.6l4.8 2.7-4.8 2.7z', class: 'bw-icon-run' });
    return s;
  }
  // A page with a folded corner and, for known types, a short colored badge.
  add(s, 'path', { d: 'M3.5 1.5h6l3 3v10h-9z M9.5 1.5v3h3', class: 'bw-icon-page' });
  const badge = badges[kind];
  if (badge) { add(s, 'rect', { x: '1', y: '8', width: '12', height: '7', rx: '1', class: 'bw-icon-badge' }); add(s, 'text', { x: '7', y: '13.6', 'text-anchor': 'middle', class: 'bw-icon-badge-text' }, badge); }
  else if (kind === 'image') add(s, 'path', { d: 'M4.5 12.5l2.5-3 2 2 1.5-1.5 1.5 2.5z', class: 'bw-icon-picture' });
  else if (kind === 'text') add(s, 'path', { d: 'M5 7.5h5 M5 9.5h5 M5 11.5h3.5', class: 'bw-icon-lines' });
  return s;
}
export type DirKind = 'repo' | 'module' | 'source' | 'test' | 'resources' | 'test-resources' | 'folder';
/** Folder roles by their path inside the module (Maven/Gradle layout), like IDEA's colored source roots. */
export function dirKind(path: string): DirKind {
  const p = path.replace(/\\/g, '/');
  if (/(^|\/)src\/test\/resources(\/|$)/.test(p)) return 'test-resources';
  if (/(^|\/)src\/main\/resources(\/|$)/.test(p)) return 'resources';
  if (/(^|\/)src\/test\/(java|kotlin|groovy|scala)(\/|$)/.test(p)) return 'test';
  if (/(^|\/)src\/main\/(java|kotlin|groovy|scala)(\/|$)/.test(p)) return 'source';
  return 'folder';
}
export function dirIcon(kind: DirKind): SVGSVGElement {
  const s = svg(`bw-icon-dir bw-icon-dir-${kind}`, kind);
  if (kind === 'repo') { add(s, 'rect', { x: '2.5', y: '2.5', width: '11', height: '11', rx: '1', class: 'bw-icon-repo' }); add(s, 'path', { d: 'M2.5 5.5h11', class: 'bw-icon-repo' }); return s; }
  add(s, 'path', { d: 'M1.5 3.5h4.5l1.5 1.5h7v8h-13z', class: 'bw-icon-folder' });
  if (kind === 'module') add(s, 'rect', { x: '9', y: '9', width: '6', height: '6', rx: '.5', class: 'bw-icon-module' });
  if (kind === 'resources' || kind === 'test-resources') add(s, 'path', { d: 'M4 8.5h8 M4 10.5h8', class: 'bw-icon-res' });
  return s;
}
