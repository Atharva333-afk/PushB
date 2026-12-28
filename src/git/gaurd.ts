import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { text } from 'node:stream/consumers';
import { promisify } from 'node:util';

const run = promisify(execFile);

// GitHub refuses bigger files anyway
const MAX_SIZE = 100 * 1024 * 1024;

const SECRETS = [
  { name: 'a private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'an AWS key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'a GitHub token', pattern: /\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{40,})/ },
];

async function git(...args: string[]) {
  const { stdout } = await run('git', args, { maxBuffer: MAX_SIZE });
  return stdout;
}

async function problemWith(commit: string, file: string) {
  const name = basename(file);
  if (/^\.env(\.|$)/.test(name) && !/\.(example|sample|template)$/.test(name)) return 'a .env file';

  const blob = `${commit}:${file}`;
  if (Number(await git('cat-file', '-s', blob)) > MAX_SIZE) return 'a file over 100 MB';

  const content = await git('cat-file', 'blob', blob);
  return SECRETS.find((secret) => secret.pattern.test(content))?.name;
}

const remote = process.argv[2];
const found: string[] = [];

// git sends one line for each branch or tag being pushed
for (const line of (await text(process.stdin)).split('\n')) {
  const sha = line.split(' ')[1];
  if (!sha || /^0+$/.test(sha)) continue; // blank line, or a branch being deleted

  // every new commit, because a key deleted in a later commit is still in history
  const commits = await git('rev-list', sha, '--not', `--remotes=${remote}`);
  for (const commit of commits.split('\n').filter(Boolean)) {
    // -c also lists files that were edited while resolving a merge
    const files = await git(
      'diff-tree', '-r', '-c', '--root', '--no-commit-id', '--name-only',
      '--diff-filter=d', '--ignore-submodules=all', '-z', commit,
    );
    for (const file of files.split('\0').filter(Boolean)) {
      const problem = await problemWith(commit, file);
      if (problem) found.push(`  ${commit.slice(0, 7)}  ${JSON.stringify(file)}  looks like ${problem}`);
    }
  }
}

if (found.length > 0) {
  console.error(`PushB stopped this push:\n${found.join('\n')}`);
  console.error('Take it out of those commits. If it is a real key, change it too.');
  process.exit(1);
}
