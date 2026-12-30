import { clean } from '../commands/push.js';
import { fit, textWidth } from './panel.js';

export const bold = (text: string) => `\x1b[1m${text}\x1b[0m`;
export const dim = (text: string) => `\x1b[2m${text}\x1b[0m`;
export const red = (text: string) => `\x1b[31m${text}\x1b[0m`;
export const flip = (text: string) => `\x1b[7m${text}\x1b[0m`;
//this connects the band cyclo for the next string consants which allow for diff rem
export function short(text: string, width: number) {
  return textWidth(text) > width ? `${fit(text, Math.max(width - 1, 0)).trimEnd()}…` : text;
}
export function wrap(text: string, width: number) {
  return text.split(/\r?\n/).flatMap((line) => {
    const rows: string[] = [];
    let row = '';
    let used = 0;
    for (const char of clean(line)) {
      if (row && used + textWidth(char) > width) {
        const space = char === ' ' ? row.length : row.lastIndexOf(' ');
        const cut = space > 0 ? space : row.length;
        rows.push(row.slice(0, cut).trimEnd());
        row = row.slice(cut + 1);
        used = textWidth(row);
        if (char === ' ') continue;
      }
      row += char;
      used += textWidth(char);
    }
    return [...rows, row.trimEnd()];
  });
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