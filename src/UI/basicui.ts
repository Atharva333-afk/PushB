import { readFileSync } from 'node:fs';

export const NAMES = ['Teams', 'Folders', 'Pulls', 'History', 'Messages', 'Projects', 'Music'];
const WIDTH = 14;

export function at(column: number, text: string) {
  return `\x1b[${column + 1}G${text}`;
}

function picture(name: string, row: number, column: number, width: number, height: number) {
  const file = readFileSync(`assets/icons/${name}.png`);
  let text = '';

  for (let i = 1; i <= height; i++) {
    text += `\x1b[${row + i};${column + 1}H${' '.repeat(width)}`;
  }

  text += `\x1b[${row + 1};${column + 1}H`;
  text += `\x1b]1337;File=inline=1;size=${file.length};width=${width};height=${height}:`;
  text += `${file.toString('base64')}\x07`;
  return text;
}

export function face(rows: number) {
  return picture('face', 0, 1, Math.round(rows * 1.8), rows);
}

export function title(row: number, column: number) {
  return picture('title', row, column, 22, 4);
}

export function connection(name: 'github' | 'wifi', on: boolean, row: number, column: number) {
  return picture(on ? name : `${name}-off`, row, column, 6, 3);
}

export function icon(index: number, row: number, rows: number, open: boolean) {
  const name = NAMES[index]!.toLowerCase();
  const width = Math.round(rows * 2.8);
  const column = 4 + Math.floor((WIDTH - width) / 2);
  return picture(open ? `${name}-open` : name, row, column, width, rows);
}

// the terminal answers with a list of numbers, and 4 means it can show pictures
export function showsPictures(answer: string) {
  const numbers = /\x1b\[\?([\d;]+)c/.exec(answer)?.[1];
  return numbers?.split(';').includes('4');
}