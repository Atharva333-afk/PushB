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

export async function watchRepo(fullName: string, handlers: Handlers, token = '') {
  const seconds = token ? 2.5 : 180;
  const auth: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  let branchEtag = '';
  let pullEtag = '';
  let branches = new Map<string, string>();
  let played = new Map<string, string>();
  let pulls = new Map<number, string>();
  let newestPull = 0;
  let branchesSeen = false;
  let pullsSeen = false;

  async function get<T>(path: string): Promise<T | null> {
    const res = await fetch(`${API}/repos/${fullName}${path}`, { headers: auth, signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as T) : null;
  }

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
    if (got) {
      branchEtag = got.etag;
      branches = new Map(got.items.map((r) => [r.ref.replace('refs/heads/', ''), r.object.sha]));
      handlers.onBranches([...branches.keys()]);
    }

    const before = played;
    played = new Map(branches);
    if (!branchesSeen) {
      branchesSeen = true;
      return;
    }

    for (const [branch, sha] of branches) {
      const was = before.get(branch);
      if (was === sha) continue;

      let push: Push;
      try {
        push = await toPush(branch, was ?? '', sha);
      } catch (err) {
        console.error(`Could not look up the push to ${branch}, trying again soon: ${(err as Error).message}`);
        if (was) played.set(branch, was);
        else played.delete(branch);
        continue;
      }
      await handlers.onPush(push).catch((err) => console.error((err as Error).message));
    }
  }

  async function lookAtPulls() {
    const got = await getList<Pull>('/pulls?state=all&sort=updated&direction=desc&per_page=30', pullEtag);
    if (!got) return;
    pullEtag = got.etag;

    const first = !pullsSeen;
    pullsSeen = true;

    for (const pull of got.items.reverse()) {
      const was = pulls.get(pull.number);
      const now = pull.merged_at ? 'merged' : pull.state;
      pulls.set(pull.number, now);

      if (first) {
        newestPull = Math.max(newestPull, pull.number);
        continue;
      }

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
        }).catch((err) => console.error((err as Error).message));
      }
    }
  }

  while (true) {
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