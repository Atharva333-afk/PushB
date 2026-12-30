import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { live, tell } from '../UI/live.js';

const run = promisify(execFile);
const APP = fileURLToPath(new URL('../..', import.meta.url));

export const MUTE_HELP = '  /mute                 turn sounds off on this Mac, /unmute turns them back on';

export async function play(file: string, volume: number): Promise<void> {
  if (live.muted) return;
  await run('afplay', ['-v', String(volume), path.resolve(APP, file)]);
}

export function onMuteLine(line: string) {
  if (line !== '/mute' && line !== '/unmute') return false;

  tell({ muted: line === '/mute' });
  console.log(live.muted ? 'Sounds are off on this Mac. Pop-ups still show.' : 'Sounds are on.');
  return true;
}