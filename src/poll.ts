import { setTimeout as sleep } from 'node:timers/promises';
import type { Push } from './server.js';

type Ref = { ref: string; object: { sha: string } };
type Commit = { author: { login: string } | null; commit: { message: string; author: { name: string } } };
type Compare = { total_commits: number; commits: Commit[] };
type Pull = {
  number: number;
  title: string;
  state: string;
  merged_at: string | null;
  user: { login: string } | null;
  head: { ref: string };
  base: { ref: string };
};

export type PullRequest = {
  number: number;
  title: string;
  author: string;
  head: string;
  base: string;
  repo: string;
  action: 'opened' | 'merged';
};

type Handlers = {
  onPush: (push: Push) => Promise<void>;
  onPullRequest: (pull: PullRequest) => Promise<void>;
  onBranches: (names: string[]) => void;
};

const API = 'https://api.github.com';

// GitHub's events list can run hours behind, so we watch the branches and pull requests themselves.
// A push moves a branch to a new commit the moment it lands.
// With a token GitHub allows 5000 requests an hour and "nothing new" answers are free.
// Without one the limit is 60 an hour, and we look at two lists, so we wait three minutes.
export async function watchRepo(fullName: string, handlers: Handlers, token = '') {
  const seconds = token ? 2.5 : 180;
  const auth: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  let branchEtag = '';
  let pullEtag = '';
  let branches = new Map<string, string>();
  let pulls = new Map<number, string>();
  let newestPull = 0;
  let branchesSeen = false;
  let pullsSeen = false;

  async function get<T>(path: string): Promise<T | null> {
    const res = await fetch(`${API}/repos/${fullName}${path}`, { headers: auth, signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as T) : null;
  }

  // undefined means GitHub said nothing changed since last time
  async function getList<T>(path: string, etag: string) {
    const res = await fetch(`${API}/repos/${fullName}${path}`, {
      headers: etag ? { ...auth, 'if-none-match': etag } : auth,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 304) return undefined;
    if (res.status !== 200) throw new Error(`GitHub said ${res.status}`);
    return { items: (await res.json()) as T[], etag: res.headers.get('etag') ?? '' };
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

  async function lookAtBranches() {
    const got = await getList<Ref>('/git/matching-refs/heads', branchEtag);
    if (!got) return;
    branchEtag = got.etag;

    const before = branches;
    branches = new Map(got.items.map((r) => [r.ref.replace('refs/heads/', ''), r.object.sha]));
    handlers.onBranches([...branches.keys()]);

    // the first look only marks our place, so old branches stay quiet
    if (branchesSeen) {
      for (const [branch, sha] of branches) {
        if (before.get(branch) === sha) continue;
        await handlers.onPush(await toPush(branch, before.get(branch) ?? '', sha));
      }
    }
    branchesSeen = true;
  }

  async function lookAtPulls() {
    const got = await getList<Pull>('/pulls?state=all&sort=updated&direction=desc&per_page=30', pullEtag);
    if (!got) return;
    pullEtag = got.etag;

    const first = !pullsSeen;
    pullsSeen = true;

    // GitHub lists the newest first, so go backwards to announce them in order
    for (const pull of got.items.reverse()) {
      const was = pulls.get(pull.number);
      const now = pull.merged_at ? 'merged' : pull.state;
      pulls.set(pull.number, now);

      if (first) {
        newestPull = Math.max(newestPull, pull.number);
        continue;
      }

      // an old pull request that gets a comment shows up again, so only a higher number counts as new
      let action: PullRequest['action'] | undefined;
      if (pull.number > newestPull) {
        newestPull = pull.number;
        if (now === 'open') action = 'opened';
        if (now === 'merged') action = 'merged';
      } else if (was === 'open' && now === 'merged') {
        action = 'merged';
      }

      if (action) {
        await handlers.onPullRequest({
          number: pull.number,
          title: pull.title,
          author: pull.user?.login ?? 'someone',
          head: pull.head.ref,
          base: pull.base.ref,
          repo: fullName.split('/')[1] ?? fullName,
          action,
        });
      }
    }
  }

  while (true) {
    // one list failing should not stop the other
    for (const look of [lookAtBranches, lookAtPulls]) {
      try {
        await look();
      } catch (err) {
        console.error((err as Error).message);
      }
    }

    await sleep(seconds * 1000);
  }
}
