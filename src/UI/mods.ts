import { basename } from 'node:path';
import { contributors, fileActivity } from '../commands/history.js';
import { fit } from './panel.js';
import { clean, count } from '../commands/push.js';
import { changes, git, why } from '../git/repo.js';
import type { App, Key, Section } from './section.js';
import { ago, around, bold, dim, flip, red, short } from './text.js';

const DAYS = 14;
const COMMITS = 300;
const LINES = 2000;
const LANES: Record<string, string> = { '|': '│', '/': '╱', '\\': '╲', _: '─' };
const BARS = '·▂▃▄▅▆▇█';

type Commit = { hash: string; label: string; title: string; who: string; when: number };
type Row = { lanes: string; commit?: Commit };
type Person = { name: string; days: number[]; total: number };
type View = { title: string; lines: string[]; scroll: number };

function cell(text: string, width: number) {
  return fit(short(text, width), width);
}

function widest(texts: string[]) {
  return Math.max(0, ...texts.map((text) => [...text].length));
}

function problem(err: unknown) {
  return red(clean(why(err).split('\n')[0]!));
}

function toLines(text: string) {
  const lines = text.split('\n', LINES + 1).map((line) => clean(line.slice(0, 500).replace(/\t/g, '  ')));
  if (lines.length > LINES) lines[LINES] = `Too long to show here, these are the first ${LINES} lines.`;
  return lines;
}

function paintDiff(lines: string[]) {
  const rows: string[] = [];
  let header = true;
  for (const line of lines) {
    if (line.startsWith('@@')) header = false;
    if (line.startsWith('diff --git ')) {
      header = true;
      rows.push('', line);
    } else if (header) {
      if (/^$|^(index|---|\+\+\+) /.test(line)) continue;
      rows.push(line.replace(/^(\d+)  (\d+)  /, '+$1 -$2  ').replace(/^-  -  /, 'binary  '));
    } else if (line.startsWith('+')) {
      rows.push(bold(line));
    } else {
      rows.push(line.startsWith('-') ? dim(line) : line);
    }
  }
  return rows;
}

function branchNames(refs: string[], all: string[]) {
  const names: string[] = [];
  for (const ref of refs) {
    const name = ref.replace(/^(HEAD -> )?refs\/(heads|remotes\/origin|remotes)\//, '');
    const onGitHub = `refs/remotes/origin/${name}`;
    if (ref.startsWith('HEAD -> ')) {
      names.push(`${name} ◂ you`);
    } else if (ref.startsWith('refs/remotes/')) {
      const yours = refs.includes(`HEAD -> refs/heads/${name}`);
      if (!yours && !ref.endsWith('/HEAD')) names.push(name);
    } else if (ref.startsWith('refs/heads/') && !refs.includes(onGitHub)) {
      names.push(all.includes(onGitHub) ? `${name} (yours)` : name);
    }
  }
  return clean(names.join(', '));
}

function countDays(log: string, nameOf: (author: string, email: string) => string) {
  const people = new Map<string, Person>();
  for (const line of log.split('\n').filter(Boolean)) {
    const [author = '', email = '', when = ''] = line.split('\0');
    const name = nameOf(author, email);
    const person = people.get(name) ?? { name, days: Array<number>(DAYS).fill(0), total: 0 };
    const daysAgo = Math.floor((Date.now() / 1000 - Number(when)) / 86400);
    const day = DAYS - 1 - Math.min(Math.max(daysAgo, 0), DAYS - 1);
    person.days[day]!++;
    person.total++;
    people.set(name, person);
  }
  return [...people.values()].sort((a, b) => b.total - a.total);
}

async function readHistory(folder: string) {
  const top = await git(folder, 'rev-parse', '--show-toplevel').catch(() => '');
  if (!top) throw new Error(`${folder} is not a git repo.`);

  const repo = clean(basename(top));
  const first = await git(top, 'rev-list', '--max-parents=0', 'HEAD').catch(() => '');
  if (!first) return { repo, rows: [], people: [] };

  const related = first.split('\n').map((hash) => `--contains=${hash}`);
  const newest = ['--sort=-committerdate', '--count=500', '--format=%(refname)'];
  const listed = await git(top, 'for-each-ref', ...newest, ...related, 'refs/heads', 'refs/remotes');
  const refs = listed.split('\n').filter(Boolean);

  const format = '--format=%x00%H%x00%p%x00%D%x00%s%x00%an%x00%ae%x00%ct';
  const [me, log, recent] = await Promise.all([
    git(top, 'config', 'user.email').catch(() => ''),
    git(top, 'log', '--graph', '--no-color', '--topo-order', `-n${COMMITS}`, '--decorate=full', format, 'HEAD', ...refs, '--'),
    git(top, 'log', `--since=${DAYS}.days`, '--format=%an%x00%ae%x00%ct', 'HEAD', ...refs, '--'),
  ]);
  const nameOf = (author: string, email: string) => (email === me ? 'you' : clean(author).split(' ')[0]!);

  const rows = log.split('\n').map((line): Row => {
    const [shape = '', hash, parents = '', at = '', title = '', author = '', email = '', when = ''] = line.split('\0');
    const dot = parents.includes(' ') ? '◆' : '●';
    const lanes = shape.trimEnd().replace(/[*|/\\_]/g, (mark) => LANES[mark] ?? dot);
    if (!hash) return { lanes };

    const label = branchNames(at.split(', '), refs);
    return { lanes, commit: { hash, label, title: clean(title), who: nameOf(author, email), when: Number(when) * 1000 } };
  });
  return { repo, rows, people: countDays(recent, nameOf) };
}

export function createChanges(app: App): Section {
  let folder = '';
  let repo = '';
  let trouble = '';
  let rows: Row[] | undefined;
  let people: Person[] = [];
  let picked = '';
  let view: View | undefined;

  function commits() {
    return (rows ?? []).flatMap((row) => row.commit ?? []);
  }

  function current() {
    const list = commits();
    return list.find((commit) => commit.hash === picked) ?? list[0];
  }

  async function load() {
    const from = app.folder();
    if (from !== folder) {
      folder = from;
      rows = undefined;
      view = undefined;
      people = [];
      repo = '';
      picked = '';
      trouble = '';
    }

    try {
      const found = await readHistory(from);
      if (from !== app.folder()) return;
      ({ repo, rows, people } = found);
      trouble = '';
    } catch (err) {
      trouble = problem(err);
    }
  }

  function open(title: string, find: () => Promise<string[]>) {
    const next: View = { title, lines: [dim('Loading...')], scroll: 0 };
    view = next;
    void find()
      .catch((err) => [problem(err)])
      .then((lines) => {
        next.lines = lines;
        app.redraw();
      });
  }

  async function diff(...args: string[]) {
    return toLines(await git(folder, ...args, '--patch', '--no-color', '--no-ext-diff', '--no-textconv'));
  }

  async function showCommit({ hash, who, when }: Commit) {
    const lines = await diff('show', '--format=', '--numstat', '--diff-merges=first-parent', hash);
    return [`${who}  ${ago(when)}  ${dim(hash.slice(0, 7))}`, '', ...paintDiff(lines)];
  }

  async function showLocal() {
    const [list, lines] = await Promise.all([changes(folder), diff('diff', 'HEAD')]);
    if (list.length === 0) return ['Nothing sitting uncommitted.'];
    return [...list.map(({ path, what }) => `${what.padEnd(8)}  ${clean(path)}`), ...paintDiff(lines)];
  }

  async function showPeople() {
    return toLines(await contributors(folder)).map((line) => line.trim());
  }

  function onLine(line: string) {
    if (line === 'files') open(line, async () => toLines(await fileActivity(folder)));
    else if (line === 'people') open(line, showPeople);
    else if (line === 'local') open(line, showLocal);
    else return false;
    return true;
  }

  function onKey(key: Key) {
    if (key === 'back') {
      const wasOpen = view !== undefined;
      view = undefined;
      return wasOpen;
    }

    const step = key === 'up' ? -1 : 1;
    if (view) {
      if (key !== 'enter') view.scroll += step * 3;
      return true;
    }

    const commit = current();
    if (!commit) return true;
    const list = commits();
    if (key === 'enter') open(commit.title, () => showCommit(commit));
    else picked = (list[list.indexOf(commit) + step] ?? commit).hash;
    return true;
  }

  function peopleRows(width: number, most: number) {
    if (people.length === 0) return [dim(`No commits in the last ${DAYS} days.`)];

    const nameWidth = Math.min(widest(people.map(({ name }) => name)), 8);
    const lines = people.slice(0, most).map(({ name, days, total }) => {
      const busiest = Math.max(...days);
      const bars = days.map((n) => BARS[Math.ceil((n / busiest) * 7)]);
      return `${cell(name, nameWidth)}  ${bars.join(width < 70 ? '' : ' ')}   ${count(total, 'commit')}, ${DAYS} days`;
    });
    if (people.length > most) lines.push(dim(`and ${people.length - most} more, type people`));
    return lines;
  }

  function commitRows(all: Row[], width: number) {
    const list = commits();
    const chosen = current();
    const lanesWidth = Math.min(widest(all.map((row) => row.lanes)), Math.floor(width / 4));
    const labelWidth = Math.min(widest(list.map((commit) => commit.label)), width < 70 ? 12 : 22);
    const whoWidth = Math.min(widest(list.map((commit) => commit.who)), 8);
    const room = Math.max(width - lanesWidth - labelWidth - whoWidth - 11, 1);
    const titleWidth = Math.min(widest(list.map((commit) => commit.title)), room);

    return all.map(({ lanes, commit }) => {
      const start = cell(lanes, lanesWidth);
      if (!commit) return start;
      const label = cell(commit.label, labelWidth);
      const rest = `${cell(commit.title, titleWidth)}  ${cell(commit.who, whoWidth)}  ${ago(commit.when).padStart(4)} `;
      return commit === chosen ? flip(`${start} ${label}  ${rest}`) : `${start} ${bold(label)}  ${rest}`;
    });
  }

  function drawView({ title, lines, scroll }: View, height: number) {
    const shown = lines.slice(scroll, scroll + height - 4);
    return [`${bold('History')}   ${title}`, '', ...shown, '', dim('Up and down scroll. Esc goes back.')];
  }

  function drawCommits(width: number, height: number) {
    const title = [`${bold('History')}   ${repo}`, ''];
    if (trouble) return [...title, trouble];
    if (!rows) return [...title, dim('Loading...')];
    if (rows.length === 0) return [...title, 'No commits yet.'];

    const above = [...title, ...peopleRows(width, height < 20 ? 1 : 5), ''];
    const chosen = current();
    const at = rows.findIndex((row) => row.commit === chosen);
    const shown = around(commitRows(rows, width), at, Math.max(height - above.length - 2, 1));
    return [...above, ...shown, '', dim('Enter shows the change. Type files, people or local.')];
  }

  function draw(width: number, height: number) {
    if (!view) return drawCommits(width, height).slice(0, height);

    const last = Math.max(view.lines.length - Math.max(height - 4, 1), 0);
    view.scroll = Math.min(Math.max(view.scroll, 0), last);
    return drawView(view, height).slice(0, height);
  }

  return { draw, load, onLine, onKey };
}