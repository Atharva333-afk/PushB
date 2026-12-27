import { createInterface } from 'node:readline';
import { tell } from './live.js';

let reply: ((line: string) => void) | undefined;

// whoever asked a question gets the next line typed, instead of it being read as a command
export function onNextLine(to: (line: string) => void) {
  reply = to;
  tell({ asking: true });
}

export function takeLine(line: string) {
  const to = reply;
  if (!to) return false;

  reply = undefined;
  tell({ asking: false });
  to(line);
  return true;
}

export function readBox(onLine: (line: string) => void) {
  createInterface({ input: process.stdin }).on('line', (typed) => {
    const line = typed.trim();
    if (!takeLine(line)) onLine(line);
  });
}