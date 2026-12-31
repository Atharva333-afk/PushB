import { execFile } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

export type Change = { path: string; what: string };

export function hide(text: string) {
  return text
    .replace(/(https?:\/\/)[^/\s@]+@/g, '$1***@')
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{40,})/g, '***');
}

export function why(err: unknown) {
  const { stderr, message } = err as Error & { stderr?: string };
  return hide((stderr || message).trim());
}

function gitFolder() {
  return (process.env.PATH ?? '').split(':').find((folder) => existsSync(`${folder}/git`));
}

function start(folder: string, args: string[], input = '', extra: Record<string, string> = {}) {
  const found = gitFolder();
  const job = run(found ? `${found}/git` : 'git', ['-C', folder, ...args], {
    maxBuffer: 50 * 1024 * 1024,
    timeout: args[0] === 'fetch' ? 30_000 : 0,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      SSH_ASKPASS: process.env.SSH_ASKPASS ?? '/usr/bin/false',
      SSH_ASKPASS_REQUIRE: 'force',
      LC_MESSAGES: 'C',
      ...extra,
    },
  });
  // git can finish before it reads its input, and writing to it then is an error
  job.child.stdin?.on('error', () => {});
  job.child.stdin?.end(input);
  return job;
}

export async function git(folder: string, ...args: string[]) {
  return (await start(folder, args)).stdout.trim();
}

export async function gh(folder: string, ...args: string[]) {
  const { stdout } = await run('gh', args, { cwd: folder, timeout: 30_000, maxBuffer: 50 * 1024 * 1024 });
  return stdout.trim();
}

export function repoName(url: string) {
  const parts = url.replace(/(\.git)?\/*$/, '').split(/[/:]/);
  return parts.slice(-2).join('/').toLowerCase();
}

export async function changes(top: string): Promise<Change[]> {
  const { stdout } = await start(top, ['status', '--porcelain=v1', '--no-renames', '-z']);
  return stdout
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const code = entry.slice(0, 2);
      let what = 'changed';
      if (code === '??' || code.includes('A')) what = 'new';
      else if (code.includes('D')) what = 'deleted';
      if (code.includes('U') || code === 'AA' || code === 'DD') what = 'conflict';
      return { path: entry.slice(3), what };
    });
}

export async function compare(top: string, remote: string, branch: string) {
  const theirs = `${remote}/${branch}`;
  const head = await git(top, 'rev-parse', '--verify', '--quiet', 'HEAD').catch(() => '');
  const onRemote = (await git(top, 'rev-parse', '--verify', '--quiet', `refs/remotes/${theirs}`).catch(() => '')) !== '';

  let ahead: string[] = [];
  let behind = 0;
  if (head) {
    const range = onRemote ? [`${theirs}..HEAD`] : ['HEAD', '--not', `--remotes=${remote}`];
    ahead = (await git(top, 'log', '--format=%h %s', ...range)).split('\n').filter(Boolean);
    if (onRemote) behind = Number(await git(top, 'rev-list', '--count', `HEAD..${theirs}`));
  }
  return { head, theirs, onRemote, ahead, behind };
}

export async function commit(top: string, paths: string[], message: string) {
  const fromInput = ['--pathspec-from-file=-', '--pathspec-file-nul'];
  const { stdout } = await start(top, ['diff', '--cached', '--name-only', '--diff-filter=D', '-z']);
  const deleted = stdout.split('\0');
  const kept = paths.filter((path) => !deleted.includes(path)).join('\0');
  const dropped = paths.filter((path) => deleted.includes(path)).join('\0');

  const head = await git(top, 'rev-parse', '--verify', '--quiet', 'HEAD').catch(() => '');
  const index = await git(top, 'rev-parse', '--path-format=absolute', '--git-path', 'pushb-index');
  const env = { GIT_INDEX_FILE: index };
  try {
    await start(top, ['read-tree', `--index-output=${index}`, ...(head ? ['-m', 'HEAD'] : ['--empty'])]);
    if (kept) await start(top, ['--literal-pathspecs', 'add', ...fromInput], kept, env);
    if (dropped) await start(top, ['--literal-pathspecs', 'rm', '--cached', '--quiet', ...fromInput], dropped, env);
    await start(top, ['commit', '--quiet', '-m', message], '', env);
  } finally {
    rmSync(index, { force: true });
  }
  if (kept) await start(top, ['--literal-pathspecs', 'add', ...fromInput], kept);
}

export async function clashes(top: string, theirs: string) {
  try {
    await git(top, 'merge-tree', '--write-tree', '--name-only', '-z', 'HEAD', theirs);
    return [];
  } catch (err) {
    const { code, stdout } = err as { code: number; stdout: string };
    if (code !== 1) throw err;
    const parts = stdout.split('\0');
    return parts.slice(1, parts.indexOf('', 1));
  }
}

export async function merge(top: string, theirs: string) {
  const safe = ['-c', 'core.hooksPath=/dev/null', '-c', 'merge.autoStash=false'];
  try {
    await git(top, ...safe, 'merge', '--no-edit', '--no-overwrite-ignore', '--quiet', theirs);
  } catch (err) {
    await git(top, 'merge', '--abort').catch(() => {});
    throw err;
  }
}

export async function guard(top: string, remote: string, head: string) {
  const file = fileURLToPath(import.meta.url).replace(/repo(\.[jt]s)$/, 'gaurd$1');
  const env = { ...process.env, PATH: `${gitFolder() ?? '/usr/bin'}:${process.env.PATH}` };
  const job = run(process.execPath, [...process.execArgv, file, remote], { cwd: top, env });
  job.child.stdin?.end(`HEAD ${head} HEAD ${head}\n`);
  await job;
}

export async function push(top: string, remote: string, branch: string, link: boolean, say: (line: string) => void) {
  const ref = `refs/heads/${branch}`;
  const args = ['push', '--progress', ...(link ? ['--set-upstream'] : []), remote, `${ref}:${ref}`];
  const job = start(top, args);

  let rest = '';
  job.child.stderr?.on('data', (chunk) => {
    const lines = (rest + chunk).split(/[\r\n]+/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      if (/done\.$|^remote: \S/.test(line)) say(`  ${hide(line)}`);
    }
  });
  await job;
}