import { basename } from 'node:path';
import { clean, count } from '../commands/push.js';
import { changes, clashes, compare, gh, git, hide, why } from '../git/repo.js';
import type { App, Key, Section } from './section.js';
import { around, bold, dim, flip, red, short, wrap } from './text.js';

const HEADING = 'Pulls and syncs';
const FIELDS = 'number,title,author,headRefName,baseRefName,statusCheckRollup,body,url,changedFiles,files';
const FINE = ['SUCCESS', 'NEUTRAL', 'SKIPPED'];
const WAITING = ['PENDING', 'EXPECTED'];

type Check = { state?: string; conclusion?: string };
type Pull = {
  number: number;
  title: string;
  author: { login: string };
  headRefName: string;
  baseRefName: string;
  statusCheckRollup: Check[];
  body: string;
  url: string;
  changedFiles: number;
  files: { path: string; additions: number; deletions: number }[];
};

export function checks(list: Check[]) {
  if (list.length === 0) return 'no checks';
  const results = list.map((check) => check.conclusion || check.state || 'PENDING');
  if (results.some((result) => !FINE.includes(result) && !WAITING.includes(result))) return 'checks fail';
  if (results.some((result) => WAITING.includes(result))) return 'checks running';
  return 'checks pass';
}

function firstLine(err: unknown) {
  return clean(why(err).split('\n')[0]!);
}

function ghTrouble(err: unknown) {
  const { code } = err as { code?: string | number };
  if (code === 'ENOENT') return 'needs the GitHub CLI, get it from https://cli.github.com';
  if (code === 4) return 'not signed in, type gh auth login in a terminal';
  return firstLine(err);
}

function names(paths: string[]) {
  const list = paths.map(clean).join(', ');
  return paths.length > 1 ? `${paths.length} files: ${list}` : list;
}

async function findRemote(top: string, branch: string) {
  const remotes = (await git(top, 'remote')).split('\n').filter(Boolean);
  const chosen = await git(top, 'config', `branch.${branch}.remote`).catch(() => '');
  if (remotes.includes(chosen)) return chosen;
  if (remotes.includes('origin')) return 'origin';
  if (remotes[0]) return remotes[0];
  throw new Error('This repo is not connected to GitHub yet. Type push to connect it.');
}

async function findClash(top: string, theirs: string, ahead: string[], left: string[], people: string[]) {
  const ref = `refs/remotes/${theirs}`;
  const start = await git(top, 'merge-base', 'HEAD', ref).catch(() => '');
  if (!start) return `your repo and ${theirs} do not start from the same commit`;

  const changed = (await git(top, 'diff', '--name-only', '--no-renames', '-z', `HEAD...${ref}`)).split('\0');
  const files = new Set(left.filter((path) => changed.includes(path)));
  if (ahead.length > 0) {
    for (const path of await clashes(top, ref)) files.add(path);
  }
  if (files.size === 0) return '';

  const both = people.length === 1 ? `you and ${people[0]} both` : 'both sides';
  return `${names([...files])}, ${both} changed ${files.size > 1 ? 'them' : 'it'}`;
}

async function look(folder: string) {
  const top = await git(folder, 'rev-parse', '--show-toplevel').catch(() => '');
  if (!top) throw new Error(`${folder} is not a git repo. Type /push and the folder of your repo, like /push ~/code/my-app`);
  const branch = await git(top, 'symbolic-ref', '--quiet', '--short', 'HEAD').catch(() => '');
  if (!branch) throw new Error('You are not on a branch. Make one with: git switch -c my-branch');

  const remote = await findRemote(top, branch);
  const offline = await git(top, 'fetch', '--quiet', remote).catch(firstLine);
  const { theirs, onRemote, ahead, behind } = await compare(top, remote, branch);
  const left = (await changes(top)).map((change) => change.path);
  const url = await git(top, 'remote', 'get-url', remote);
  const main = await git(top, 'symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`).catch(() => '');

  const incoming: string[] = [];
  const authors = new Set<string>();
  let clash = '';
  if (behind > 0) {
    const log = await git(top, 'log', '--format=%h  %s%x00%an', `HEAD..refs/remotes/${theirs}`);
    for (const row of log.split('\n')) {
      const [title = '', author = ''] = row.split('\0');
      incoming.push(title);
      authors.add(clean(author));
    }
    clash = await findClash(top, theirs, ahead, left, [...authors]);
  }

  const people = [...authors];
  return { top, branch, remote, url, theirs, onRemote, ahead, left, incoming, people, clash, offline, isMain: main === theirs };
}

async function pull(folder: string) {
  const { top, theirs, remote, ahead, incoming, people, offline } = await look(folder);
  if (incoming.length === 0) return offline ? `Could not reach ${remote}. Nothing pulled.` : 'Nothing to pull.';
  if (ahead.length > 0) return 'Nothing pulled, you both have new commits. Type push, it merges theirs into yours first.';

  const safe = ['-c', 'core.hooksPath=/dev/null', '-c', 'merge.autoStash=false'];
  try {
    await git(top, ...safe, 'merge', '--ff-only', '--no-overwrite-ignore', '--quiet', `refs/remotes/${theirs}`);
  } catch (err) {
    const inTheWay = why(err).match(/^\t.+$/gm);
    if (!inTheWay) throw err;
    return `Nothing pulled. Commit or move these first: ${inTheWay.map(clean).join(', ')}`;
  }
  return `Pulled ${count(incoming.length, 'commit')} from ${people.join(', ')}.`;
}

export function createPulls(app: App): Section {
  let folder = '';
  let sync: Awaited<ReturnType<typeof look>> | undefined;
  let trouble = '';
  let pulls: Pull[] = [];
  let pullsTrouble = '';
  let github = '';
  let picked = 0;
  let opened: Pull | undefined;
  let scroll = 0;
  let pulling = false;

  async function load() {
    const from = app.folder();
    if (from !== folder) {
      folder = from;
      sync = undefined;
      opened = undefined;
      trouble = '';
      picked = 0;
    }

    const [found, list, login] = await Promise.allSettled([
      look(from),
      gh(from, 'pr', 'list', '--json', FIELDS),
      gh(from, 'api', 'user', '--jq', '.login'),
    ]);
    if (from !== app.folder()) return;

    sync = found.status === 'fulfilled' ? found.value : undefined;
    trouble = found.status === 'rejected' ? why(found.reason) : '';
    pulls = list.status === 'fulfilled' ? JSON.parse(list.value) : [];
    pullsTrouble = list.status === 'rejected' ? ghTrouble(list.reason) : '';
    github = login.status === 'fulfilled' ? `signed in as ${login.value}` : ghTrouble(login.reason);
    picked = Math.max(Math.min(picked, pulls.length - 1), 0);
  }

  async function startPull() {
    if (pulling) return app.hint('The last pull is still going.');
    pulling = true;
    app.hint('Pulling...');
    const result = await pull(app.folder()).catch((err) => `Nothing pulled. ${firstLine(err)}`);
    await load();
    pulling = false;
    app.hint(result);
    app.redraw();
  }

  function onLine(line: string) {
    if (line === 'push' || line === 'pr') app.send(`/${line}`);
    else if (line === 'pull') void startPull();
    else return false;
    return true;
  }

  function pullRows(width: number) {
    if (pullsTrouble) return [` ${pullsTrouble}`];
    if (pulls.length === 0) return [' None open.'];

    const table = pulls.map((one) => {
      const row = [`#${one.number}`, one.title];
      if (width >= 70) row.push(short(one.author.login, 16));
      if (width >= 90) row.push(short(`${one.headRefName} → ${one.baseRefName}`, 24));
      row.push(checks(one.statusCheckRollup));
      return row.map(clean);
    });

    const sizes = table[0]!.map((_, i) => Math.max(...table.map((row) => row[i]!.length)));
    let others = -1;
    sizes.forEach((size, i) => {
      others += i === 1 ? 3 : size + 3;
    });
    sizes[1] = Math.max(Math.min(sizes[1]!, width - others), 1);

    return table.map((row, i) => {
      const cells = row.map((text, at) => short(text, sizes[at]!).padEnd(sizes[at]!));
      if (i === picked) return flip(` ${cells.join('   ')} `);
      const last = cells.pop()!;
      cells.push(last.startsWith('checks fail') ? red(last) : last);
      return ` ${cells.join('   ')}`;
    });
  }

  function drawOpened(one: Pull, width: number, height: number) {
    const about = `${one.author.login}   ${one.headRefName} → ${one.baseRefName}   ${checks(one.statusCheckRollup)}`;
    const body = one.body.trim();
    const rows = [bold(`#${one.number}  ${clean(one.title)}`), clean(about), clean(one.url), ''];
    rows.push(...(body ? wrap(body, width) : [dim('No description.')]));
    rows.push('', bold(count(one.changedFiles, 'file')));
    for (const file of one.files) rows.push(` ${clean(file.path)}   +${file.additions} -${file.deletions}`);
    if (one.changedFiles > one.files.length) rows.push(dim(` and ${one.changedFiles - one.files.length} more`));

    scroll = Math.min(scroll, Math.max(rows.length - height + 2, 0));
    return [...rows.slice(scroll, scroll + height - 2), '', dim('Esc goes back.')];
  }

  function connections(url: string) {
    const { ready, hosting, host } = app.live();
    let party = 'not started yet';
    if (ready) party = hosting ? 'hosting' : `joined ${host}`;
    return [
      bold('Connections'),
      ` GitHub  ${github}`,
      ` Remote  ${hide(url).replace(/^https:\/\/|\.git$/g, '')}`,
      ` Party   ${party}`,
    ];
  }

  function draw(width: number, height: number) {
    if (opened) return drawOpened(opened, width, height);
    if (trouble) return [bold(HEADING), '', ...wrap(trouble, width)].slice(0, height);
    if (!sync) return [bold(HEADING), '', dim('Loading...')];

    const { top, branch, remote, url, onRemote, ahead, incoming, people, left, clash, offline, isMain } = sync;

    const toPush: string[] = [];
    if (ahead.length > 0) toPush.push(count(ahead.length, 'commit'));
    if (!onRemote) toPush.push(`${branch} is not on ${remote} yet`);
    const toPull = incoming.length > 0 ? `${count(incoming.length, 'commit')} from ${people.join(', ')}` : 'nothing';

    const warnings: string[] = [];
    if (clash) warnings.push(red(`Will clash   ${short(clash, width - 13)}`));
    if (offline) warnings.push(dim(`Could not reach ${remote}, this is what this Mac saw last time. (${offline})`));

    const hasPull = pulls.some((one) => one.headRefName === branch);
    const words: string[] = [];
    if (ahead.length > 0 || left.length > 0 || !onRemote) words.push('push');
    if (incoming.length > 0) words.push('pull');
    if (!isMain && onRemote && ahead.length === 0 && !hasPull) words.push('pr');
    const tip = words.length > 0 ? [dim(`Type ${words.join(' or ')}.`)] : [];

    let room = height - 6 - warnings.length - tip.length;
    const links = room >= 4 ? connections(url) : [];
    room -= links.length;
    const gap = room >= 4 ? [''] : [];
    room -= gap.length * 4;
    const most = Math.max(Math.floor(room / 3), 0);
    const titles = (rows: string[]) => rows.slice(0, most).map((row) => dim(' '.repeat(13) + clean(row)));

    const above = [
      `${bold(HEADING)}   ${clean(basename(top))}, on ${clean(branch)}`,
      ...gap,
      `To push      ${toPush.join(', ') || 'nothing'}`,
      ...titles(ahead.map((row) => row.replace(' ', '  '))),
      `To pull      ${toPull}`,
      ...titles(incoming),
      `Uncommitted  ${left.length > 0 ? short(names(left), width - 13) : 'nothing'}`,
      ...warnings,
      ...gap,
      bold('Pull requests'),
    ];
    const below = [...gap, ...tip];
    if (links.length > 0) below.unshift(...gap, ...links);
    const list = around(pullRows(width), picked, Math.max(height - above.length - below.length, 1));
    return [...above, ...list, ...below].slice(0, height);
  }

  function onKey(key: Key) {
    if (key === 'back') {
      if (!opened) return false;
      opened = undefined;
      return true;
    }
    if (key === 'enter') {
      opened ??= pulls[picked];
      scroll = 0;
      return true;
    }

    const step = key === 'up' ? -1 : 1;
    if (opened) scroll = Math.max(scroll + step, 0);
    else picked = Math.max(Math.min(picked + step, pulls.length - 1), 0);
    return true;
  }

  return { draw, load, onLine, onKey };
}