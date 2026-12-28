import { clean } from '../commands/push.js';
import { why } from '../git/repo.js';
import { TAGS } from '../party/party.js';
import { play } from '../sound/player.js';
import type { Live } from './live.js';
import type { App, Key, Section } from './section.js';
import { bold, dim, flip, short } from './text.js';

const SOUNDS = [
  '',
  bold('What plays when'),
  " Push                     the pusher's tag",
  ' Pull request             Winner',
  ' File deleted             deletefile',
  ' More removed than added  diff-',
];

function soundStatus({ muted, quietUntil }: Live) {
  if (!muted) return 'on';
  const minutes = Math.ceil((quietUntil - Date.now()) / 60_000);
  return minutes > 0 ? `off, back in ${minutes} min` : 'off';
}

function roomStatus({ ready, hosting, roomMuted }: Live) {
  if (!ready) return dim('no party yet');
  if (!hosting) return dim('only the host sees this');
  return roomMuted ? 'muted' : 'on';
}

function ownerOf(id: string, { code, tag, user, members }: Live) {
  if (!code) return '';
  if (id === tag) return 'yours';
  const owner = members.find((member) => member.tag === id && member.name !== user.toLowerCase());
  return owner ? clean(owner.name) : 'free';
}

export function createMusic(app: App): Section {
  let picked = 0;

  function draw(width: number, height: number) {
    const live = app.live();
    const volume = Math.round(live.volume * 100);
    const filled = Math.round(volume / 5);

    const tags = TAGS.map((tag, i) => {
      const owner = short(ownerOf(tag.id, live), Math.max(width - 25, 0));
      const row = ` ${tag.id}  ${tag.name.padEnd(19)}${owner} `;
      return i === picked ? flip(row) : row;
    });

    return [
      bold('Music'),
      '',
      `Volume  ${'━'.repeat(filled)}${'─'.repeat(20 - filled)}  ${volume}`,
      `Sounds  ${soundStatus(live)}`,
      `Room    ${roomStatus(live)}`,
      '',
      bold('Tags'),
      ...tags,
      ...(height < 18 ? [] : SOUNDS),
      '',
      dim(short('Enter plays a tag. Type volume 60, tag 3, mute or quiet 15.', width)),
    ].slice(0, height);
  }

  function playPicked() {
    const tag = TAGS[picked]!;
    const { muted, volume } = app.live();
    if (muted) return app.hint('Sounds are off on this Mac. Type unmute first.');
    play(tag.file, volume).catch((err) => app.hint(`Could not play ${tag.name}: ${why(err)}`));
  }

  function onKey(key: Key) {
    if (key === 'back') return false;
    if (key === 'up') picked = Math.max(picked - 1, 0);
    if (key === 'down') picked = Math.min(picked + 1, TAGS.length - 1);
    if (key === 'enter') playPicked();
    return true;
  }

  function onLine(line: string) {
    if (!/^(volume|tag|mute|unmute|quiet|room)( |$)/.test(line)) return false;
    app.send(`/${line}`);
    return true;
  }

  return { draw, onKey, onLine };
}