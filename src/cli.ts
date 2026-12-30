#!/usr/bin/env node

import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { readBox } from './UI/box.js';
import { diffTag } from './git/diff.js';
import { GRAPH_HELP, startGraph } from './commands/graph.js';
import { HISTORY_HELP, startHistory } from './commands/history.js';
import { heard, live, tell } from './UI/live.js';
import { createMember, findTunnel } from './party/member.js';
import { MUSIC_HELP, startMusic } from './commands/music.js';
import { notify } from './sound/notify.js';
import { createParty, hears, PR_SOUND, type Alert } from './party/party.js';
import { watchRepo, type PullRequest } from './party/poll.js';
import { PR_HELP, startPr } from './commands/pr.js';
import { PUSH_HELP, startPush } from './commands/push.js';
import { onQuietLine, QUIET_HELP } from './commands/quiet.js';
import { onRoomLine, playAlert, ROOM_HELP, roomAlert } from './commands/room.js';
import { createWebhookServer, type Push } from './party/server.js';
import { STATUS_HELP, startStatus } from './commands/status.js';
import { sync, warn } from './git/sync.js';
import { VERSION } from './version.js';

const HELP = [PUSH_HELP, PR_HELP, STATUS_HELP, GRAPH_HELP, HISTORY_HELP, QUIET_HELP, MUSIC_HELP, ROOM_HELP].join('\n');

const USAGE = `Usage: pushtag serve --sound <file> [--port 7874] [--host 127.0.0.1] [--volume 0.8]
       pushtag serve ... --user <github name> --tag <1|2|3> (host a party)
       pushtag serve ... --branch <name> --branch <name>    (only hear these branches, no --branch means all)
       pushtag serve --watch <owner/repo> --sound <file>    (a public repo that is not yours)
       pushtag join <6 digit code> --owner <github name of the host> [--volume 0.8]
       add --folder <your copy of the repo> to update it after a push, --warn-only to just be told
       while it runs, type /push to commit and push that folder (or the one you started in)
       and /pr to open a pull request for the branch that folder is on
       and /status to see every branch, who committed last, and whether you are behind
       and /graph to show or hide a live picture of every branch

serve needs PUSHTAG_SECRET set to the secret you gave GitHub (at least 16 characters).
--watch needs no secret. Set GITHUB_TOKEN to look every 2.5 seconds instead of every 3 minutes.`;

function fail(message: string): never {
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

type ChangeTag = (id: string) => Promise<void>;
type Setup = { user?: string; tag?: string; branch?: string[]; save?: string };

async function joinParty(code: string, owner: string, afterAlert: (repo?: string, branch?: string) => void, readCommands: (changeTag: ChangeTag) => void, setup: Setup) {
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

  const chosen = setup.tag ? (setup.branch ?? []) : await pickBranches(terminal, await member.branches());
  terminal.close();

  if (setup.save) {
    appendFileSync(setup.save, `arg=--tag\narg=${tagId}\n`);
    for (const branch of chosen) appendFileSync(setup.save, `arg=--branch\narg=${branch}\n`);
  }

  console.log('You are in. Ctrl+C to leave.');
  readCommands(member.join);
  await member.listen(chosen, afterAlert);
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

  const afterAlert = (repo?: string, branch?: string) => {
    if (repo && branch) pushes.confirm(repo, branch);
    let checked = Promise.resolve();
    if (folder && repo && branch) checked = sync(folder, repo, branch, !values['warn-only']);
    if (!folder && repo && branch) checked = warn(pushes.folder(), repo, branch);
    void checked.then(() => graph.redraw());
  };

  const readCommands = (changeTag: ChangeTag) => {
    const music = startMusic(changeTag);
    console.log('Type /push to push your work, /pr to open a pull request, /status to see every branch, or /graph for a live picture.');
    tell({ ready: true });
    readBox((line) => {
      const known = [pushes, prs, status, graph, history, music].some((part) => part.onLine(line));
      if (live.folder !== pushes.folder()) tell({ folder: pushes.folder() });
      if (known || onQuietLine(line) || onRoomLine(line, live.hosting)) return;
      if (line) console.log(HELP);
    });
  };

  if (positionals[0] === 'join') {
    return joinParty(positionals[1] ?? '', values.owner ?? '', afterAlert, readCommands, values);
  }
  if (positionals[0] !== 'serve') return fail(USAGE);

  const watch = values.watch;
  if (watch && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(watch)) fail('--watch looks like owner/repo.');

  const secret = watch ? randomBytes(16).toString('hex') : (process.env.PUSHTAG_SECRET ?? '');
  if (secret.length < 16) fail('Set PUSHTAG_SECRET to at least 16 characters.');

  const sound = values.sound && path.resolve(values.sound);
  if (!sound) fail('Pass --sound with the file to play.');
  if (!existsSync(sound)) fail(`${sound} does not exist.`);

  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail('--port must be 1 to 65535.');

  let party: ReturnType<typeof createParty> | undefined;
  if (values.tag) {
    party = createParty(() => tell({ members: party?.people() ?? [] }));
    if (!values.user || !party.join(values.user, values.tag)) fail('A party needs --user and --tag 1, 2 or 3.');
    tell({ hosting: true, user: values.user, host: values.user, code: party.code, tag: values.tag, repo: watch ?? '' });
  }

  const mine = values.branch ?? [];

  const announce = async (found: Alert) => {
    const alert = roomAlert(found);
    party?.alerts.push(alert);
    heard(alert);
    if (!hears(mine, alert.branches)) return;
    await Promise.all([playAlert(alert), notify(alert.title, alert.details, alert.message)]);
  };

  const onPush = async ({ repo, branch, pusher, commits, message, fullName, before, after }: Push) => {
    const details = `${repo} · ${branch} · ${commits} commit${commits === 1 ? '' : 's'}`;
    const title = `Push successful by ${pusher || 'someone'}`;
    const file = (await diffTag(fullName, before, after)) ?? party?.tagFor(pusher) ?? sound;
    await announce({ title, details, message, file, branches: [branch], repo: fullName });
    afterAlert(fullName, branch);
  };

  const onPullRequest = async ({ number, title, author, head, base, repo, action }: PullRequest) => {
    await announce({
      title: `Pull request ${action} by ${author}`,
      details: `${repo} · ${head} → ${base}`,
      message: `#${number} ${title}`,
      file: PR_SOUND,
      branches: [head, base],
    });
  };

  const server = createWebhookServer({ secret, party, onPush });
  server.on('error', (err) => fail(`PushB could not start on port ${port}: ${err.message}. Is it already running in another window?`));

  server.listen(port, values.host, () => {
    console.log(`Listening on http://${values.host}:${port}/webhook/github`);
    if (party) console.log(`Party code: ${party.code}`);
    readCommands(async (id) => {
      party?.join(live.user, id);
    });
  });

  if (watch) {
    const token = process.env.GITHUB_TOKEN ?? '';
    console.log(`Watching ${watch}${token ? '' : ' (no GITHUB_TOKEN, so only every 3 minutes)'}`);
    void watchRepo(watch, { onPush, onPullRequest, onBranches: (names) => party?.setBranches(names) }, token);
  }

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}

main().catch((err: Error) => fail(err.message));