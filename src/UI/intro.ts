import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export function playIntro(done: () => void) {
  const { columns, rows } = process.stdout;
  if (columns < 78 || rows < 16) {
    done();
    return () => {};
  }

  const size = columns >= 150 && rows >= 29 ? 150 : 78;
  const frames = gunzipSync(readFileSync(`assets/intro-${size}.txt.gz`)).toString().split('\f');
  const sound = execFile('afplay', ['assets/intro.m4a'], () => {});
  process.stdout.write('\x1b[?25l\x1b[2J');

  let next = 0;
  const timer = setInterval(() => {
    if (next === frames.length) return stop();
    process.stdout.write(`\x1b[H${frames[next++]}\n`);
  }, 1000 / 15);

  function stop() {
    clearInterval(timer);
    sound.kill();
    process.stdout.write('\x1b[?25h\x1b[2J');
    done();
  }
  return stop;
}