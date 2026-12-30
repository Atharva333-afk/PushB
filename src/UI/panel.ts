export function pack(lines: string[], kind = 'graph') {
  const data = Buffer.from(lines.join('\n')).toString('base64');
  return `\x1b]${kind};${process.env.PUSHB_SCREEN ?? ''}${data}\x07`;
}

export function unpack(text: string, key: string) {
  const message = new RegExp(`\x1b\\](graph|live);${key}([A-Za-z0-9+/=]*)\x07`, 'g');
  const unfinished = /\x1b(\][a-z]*(;[A-Za-z0-9+/=]*)?)?$/;
  let lines: string[] | undefined;
  let live: string | undefined;

  for (const [, kind, data] of text.matchAll(message)) {
    const content = Buffer.from(data!, 'base64').toString();
    if (kind === 'live') live = content;
    else lines = content.split('\n').filter(Boolean);
  }

  const rest = text.replace(message, '');
  const held = rest.match(unfinished)?.[0] ?? '';
  return { lines, live, held, text: rest.replace(unfinished, '') };
}

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]|\p{Emoji_Presentation}/u;
const NONE = /\p{Mn}|\p{Me}|\p{Emoji_Modifier}|\u200d|[\ufe00-\ufe0f]/u;

export function textWidth(text: string) {
  let count = 0;
  for (const char of text) count += NONE.test(char) ? 0 : WIDE.test(char) ? 2 : 1;
  return count;
}

export function fit(line: string, width: number) {
  let room = width;
  let full = false;
  const cut = line.replace(/\x1b\[[\d;]*m|\p{Cc}|./gu, (part) => {
    if (part.startsWith('\x1b[')) return part;
    if (/\p{Cc}/u.test(part)) return '';
    full ||= textWidth(part) > room;
    if (full) return '';
    room -= textWidth(part);
    return part;
  });
  return cut + ' '.repeat(room);
}