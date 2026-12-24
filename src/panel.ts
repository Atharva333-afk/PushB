const MARK = '\x1b]graph;';

export function pack(lines: string[]) {
  return `${MARK}${Buffer.from(lines.join('\n')).toString('base64')}\x07`;
}

export function unpack(text: string) {
  const whole = /\x1b\]graph;([A-Za-z0-9+/=]*)\x07/g;
  const last = [...text.matchAll(whole)].pop();
  const rest = text.replace(whole, '');

  const at = rest.lastIndexOf('\x1b');
  const tail = at < 0 ? '' : rest.slice(at);
  const arriving = tail !== '' && (MARK.startsWith(tail) || /^\x1b\]graph;[A-Za-z0-9+/=]*$/.test(tail));

  return {
    lines: last && Buffer.from(last[1] ?? '', 'base64').toString().split('\n').filter(Boolean),
    text: arriving ? rest.slice(0, at) : rest,
    held: arriving ? tail : '',
  };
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