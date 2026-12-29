import { play } from '../sound/player.js';
import type { Alert } from '../party/party.js';
import { live, tell } from '../UI/live.js';

export const ROOM_HELP = [
  '  /room mute            turn sounds off for everyone',
  '  /room unmute          turn room sounds back on',
  '  /room status          check if the room is muted',
].join('\n');

function showStatus() {
  if (live.roomMuted) {
    console.log('The room is muted. Everyone still gets pop-ups.');
    return;
  }

  console.log('Room sounds are on.');
}

function muteRoom() {
  if (live.roomMuted) {
    console.log('The room is already muted.');
    return;
  }

  tell({ roomMuted: true });
  console.log('Room muted. Nobody will hear new alerts.');
}

function unmuteRoom() {
  if (!live.roomMuted) {
    console.log('Room sounds are already on.');
    return;
  }

  tell({ roomMuted: false });
  console.log('Room sounds are back on.');
}

export function onRoomLine(line: string, isHost: boolean) {
  const [command, action, extra] = line.trim().split(/\s+/);
  if (command !== '/room') return false;

  if (!isHost) {
    console.log('Only the host can control room sounds.');
    return true;
  }

  if (extra) {
    console.log(ROOM_HELP);
    return true;
  }

  switch (action) {
    case 'mute':
      muteRoom();
      break;

    case 'unmute':
      unmuteRoom();
      break;

    case 'status':
      showStatus();
      break;

    default:
      console.log(ROOM_HELP);
  }

  return true;
}

export function roomAlert(alert: Alert): Alert {
  return { ...alert, silent: live.roomMuted };
}

export async function playAlert(alert: Alert) {
  if (!alert.silent) await play(alert.file, live.volume);
}