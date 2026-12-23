import { createInterface } from 'node:readline';

let reply: ((line: string) => void) | undefined;

// whoever asked a question gets the next line typed, instead of it being read as a command
export function onNextLine(to: (line: string) => void) {
  reply = to;
}

export function takeLine(line: string) {
  const to = reply;
  reply = undefined;
  to?.(line);
  return to !== undefined;
}

export function readBox(onLine: (line: string) => void) {
  createInterface({ input: process.stdin }).on('line', (typed) => {
    const line = typed.trim();
    if (!takeLine(line)) onLine(line);
  });
}