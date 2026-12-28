import { pack } from '../UI/panel.js';
import { clean } from './push.js';
import { git, why } from '../git/repo.js';

export const GRAPH_HELP = '  /graph                show or hide a live picture of every branch';

const SHADES = ['36', '35', '34', '33', '96', '95'];
const FORMAT = '%(refname)%00%(objectname)%00%(authorname)%00%(authoremail)%00%(committerdate:unix)';

type Tip = { hash: string; who: string; when: number };
type Row = { name: string; tip: Tip; notes: string[] };

const paint = (code: string, text: string) => `\x1b[${code}m${text}\x1b[0m`;
const NEW = paint('7', ' new ');
const ON_GITHUB = paint('2', 'on GitHub');

function shade(name: string) {
  const sum = [...name].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  return SHADES[sum % SHADES.length]!;
}

function ago(when: number) {
  const seconds = Date.now() / 1000 - when;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function startGraph(folder: () => string) {
  let on = false;
  let timer: NodeJS.Timeout | undefined;
  let last = Promise.resolve();
  let known: Map<string, string> | undefined;
  let fresh = new Set<string>();
  let trouble = '';

  function show(lines: string[]) {
    process.stdout.write(pack(on ? lines : []));
  }

  async function draw(pushed: boolean): Promise<string[]> {
    const top = await git(folder(), 'rev-parse', '--show-toplevel').catch(() => '');
    if (!top) return [`${folder()} is not a git repo, so there is nothing to draw.`];

    const remotes = (await git(top, 'remote')).split('\n').filter(Boolean);
    const remote = remotes.includes('origin') ? 'origin' : remotes[0];
    if (!remote) return ['This repo is not connected to GitHub yet. Type /push to connect it.'];

    if (pushed) {
      trouble = '';
      await git(top, 'fetch', '--quiet', '--prune', remote).catch((err) => {
        trouble = `Could not reach GitHub, so this is what this Mac saw last. (${why(err).split('\n')[0]})`;
      });
    }

    const me = await git(top, 'config', 'user.email').catch(() => '');
    const mine = new Map<string, Tip>();
    const theirs = new Map<string, Tip>();
    const listed = await git(top, 'for-each-ref', `--format=${FORMAT}`, 'refs/heads', `refs/remotes/${remote}`);
    for (const ref of listed.split('\n').filter(Boolean)) {
      const [path = '', hash = '', author = '', email = '', when = ''] = ref.split('\0');
      const tip = { hash, who: email === `<${me}>` ? 'you' : clean(author), when: Number(when) };
      if (path.startsWith('refs/heads/')) mine.set(path.replace('refs/heads/', ''), tip);
      else if (!path.endsWith('/HEAD')) theirs.set(path.replace(`refs/remotes/${remote}/`, ''), tip);
    }

    if (pushed) {
      const before = known;
      known = new Map([...theirs].map(([name, tip]) => [name, tip.hash]));
      fresh = new Set(before ? [...theirs.keys()].filter((name) => before.get(name) !== theirs.get(name)?.hash) : []);
    }

    const pointer = await git(top, 'symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`).catch(() => '');
    const base = pointer.replace(`${remote}/`, '') || 'main';
    const trunk = theirs.get(base);
    const branch = await git(top, 'symbolic-ref', '--quiet', '--short', 'HEAD').catch(() => '');

    const newest = (name: string) => Math.max(mine.get(name)?.when ?? 0, theirs.get(name)?.when ?? 0);
    const rank = (name: string) => (name === branch ? Infinity : newest(name));
    const names = [...new Set([...mine.keys(), ...theirs.keys()])].sort((a, b) => rank(b) - rank(a));

    const lanes: Row[] = [];
    let root = trunk && { name: base, tip: trunk, notes: fresh.has(base) ? [NEW, ON_GITHUB] : [ON_GITHUB] };
    let more = 0;
    for (const name of names) {
      if (lanes.length >= 6 && name !== base) {
        more++;
        continue;
      }

      const local = mine.get(name);
      const pushedTip = theirs.get(name);
      let ahead = 0;
      let behind = 0;
      if (local && pushedTip && local.hash !== pushedTip.hash) {
        const counts = await git(top, 'rev-list', '--left-right', '--count', `${local.hash}...${pushedTip.hash}`);
        [ahead = 0, behind = 0] = counts.split('\t').map(Number);
      }
      const tip = local && (!pushedTip || ahead > 0) ? local : pushedTip!;
      const extra = trunk && name !== base ? Number(await git(top, 'rev-list', '--count', `${trunk.hash}..${tip.hash}`)) : 0;

      const notes: string[] = [];
      if (name === branch) notes.push(paint('1', 'you are here'));
      if (fresh.has(name) && tip === pushedTip) notes.push(NEW);
      if (!pushedTip) notes.push(paint('32', '↑ not pushed'));
      if (ahead > 0) notes.push(paint('32', `↑ ${ahead} to push`));
      if (behind > 0) notes.push(paint('31', `↓ ${behind} to pull`));
      if (trunk && name !== base) notes.push(extra > 0 ? `${extra} ahead of ${base}` : `same as ${base}`);

      if (name === base && trunk && ahead === 0) root = { name, tip, notes };
      else if (!trunk || name === base || name === branch || extra > 0) lanes.push({ name, tip, notes });
    }

    const all = root ? [...lanes, root] : lanes;
    if (all.length === 0) return ['No commits yet, so there is nothing to draw.'];

    const wide = Math.max(...all.map((row) => row.name.length));
    const whoWide = Math.min(Math.max(...all.map((row) => row.tip.who.length)), 14);
    const text = ({ name, tip, notes }: Row) => {
      const who = tip.who.slice(0, 14).padEnd(whoWide);
      return [paint(shade(name), name.padEnd(wide)), who, ago(tip.when).padEnd(8), notes.join(' · ')].join('  ');
    };

    const lines = lanes.map((row, i) => {
      const above = lanes.slice(0, i).map((lane) => paint(shade(lane.name), '│ '));
      return `${above.join('')}${paint(shade(row.name), '●')} ${'  '.repeat(lanes.length - i - 1)}${text(row)}`;
    });
    if (root) {
      if (lanes.length === 1) lines.push(paint('2', '│'));
      if (lanes.length > 1) lines.push(paint('2', `├${'─┴'.repeat(lanes.length - 2)}─╯`));
      lines.push(`${paint(shade(root.name), '●')} ${'  '.repeat(Math.max(lanes.length - 1, 0))}${text(root)}`);
    }
    if (more > 0) lines.push(paint('2', `and ${more} more, type /status to list them`));
    if (trouble) lines.push(paint('2', trouble));
    return lines;
  }

  function redraw(pushed = true) {
    if (!on) return;
    last = last.then(() => draw(pushed)).then(show).catch((err) => show([`/graph stopped: ${why(err)}`]));
  }

  function onLine(line: string) {
    if (line !== '/graph') return false;

    on = !on;
    if (on) {
      console.log('Drawing every branch. It redraws when someone pushes. Type /graph again to hide it.');
      timer = setInterval(() => redraw(false), 60_000);
      redraw();
    } else {
      console.log('Graph hidden.');
      clearInterval(timer);
      show([]);
    }
    return true;
  }

  return { onLine, redraw, draw };
}