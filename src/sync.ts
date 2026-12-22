import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import { notify } from './notify.js';

const run = promisify(execFile);

async function git(folder: string, ...args: string[]) {
  // only the fetch may be cut off, killing git while it writes files would leave a mess
  const { stdout } = await run('git', ['-C', folder, ...args], {
    timeout: args[0] === 'fetch' ? 30_000 : 0,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout;
}

async function fileList(folder: string, ...args: string[]) {
  return (await git(folder, ...args, '-z')).split('\0').filter(Boolean);
}

async function conflicts(folder: string) {
  try {
    await git(folder, 'merge-tree', '--write-tree', '--name-only', '-z', 'HEAD', '@{upstream}');
    return [];
  } catch (err) {
    const { code, stdout } = err as { code: number; stdout: string };
    if (code !== 1) throw err;
    const parts = stdout.split('\0');
    return parts.slice(1, parts.indexOf('', 1));
  }
}

async function uncommitted(folder: string) {
  return [
    ...(await fileList(folder, 'diff', '--name-only', '--no-renames', 'HEAD')),
    ...(await fileList(folder, 'ls-files', '--others', '--exclude-standard')),
  ];
}

async function overlap(folder: string, branch: string) {
  const theirs = `origin/${branch}`;
  // tags and deleted branches have nothing to read here
  const tip = await git(folder, 'log', '-1', '--format=%ae%n%an', theirs, '--').catch(() => '');
  if (!tip) return;
  const [email, who] = tip.trim().split('\n');
  const myEmail = await git(folder, 'config', 'user.email').catch(() => '');
  const upstream = await git(folder, 'rev-parse', '--abbrev-ref', '@{upstream}').catch(() => '');
  if (email === myEmail.trim() || upstream.trim() === theirs) return;
  if ((await git(folder, 'rev-list', '--count', `HEAD..${theirs}`)).trim() === '0') return;

  const main = (await git(folder, 'rev-parse', '--abbrev-ref', 'origin/HEAD')).trim();
  const base = theirs === main ? 'HEAD' : main;
  const changed = await fileList(folder, 'diff', '--name-only', '--no-renames', `${base}...${theirs}`);
  const mine = [
    ...(await fileList(folder, 'diff', '--name-only', '--no-renames', `${main}...HEAD`)),
    ...(await uncommitted(folder)),
  ];
  const both = changed.filter((file) => mine.includes(file));
  if (both.length > 0) return `${who} changed ${both.join(', ')} on ${branch}, and so did you.`;
}


async function check(folder: string, repo: string, branch: string, update: boolean) {
  const top = (await git(folder, 'rev-parse', '--show-toplevel')).trim();

  const url = (await git(top, 'ls-remote', '--get-url')).trim().replace(/(\.git)?\/?$/, '').toLowerCase();
  const name = repo.toLowerCase();
  if (!url.endsWith(`/${name}`) && !url.endsWith(`:${name}`)) {
    throw new Error(`it is not a copy of ${repo}, so it was left alone`);
  }

  await git(top, 'fetch', '--quiet', '--prune');

  const warning = await overlap(top, branch);
  if (warning) return warning;

  const counts = await git(top, 'rev-list', '--left-right', '--count', 'HEAD...@{upstream}').catch(() => {
    throw new Error('this branch is not on GitHub yet, so there is nothing to compare');
  });
  const [ahead = 0, behind = 0] = counts.split('\t').map(Number);
  if (behind === 0) return;

  const who = (await git(top, 'log', '-1', '--format=%an', '@{upstream}')).trim();
  const theirs = await fileList(top, 'diff', '--name-only', '--no-renames', 'HEAD...@{upstream}');
  const mine = await uncommitted(top);
  const both = theirs.filter((file) => mine.includes(file));
  if (both.length > 0) return `Careful: ${who} changed ${both.join(', ')} and you are editing it. Nothing updated.`;

  if (ahead > 0) {
    const files = await conflicts(top);
    if (files.length > 0) return `Conflict coming in ${files.join(', ')}. Talk to ${who} now.`;
    return 'You both have new commits. Run git pull --rebase --autostash, it should apply cleanly.';
  }
  if (!update) return `${who} pushed, you are ${behind} behind. Run git pull.`;

  // hooks must not run code you have not seen, and ignored files such as .env must survive
  const safe = ['-c', 'core.hooksPath=/dev/null', '-c', 'merge.autoStash=false'];
  try {
    await git(top, ...safe, 'merge', '--ff-only', '--no-overwrite-ignore', '--quiet', '@{upstream}');
  } catch (err) {
    console.error((err as Error).message);
    return 'Could not update your copy, nothing changed. Run git pull to see why.';
  }
  return `Your copy now has ${who}'s push.`;
}

let last = Promise.resolve();

export function sync(folder: string, repo: string, branch: string, update: boolean) {
  last = last.then(async () => {
    try {
      const line = await check(folder, repo, branch, update);
      if (line) await notify('PushB', basename(folder), line);
    } catch (err) {
      console.error(`Could not check ${folder}: ${(err as Error).message}`);
    }
  });
  return last;
}
