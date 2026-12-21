#!/usr/bin/env node

import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { diffTag } from './diff.js';
import { createMember, findTunnel } from './member.js';
import { notify } from './notify.js';
import { createParty } from './party.js';
import { play } from './player.js';
import { watchRepo } from './poll.js';
import { createWebhookServer, type Push } from './server.js';
import { VERSION } from './version.js';

const USAGE = `Usage: pushtag serve --sound <file> [--port 7874] [--host 127.0.0.1] [--volume 0.8]
       pushtag serve ... --user <github name> --tag <1|2>   (host a party)
       pushtag serve --watch <owner/repo> --sound <file>    (a public repo that is not yours)
       pushtag join <6 digit code> --owner <github name of the host> [--volume 0.8]

serve needs PUSHTAG_SECRET set to the secret you gave GitHub (at least 16 characters).
--watch needs no secret. Set GITHUB_TOKEN to look every 2.5 seconds instead of every minute.`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function joinParty(code: string, owner: string, volume: number) {
  if (!/^[0-9]{6}$/.test(code)) fail('The party code is 6 digits.');
  if (!/^[A-Za-z0-9-]+$/.test(owner)) fail('Pass --owner with the GitHub name of whoever hosts.');

  const name = await findTunnel(owner);
  if (!name) fail('No party is running right now.');

  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const user = (await terminal.question('Your GitHub username? ')).trim();
  if (!user) fail('I need your username to know which pushes are yours.');

  const member = createMember(`https://${name}.trycloudflare.com`, code, user);
  const free = await member.freeTags();
  if (free.length === 0) fail('The party is full.');

  const choices = free.map((tag) => `${tag.id}) ${tag.name}`).join('  ');
  const tagId = (await terminal.question(`Tag? ${choices} `)).trim();
  terminal.close();

  await member.join(tagId);
  console.log('You are in. Ctrl+C to leave.');
  await member.listen(volume);
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        sound: { type: 'string' },
        port: { type: 'string', default: '7874' },
        host: { type: 'string', default: '127.0.0.1' },
        volume: { type: 'string', default: '0.8' },
        user: { type: 'string' },
        tag: { type: 'string' },
        owner: { type: 'string' },
        watch: { type: 'string' },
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

  const volume = Number(values.volume);
  if (!(volume >= 0 && volume <= 1)) fail('--volume must be between 0 and 1 (0.8 is 80%).');

  if (positionals[0] === 'join') return joinParty(positionals[1] ?? '', values.owner ?? '', volume);
  if (positionals[0] !== 'serve') return fail(USAGE);

  const watch = values.watch;
  if (watch && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(watch)) fail('--watch looks like owner/repo.');

  // a watched repo sends no webhook, so the server only needs a secret nobody knows
  const secret = watch ? randomBytes(16).toString('hex') : (process.env.PUSHTAG_SECRET ?? '');
  if (secret.length < 16) fail('Set PUSHTAG_SECRET to at least 16 characters.');

  const sound = values.sound;
  if (!sound) fail('Pass --sound with the file to play.');
  if (!existsSync(sound)) fail(`${sound} does not exist.`);

  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail('--port must be 1 to 65535.');

  // no --tag means no party, just you
  let party: ReturnType<typeof createParty> | undefined;
  if (values.tag) {
    party = createParty();
    if (!values.user || !party.join(values.user, values.tag)) fail('A party needs --user and --tag 1 or 2.');
  }

  const onPush = async ({ repo, branch, pusher, commits, message, fullName, before, after }: Push) => {
    const details = `${repo} · ${branch} · ${commits} commit${commits === 1 ? '' : 's'}`;
    const title = `Push successful by ${pusher || 'someone'}`;
    const file = (await diffTag(fullName, before, after)) ?? party?.tagFor(pusher) ?? sound;
    party?.alerts.push({ title, details, message, file });
    await Promise.all([play(file, volume), notify(title, details, message)]);
  };

  const server = createWebhookServer({ secret, party, onPush });

  server.listen(port, values.host, () => {
    console.log(`Listening on http://${values.host}:${port}/webhook/github`);
    if (party) console.log(`Party code: ${party.code}`);
  });

  if (watch) {
    const token = process.env.GITHUB_TOKEN ?? '';
    console.log(`Watching ${watch}${token ? '' : ' (no GITHUB_TOKEN, so only once a minute)'}`);
    void watchRepo(watch, onPush, token);
  }

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}

main().catch((err: Error) => fail(err.message));