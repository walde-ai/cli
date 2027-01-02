/** Times as the commands print them: in the machine's local time, or in the zone that is given. */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Of the name of a month, for a table. */
const SHORT_MONTH_LENGTH = 3;

interface ClockParts {
  readonly year: number;
  readonly month: string;
  readonly monthInWords: string;
  readonly day: number;
  readonly hour: string;
  readonly minute: string;
  readonly second: string;
}

function clockParts(iso: string, timeZone: string | undefined): ClockParts | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    ...(timeZone !== undefined ? { timeZone } : {}),
  }).formatToParts(date);
  const part = (type: string): string => parts.find((candidate) => candidate.type === type)?.value ?? '';
  const monthInWords = MONTHS[Number(part('month')) - 1];
  return {
    year: Number(part('year')),
    month: monthInWords.slice(0, SHORT_MONTH_LENGTH),
    monthInWords,
    day: Number(part('day')),
    hour: part('hour'),
    minute: part('minute'),
    second: part('second'),
  };
}

/** `16 Dec 10:32`: the times of the tables. */
export function formatTableTime(iso: string, timeZone?: string): string {
  const parts = clockParts(iso, timeZone);
  return parts === null ? iso : `${parts.day} ${parts.month} ${parts.hour}:${parts.minute}`;
}

/** `17 Dec 2026, 11:21`: the times of a detail, such as `walde deploy status`. */
export function formatFullTime(iso: string, timeZone?: string): string {
  const parts = clockParts(iso, timeZone);
  return parts === null ? iso : `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}`;
}

/** `17 December 2026, 11:21`: a time inside a sentence that somebody sends on. */
export function formatFullTimeInWords(iso: string, timeZone?: string): string {
  const parts = clockParts(iso, timeZone);
  return parts === null ? iso : `${parts.day} ${parts.monthInWords} ${parts.year}, ${parts.hour}:${parts.minute}`;
}

/** `27 Dec 2026`: the heading above the events of a day. */
export function formatDay(iso: string, timeZone?: string): string {
  const parts = clockParts(iso, timeZone);
  return parts === null ? iso : `${parts.day} ${parts.month} ${parts.year}`;
}

/** `10:13:55`: the time of an event below the heading of its day. */
export function formatClockTime(iso: string, timeZone?: string): string {
  const parts = clockParts(iso, timeZone);
  return parts === null ? iso : `${parts.hour}:${parts.minute}:${parts.second}`;
}

/** `48 s` under a minute and `1 min 4 s` from a minute on, as `walde cloud deploy` prints durations. */
export function formatDuration(fromIso: string, toIso: string): string | undefined {
  const elapsedMs = Date.parse(toIso) - Date.parse(fromIso);
  if (!Number.isFinite(elapsedMs)) {
    return undefined;
  }
  const seconds = Math.max(0, Math.round(elapsedMs / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
