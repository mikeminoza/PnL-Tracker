/**
 * Dates are stored as local calendar keys ("YYYY-MM-DD") so a trade closed on
 * Nov 30 stays on Nov 30 regardless of time zone.
 */
export type DateKey = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key: DateKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey(): DateKey {
  return toKey(new Date());
}

export function addDays(key: DateKey, days: number): DateKey {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

export function isValidKey(key: string): key is DateKey {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return toKey(fromKey(key)) === key;
}

// Date formatters are built once, since building one costs far more than using it. They format a
// calendar day held as midnight UTC, so the result is the same day the local-time Date names, and a
// time zone change while the app is open can't move it (a formatter keeps the zone it was built in).
const utcFormat = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
const DAY = utcFormat({ weekday: 'short', month: 'short', day: 'numeric' });
const LONG_DAY = utcFormat({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const MONTH_YEAR = utcFormat({ month: 'long', year: 'numeric' });
const SHORT_MONTH = utcFormat({ month: 'short' });
const MONTH_DAY = utcFormat({ month: 'short', day: 'numeric' });

/** Formats the calendar day `new Date(year, month, day)` would land on, as toLocaleDateString did. */
function formatCalendarDay(f: Intl.DateTimeFormat, year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month, day));
  // toLocaleDateString's answer for a bad date; format() would throw instead.
  return Number.isNaN(d.getTime()) ? 'Invalid Date' : f.format(d);
}

function formatKey(f: Intl.DateTimeFormat, key: DateKey): string {
  const [y, m, d] = key.split('-').map(Number);
  return formatCalendarDay(f, y, m - 1, d);
}

/** "Mon, Nov 30" */
export function formatDay(key: DateKey): string {
  return formatKey(DAY, key);
}

/** "Monday, November 30, 2026" */
export function formatLongDay(key: DateKey): string {
  return formatKey(LONG_DAY, key);
}

/** "November 2026" */
export function formatMonth(year: number, month: number): string {
  return formatCalendarDay(MONTH_YEAR, year, month, 1);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** Weekday index with Monday = 0 … Sunday = 6. */
export function mondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/** A calendar month: `month` runs 0 (January) to 11 (December), like Date. */
export interface MonthCursor {
  year: number;
  month: number;
}

export function monthOf(key: DateKey): MonthCursor {
  const d = fromKey(key);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function shiftMonth(c: MonthCursor, delta: number): MonthCursor {
  const d = new Date(c.year, c.month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function sameMonth(a: MonthCursor, b: MonthCursor): boolean {
  return a.year === b.year && a.month === b.month;
}

/** "2026-11-", the start every day key in that month shares. */
export function monthPrefix(c: MonthCursor): string {
  return `${c.year}-${pad(c.month + 1)}-`;
}

export function monthFirst(c: MonthCursor): DateKey {
  return toKey(new Date(c.year, c.month, 1));
}

export function monthLast(c: MonthCursor): DateKey {
  return toKey(new Date(c.year, c.month + 1, 0));
}

/** "Nov" */
export function formatShortMonth(month: number): string {
  return formatCalendarDay(SHORT_MONTH, 2000, month, 1);
}

/** Mondays already worked out, by day. The game groups every trade and entry by week on each change. */
const mondays = new Map<DateKey, DateKey>();

/** The Monday of the week a day falls in. */
export function weekStart(key: DateKey): DateKey {
  let monday = mondays.get(key);
  if (monday === undefined) {
    monday = addDays(key, -mondayIndex(fromKey(key)));
    // Decades of trading days fit easily; the cap only guards against unbounded growth.
    if (mondays.size >= 20_000) mondays.clear();
    mondays.set(key, monday);
  }
  return monday;
}

/** "Nov 24 – 30", "Nov 28 – Dec 4", or "Dec 29, 2025 – Jan 4, 2026" across a new year. */
export function formatSpan(start: DateKey, end: DateKey): string {
  const s = fromKey(start);
  const e = fromKey(end);
  const short = (d: Date) => formatCalendarDay(MONTH_DAY, d.getFullYear(), d.getMonth(), d.getDate());
  if (start === end) return short(s);
  if (s.getFullYear() !== e.getFullYear()) return `${short(s)}, ${s.getFullYear()} – ${short(e)}, ${e.getFullYear()}`;
  if (s.getMonth() === e.getMonth()) return `${short(s)} – ${e.getDate()}`;
  return `${short(s)} – ${short(e)}`;
}
