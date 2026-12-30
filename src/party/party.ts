import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const TAGS = [
  { id: '1', name: 'Yo Pierre', file: 'tags/yo-pierre-you-wanna-come-out-here-original-tag.mp3' },
  { id: '2', name: 'Honorable C-Note', file: 'tags/honorable_cnote.mp3' },
  { id: '3', name: 'Young Metro', file: 'tags/young-metro-dont-trust-you.mp3' },
];

export const PR_SOUND = 'tags/winner.mp3';

export type Alert = { title: string; details: string; message: string; file: string; branches: string[]; repo?: string; silent?: boolean };

type Letter = {
  id: string;
  sender: string;
  recipient: string;
  time: number;
  sealed: string;
  state: 'waiting' | 'delivered' | 'refused';
};

export function isKey(key: unknown): key is string {
  return typeof key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key);
}

function hash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function hears(chosen: string[], branches: string[]) {
  return chosen.length === 0 || branches.some((name) => chosen.includes(name));
}

export function createParty(changed = () => {}) {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const members = new Map<string, string>();
  const alerts: Alert[] = [];
  let branches: string[] = [];
  const owners = new Map<string, string>();
  const keys = new Map<string, string>();
  const mail: Letter[] = [];
  const wrong = { count: 0, lockedUntil: 0 };
  const trusted = new Set<string>();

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

  function checkCode(guess: string, who: string) {
    if (!trusted.has(who) && Date.now() < wrong.lockedUntil) return 'locked';

    const given = Buffer.from(guess);
    const real = Buffer.from(code);
    if (given.length === real.length && timingSafeEqual(given, real)) {
      trusted.add(who);
      return 'ok';
    }

    wrong.count++;
    if (wrong.count === 5) {
      wrong.count = 0;
      wrong.lockedUntil = Date.now() + 60_000;
    }
    return 'wrong';
  }

  function register(user: string, token: string, key: string) {
    const name = user.toLowerCase();
    if (!members.has(name)) return undefined;

    const owner = owners.get(name);
    if (owner && owner !== hash(token)) return undefined;

    const mine = owner ? token : randomBytes(32).toString('hex');
    owners.set(name, hash(mine));
    keys.set(name, key);
    return mine;
  }

  function whoIs(token: string) {
    const given = hash(token);
    for (const [name, owner] of owners) {
      if (owner === given) return name;
    }
    return undefined;
  }

  function post(sender: string, id: string, to: string, sealed: string) {
    if (!owners.has(to)) return false;
    if (mail.some((letter) => letter.id === id)) return true;

    mail.push({ id, sender, recipient: to, time: Date.now(), sealed, state: 'waiting' });
    if (mail.length > 500) mail.shift();
    return true;
  }

  function collect(name: string, got: string[], refused: string[], hold: string[]) {
    const mine = mail.filter((letter) => letter.recipient === name);
    for (const letter of mine) {
      if (letter.state !== 'waiting') continue;
      if (got.includes(letter.id)) letter.state = 'delivered';
      if (refused.includes(letter.id)) letter.state = 'refused';
    }

    const inbox = mine.filter((letter) => letter.state === 'waiting' && !hold.includes(letter.sender));
    const sent = mail.filter((letter) => letter.sender === name);
    return {
      inbox: inbox.slice(0, 50),
      delivered: sent.filter((letter) => letter.state === 'delivered').map((letter) => letter.id),
      refused: sent.filter((letter) => letter.state === 'refused').map((letter) => letter.id),
      keys: [...keys],
    };
  }

  return {
    code,
    alerts,
    freeTags,
    join,
    people,
    tagFor,
    setBranches,
    listBranches,
    checkCode,
    register,
    whoIs,
    post,
    collect,
  };
}