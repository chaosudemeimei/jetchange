/** Which editor problems (errors, warnings) in the checked files are worth stopping a commit for. No VS Code imports. */
export type ProblemLevel = 'off' | 'errors' | 'warnings';
export interface Problem { readonly file: string; readonly line: number; readonly severity: 'error' | 'warning'; readonly message: string; readonly source?: string }
export function problemLevel(value: unknown): ProblemLevel { return value === 'errors' || value === 'warnings' ? value : 'off'; }
/** Errors first, then warnings (only when asked for), each group ordered by file and line. */
export function pickProblems(all: readonly Problem[], level: ProblemLevel): Problem[] {
  if (level === 'off') return [];
  return all.filter(p => p.severity === 'error' || level === 'warnings')
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1) || a.file.localeCompare(b.file) || a.line - b.line);
}
export function problemCounts(problems: readonly Problem[]): { errors: number; warnings: number } {
  const errors = problems.filter(p => p.severity === 'error').length;
  return { errors, warnings: problems.length - errors };
}
export function describeProblem(p: Problem): string {
  return `${p.file}:${p.line}  ${p.severity === 'error' ? '✖' : '⚠'} ${p.message.split('\n')[0].trim().slice(0, 160)}${p.source ? ` (${p.source})` : ''}`;
}
