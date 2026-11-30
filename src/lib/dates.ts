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

/** "Mon, Nov 30" */
export function formatDay(key: DateKey): string {
  return fromKey(key).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** "Monday, November 30, 2026" */
export function formatLongDay(key: DateKey): string {
  return fromKey(key).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** "November 2026" */
export function formatMonth(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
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
  return new Date(2000, month, 1).toLocaleDateString('en-US', { month: 'short' });
}

/** The Monday of the week a day falls in. */
export function weekStart(key: DateKey): DateKey {
  return addDays(key, -mondayIndex(fromKey(key)));
}

/** "Nov 24 – 30", "Nov 28 – Dec 4", or "Dec 29, 2025 – Jan 4, 2026" across a new year. */
export function formatSpan(start: DateKey, end: DateKey): string {
  const s = fromKey(start);
  const e = fromKey(end);
  const short = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (start === end) return short(s);
  if (s.getFullYear() !== e.getFullYear()) return `${short(s)}, ${s.getFullYear()} – ${short(e)}, ${e.getFullYear()}`;
  if (s.getMonth() === e.getMonth()) return `${short(s)} – ${e.getDate()}`;
  return `${short(s)} – ${short(e)}`;
}
