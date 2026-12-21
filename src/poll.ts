import { setTimeout as sleep } from 'node:timers/promises';
import type { Push } from './server.js';

type Ref = { ref: string; object: { sha: string } };
type Commit = { author: { login: string } | null; commit: { message: string; author: { name: string } } };
type Compare = { total_commits: number; commits: Commit[] };

const API = 'https://api.github.com';

// GitHub's events list can run hours behind, so we watch the branches instead.
// A push moves a branch to a new commit the moment it lands.
// With a token GitHub allows 5000 requests an hour and "nothing new" answers are free.
// Without one the limit is 60 an hour, so we wait a minute between looks.
export async function watchRepo(fullName: string, onPush: (push: Push) => Promise<void>, token = '') {
  const seconds = token ? 2.5 : 60;
  const auth: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  let etag = '';
  let known = new Map<string, string>();
  let started = false;

  async function get<T>(path: string): Promise<T | null> {
    const res = await fetch(`${API}/repos/${fullName}${path}`, { headers: auth, signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as T) : null;
  }

  async function toPush(branch: string, before: string, after: string): Promise<Push> {
    let commits = 1;
    let last: Commit | undefined;

    // a new branch has nothing to compare against, so we only look at its newest commit
    if (before) {
      const data = await get<Compare>(`/compare/${before}...${after}`);
      if (data) {
        commits = Math.max(data.total_commits, 1);
        last = data.commits.at(-1);
      }
    }
    last ??= (await get<Commit>(`/commits/${after}`)) ?? undefined;

    return {
      repo: fullName.split('/')[1] ?? fullName,
      branch,
      pusher: last?.author?.login ?? last?.commit.author.name ?? 'someone',
      commits,
      message: last?.commit.message.split('\n')[0] ?? '',
      fullName,
      before,
      after,
    };
  }

  while (true) {
    try {
      const res = await fetch(`${API}/repos/${fullName}/git/matching-refs/heads`, {
        headers: etag ? { ...auth, 'if-none-match': etag } : auth,
        signal: AbortSignal.timeout(10_000),
      });

      if (res.status === 200) {
        etag = res.headers.get('etag') ?? '';
        const now = new Map(((await res.json()) as Ref[]).map((r) => [r.ref, r.object.sha]));
        const before = known;
        known = now;

        // the first look only marks our place, so old branches stay quiet
        if (started) {
          for (const [ref, sha] of now) {
            if (before.get(ref) === sha) continue;
            await onPush(await toPush(ref.replace('refs/heads/', ''), before.get(ref) ?? '', sha));
          }
        }
        started = true;
      } else if (res.status !== 304) {
        throw new Error(`GitHub said ${res.status}`);
      }
    } catch (err) {
      console.error((err as Error).message);
    }

    await sleep(seconds * 1000);
  }
}
