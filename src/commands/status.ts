import { clean, count } from './push.js';
import { changes, compare, git, repoName, why } from '../git/repo.js';

export const STATUS_HELP = '  /status               see every branch, who committed last, and whether you are behind';

export function startStatus(folder: () => string) {
  let busy = false;

  async function work() {
    const top = await git(folder(), 'rev-parse', '--show-toplevel').catch(() => '');
    if (!top) {
      return console.log(`${folder()} is not a git repo. Type /push and the folder of your repo once, like /push ~/code/my-app`);
    }

    const branch = await git(top, 'symbolic-ref', '--quiet', '--short', 'HEAD').catch(() => '');
    const remotes = (await git(top, 'remote')).split('\n').filter(Boolean);
    let remote = branch ? await git(top, 'config', `branch.${branch}.remote`).catch(() => '') : '';
    if (!remotes.includes(remote)) remote = remotes.includes('origin') ? 'origin' : (remotes[0] ?? '');
    if (!remote) return console.log('This repo is not connected to GitHub yet. Type /push to connect it.');

    console.log(`Checking ${remote}...`);
    await git(top, 'fetch', '--quiet', '--prune', remote).catch((err) => {
      console.log(`Could not reach ${remote}, so this is what this Mac saw last time. (${why(err)})`);
    });

    const name = repoName(await git(top, 'remote', 'get-url', remote));
    const pointer = await git(top, 'symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`).catch(() => '');
    const base = pointer.slice(remote.length + 1);

    console.log(`\n${name}, ${branch ? `on ${branch}` : 'not on a branch'}`);
    if (branch) {
      const { head, onRemote, ahead, behind } = await compare(top, remote, branch);
      if (!onRemote) console.log(`  Not on ${remote} yet. Type /push to put it there.`);
      else if (ahead.length === 0 && behind === 0) console.log(`  Up to date with ${remote}.`);
      else if (ahead.length > 0) console.log(`  ${count(ahead.length, 'commit')} to push. Type /push.`);
      if (behind > 0) console.log(`  ${count(behind, 'commit')} on ${remote} that you do not have. Get them with: git pull`);

      if (head && base && branch !== base) {
        const missing = Number(await git(top, 'rev-list', '--count', `HEAD..${remote}/${base}`));
        if (missing > 0) console.log(`  ${base} has ${count(missing, 'commit')} that ${branch} does not have.`);
      }
    }
    const left = (await changes(top)).length;
    if (left > 0) console.log(`  ${count(left, 'file')} not committed yet.`);

    const format = '%(refname:lstrip=3)%00%(authorname)%00%(committerdate:relative)%00%(subject)';
    const listed = await git(top, 'for-each-ref', '--sort=-committerdate', `--format=${format}`, `refs/remotes/${remote}`);
    const rows = listed.split('\n').filter((row) => row && !row.startsWith('HEAD\0'));
    if (rows.length === 0) return console.log(`\nNo branches on ${remote} yet.`);

    console.log(`\nBranches on ${remote}, newest first:`);
    for (const row of rows.slice(0, 10)) {
      const [name = '', who = '', when = '', subject = ''] = row.split('\0');
      let note = '';
      if (base && name !== base) {
        const extra = Number(await git(top, 'rev-list', '--count', `${remote}/${base}..${remote}/${name}`));
        note = extra > 0 ? `, ${count(extra, 'commit')} not in ${base}` : `, all in ${base}`;
      }
      console.log(`${name === branch ? '>' : ' '} ${clean(name)}  ${clean(who)}, ${when}${note}`);
      console.log(`      ${clean(subject)}`);
    }
    if (rows.length > 10) console.log(`  and ${rows.length - 10} more`);
  }

  function onLine(line: string) {
    if (line !== '/status') return false;

    if (busy) {
      console.log('The last /status is still going.');
      return true;
    }
    busy = true;
    work()
      .catch((err) => console.log(`/status stopped: ${why(err)}`))
      .finally(() => {
        busy = false;
      });
    return true;
  }

  return { onLine };
}