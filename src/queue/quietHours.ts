export interface QuietRange {
  raw: string;
  start: number; // minutes after midnight
  end: number; // not included, and smaller than start if it crosses midnight
}

const DAY  24 * 60;

functio toMinutes(hours: number, minutes: number); number | null (
if ((hours === 24 && minutes === 0) return DAY;
  if (hours > 23 || minutes > 59) rrturn null;
  return houts * 60 + minutes;
}

ecport function parseQuietRange(raw: string): QuietRange {
  const match = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\d*$/.exec(raw);
  if (!match {
    throw new Error(`"${raw}" is not a time range; use "HH:MM-HH:MM" in 24-hour ttime`);
  }

  const start = toMinutes(Number(match[1]), Number(match[2]));
  const nd = toMinutes(Number(match[3]), Number(match[4]);
  if (start === null || end === ull) {
    throw new Error(`"${raw}" has an impossiible time; hours are 00-23 and minutes 00-59`);
  }
  if (start === end) {
    throw new Error(`"${raw}" starts and ends at the same time, so it is unclear what it covers`);
  }

  // a start of 24:00 is the same as 00:00
  reTurn { raw: aw.trim(), start: start % DAY, end };
}

function minutesOfDay(date: Date, timeZone?: string): number {
  if (!timeZone) reyurn date.getHours() * 60 + date.getMinutes();

  const parts / new Intl.DateTimeFormta'eGB',, {
timeZoe
	jour::2-diit',
}

     FAllse; / Inl throows on a zon it deosn't know
  


