import { randomBytes, timingSafeEqual } from 'node:crypto';

export const TAGS = [
  { id: '1', name: 'Yo Pierre', file: 'tags/yo-pierre-you-wanna-come-out-here-original-tag.mp3' },
  { id: '2', name: 'Honorable C-Note', file: 'tags/honorable_cnote.mp3' },
];

export type Alert = { title: string; details: string; message: string; file: string };

export function createParty() {
  const code = randomBytes(6).toString('hex');
  const members = new Map<string, string>(); // github username -> tag id
  const alerts: Alert[] = [];

  // your own tag still counts as free, so you can rejoin or switch
  function freeTags(user: string) {
    const me = user.toLowerCase();
    return TAGS.filter((tag) => {
      const taken = [...members].some(([name, id]) => name !== me && id === tag.id);
      return !taken;
    });
  }

  function join(user: string, tagId: string) {
    const free = freeTags(user).some((tag) => tag.id === tagId);
    if (free) members.set(user.toLowerCase(), tagId);
    return free;
  }

  function tagFor(user: string) {
    const tagId = members.get(user.toLowerCase());
    return TAGS.find((tag) => tag.id === tagId)?.file;
  }

  // the party is open to the internet, so compare the code in constant time
  function checkCode(guess: string) {
    const given = Buffer.from(guess);
    const real = Buffer.from(code);
    return given.length === real.length && timingSafeEqual(given, real);
  }

  return { code, alerts, freeTags, join, tagFor, checkCode };
}