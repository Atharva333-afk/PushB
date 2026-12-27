import { randomInt, timingSafeEqual } from 'node:crypto';

export const TAGS = [
  { id: '1', name: 'Yo Pierre', file: 'tags/yo-pierre-you-wanna-come-out-here-original-tag.mp3' },
  { id: '2', name: 'Honorable C-Note', file: 'tags/honorable_cnote.mp3' },
  { id: '3', name: 'Young Metro', file: 'tags/young-metro-dont-trust-you.mp3' },
];

export const PR_SOUND = 'tags/winner.mp3';

export type Alert = { title: string; details: string; message: string; file: string; branches: string[]; repo?: string; silent?: boolean };

export function hears(chosen: string[], branches: string[]) {
  return chosen.length === 0 || branches.some((name) => chosen.includes(name));
}

export function createParty(changed = () => {}) {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const members = new Map<string, string>();
  const alerts: Alert[] = [];
  let branches: string[] = [];
  const wrongGuesses = new Map<string, { count: number; lockedUntil: number }>();

  function freeTags(user: string) {
    const me = user.toLowerCase();
    return TAGS.filter((tag) => {
      const taken = [...members].some(([name, id]) => name !== me && id === tag.id);
      return !taken;
    });
  }

  function join(user: string, tagId: string) {
    const free = freeTags(user).some((tag) => tag.id === tagId);
    if (!free) return false;
    members.set(user.toLowerCase(), tagId);
    changed();
    return true;
  }

  function people() {
    return [...members].map(([name, tag]) => ({ name, tag }));
  }

  function tagFor(user: string) {
    const tagId = members.get(user.toLowerCase());
    return TAGS.find((tag) => tag.id === tagId)?.file;
  }

  function setBranches(names: string[]) {
    branches = names;
  }

  function listBranches() {
    return branches;
  }

  // six digits are easy to guess, so 5 wrong tries lock that address out for a minute
  function checkCode(guess: string, who: string) {
    const entry = wrongGuesses.get(who) ?? { count: 0, lockedUntil: 0 };
    if (Date.now() < entry.lockedUntil) return 'locked';

    const given = Buffer.from(guess);
    const real = Buffer.from(code);
    if (given.length === real.length && timingSafeEqual(given, real)) {
      wrongGuesses.delete(who);
      return 'ok';
    }

    entry.count++;
    if (entry.count === 5) {
      entry.count = 0;
      entry.lockedUntil = Date.now() + 60_000;
    }
    if (wrongGuesses.size > 1000) wrongGuesses.clear();
    wrongGuesses.set(who, entry);
    return 'wrong';
  }

  return { code, alerts, freeTags, join, people, tagFor, setBranches, listBranches, checkCode };
}