import { pack } from './panel.js';
import type { Alert } from '../party/party.js';

export type Member = { name: string; tag: string };
export type Heard = Alert & { time: number };

export const live = {
  ready: false,
  asking: false,
  hosting: false,
  user: '',
  host: '',
  code: '',
  repo: '',
  folder: '',
  members: [] as Member[],
  alerts: [] as Heard[],
  tag: '',
  volume: 0.8,
  muted: false,
  quietUntil: 0,
  roomMuted: false,
};

export type Live = typeof live;

export function tell(change: Partial<Live>) {
  Object.assign(live, change);
  if (process.env.PUSHB_SCREEN) process.stdout.write(pack([JSON.stringify(live)], 'live'));
}

export function heard(alert: Alert) {
  tell({ alerts: [...live.alerts, { ...alert, time: Date.now() }].slice(-50) });
}