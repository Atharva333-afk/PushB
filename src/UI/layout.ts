import { fit, textWidth } from './panel.js';
import { at, connection, face, icon, NAMES, title } from './basicui.js';

const BOX = 4;

const SIZES = [
  { head: 11, first: 12, size: 5 },
  { head: 6, first: 7, size: 5 },
  { head: 6, first: 7, size: 4 },
  { head: 6, first: 7, size: 3 },
  { head: 0, first: 0, size: 3 },
];

export function measure(columns: number, rows: number, pictures: boolean) {
  const room = Math.max(rows - BOX, 1);
  const found = SIZES.find(({ first, size }) => first + NAMES.length * size <= room);

  // no space for the icons, so the text gets the whole window
  if (!pictures || !found || columns < 60) {
    return { head: 0, first: 0, size: 0, step: 0, top: 0, x: 0, y: 0, width: columns, height: room };
  }

  const { head, first, size } = found;
  const step = Math.min(size + 1, (room - first - size) / (NAMES.length - 1));
  const top = Math.floor(head / 4);
  const x = 24;
  const y = top + 5;
  return { head, first, size, step, top, x, y, width: columns - x, height: room - y };
}

export function iconAt(columns: number, rows: number, pictures: boolean, x: number, y: number) {
  const { first, step } = measure(columns, rows, pictures);
  if (step === 0 || x > 22 || y <= first) return -1;
  const index = Math.ceil((y - first) / step) - 1;
  return index < NAMES.length ? index : -1;
}

type View = {
  open: number;
  github: boolean;
  wifi: boolean;
  body: string[];
  input: string;
  tip: string;
};

export function frame(columns: number, rows: number, pictures: boolean, view: View) {
  const { head, first, size, step, top, x, y, width, height } = measure(columns, rows, pictures);
  const lines: string[] = [];
  const drawn: string[] = [];

  for (let i = 0; i < y; i++) lines.push('');
  for (let i = 0; i < height; i++) {
    lines.push(at(x, `\x1b[K${fit(view.body[i] ?? '', width)}\x1b[0m`));
  }

  if (step > 0) {
    const row = Math.min(top, 1);
    if (head > 0) drawn.push(face(head));
    drawn.push(title(top, head === 6 ? 14 : x));
    drawn.push(connection('github', view.github, row, columns - 14));
    drawn.push(connection('wifi', view.wifi, row, columns - 7));
    for (let i = 0; i < NAMES.length; i++) {
      drawn.push(icon(i, first + Math.floor(i * step), size, i === view.open));
    }
  }

  const inset = step > 0 ? Math.floor(columns / 16) : 0;
  const inner = columns - inset * 2;
  const bar = '─'.repeat(Math.max(inner - 2, 0));
  const typed = [...`> ${view.input}`];
  while (typed.length > 0 && textWidth(typed.join('')) > inner - 5) typed.shift();
  // the typed text goes last, so the cursor stays right behind it
  const middle = `│${at(columns - inset - 1, '│')}${at(inset + 2, typed.join(''))}`;
  const tip = `\x1b[2m${fit(view.tip, inner)}\x1b[0m`;
  for (const line of [`┌${bar}┐`, middle, `└${bar}┘`, tip]) {
    lines.push(`\x1b[K${at(inset, line)}`);
  }

  return { lines, drawn };
}

const KEYS: Record<string, string> = {
  '\x1b[A': 'up',
  '\x1bOA': 'up',
  '\x1b[B': 'down',
  '\x1bOB': 'down',
  '\x1b[Z': 'shift-tab',
  '\x1b': 'back',
  '\t': 'tab',
  '\r': 'enter',
  '\x7f': 'delete',
  '\x08': 'delete',
  '\x03': 'quit',
};

export function readKeys(text: string) {
  const held = /\x1b(\[[<?\d;]*)?$/.exec(text)?.[0] ?? '';
  const whole = text.slice(0, text.length - held.length);
  const parts = whole.match(/\x1b\[[<?\d;]*[A-Za-z~]|\x1bO[A-Z]|\x1b[^\x1b\x03]|./gsu) ?? [];
  const keys: string[] = [];

  for (const part of parts) {
    const mouse = /^\x1b\[<(\d+);(\d+);(\d+)M$/.exec(part);
    const key = KEYS[part];
    if (mouse?.[1] === '0') keys.push(`click ${mouse[2]} ${mouse[3]}`);
    else if (mouse?.[1] === '64') keys.push('up');
    else if (mouse?.[1] === '65') keys.push('down');
    else if (key) keys.push(key);
    else if (!/\p{Cc}/u.test(part)) keys.push(part);
  }
  return { keys, held };
}