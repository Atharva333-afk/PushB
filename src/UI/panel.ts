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

export function fit(line: string, width: number) {
  let room = width;
  const cut = line.replace(/\x1b\[[\d;]*m|\p{Cc}|./gu, (part) => {
    if (part.startsWith('\x1b[')) return part;
    if (/\p{Cc}/u.test(part) || room === 0) return '';
    room--;
    return part;
  });
  return cut + ' '.repeat(room);
}