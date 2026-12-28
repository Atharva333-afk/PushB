import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { git, why } from '../git/repo.js';

export const HISTORY_HELP = [
  '  /history              grab the entire repo history',
  '  /history files        see which files changed the most',
  '  /history people       see who worked on the repo',
  '  /history branches     list branches and tags',
  '  /history local        check what is still uncommitted',
  '  /history actions      see recent local git activity',
  '  /history find <file>  follow a file through its history',
  '  /history search <text> find when code was added or removed',
  '  /history last <n>     grab the last few commits',
].join('\n');

type FileRecord = {
  touches: number;
  added: number;
  removed: number;
  binary: boolean;
};

const details = [
  '--format=fuller',
  '--date=iso-strict',
  '--stat',
  '--summary',
  '--patch',
  '--root',
  '--find-renames',
  '--diff-merges=separate',
  '--no-color',
  '--no-ext-diff',
  '--no-textconv',
];

export async function fileActivity(top: string) {
  const raw = await git(
    top, 'log', '--all', '--no-merges',
    '--format=', '--numstat', '--no-renames'
  );

  const files = new Map<string, FileRecord>();

  for (const line of raw.split('\n')) {
    const [added, removed, file] = line.split('\t');
    if (!file || !added || !removed) continue;

    const record = files.get(file) ?? {
      touches: 0,
      added: 0,
      removed: 0,
      binary: false,
    };

    record.touches++;

    if (added === '-' || removed === '-') {
      record.binary = true;
    } else {
      record.added += Number(added);
      record.removed += Number(removed);
    }

    files.set(file, record);
  }

  const ranked = [...files.entries()].sort(
    (a, b) => b[1].touches - a[1].touches
  );

  return ranked.map(([file, record]) => {
    const { touches, added, removed, binary } = record;
    const changes = `+${added} -${removed}`;
    return `${touches} commits  ${changes}  ${file}${binary ? ' (binary)' : ''}`;
  }).join('\n');
}

export async function contributors(top: string) {
  return git(top, 'shortlog', '-sne', '--all');
}

async function branches(top: string) {
  const format = [
    '%(refname:short)',
    '%(objectname:short)',
    '%(committerdate:iso-strict)',
    '%(upstream:track)',
    '%(subject)',
  ].join('  ');

  return git(
    top, 'for-each-ref',
    '--sort=-committerdate',
    `--format=${format}`,
    'refs/heads', 'refs/remotes', 'refs/tags'
  );
}

async function actions(top: string) {
  return git(
    top, 'reflog', 'show', '--all',
    '--date=iso-strict',
    '--format=%gD %h %gs'
  );
}

async function overview(top: string) {
  const total = await git(top, 'rev-list', '--all', '--count');
  const merges = await git(top, 'rev-list', '--all', '--merges', '--count');
  const shallow = await git(top, 'rev-parse', '--is-shallow-repository');
  const files = await git(top, 'ls-files', '-z');

  return [
    `Repository: ${path.basename(top)}`,
    `Location: ${top}`,
    `Scanned: ${new Date().toISOString()}`,
    `Commits: ${total}`,
    `Merge commits: ${merges}`,
    `Tracked files: ${files.split('\0').filter(Boolean).length}`,
    `Shallow clone: ${shallow}`,
  ].join('\n');
}

// A full diff can get pretty big, so let git write it straight to disk.
async function dump(top: string, fd: number, args: string[]) {
  await new Promise<void>((resolve, reject) => {
    const job = spawn('git', ['-C', top, '--no-pager', ...args], {
      stdio: ['ignore', fd, 'pipe'],
    });

    let error = '';

    job.stderr?.on('data', (chunk) => {
      error += chunk.toString();
    });

    job.on('error', reject);
    job.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(error.trim() || 'Could not read history.'));
    });
  });
}

export function startHistory(folder: () => string) {
  let busy = false;

  async function work(line: string) {
    const top = await git(folder(), 'rev-parse', '--show-toplevel');
    const [, mode, ...rest] = line.trim().split(/\s+/);
    const value = rest.join(' ');

    if (mode === 'files') return console.log(await fileActivity(top));
    if (mode === 'people') return console.log(await contributors(top));
    if (mode === 'branches') return console.log(await branches(top));
    if (mode === 'actions') return console.log(await actions(top));

    if (mode === 'local') {
      const status = await git(top, 'status', '--short');
      console.log(status || 'Nothing sitting uncommitted.');
      return;
    }

    if (mode === 'last' && !/^[1-9]\d*$/.test(value)) {
      return console.log('Try /history last 10');
    }

    if ((mode === 'find' || mode === 'search') && !value) {
      return console.log(HISTORY_HELP);
    }

    if (mode && !['find', 'search', 'last'].includes(mode)) {
      return console.log(HISTORY_HELP);
    }

    const logs = path.join(homedir(), 'PushB', 'logs');
    await mkdir(logs, { recursive: true });

    const name = path.basename(top);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(logs, `${name}-${stamp}.log`);
    const output = await open(file, 'wx', 0o600);

    async function section(title: string, text = '') {
      const divider = '='.repeat(60);
      await output.write(`\n${divider}\n${title}\n${divider}\n${text}\n`);
    }

    try {
      console.log(`Reading through ${name}...`);

      await section('REPOSITORY OVERVIEW', await overview(top));

      if (mode === 'find') {
        await section(`FILE HISTORY: ${value}`);
        await dump(top, output.fd, [
          '--literal-pathspecs', 'log', '--follow',
          ...details, '--', value,
        ]);
      } else if (mode === 'search') {
        await section(`SEARCH RESULTS: ${value}`);
        await dump(top, output.fd, [
          'log', '--all', `-S${value}`, ...details,
        ]);
      } else if (mode === 'last') {
        await section(`LAST ${value} COMMITS`);
        await dump(top, output.fd, [
          'log', '--all', `--max-count=${value}`, ...details,
        ]);
      } else {
        await section('CONTRIBUTORS', await contributors(top));
        await section('BRANCHES AND TAGS', await branches(top));
        await section('FILE ACTIVITY', await fileActivity(top));
        await section('LOCAL GIT ACTIVITY', await actions(top));

        await section('COMMIT TIMELINE');
        await dump(top, output.fd, [
          'log', '--all', '--date-order',
          '--format=%H %aI %an %d %s',
        ]);

        await section('UNCOMMITTED FILES');
        await dump(top, output.fd, [
          'status', '--short', '--untracked-files=all',
        ]);

        await section('STAGED CHANGES');
        await dump(top, output.fd, [
          'diff', '--cached', '--stat', '--patch',
          '--no-ext-diff', '--no-textconv',
        ]);

        await section('UNSTAGED CHANGES');
        await dump(top, output.fd, [
          'diff', '--stat', '--patch',
          '--no-ext-diff', '--no-textconv',
        ]);
      }
      console.log(`Saved to ${file}`);
    } finally {
      await output.close();
    }
  }

  function onLine(line: string) {
    if (line.split(/\s+/)[0] !== '/history') return false;

    if (busy) {
      console.log('The last /history is still going.');
      return true;
    }
    busy = true;
    work(line)
      .catch((err) => console.log(`/history stopped: ${why(err)}`))
      .finally(() => {
        busy = false;
      });
    return true;
  }

  return { onLine };
}