import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { playIntro } from './UI/intro.js';
import { live as nothingYet, type Live } from './UI/live.js';
import { unpack } from './UI/panel.js';
import { gh, why } from './git/repo.js';
import { NAMES, showsPictures } from './UI/basicui.js';
import { frame, iconAt, measure, readKeys } from './UI/layout.js';
import { createTeams } from './UI/teams.js';
import { createFolders } from './UI/folders.js';
import { createPulls } from './UI/pulls.js';
import { createChanges } from './UI/mods.js';
import { createProjects } from './UI/projects.js';
import { createMusic } from './UI/music.js';
import type { App, Section } from './UI/section.js';
import { bold, red, wrap } from './UI/text.js';

const AGAIN = 'Press Ctrl+C again to quit.';
const KEY = randomBytes(8).toString('hex');

let live: Live = nothingYet;
let output = '';
let fresh = '';
let input = '';
let hint = '';
let playing = true;
let stopping = false;
let stopped = false;
let graph: string[] = [];
let heldOutput = '';
let heldKeys = '';
let escTimer: NodeJS.Timeout | undefined;
let opened = -1;
let picked = '';
let pictures = false;
let github = false;
let wifi = false;
let shown: string[] = [];

const app: App = {
  live: () => live,
  folder: () => picked || live.folder || process.env.PUSHB_FROM || process.cwd(),
  openFolder(path) {
    picked = path;
    if (live.ready) say(`/folder ${path}`);
    void refresh();
  },
  send(line) {
    if (live.ready) say(line);
    else app.hint(`Once you are in a party, press Esc and type ${line}.`);
  },
  hint(text) {
    hint = text;
    draw();
  },
  redraw: draw,
};

const sections: (Section | undefined)[] = [
  createTeams(app),
  createFolders(app),
  createPulls(app),
  createChanges(app),
  undefined,
  createProjects(app),
  createMusic(app),
];
const loading = new Set<Section>();
const again = new Set<Section>();
const failed = new Map<Section, string>();

async function refresh() {
  const section = sections[opened];
  if (!section?.load) return;
  again.add(section);
  if (loading.has(section)) return;

  loading.add(section);
  while (again.delete(section)) {
    try {
      await section.load();
      failed.delete(section);
    } catch (err) {
      failed.set(section, why(err));
    }
    draw();
  }
  loading.delete(section);
}

function open(index: number) {
  opened = index;
  fresh = '';
  void refresh();
}

function home(width: number, height: number) {
  const lines = graph.slice(0, Math.max(Math.floor(height / 2) - 2, 0));
  const branches = lines.length > 0 ? [bold('Branches'), ...lines, ''] : [];
  return [...branches, ...wrap(output, width).slice(branches.length - height)];
}

function inside(section: Section, width: number, height: number) {
  const log = (live.ready && !live.asking ? fresh : output).trimEnd();
  const most = Math.max(Math.floor(height / 3) - 1, 1);
  const tail = log ? ['', ...wrap(log, width).slice(-most)] : [];
  const error = failed.get(section);
  const top = error ? [red(error)] : [];
  const room = height - tail.length;

  const rows = [...top, ...section.draw(width, room - top.length)];
  while (rows.length < room) rows.push('');
  return [...rows, ...tail];
}

function draw() {
  if (playing) return;

  const { columns, rows } = process.stdout;
  const { step, width, height } = measure(columns, rows, pictures);
  let tip = 'Press Ctrl+C twice to quit.';
  if (step > 0) tip = 'Click an icon or press Tab to open it, Esc goes home.';
  if (hint) tip = hint;
  if (stopped) tip = 'PushB stopped. Press any key to close.';

  const section = sections[opened];
  const body = section ? inside(section, width, height) : home(width, height);
  const { lines, drawn } = frame(columns, rows, pictures, { open: opened, github, wifi, body, input, tip });
  const next = [...lines.map((line, i) => `\x1b[${i + 1}H${line}`), ...drawn];
  const changed = next.filter((part, i) => part !== shown[i]).join('');

  if (changed) process.stdout.write(changed + next[lines.length - 3]);
  shown = next;
}

function redrawAll() {
  if (playing) return;
  shown = [];
  process.stdout.write('\x1b[2J');
  draw();
}

async function checkConnection() {
  const yes = () => true;
  const no = () => false;
  wifi = await fetch('https://github.com', { method: 'HEAD', signal: AbortSignal.timeout(5000) }).then(yes, no);
  github = wifi && (await gh('.', 'api', 'rate_limit', '--silent').then(yes, no));
  draw();
  setTimeout(checkConnection, 10_000);
}

function print(text: string) {
  const clean = text.replace(/\x1b\[[\d;?]*[A-Za-z]|(?!\n)\p{Cc}/gu, '');
  output = (output + clean).slice(-20_000);
  fresh = (fresh + clean).slice(-20_000);
  draw();
}

function hear(data: string) {
  const got = unpack(heldOutput + data, KEY);
  heldOutput = got.held;
  if (got.lines) graph = got.lines;
  if (got.live) update(JSON.parse(got.live));
  print(got.text);
}

function update(next: Live) {
  const before = live;
  live = next;
  if (!before.ready && next.ready && picked) say(`/folder ${picked}`);
  if (before.ready && next.folder !== before.folder) picked = '';
}

function say(line: string) {
  script.stdin.write(`${line}\n`);
  print(`${line}\n`);
}

function enter() {
  const line = input.trim();
  const section = sections[opened];
  const skips = !live.ready && !line && /Enter to skip[:)] $/.test(output);
  input = '';

  if (section && !live.asking && !skips) {
    const taken = line ? section.onLine?.(line) : section.onKey?.('enter');
    if (taken) return;
  }
  say(line);
}

function quit() {
  if (stopping || stopped) process.exit();
  if (hint !== AGAIN) {
    hint = AGAIN;
    return;
  }
  stopping = true;
  hint = 'Closing...';
  process.kill(0, 'SIGINT');
}

function press(key: string) {
  if (playing) {
    skipIntro();
    if (key !== 'quit') return;
  }
  if (key === 'quit') return quit();
  hint = '';

  const section = sections[opened];
  if (key.startsWith('click ')) {
    const [, x, y] = key.split(' ').map(Number);
    const icon = iconAt(process.stdout.columns, process.stdout.rows, pictures, x!, y!);
    if (icon >= 0) open(icon === opened ? -1 : icon);
  } else if (key === 'up' || key === 'down') {
    if (!input) section?.onKey?.(key);
  } else if (stopped) {
    process.exit();
  } else if (key === 'tab') {
    open((opened + 1) % NAMES.length);
  } else if (key === 'shift-tab') {
    open(opened > 0 ? opened - 1 : NAMES.length - 1);
  } else if (key === 'back') {
    if (input) input = '';
    else if (!section?.onKey?.('back')) open(-1);
  } else if (key === 'enter') {
    enter();
  } else if (key === 'delete') {
    input = [...input].slice(0, -1).join('');
  } else {
    input += key;
  }
}

process.stdout.write('\x1b[?1049h\x1b[?7l\x1b[?1000h\x1b[?1006h');
process.on('exit', () => {
  process.kill(0, 'SIGINT');
  process.stdout.write('\x1b[?1006l\x1b[?1000l\x1b[?7h\x1b[?1049l\x1b[?25h');
});
process.on('SIGTERM', () => process.exit());
process.on('SIGHUP', () => process.exit());

const script = spawn('bash', ['scripts/strt.sh', ...process.argv.slice(2)], {
  env: { ...process.env, PUSHB_SCREEN: KEY },
});
script.stdin.on('error', () => {});
script.stdout.setEncoding('utf8').on('data', hear);
script.stderr.setEncoding('utf8').on('data', print);
script.on('close', () => {
  if (stopping) process.exit();
  stopped = true;
  live = { ...live, ready: false };
  draw();
});

process.stdin.setRawMode(true).setEncoding('utf8');
process.stdin.on('data', (data) => {
  clearTimeout(escTimer);
  const text = heldKeys + data;
  if (!pictures && showsPictures(text)) {
    pictures = true;
    redrawAll();
  }
  const { keys, held } = readKeys(text);
  heldKeys = held;
  keys.forEach(press);
  // a lone Esc can be the start of an arrow key, so it waits a moment for the rest
  if (held === '\x1b') {
    escTimer = setTimeout(() => {
      heldKeys = '';
      press('back');
      draw();
    }, 100);
  }
  draw();
});
process.stdout.on('resize', redrawAll);
process.stdout.write('\x1b[c');
setInterval(refresh, 30_000);
void checkConnection();
process.on('SIGINT', () => {});

const skipIntro = playIntro(() => {
  playing = false;
  redrawAll();
});