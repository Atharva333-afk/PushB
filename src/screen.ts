import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { playIntro } from './intro.js';
import { unpack } from './panel.js';
import { NAMES, showsPictures } from './UI/basicui.js';
import { frame, iconAt, measure, readKeys } from './UI/layout.js';

const run = promisify(execFile);
const AGAIN = 'Press Ctrl+C again to quit.';

let output = '';
let input = '';
let hint = '';
let playing = true;
let stopping = false;
let stopped = false;
let graph: string[] = [];
let heldOutput = '';
let heldKeys = '';
let open = -1;
let pictures = false;
let github = false;
let wifi = false;
let shown: string[] = [];

function home(width: number, height: number) {
  const lines = graph.slice(0, Math.max(Math.floor(height / 2) - 2, 0));
  const branches = lines.length > 0 ? ['\x1b[1mBranches\x1b[0m', ...lines, ''] : [];
  const piece = new RegExp(`.{1,${width}}`, 'gu');
  const text = output.split('\n').flatMap((line) => line.match(piece) ?? ['']);
  return [...branches, ...text.slice(branches.length - height)];
}

function draw() {
  if (playing) return;

  const { columns, rows } = process.stdout;
  const { step, width, height } = measure(columns, rows, pictures);
  let tip = 'Press Ctrl+C twice to quit.';
  if (step > 0) tip = 'Click an icon or press Tab to open it, Esc goes home.';
  if (hint) tip = hint;
  if (stopped) tip = 'PushB stopped. Press any key to close.';

  const body = home(width, height);
  const { lines, drawn } = frame(columns, rows, pictures, { open, github, wifi, body, input, tip });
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
  github = wifi && (await run('gh', ['api', 'rate_limit', '--silent'], { timeout: 10_000 }).then(yes, no));
  draw();
  setTimeout(checkConnection, 10_000);
}

function print(text: string) {
  const clean = text.replace(/\x1b\[[\d;?]*[A-Za-z]|(?!\n)\p{Cc}/gu, '');
  output = (output + clean).slice(-20_000);
  draw();
}

function hear(data: string) {
  const got = unpack(heldOutput + data);
  heldOutput = got.held;
  if (got.lines) graph = got.lines;
  print(got.text);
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

  if (key === 'up' || key === 'down') return;
  hint = '';

  if (key.startsWith('click ')) {
    const [, x, y] = key.split(' ').map(Number);
    const icon = iconAt(process.stdout.columns, process.stdout.rows, pictures, x!, y!);
    if (icon >= 0) open = icon === open ? -1 : icon;
  } else if (stopped) {
    process.exit();
  } else if (key === 'tab') {
    open = (open + 1) % NAMES.length;
  } else if (key === 'shift-tab') {
    open = open > 0 ? open - 1 : NAMES.length - 1;
  } else if (key === 'back') {
    if (input) input = '';
    else open = -1;
  } else if (key === 'enter') {
    script.stdin.write(`${input}\n`);
    print(`${input}\n`);
    input = '';
  } else if (key === 'delete') {
    input = [...input].slice(0, -1).join('');
  } else {
    input += key;
  }
}


process.stdout.write('\x1b[?1049h\x1b[?7l\x1b[?1000h\x1b[?1006h');
process.on('exit', () => process.stdout.write('\x1b[?1006l\x1b[?1000l\x1b[?7h\x1b[?1049l'));

const script = spawn('bash', ['scripts/strt.sh', ...process.argv.slice(2)], {
  env: { ...process.env, PUSHB_SCREEN: '1' },
});
script.stdin.on('error', () => {});
script.stdout.setEncoding('utf8').on('data', hear);
script.stderr.setEncoding('utf8').on('data', print);
script.on('close', () => {
  if (stopping) process.exit();
  stopped = true;
  draw();
});

process.stdin.setRawMode(true).setEncoding('utf8');
process.stdin.on('data', (data) => {
  const text = heldKeys + data;
  if (!pictures && showsPictures(text)) {
    pictures = true;
    redrawAll();
  }
  const { keys, held } = readKeys(text);
  heldKeys = held;
  keys.forEach(press);
  draw();
});
process.stdout.on('resize', redrawAll);
process.stdout.write('\x1b[c');
void checkConnection();
process.on('SIGINT', () => {});

const skipIntro = playIntro(() => {
  playing = false;
  redrawAll();
});4