import { setTimeout as sleep } from 'node:timers/promises';
import type { Push } from './server.js';

type GitHubEvent = {
  id: string;
  type: string;
  actor: { login: string };
  repo: { name: string };
  payload: { ref?: string; before?: string; head?: string };
};

type Compare = { total_commits: number; commits: { commit: { message: string } }[] };

const API = 'https://api.github.com';

// Only the owner can add a webhook, so for someone else's public repo we ask GitHub what happened.
// With a token GitHub allows 5000 requests an hour and "nothing new" answers are free.
// Without one the limit is 60 an hour, so we wait a minute between looks.
export async function watchRepo(fullName: string, onPush: (push: Push) => Promise<void>, token = '') {
  const seconds = token ? 2.5 : 60;
  const auth: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  let etag = '';
  let lastId = 0;
  let started = false;

  // a push event has no commit message or count, so we ask the compare page
  async function toPush(event: GitHubEvent): Promise<Push> {
    const { ref = '', before = '', head = '' } = event.payload;
    let commits = 1;
    let message = '';

    const res = await fetch(`${API}/repos/${fullName}/compare/${before}...${head}`, {
      headers: auth,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const data = (await res.json()) as Compare;
      commits = data.total_commits;
      message = data.commits.at(-1)?.commit.message.split('\n')[0] ?? '';
    }

    return {
      repo: fullName.split('/')[1] ?? fullName,
      branch: ref.replace(/^refs\/(heads|tags)\//, ''),
      pusher: event.actor.login,
      commits,
      message,
      fullName,
      before,
      after: head,
    };
  }

  while (true) {
    try {
      const res = await fetch(`${API}/repos/${fullName}/events?per_page=30`, {
        headers: etag ? { ...auth, 'if-none-match': etag } : auth,
        signal: AbortSignal.timeout(10_000),
      });

      if (res.status === 200) {
        etag = res.headers.get('etag') ?? '';
        const events = (await res.json()) as GitHubEvent[];

        // GitHub lists the newest first, so go backwards to play them in order
        for (const event of events.reverse()) {
          if (Number(event.id) <= lastId) continue;
          lastId = Number(event.id);

          // the first look only marks our place, so old pushes stay quiet
          if (started && event.type === 'PushEvent') await onPush(await toPush(event));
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