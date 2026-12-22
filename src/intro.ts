import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const { columns = 0, rows = 0 } = process.stdout;
if (!process.stdin.isTTY || columns < 78 || rows < 16) process.exit(0);

const size = columns >= 150 && rows >= 29 ? 150 : 78;
const frames = gunzipSync(readFileSync(`assets/intro-${size}.txt.gz`)).toString().split('\f');
const show = (frame = '') => process.stdout.write(`\x1b[H${frame}\n`);
const sound = execFile('afplay', ['assets/intro.m4a'], () => {});

function finish(code: number) {
  sound.kill();
  show(frames.at(-1));
  process.stdout.write('\x1b[?25h');
  process.exit(code);
}

process.stdin.setRawMode(true);
process.stdin.on('data', (key) => finish(key[0] === 3 ? 130 : 0));
process.stdout.write('\x1b[?25l\x1b[2J');

let next = 0;
setInterval(() => {
  if (next === frames.length) finish(0);
  show(frames[next++]);
}, 1000 / 15);