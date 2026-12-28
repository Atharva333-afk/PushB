#!/usr/bin/env node

import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { readBox } from './box.js';
import { diffTag } from './diff.js';
<<<<<<< Old File
=======
import { GRAPH_HELP, startGraph } from './graph.js';
import { HISTORY_HELP, startHistory } from './history.js';
import { heard, live, tell } from './live.js';
>>>>>>> External Changes
import { createMember, findTunnel } from './member.js';
import { notify } from './notify.js';
<<<<<<< Local Changes
import { createParty, hears, PR_SOUND, type lay } from './player.js';
||||||| Old File
import { PR_HELP, startPr } from './pr.js';
=======
import { createParty, hears, PR_SOUND, type Alert } from './party.js';
>>>>>>> External Changes
import { watchRepo, type PullRequest } from './poll.js';
import { PR_HELP, startPr } from './pr.js';
import { PUSH_HELP, startPush } from './push.js';
import { onQuietLine, QUIET_HELP } from './quiet.js';
import { onRoomLine, playAlert, ROOM_HELP, roomAlert } from './room.js';
import { sync, warn } from './sync.js';
import { VERSION } from './version.js';

const HELP = [PUSH_HELP, PR_HELP, STATUS_HELP, GRAPH_HELP, HISTORY_HELP, QUIET_HELP, ROOM_HELP].join('\n');

       pushtag join <6 digit code> --owner <github name of the host> [--volume 0.8]
       add --folder <your copy of the repo> to update it after a push, --warn-only to just be told
       while it runs, type /push to commit and push that folder (or the one you started in)
       and /pr to open a pull request for the branch that folder is on
       and /status to see every branch, who committed last, and whether you are behind
       and /graph to show or hide a live picture of every branch
  console.error(message);
  process.exit(1);
}

async function pickBranches(terminal: ReturnType<typeof createInterface>, names: string[]) {
  if (names.length === 0) {
    console.log('The host has no branch list yet, so you will hear every branch.');
    return [];
  }

  console.log('Branches:');
  names.forEach((name, i) => console.log(`  ${i + 1}) ${name}`));
  const answer = (await terminal.question('Which ones? (like 1,3 or all) ')).trim().toLowerCase();
  if (answer === 'all') return [];

  const picked = answer.split(',').map((n) => names[Number(n) - 1]);
  if (picked.some((name) => name === undefined)) fail('Pick numbers from the list, like 1,3, or type all.');
  return picked as string[];
}

type Setup = { user?: string; tag?: string; branch?: string[]; save?: string };

async function joinParty(code: string, owner: string, volume: number, afterAlert: (repo?: string, branch?: string) => void, readCommands: () => void, setup: Setup) {
  if (!/^[0-9]{6}$/.test(code)) fail('The party code is 6 digits.');
  if (!/^[A-Za-z0-9-]+$/.test(owner)) fail('Pass --owner with the GitHub name of whoever hosts.');

  const name = await findTunnel(owner);
  if (!name) fail('No party is running right now.');

  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const user = setup.user ?? (await terminal.question('Your GitHub username? ')).trim();
  if (!user) fail('I need your username to know which pushes are yours.');

  const member = createMember(`https://${name}.trycloudflare.com`, code, user);
  const free = await member.freeTags();
  if (free.length === 0) fail('The party is full.');

  const choices = free.map((tag) => `${tag.id}) ${tag.name}`).join('  ');
  const saved = free.find((tag) => tag.id === setup.tag);
  const tagId = saved?.id ?? (await terminal.question(`Tag? ${choices} `)).trim();
  await member.join(tagId);
  tell({ user, host: owner, code, tag: tagId });
    for (const branch of chosen) appendFileSync(setup.save, `arg=--branch\narg=${branch}\n`);
  }

  console.log('You are in. Ctrl+C to leave.');
  readCommands();
  await member.listen(volume, chosen, afterAlert);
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
        branch: { type: 'string', multiple: true },
        folder: { type: 'string' },
        'warn-only': { type: 'boolean' },
        save: { type: 'string' },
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

  const folder = values.folder;
  const pushes = startPush(folder ?? process.env.PUSHB_FROM ?? process.cwd(), values.watch);
  const prs = startPr(pushes.folder);
  const status = startStatus(pushes.folder);
  const graph = startGraph(pushes.folder);
  const history = startHistory(pushes.folder);
  tell({ volume, folder: pushes.folder() });

