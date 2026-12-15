/** Commit message templates (IDEA: commit.template / Conventional Commits). No VS Code imports: runs in plain tests. */

/** The built-in template: Conventional Commits, with the field guide as comment lines (removed when committing). */
export function builtinTemplate(locale: 'en' | 'zh-cn'): string {
  return locale === 'zh-cn' ? [
    'fix(<模块>): <描述>',
    '',
    '<具体描述>',
    '',
    '<问题单号>',
    '',
    '# type 字段：',
    '#   feat 新功能 | fix 修补 bug | docs 文档 | style 格式（不影响代码运行的变动）',
    '#   refactor 重构（不是新功能，也不是修 bug）| test 增加测试 | chore 构建过程或辅助工具的变动',
    '# scope：本次提交影响的范围，比如数据层、控制层、视图层',
    '# subject：提交目的的简短描述，不超过 50 个字符',
    '# body：详细描述，可以分成多行',
    '# footer：关闭的 issue，或以 BREAKING CHANGE: 开头，写明变动、理由和迁移方法',
    '# 以 # 开头的行和没有改过的 <…> 行，提交时会自动删掉。'
  ].join('\n') : [
    'fix(<scope>): <subject>',
    '',
    '<body>',
    '',
    '<issue>',
    '',
    '# type: feat new feature | fix bug fix | docs documentation | style formatting, no code change',
    '#       refactor neither a feature nor a fix | test tests | chore build process or tools',
    '# scope: the part of the code this commit affects, e.g. data layer, controller, view',
    '# subject: a short summary of the change, at most 50 characters',
    '# body: the details, over several lines if needed',
    '# footer: issues it closes, or BREAKING CHANGE: with the change, the reason and how to migrate',
    '# Lines starting with # and untouched <…> lines are removed when committing.'
  ].join('\n');
}

/** The `<…>` placeholders of a template, e.g. `<模块>`, `<描述>`. */
export function placeholders(template: string): string[] {
  const out = new Set<string>();
  for (const line of template.split(/\r?\n/)) if (!line.startsWith('#')) for (const m of line.matchAll(/<[^<>\r\n]{1,40}>/g)) out.add(m[0]);
  return [...out];
}

/**
 * The message Git would record from a template, like `git commit` with an editor (cleanup "strip"): remove lines
 * that start with #, remove lines that are still exactly one of the template's placeholders, trim trailing spaces
 * and collapse blank lines. Refuses a subject that still contains a placeholder (the template was not filled in).
 */
export function cleanMessage(text: string, template: string): { text: string } | { error: 'placeholder' | 'empty'; token?: string } {
  const tokens = placeholders(template);
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
    .filter(l => !l.startsWith('#'))
    .map(l => l.replace(/\s+$/, ''))
    .filter(l => !tokens.includes(l.trim()));
  const out: string[] = [];
  for (const l of lines) if (l || (out.length && out[out.length - 1])) out.push(l);
  while (out.length && !out[out.length - 1]) out.pop();
  if (!out.length) return { error: 'empty' };
  const left = tokens.find(t => out[0].includes(t));
  if (left) return { error: 'placeholder', token: left };
  return { text: out.join('\n') };
}
