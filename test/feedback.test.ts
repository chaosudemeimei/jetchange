import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticText, editorName, issueUrl, issues, osName } from '../src/workbench/feedback';
const d = { editor: 'Kiro', editorVersion: '1.105.1', extensionVersion: '1.1.0', git: '2.47.1.windows.2', os: 'Windows' };
test('the editor is recognized from its application name', () => {
  assert.equal(editorName('Visual Studio Code'), 'VS Code');
  assert.equal(editorName('Visual Studio Code - Insiders'), 'VS Code');
  assert.equal(editorName('Cursor'), 'Cursor');
  assert.equal(editorName('Kiro'), 'Kiro');
  assert.equal(editorName('VSCodium'), 'Other');
});
test('the operating system uses the names of the issue form', () => {
  assert.equal(osName('win32'), 'Windows');
  assert.equal(osName('darwin'), 'macOS');
  assert.equal(osName('linux'), 'Linux');
});
test('the bug report link fills the form fields and keeps them URL-safe', () => {
  const url = new URL(issueUrl('bug_report.yml', { ...d, git: '2.47 & more' }));
  assert.equal(url.origin + url.pathname, `${issues}/new`);
  assert.equal(url.searchParams.get('template'), 'bug_report.yml');
  assert.equal(url.searchParams.get('editor'), 'Kiro');
  assert.equal(url.searchParams.get('editor-version'), '1.105.1');
  assert.equal(url.searchParams.get('extension-version'), '1.1.0');
  assert.equal(url.searchParams.get('git-version'), '2.47 & more');
  assert.equal(url.searchParams.get('os'), 'Windows');
});
test('the feature request link carries no version details', () => {
  const url = new URL(issueUrl('feature_request.yml', d));
  assert.equal(url.searchParams.get('template'), 'feature_request.yml');
  assert.deepEqual([...url.searchParams.keys()], ['template']);
});
test('the copied details name the extension, editor, Git and system, and nothing about paths or users', () => {
  const text = diagnosticText(d);
  assert.match(text, /^JetChange 1\.1\.0\nKiro 1\.105\.1\n2\.47\.1\.windows\.2\nWindows \(/);
  assert.equal(text.split('\n').length, 4);
});
