import type { Live } from '../live.js';

export type Key = 'up' | 'down' | 'enter' | 'back';

export type App = {
  live: () => Live;
  folder: () => string;
  openFolder: (path: string) => void;
  send: (line: string) => void;
  hint: (text: string) => void;
  redraw: () => void;
};

export type Section = {
  draw: (width: number, height: number) => string[];
  load?: () => Promise<void>;
  onLine?: (line: string) => boolean;
  onKey?: (key: Key) => boolean;
  hides?: (line: string) => boolean;
};
