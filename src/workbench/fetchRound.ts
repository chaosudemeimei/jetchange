import type { Repo } from '../git';

/**
 * One silent fetch round over every open repository (IDEA's background fetch). Each repo gets its own attempt;
 * failures (offline, no credentials, another Git operation) are logged, never shown, and never stop the round.
 * Returns true when at least one fetch succeeded, so the caller can refresh ahead/behind counts.
 */
export async function autofetchOnce(repos: readonly Repo[], log: (text: string) => void): Promise<boolean> {
  let ok = false;
  for (const repo of repos) {
    const r = await repo.result(['fetch', '--all'], { timeoutMs: 180000, accept: [1] }).catch(() => undefined);
    if (r?.code === 0) ok = true;
    else if (r) log(`Auto-fetch failed in ${repo.root}: ${r.stderr.trim().slice(0, 1000)}`);
  }
  return ok;
}
