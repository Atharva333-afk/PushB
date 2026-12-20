#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { removedMore } from './diff.js';
import { notify } from './notify.js';
import { play } from './player.js';
import { createWebhookServer } from './server.js';
import { VERSION } from './version.js';

const USAGE = `Usage: pushtag serve --sound <file> [--port 7874] [--host 127.0.0.1] [--volume 0.8]

Set PUSHTAG_SECRET to the secret you gave GitHub (at least 16 characters).`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function main(): void {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        sound: { type: 'string' },
        port: { type: 'string', default: '7874' },
        host: { type: 'string', default: '127.0.0.1' },
        volume: { type: 'string', default: '0.8' },
        version: { type: 'boolean' },
        help: { type: 'boolean' },
      },
    });
  } catch (err) {
    return fail(`${(err as Error).message}\n\n${USAGE}`);
  }
  const { values, positionals } = parsed;

  if (values.version) return console.log(VERSION);
  if (values.help) return console.log(USAGE);
  if (positionals[0] !== 'serve') return fail(USAGE);

  const secret = process.env.PUSHTAG_SECRET ?? '';
  if (secret.length < 16) fail('Set PUSHTAG_SECRET to at least 16 characters.');

  const sound = values.sound;
  if (!sound) fail('Pass --sound with the file to play.');
  if (!existsSync(sound)) fail(`${sound} does not exist.`);

  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail('--port must be 1 to 65535.');

  const volume = Number(values.volume);
  if (!(volume >= 0 && volume <= 1)) fail('--volume must be between 0 and 1 (0.8 is 80%).');

  const server = createWebhookServer({
    secret,
    onPush: async ({ repo, branch, pusher, commits, message, fullName, before, after }) => {      const details = `${repo} · ${branch} · ${commits} commit${commits === 1 ? '' : 's'}`;
      const title = `Push successful by ${pusher || 'someone'}`;
	  const deleting = await removedMore(fullName, before, after);
	  const tag = deleting ? 'tags/delete.mp3' : sound;
	  await Promise.all([play(tag, volume), notify(title, details, message)]);
    },
  });

  server.listen(port, values.host, () => {
    console.log(`Listening on http://${values.host}:${port}/webhook/github`);
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}

main();