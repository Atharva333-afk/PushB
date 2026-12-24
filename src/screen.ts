import { spawn } from 'node:child_process';
import { playIntro } from './intro.js';
import { fit, unpack } from './panel.js';
import { VERSION } from './version.js';

const SKIN = '196;139;102';
const WHITE = '255;255;255';
const FACE = [
  '.....ssssssssss.....',
  '...ssssssssssssss...',
  '.ss▂▄▄▄ssssss▄ ▄▂ss.',
  'sssswwwsssssswwwssss',
  'ssss▐█▌ssssss▐█▌ssss',
  'ssssssssssssssssssss',
  'ssssssssssssssssssss',
  'ssssss ▁▁/▔▔ sssssss',
  '.ssssssssssssssssss.',
  '...ssssssssssssss...',
  '.....ssssssssss.....',
];

// Terminal.app draws characters a shade off, so skin is always whole blocks
const HEAD = FACE.map((row) => {
  let line = '  ';
  for (const cell of row) {
    if (cell === '.') line += ' ';
    else if (cell === 's') line += `\x1b[48;2;${SKIN}m \x1b[0m`;
    else if (cell === 'w') line += `\x1b[48;2;${WHITE}m \x1b[0m`;
    else if ('▐█▌'.includes(cell)) line += `\x1b[48;2;${WHITE};38;2;64;34;15m${cell}\x1b[0m`;
    else line += `\x1b[48;2;${SKIN};38;2;0;0;0m${cell}\x1b[0m`;
  }
  return line;
});
HEAD[4] += `  \x1b[1mPushB\x1b[0m ${VERSION}`;
HEAD[5] += '  \x1b[2mCtrl+C twice to quit\x1b[0m';

const AGAIN = 'Press Ctrl+C again to quit.';

let output = '';
let input = '';
let hint = '';
let playing = true;
let stopping = false;
let stopped = false;
let graph: string[] = [];
let held = '';

function draw() {
  if (playing) return;

  const { columns, rows } = process.stdout;
  const room = Math.max(rows - 4, 1);
  const inside = graph.slice(0, Math.max(Math.floor(room / 2) - 2, 0)).map((line) => `│ ${fit(line, columns - 4)}\x1b[0m │`);
  const lid = `╭ branches ${'─'.repeat(Math.max(columns - 12, 0))}╮`;
  const panel = inside.length > 0 ? [lid, ...inside, `╰${'─'.repeat(columns - 2)}╯`] : [];
  const left = room - panel.length;
  const piece = new RegExp(`.{1,${columns}}`, 'gu');
  const text = output.split('\n').flatMap((line) => line.match(piece) ?? ['']);
  const body = [...HEAD, '', ...text].slice(-left);
  while (body.length < left) body.push('');

  const typed = `> ${input}`.slice(-(columns - 5));
  const bar = '─'.repeat(columns - 2);
  const box = [`╭${bar}╮`, `│ ${typed.padEnd(columns - 4)} │`, `╰${bar}╯`];
  const screen = [...panel, ...body, ...box, `\x1b[2m${hint}\x1b[0m`];
  // wiping a line after writing it would take the last column with it
  const page = screen.map((line) => `\x1b[K${line}`).join('\n');
  process.stdout.write(`\x1b[H${page}\x1b[${rows - 2};${typed.length + 3}H`);
}

function print(text: string) {
  const clean = text.replace(/\x1b\[[\d;?]*[A-Za-z]|(?!\n)\p{Cc}/gu, '');
  output = (output + clean).slice(-20_000);
  draw();
}

function hear(data: string) {
  const got = unpack(held + data);
  held = got.held;
  if (got.lines) graph = got.lines;
  print(got.text);
}

function onKeys(keys: string) {
  if (keys.startsWith('\x1b')) return;
  if (stopped) process.exit();

  if (playing) {
    skipIntro();
    if (keys !== '\x03') return;
  }

  if (keys === '\x03') {
    if (stopping) process.exit();
    if (hint === AGAIN) {
      stopping = true;
      hint = 'Closing...';
      // like a real Ctrl+C, this reaches everything PushB started
      process.kill(0, 'SIGINT');
    } else {
      hint = AGAIN;
    }
    return draw();
  }

  hint = '';
  for (const key of keys) {
    if (key === '\r') {
      script.stdin.write(`${input}\n`);
      print(`${input}\n`);
      input = '';
    } else if (key === '\x7f') {
      input = input.slice(0, -1);
    } else if (key >= ' ') {
      input += key;
    }
  }
  draw();
}

process.stdout.write('\x1b[?1049h\x1b[?7l\x1b[?1000h\x1b[?1006h');
process.on('exit', () => process.stdout.write('\x1b[?1006l\x1b[?1000l\x1b[?7h\x1b[?1049l'));

const script = spawn('bash', ['scripts/strt.sh', ...process.argv.slice(2)], {
  env: { ...process.env, PUSHB_SCREEN: '1' },
});
script.stdout.setEncoding('utf8').on('data', hear);
script.stderr.setEncoding('utf8').on('data', print);
script.on('close', () => {
  if (stopping) process.exit();
  stopped = true;
  hint = 'PushB stopped. Press any key to close.';
  draw();
});

process.stdin.setRawMode(true).on('data', (data) => onKeys(String(data)));
process.stdout.on('resize', draw);
// the kill above reaches this process too
process.on('SIGINT', () => {});

const skipIntro = playIntro(() => {
  playing = false;
  draw();
});