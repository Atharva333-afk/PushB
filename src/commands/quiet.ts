import { MUTE_HELP, onMuteLine } from '../sound/player.js';
import { live, tell } from '../UI/live.js';

export const QUIET_HELP = [
  MUTE_HELP,
  '  /quiet 15             mute alerts for 15 minutes',
  '  /quiet                check how much time is left',
].join('\n');

let timer: NodeJS.Timeout | undefined;

function cancelTimer() {
  clearTimeout(timer);
  timer = undefined;
  tell({ quietUntil: 0 });
}

function showTimeLeft() {
  if (!timer) {
    console.log('No quiet timer running.');
    return;
  }

  const minutes = Math.ceil((live.quietUntil - Date.now()) / 60_000);
  if (minutes <= 1) {
    console.log('Sounds come back within a minute.');
    return;
  }

  console.log(`About ${minutes} minutes left. Type /unmute to end early.`);
}

function startTimer(minutes: number) {
  cancelTimer();
  onMuteLine('/mute');

  const delay = minutes * 60_000;
  tell({ quietUntil: Date.now() + delay });
  timer = setTimeout(() => {
    cancelTimer();
    onMuteLine('/unmute');
  }, delay);

  timer.unref();
  const unit = minutes === 1 ? 'minute' : 'minutes';
  console.log(`Sounds come back in ${minutes} ${unit}.`);
}

export function onQuietLine(line: string) {
  // A manual /mute should stay on even after the old timer would have ended.
  if (line === '/mute' || line === '/unmute') {
    cancelTimer();
    return onMuteLine(line);
  }

  const [command, duration, extra] = line.split(/\s+/);
  if (command !== '/quiet') return false;

  if (!duration) {
    showTimeLeft();
    return true;
  }

  const minutes = Number(duration);
  if (extra || !/^\d+$/.test(duration) || minutes < 1 || minutes > 1440) {
    console.log('Use /quiet with 1 to 1440 whole minutes, like /quiet 15.');
    return true;
  }

  startTimer(minutes);
  return true;
}