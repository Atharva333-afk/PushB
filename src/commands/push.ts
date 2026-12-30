import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { onNextLine } from '../UI/box.js';
import { changes, clashes, commit, compare, git, guard, hide, merge, push, repoName, why, type Change } from '../git/repo.js';

const run = promisify(execFile);

export const PUSH_HELP = '  /push                 commit your work and push it to GitHub';

export const STOP = new Error('stopped');
const SAFE = 'Nothing was pushed. Your commits are still on this Mac.';
const LOGIN_PAGE = 'https://github.com/login/device';

type Sent = { name: string; branch: string; seen: boolean; done: string; late?: NodeJS.Timeout };

export const clean = (text: string) => text.replace(/\p{Cc}/gu, '');

export function count(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export async function ask(question: string) {
  console.log(question);
  const line = await new Promise<string>((done) => onNextLine(done));
  if (line === 'cancel' || line.startsWith('/')) throw STOP;
  return line;
}

function numbers(text: string, max: number) {
  const picked = new Set<number>();
  for (const part of text.split(/[\s,]+/).filter(Boolean)) {
    const [, from, to = from] = /^(\d+)(?:-(\d+))?$/.exec(part) ?? [];
    if (!from || Number(from) < 1 || Number(to) > max) return [];
    for (let n = Number(from); n <= Number(to); n++) picked.add(n);
  }
  return [...picked];
}

async function choose(list: Change[]) {
  console.log('Not committed yet:');
  list.forEach(({ path, what }, i) => console.log(`  ${i + 1}) ${what.padEnd(8)} ${clean(path)}`));

  while (true) {
    const answer = (await ask('Which ones go in? (like 1,3 or 2-4, all, or none)')).toLowerCase();
    if (answer === 'all') return list;
    if (answer === 'none') return [];

    const picked = numbers(answer, list.length);
    if (picked.length > 0) return picked.map((n) => list[n - 1]!);
    console.log('Pick numbers from the list, or type cancel.');
  }
}

function address(typed: string) {
  const short = /^([\w.-]+\/[\w.-]+?)(\.git)?$/.exec(typed);
  if (short) return `https://github.com/${short[1]}.git`;
  if (/^https:\/\/[\w.-]+\/[\w./~-]+$/.test(typed) || /^git@[\w.-]+:[\w./~-]+$/.test(typed)) return typed;
  return '';
}

function needsSignIn(err: unknown) {
  return /could not read (Username|Password)|Authentication failed|Permission denied \(publickey|Invalid username or/.test(why(err));
}

function explain(err: unknown, theirs: string, branch: string) {
  const text = why(err);
  if ((err as { killed?: boolean }).killed) return 'It did not answer in 30 seconds. Check your connection.';
  if (/fetch first|non-fast-forward/.test(text)) {
    return `${theirs} got new commits while you were pushing, and nothing was written over. Type /push again to bring them in first.`;
  }
  if (/protected branch|GH006/.test(text)) {
    return `${branch} is protected, so changes get in through a pull request. Move your commits to a new branch with: git switch -c my-change\nThen type /push again.`;
  }
  if (/Permission to \S+ denied|error: 403/.test(text)) {
    return 'Your account is not allowed to push to this repo. Ask the owner to add you.';
  }
  if (/not found|does not appear to be a git repository/i.test(text)) {
    return 'There is no repo at that address that you can open. Check it with: git remote -v';
  }
  if (/Could not resolve host|Failed to connect|Network is unreachable|timed out/i.test(text)) {
    return 'Could not reach it. Check your connection, then type /push again.';
  }
  return text;
}

async function signIn(url: string) {
  if (!/^https:\/\/([^/@]+@)?github\.com\//i.test(url)) {
    console.log(`Git could not sign in to ${hide(url)}.`);
    if (url.startsWith('http')) console.log('Sign in once from a terminal with git push, and your keychain remembers it.');
    else console.log('Your SSH key was not accepted. Test it with: ssh -T git@github.com');
    return false;
  }
  if (!(await run('gh', ['--version']).catch(() => undefined))) {
    console.log('Git is not signed in to GitHub. Get the GitHub CLI from https://cli.github.com, then type /push again.');
    return false;
  }

  console.log('Git is not signed in to GitHub. The GitHub CLI keeps the sign-in in your keychain, and PushB never sees it.');
  const answer = await ask('Type yes to sign in with your browser, or anything else to stop.');
  if (answer.toLowerCase() !== 'yes') throw STOP;

  if (!(await run('gh', ['auth', 'status', '--hostname', 'github.com']).catch(() => undefined))) {
    const login = run('gh', ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web']);
    login.child.stdin?.end();
    login.child.stderr?.on('data', (chunk) => {
      console.log(String(chunk).trim());
      if (String(chunk).includes(LOGIN_PAGE)) run('open', [LOGIN_PAGE]).catch(() => {});
    });
    await login;
  }
  await run('gh', ['auth', 'setup-git', '--hostname', 'github.com']);
  console.log('Signed in.');
  return true;
}

export function startPush(startFolder: string, watching = '') {
  let folder = startFolder;
  let busy = false;
  let sent: Sent | undefined;

  function confirm(repo: string, branch: string) {
    if (!sent || sent.name !== repo.toLowerCase() || sent.branch !== branch) return;
    sent.seen = true;
    if (!sent.done) return;
    clearTimeout(sent.late);
    console.log(sent.done);
    sent = undefined;
  }

  async function work(where: string, signedIn = false): Promise<void> {
    if (where) {
      const typed = where.replace(/^(['"])(.*)\1$/, '$2').replace(/\\(.)/g, '$1').replace(/^~/, homedir());
      folder = resolve(startFolder, typed);
    }

    if (!(await git('/', '--version').catch(() => ''))) {
      return console.log('PushB needs git. Install it with: xcode-select --install\nWhen that is done, type /push again.');
    }

    const top = await git(folder, 'rev-parse', '--show-toplevel').catch(() => '');
    if (!top) {
      return console.log(`${folder} is not a git repo. Type /push and the folder of your repo, like /push ~/code/my-app`);
    }

    const list = await changes(top);
    const merging = await git(top, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD').catch(() => '');
    const rebasing = await git(top, 'rev-parse', '--verify', '--quiet', 'REBASE_HEAD').catch(() => '');
    const stuck = list.filter((change) => change.what === 'conflict').map((change) => clean(change.path));
    if (merging || rebasing || stuck.length > 0) {
      console.log('This repo has a merge or rebase that is not finished, so nothing was touched.');
      if (stuck.length > 0) console.log(`Still in conflict: ${stuck.join(', ')}`);
      return console.log('Finish it and commit, or undo it with git merge --abort or git rebase --abort. Then type /push again.');
    }

    const branch = await git(top, 'symbolic-ref', '--quiet', '--short', 'HEAD').catch(() => '');
    if (!branch) {
      return console.log('You are not on a branch. Make one with: git switch -c my-branch\nThen type /push again.');
    }

    if (!(await git(top, 'config', 'user.email').catch(() => ''))) {
      console.log('Git does not know who you are yet. This is saved once, for every repo on this Mac.');
      const name = await ask('Your name?');
      const email = await ask('Your email? (the one on your GitHub account)');
      if (!name || !/^\S+@\S+$/.test(email)) return console.log('That is not a name and an email. Nothing saved.');
      await git(top, 'config', '--global', 'user.name', name);
      await git(top, 'config', '--global', 'user.email', email);
    }

    const remotes = (await git(top, 'remote')).split('\n').filter(Boolean);
    let remote = await git(top, 'config', `branch.${branch}.remote`).catch(() => '');
    if (!remotes.includes(remote)) remote = remotes.includes('origin') ? 'origin' : (remotes[0] ?? '');
    if (!remote) {
      console.log('This repo is not connected to GitHub yet.');
      const url = address(await ask('Paste the address of the repo, like https://github.com/you/my-app.git or just you/my-app'));
      if (!url) {
        return console.log('That is not a repo address. Leave out any password or token, PushB signs in another way. Nothing saved.');
      }
      remote = 'origin';
      await git(top, 'remote', 'add', remote, url);
    }
    const url = await git(top, 'remote', 'get-url', '--push', remote);
    const name = repoName(url);

    async function failed(err: unknown, note: string) {
      if (!needsSignIn(err)) return console.log(`${explain(err, `${remote}/${branch}`, branch)}\n${note}`);
      if (signedIn) return console.log(`Still not signed in: ${why(err)}\n${note}`);
      if (await signIn(url)) return work('', true);
      console.log(note);
    }

    console.log(`Checking ${remote}...`);
    try {
      await git(top, 'fetch', '--quiet', remote);
    } catch (err) {
      return failed(err, 'Nothing was changed.');
    }

    const { head, theirs, onRemote, ahead, behind } = await compare(top, remote, branch);
    if (list.length === 0 && ahead.length === 0 && (onRemote || !head)) {
      if (!head) return console.log('This repo has no files or commits yet. Nothing to push.');
      if (behind > 0) return console.log(`Nothing to push. ${theirs} has ${count(behind, 'commit')} you do not have, get them with: git pull`);
      return console.log(`Everything on ${branch} is already on ${remote}. Nothing to push.`);
    }

    let picked: Change[] = [];
    let message = '';
    if (list.length > 0) picked = await choose(list);
    while (picked.length > 0 && !message) message = await ask('Commit message?');
    if (picked.length === 0 && ahead.length === 0 && (onRemote || !head)) {
      return console.log('No files picked and no commits waiting. Nothing to push.');
    }

    console.log(`\nPush to ${remote} (${hide(url)}), branch ${branch}:`);
    if (picked.length > 0) console.log(`  1 new commit "${message}" with ${count(picked.length, 'file')}`);
    if (ahead.length > 0) {
      console.log(`  ${count(ahead.length, 'commit')} made earlier:`);
      for (const line of ahead.slice(0, 10)) console.log(`    ${clean(line)}`);
      if (ahead.length > 10) console.log(`    and ${ahead.length - 10} more`);
    }
    if (!onRemote) console.log(`  ${branch} is new on ${remote}, so it gets made there and linked to yours`);
    if (behind > 0) {
      console.log(`  ${theirs} has ${count(behind, 'commit')} you do not have. They get merged into yours first, and nothing is pushed if they clash.`);
    }
    const elsewhere = watching !== '' && watching.toLowerCase() !== name;
    if (elsewhere) console.log(`  PushB is watching ${watching}, not ${name}, so it cannot confirm this push`);
    if ((await ask('Type yes to push, or anything else to cancel.')).toLowerCase() !== 'yes') throw STOP;

    if (picked.length > 0) {
      const paths = picked.map((change) => change.path);
      await commit(top, paths, message);
      console.log(`Committed: ${message}`);
    }

    if (behind > 0) {
      const files = await clashes(top, theirs).catch((err) => {
        if (!/unrelated histories/.test(why(err))) throw err;
        return undefined;
      });
      if (!files) {
        console.log(`Not pushed. Your repo and ${theirs} do not start from the same commit, which happens when GitHub made a README for you.`);
        return console.log('Your work is committed and nothing else was touched. Join them once with: git pull --allow-unrelated-histories\nThen type /push again.');
      }
      if (files.length > 0) {
        console.log(`Not pushed. Your commits and the new ones on ${theirs} both change ${files.map(clean).join(', ')}.`);
        return console.log('Your work is committed and nothing else was touched. Run git pull, fix those files, then type /push again.');
      }
      await merge(top, theirs);
      console.log(`Merged ${count(behind, 'commit')} from ${theirs} into yours.`);
    }

    console.log('Looking through the commits for keys and files that are too big...');
    try {
      await guard(top, remote, await git(top, 'rev-parse', 'HEAD'));
    } catch (err) {
      return console.log(`${why(err)}\n${SAFE}`);
    }

    const linked = await git(top, 'config', `branch.${branch}.remote`).catch(() => '');
    const total = (await compare(top, remote, branch)).ahead.length;
    const mine: Sent = { name, branch, seen: false, done: '' };
    sent = mine;
    console.log(`Pushing to ${theirs}...`);
    try {
      await push(top, remote, branch, linked !== remote, console.log);
    } catch (err) {
      sent = undefined;
      return failed(err, SAFE);
    }

    if (elsewhere) {
      sent = undefined;
      return console.log(`${remote} took the push. PushB is watching ${watching}, so it cannot confirm it.`);
    }

    const done = `Push confirmed: ${count(total, 'commit')} on ${branch}, now on ${remote}.`;
    if (mine.seen) {
      sent = undefined;
      return console.log(done);
    }
    console.log(`${remote} took the push. Waiting for PushB to confirm it...`);
    mine.done = done;
    mine.late = setTimeout(() => {
      console.log('PushB has not seen that push yet. It will say so here when it does.');
    }, 60_000).unref();
  }

  function onLine(line: string) {
    const [, command, where = ''] = /^(\S*)\s*(.*)$/.exec(line) ?? [];
    if (command === '/folder' && where) {
      folder = where;
      console.log(`Now working in ${folder}`);
      return true;
    }
    if (command !== '/push') return false;

    if (busy) {
      console.log('The last /push is still going.');
      return true;
    }
    busy = true;
    work(where)
      .catch((err) => {
        if (err === STOP) console.log('Push cancelled. Nothing was pushed.');
        else console.log(`/push stopped: ${why(err)}`);
      })
      .finally(() => {
        busy = false;
      });
    return true;
  }

  return { onLine, confirm, folder: () => folder };
}