import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function play(file: string, volume: number): Promise<void> {
  await run('afplay', ['-v', String(volume), path.resolve(file)]);
}