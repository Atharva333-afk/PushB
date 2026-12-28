import { clean } from '../commands/push.js';

export const bold = (text: string) => `\x1b[1m${text}\x1b[0m`;
export const dim = (text: string) => `\x1b[2m${text}\x1b[0m`;
export const red = (text: string) => `\x1b[31m${text}\x1b[0m`;
export const flip = (text: string) => `\x1b[7m${text}\x1b[0m`;
//this connects the band cyclo for the next string consants which allow for diff rem
export function short(text: string, width: number) {
  const letters = [...text];
  return letters.length > width ? `${letters.slice(0, Math.max(width - 1, 0)).join('')}…` : text;
}
export function wrap(text: string, width: number) {
  const piece = new RegExp(`.{1,${width}}(?: |$)|.{1,${width}}`, 'gu');
  return text.split(/\r?\n/).flatMap((line) => (clean(line).match(piece) ?? ['']).map((part) => part.trimEnd()));
}
export function ago(time: number) {
  const seconds = (Date.now() - time) / 1000;
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}
export function around(rows: string[], picked: number, height: number) {
  const start = Math.min(Math.max(picked - Math.floor(height / 2), 0), Math.max(rows.length - height, 0));
  return rows.slice(start, start + height);
}
