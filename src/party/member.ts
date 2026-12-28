import { setTimeout as sleep } from 'node:timers/promises';
import { heard, tell, type Member } from '../UI/live.js';
import { notify } from '../sound/notify.js';
import { hears, PR_SOUND, TAGS, type Alert } from './party.js';
import { play } from '../sound/player.js';
import { clean } from '../commands/push.js';

const MY_SOUNDS = [...TAGS.map((tag) => tag.file), 'tags/diff-.mp3', 'tags/deletefile.mp3', PR_SOUND];

export async function findTunnel(owner: string) {
  const res = await fetch(`https://api.github.com/users/${owner}/gists`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`GitHub said ${res.status}`);

  const gists = (await res.json()) as { files: Record<string, { raw_url: string }> }[];
  for (const gist of gists) {
    const file = gist.files['pushtag-party.txt'];
    if (!file) continue;

    const raw = await fetch(file.raw_url, { signal: AbortSignal.timeout(5000) });
    const name = (await raw.text()).trim();
    // real tunnel names always have dashes, so the word "closed" never passes
    if (!/^[a-z0-9]+(-[a-z0-9]+)+$/.test(name)) return undefined;
    return name;
  }
  return undefined;
}

export function createMember(host: string, code: string, user: string) {
  const me = encodeURIComponent(user);

  async function ask(path: string, method = 'GET') {
    const res = await fetch(host + path, {
      method,
      headers: { 'x-party-code': code },
      signal: AbortSignal.timeout(5000),
    });
    const text = clean(await res.text());
    if (!res.ok) throw new Error(`party said ${res.status}: ${text}`);
    return JSON.parse(text, (_, value) => (typeof value === 'string' ? clean(value) : value));
  }

  async function freeTags() {
    return (await ask(`/party/tags?user=${me}`)) as typeof TAGS;
  }

  async function join(tagId: string) {
    await ask(`/party/join?user=${me}&tag=${encodeURIComponent(tagId)}`, 'POST');
  }

  async function branches() {
    return (await ask('/party/branches')) as string[];
  }

  async function people() {
    return (await ask('/party/people')) as Member[];
  }

  async function alertsAfter(seen: number) {
    return (await ask(`/party/alerts?after=${seen}`)) as Alert[];
  }

  async function listen(volume: number, chosen: string[], afterAlert: (repo?: string, branch?: string) => void) {
    let seen = (await alertsAfter(0)).length;
    let members: Member[] = [];

    while (true) {
      await sleep(2000);
      try {
        for (const alert of await alertsAfter(seen)) {
          seen++;
          heard(alert);
          if (hears(chosen, alert.branches)) {
            // only play sounds you already have, never any path the host sends
            const sound = MY_SOUNDS.includes(alert.file) ? alert.file : TAGS[0]!.file;
            await Promise.all([alert.silent || play(sound, volume), notify(alert.title, alert.details, alert.message)]);
          }
          afterAlert(alert.repo, alert.branches[0]);
        }

        const now = await people().catch(() => members);
        if (JSON.stringify(now) !== JSON.stringify(members)) tell({ members: now });
        members = now;
      } catch (err) {
        console.error((err as Error).message);
      }
    }
  }

  return { freeTags, join, branches, listen };
}