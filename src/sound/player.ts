import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export const MUTE_HELP = '  /mute                 turn sounds off on this Mac, /unmute turns them back on';

let muted = false;

export async function play(file: string, volume: number): Promise<void> {
  if (muted) return;
  await run('afplay', ['-v', String(volume), path.resolve(file)]);
}

export function onMuteLine(line: string) {
  if (line !== '/mute' && line !== '/unmute') return false;

  muted = line === '/mute';
  console.log(muted ? 'Sounds are off on this Mac. Pop-ups still show.' : 'Sounds are on.');
  return true;
}