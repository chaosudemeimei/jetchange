/**
 * Conventional Commits type for the commit form's Type dropdown: `type(scope): subject`. Data only (the webview and
 * the host both use it); no DOM, Node or VS Code imports.
 */
export const commitTypes = ['feat', 'fix', 'docs', 'style', 'refactor', 'test', 'chore'] as const;
export type CommitType = typeof commitTypes[number];
export const typeLabels: Record<'en' | 'zh-cn', Record<CommitType, string>> = {
  'zh-cn': { feat: '新功能', fix: '修补 bug', docs: '文档', style: '格式（不影响代码运行）', refactor: '重构（不是新功能，也不是修 bug）', test: '增加测试', chore: '构建过程或辅助工具' },
  en: { feat: 'new feature', fix: 'bug fix', docs: 'documentation', style: 'formatting, no code change', refactor: 'neither a feature nor a fix', test: 'tests', chore: 'build process or tools' }
};
/** `type`, optional `(scope)`, optional `!`, then `:` and spaces, at the very start of the message. */
const prefix = /^([a-z]+)(\([^()\r\n]*\))?(!?):[ \t]*/;
/** The type the first line starts with, if it is one of the dropdown's types. */
export function detectType(message: string): CommitType | '' {
  const m = prefix.exec(message);
  return m && (commitTypes as readonly string[]).includes(m[1]) ? m[1] as CommitType : '';
}
/**
 * Put `type` at the start of the first line, keeping a scope, `!` and the subject that are already there.
 * Returns the new text and where the cursor should go: inside `()` when there is no scope yet, else after `: `.
 */
export function applyType(message: string, type: CommitType): { text: string; cursor: number } {
  const m = prefix.exec(message);
  if (m && /^[a-z]+$/.test(m[1])) {
    const scope = m[2] ?? '()', head = `${type}${scope}${m[3]}: `;
    const text = head + message.slice(m[0].length);
    return { text, cursor: scope === '()' ? type.length + 1 : head.length };
  }
  return { text: `${type}(): ${message}`, cursor: type.length + 1 };
}
/** Before committing: `fix(): subject` (scope left empty) becomes `fix: subject`. Nothing else changes. */
export function tidyType(message: string): string {
  return message.replace(/^([a-z]+)\(\s*\)(!?):/, '$1$2:');
}
/** Messages Git writes itself (merge, revert, fixup/squash): their first line is not a hand-written subject. */
export function generatedMessage(message: string): boolean {
  return /^(Merge (branch|remote-tracking branch|pull request|tag|commit)|Revert ")|^(fixup|squash|amend)! /.test(message.split(/\r?\n/, 1)[0] ?? '');
}
/** The subject's length (first line, after the `type(scope): ` prefix), for the 50-character hint. */
export function subjectLength(message: string): number {
  const first = message.split(/\r?\n/, 1)[0] ?? '';
  return [...first.replace(prefix, '')].length;
}
