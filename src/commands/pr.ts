import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ask, clean, count, STOP } from './push.js';
import { changes, compare, git, why } from '../git/repo.js';

const run = promisify(execFile);

export const PR_HELP = '  /pr                   open a pull request for the branch you are on';

export function startPr(folder: () => string) {
  let busy = false;

  async function work() {
    const top = await git(folder(), 'rev-parse', '--show-toplevel').catch(() => '');
    if (!top) {
      return console.log(`${folder()} is not a git repo. Type /push and the folder of your repo once, like /push ~/code/my-app`);
    }

    const branch = await git(top, 'symbolic-ref', '--quiet', '--short', 'HEAD').catch(() => '');
    if (!branch) {
      return console.log('You are not on a branch. Make one with: git switch -c my-branch\nThen type /push, and /pr after it.');
    }

    if (!(await run('gh', ['--version']).catch(() => undefined))) {
      return console.log('Pull requests need the GitHub CLI. Get it from https://cli.github.com, then type /pr again.');
    }
    const gh = async (...args: string[]) => (await run('gh', args, { cwd: top, timeout: 30_000 })).stdout.trim();

    const about = await gh('repo', 'view', '--json', 'nameWithOwner,defaultBranchRef', '--jq', '.nameWithOwner + " " + .defaultBranchRef.name');
    const [repo = '', base = ''] = about.split(' ');
    if (branch === base) {
      return console.log(`You are on ${base}, the branch pull requests go into. Put your change on its own branch with: git switch -c my-change\nThen type /push, and /pr after it.`);
    }

    const remotes = (await git(top, 'remote')).split('\n').filter(Boolean);
    let remote = await git(top, 'config', `branch.${branch}.remote`).catch(() => '');
    if (!remotes.includes(remote)) remote = remotes.includes('origin') ? 'origin' : (remotes[0] ?? '');
    const pushed = remote ? await compare(top, remote, branch) : undefined;
    if (!pushed?.onRemote || pushed.ahead.length > 0) {
      return console.log(`${branch} has work that is not on GitHub yet. Type /push first, then /pr.`);
    }

    const open = await gh('pr', 'list', '--head', branch, '--json', 'url', '--jq', '.[0].url // empty');
    if (open) return console.log(`${branch} already has a pull request open: ${open}`);

    const commits = (await git(top, 'log', '--format=%h %s', `${remote}/${base}..HEAD`)).split('\n').filter(Boolean);
    if (commits.length === 0) return console.log(`${branch} has no commits that ${base} does not have. Nothing to open.`);

    const first = commits.at(-1)!.replace(/^\S+ /, '');
    const title = (await ask(`Title? (Enter for "${clean(first)}")`)) || first;
    const body = await ask('Description? (Enter for none)');
    const left = (await changes(top)).length;

    console.log(`\nPull request into ${base} from ${branch} (${repo}):`);
    console.log(`  "${title}"`);
    console.log(`  ${count(commits.length, 'commit')}:`);
    for (const line of commits.slice(0, 10)) console.log(`    ${clean(line)}`);
    if (commits.length > 10) console.log(`    and ${commits.length - 10} more`);
    if (left > 0) console.log(`  ${count(left, 'file')} not committed yet, so not in it`);
    if ((await ask('Type yes to open it, or anything else to cancel.')).toLowerCase() !== 'yes') throw STOP;

    const url = await gh('pr', 'create', '--base', base, '--head', branch, '--title', title, '--body', body);
    console.log(`Pull request opened: ${url}`);
  }

  function onLine(line: string) {
    if (line !== '/pr') return false;

    if (busy) {
      console.log('The last /pr is still going.');
      return true;
    }
    busy = true;
    work()
      .catch((err) => {
        if (err === STOP) console.log('Pull request cancelled. Nothing was opened.');
        else console.log(`/pr stopped: ${why(err)}`);
      })
      .finally(() => {
        busy = false;
      });
    return true;
  }

  return { onLine };
}