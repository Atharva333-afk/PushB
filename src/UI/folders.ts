import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename } from 'node:path';
import { startGraph } from '../commands/graph.js';
import { clean, count } from '../commands/push.js';
import { gh, git, repoName, why } from '../git/repo.js';
import type { App, Key, Section } from './section.js';
import { ago, around, bold, dim, flip, short } from './text.js';

type Entry = { path: string; name: string; files: number; inside: Map<string, Entry> };
type Change = { time: number; who: string };
type Repo = { name: string; pushed: string; path?: string };

function newEntry(path: string, name: string): Entry {
  return { path, name, files: 0, inside: new Map() };
}

function fromHome(path: string) {
  return clean(path.replace(homedir(), '~'));
}

function buildTree(paths: string[]) {
  const root = newEntry('', '');
  for (const path of paths) {
    let folder = root;
    let soFar = '';
    for (const name of path.split('/')) {
      soFar = soFar ? `${soFar}/${name}` : name;
      folder.files++;
      const next = folder.inside.get(name) ?? newEntry(soFar, name);
      folder.inside.set(name, next);
      folder = next;
    }
  }
  return root;
}

function foldersFirst(a: Entry, b: Entry) {
  return Number(b.files > 0) - Number(a.files > 0) || a.name.localeCompare(b.name);
}

function treeRows(folder: Entry, open: Set<string>, lead = ''): { item: Entry; text: string }[] {
  const items = [...folder.inside.values()].sort(foldersFirst);
  return items.flatMap((item, i) => {
    const last = i === items.length - 1;
    const row = { item, text: `${lead}${last ? '╰' : '├'} ${clean(item.name)}${item.files > 0 ? '/' : ''}` };
    if (!open.has(item.path)) return [row];
    return [row, ...treeRows(item, open, `${lead}${last ? ' ' : '│'} `)];
  });
}

async function lastChanges(top: string) {
  const me = await git(top, 'config', 'user.email').catch(() => '');
  const log = await git(top, '-c', 'core.quotePath=false', 'log', '-500', '--name-only', '--format=%x00%ct%x00%ae%x00%an').catch(() => '');
  const changes = new Map<string, Change>();
  const parts = log.split('\0');
  for (let i = 1; i < parts.length; i += 3) {
    const [author = '', ...paths] = parts[i + 2]!.split('\n');
    const change = { time: Number(parts[i]) * 1000, who: parts[i + 1] === me ? 'you' : clean(author) };
    for (let path of paths) {
      while (path && !changes.has(path)) {
        changes.set(path, change);
        path = path.slice(0, Math.max(path.lastIndexOf('/'), 0));
      }
    }
  }
  return changes;
}

async function localCopies(folder: string) {
  const saved = `${homedir()}/.pushtag-sessions`;
  const folders = [folder];
  for (const file of existsSync(saved) ? readdirSync(saved) : []) {
    const found = /^arg=--folder\narg=(.+)$/m.exec(readFileSync(`${saved}/${file}`, 'utf8'));
    if (found) folders.push(found[1]!);
  }

  const copies = new Map<string, string>();
  for (const path of folders) {
    const url = await git(path, 'remote', 'get-url', 'origin').catch(() => '');
    const name = repoName(url);
    if (name && !copies.has(name)) copies.set(name, path);
  }
  return copies;
}

export function createFolders(app: App): Section {
  const graph = startGraph(app.folder);
  const open = new Set<string>();
  let top: string | undefined;
  let tree = newEntry('', '');
  let changes = new Map<string, Change>();
  let branches: string[] = [];
  let repos: Repo[] | undefined;
  let listing = false;
  let picked = '';
  let trouble = '';

  function names() {
    if (listing) return (repos ?? []).map((repo) => repo.name);
    return treeRows(tree, open).map(({ item }) => item.path);
  }

  function pickedIndex() {
    return Math.max(names().indexOf(picked), 0);
  }

  async function loadTree() {
    const folder = app.folder();
    const found = await git(folder, 'rev-parse', '--show-toplevel').catch(() => '');
    if (!found) {
      top = '';
      return;
    }

    const [files, changed, drawn] = await Promise.all([git(found, 'ls-files', '-z'), lastChanges(found), graph.draw(false)]);
    if (folder !== app.folder()) return;
    top = found;
    tree = buildTree([...new Set(files.split('\0').filter(Boolean))]);
    changes = changed;
    branches = drawn.map((line) => line.replace(/\x1b\[(3[2-6]|9\d)m/g, ''));
  }

  async function loadRepos() {
    const [listed, copies] = await Promise.all([
      gh(homedir(), 'api', 'user/repos?sort=pushed&per_page=15', '--jq', '.[] | .full_name + " " + .pushed_at'),
      localCopies(app.folder()),
    ]);
    repos = listed
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [name = '', pushed = ''] = line.split(' ');
        return { name, pushed, path: copies.get(name.toLowerCase()) };
      });
  }

  async function load() {
    try {
      await (listing ? loadRepos() : loadTree());
      trouble = '';
    } catch (err) {
      trouble = clean(why(err).split('\n')[0]!);
    }
  }

  function show(list: boolean) {
    listing = list;
    picked = '';
    trouble = '';
    void load().then(app.redraw);
  }

  function openRepo(path: string) {
    app.openFolder(path);
    top = undefined;
    open.clear();
    show(false);
  }

  async function openTyped(typed: string) {
    const path = typed.replace(/\\(.)/g, '$1').replace(/^~/, homedir());
    const found = await git(path, 'rev-parse', '--show-toplevel').catch(() => '');
    if (found) openRepo(found);
    else app.hint(`${fromHome(path)} is not a git repo.`);
  }

  function highlight(lines: string[], width: number) {
    const now = pickedIndex();
    return lines.map((line, i) => (i === now ? flip(line.padEnd(width)) : line));
  }

  function drawRepos(width: number, height: number) {
    const title = [bold('Your repos'), ''];
    if (!repos) return [...title, dim(trouble || 'Loading...')];
    if (repos.length === 0) return [...title, 'No repos on GitHub yet.'];

    const nameWidth = Math.min(Math.max(...repos.map((repo) => repo.name.length)), width - 22);
    const lines = repos.map(({ name, pushed, path }) => {
      const when = pushed ? ago(Date.parse(pushed)) : '';
      return ` ${short(name, nameWidth).padEnd(nameWidth)}  ${when.padStart(4)}  ${path ? fromHome(path) : ''}`;
    });
    const tip = dim(trouble || 'Enter opens your local copy. Esc goes back.');
    return [...title, ...around(highlight(lines, width), pickedIndex(), height - 4), '', tip];
  }

  function drawTree(width: number, height: number) {
    if (top === undefined) return [bold('Folders'), '', dim(trouble || 'Loading...')];
    if (!top) return [bold('Folders'), '', 'Not a git repo. Open one like: open ~/code/my-app'];

    const rows = treeRows(tree, open);
    const nameWidth = Math.min(Math.max(20, ...rows.map(({ text }) => text.length)), width - 28);
    const lines = rows.map(({ item, text }) => {
      const change = changes.get(item.path);
      const files = item.files > 0 ? count(item.files, 'file') : '';
      const when = change ? ago(change.time) : '';
      const who = short(change?.who ?? '', width - nameWidth - 20);
      return `${short(text, nameWidth).padEnd(nameWidth)}  ${files.padEnd(10)}${when.padStart(4)}  ${who}`;
    });
    if (lines.length === 0) lines.push('No files in git yet.');

    const roomForBranches = height - branches.length >= 11;
    const below = roomForBranches ? ['', bold('Branches'), ...branches] : [];
    return [
      `${bold('Folders')}   ${clean(basename(top))}   ${dim(fromHome(top))}`,
      '',
      ...around(highlight(lines, width), pickedIndex(), height - 4 - below.length),
      ...below,
      '',
      dim(trouble || 'Enter opens a folder. Type repos for your other repos.'),
    ];
  }

  function draw(width: number, height: number) {
    const rows = listing ? drawRepos(width, height) : drawTree(width, height);
    return rows.slice(0, height);
  }

  function onLine(line: string) {
    const [, word, rest = ''] = /^(\S*)\s*(.*)$/.exec(line.trim()) ?? [];
    if (word === 'repos' && !rest) show(true);
    else if (word === 'open' && rest) void openTyped(rest);
    else if (word === 'open') app.hint('Which folder? Like: open ~/code/my-app');
    else return false;
    return true;
  }

  function onEnter() {
    const now = pickedIndex();
    if (listing) {
      const repo = repos?.[now];
      if (repo?.path) openRepo(repo.path);
      else if (repo) app.hint(`No known copy on this Mac. Run gh repo clone ${repo.name}, then type open and its folder.`);
      return;
    }

    const item = treeRows(tree, open)[now]?.item;
    if (!item || item.files === 0) return;
    if (open.has(item.path)) open.delete(item.path);
    else open.add(item.path);
  }

  function onKey(key: Key) {
    if (key === 'back' && !listing) return false;
    if (key === 'back') show(false);
    if (key === 'enter') onEnter();
    if (key === 'up') picked = names()[Math.max(pickedIndex() - 1, 0)] ?? '';
    if (key === 'down') picked = names()[Math.min(pickedIndex() + 1, names().length - 1)] ?? '';
    return true;
  }

  return { draw, load, onLine, onKey };
}
