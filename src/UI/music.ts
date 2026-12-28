import { why } from '../git/repo.js';
import { TAGS } from '../party/party.js';
import { live, tell } from '../UI/live.js';

export const MUSIC_HELP = [
  '  /volume 60            set how loud alerts are on this Mac, 0 to 100',
  '  /tag 2                change your tag to 1, 2 or 3',
].join('\n');

function setVolume(value: string) {
  if (!/^\d+$/.test(value) || Number(value) > 100) {
    console.log('Use /volume with 0 to 100, like /volume 60.');
    return;
  }

  tell({ volume: Number(value) / 100 });
  console.log(`Volume is ${Number(value)}.`);
}

export function startMusic(changeTag: (id: string) => Promise<void>) {
  async function setTag(id: string) {
    const tag = TAGS.find((one) => one.id === id);
    if (!tag) return console.log('Use /tag with 1, 2 or 3.');
    if (!live.code) return console.log('Tags only work in a party.');

    const me = live.user.toLowerCase();
    const taken = live.members.some((member) => member.tag === id && member.name !== me);
    if (taken) return console.log(`${tag.name} is taken.`);

    try {
      await changeTag(id);
      tell({ tag: id });
      console.log(`Your tag is ${tag.name} now.`);
    } catch (err) {
      console.log(`Could not change your tag: ${why(err)}`);
    }
  }

  function onLine(line: string) {
    const [command, ...rest] = line.split(/\s+/);
    const value = rest.join(' ');
    if (command === '/volume') setVolume(value);
    else if (command === '/tag') void setTag(value);
    else return false;
    return true;
  }

  return { onLine };
}