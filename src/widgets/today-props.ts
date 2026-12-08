import { activeCooldown } from '../lib/cooldown';
import { addDays, formatDay, fromKey, toKey, weekStart, type DateKey } from '../lib/dates';
import { formatCompactPnl, formatMoney, formatPnl } from '../lib/format';
import { moodFor, type Mood } from '../lib/game';
import { recentInsights, topInsight } from '../lib/insights';
import { TILT_LOSSES, dayNet, lossStreakOn, netPnl, type Trade } from '../lib/pnl';
import type { JournalEntry, Settings } from '../lib/store';

/** One weekday in the widget's week strip. */
export interface WeekCell {
  /** "M", "T"… */
  d: string;
  /** "+120", "−1.2k", "0" for a break-even day, "" with no trades (or still to come). */
  v: string;
  tone: 'gain' | 'loss' | 'flat' | 'none';
  /** Bar height, 0 to 1: the day's size against the week's biggest day, win or loss. */
  h: number;
  today: boolean;
}

/**
 * What the home-screen widget shows, worked out in the app. The widget itself can't run app code,
 * so everything arrives ready to print. Plain JSON only (strings, numbers, booleans and arrays of them).
 */
export interface TodayWidgetProps {
  /** The mascot's name. */
  name: string;
  /** "Wed, Dec 2": the day the numbers are for, so a widget that hasn't refreshed says so. */
  day: string;
  /** "+$120.50" and its colour, and "+120" for the round Lock Screen widget. */
  net: string;
  netShort: string;
  tone: 'gain' | 'loss' | 'flat';
  /** "3 trades", "No trades yet". */
  trades: string;
  /** "$280.00 to your limit", "Loss limit hit", "$150.00 to your goal", or "". */
  room: string;
  /** How much of the loss limit today has used, 0 to 1, or -1 with no limit set. */
  used: number;
  /** The cooldown running: 'tilt', 'limit' or '' for none, with its start and end (ms). */
  cooldown: string;
  cooldownStart: number;
  cooldownEnd: number;
  /** "Break until 2:45 PM", "Done for today". */
  cooldownLine: string;
  /** "Lotling is happy". */
  mood: string;
  /** Monday to Friday of this week, and the week's net so far ("+$340.00"). */
  week: WeekCell[];
  weekNet: string;
  weekTone: 'gain' | 'loss' | 'flat';
  /** From 3 PM: "2 trades to tag" or "Write today’s review", else "". */
  nudge: string;
  /** The top finding in Insights over the last 90 days, or "". */
  insight: string;
  /** The app lock is on: show no numbers on the home screen. */
  hidden: boolean;
}

const MOOD_WORDS: Record<Mood, string> = {
  happy: 'happy',
  calm: 'calm',
  worried: 'worried',
  excited: 'thrilled',
  focused: 'focused',
  sleepy: 'napping',
};

const LETTERS = ['M', 'T', 'W', 'T', 'F'];
/** When the evening nudge starts, like the mascot's review prompt. */
const NUDGE_HOUR = 15;

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const toneOf = (n: number): 'gain' | 'loss' | 'flat' => (n > 0 ? 'gain' : n < 0 ? 'loss' : 'flat');

/** Monday to Friday of the week `day` is in, and that week's net up to `day`. */
function weekOf(trades: Trade[], day: DateKey): { cells: WeekCell[]; net: number } {
  const monday = weekStart(day);
  const totals = new Map<DateKey, number>();
  let net = 0;
  for (const t of trades) {
    if (t.date < monday || t.date > day) continue;
    const p = netPnl(t);
    totals.set(t.date, (totals.get(t.date) ?? 0) + p);
    net += p;
  }
  const biggest = Math.max(0, ...[...totals.values()].map(Math.abs));
  const cells = LETTERS.map((d, i): WeekCell => {
    const key = addDays(monday, i);
    const total = totals.get(key);
    if (total === undefined) return { d, v: '', tone: 'none', h: 0, today: key === day };
    return { d, v: formatCompactPnl(total), tone: toneOf(Math.round(total * 100)), h: biggest > 0 ? Math.abs(total) / biggest : 0, today: key === day };
  });
  return { cells, net };
}

/** The widget's content at moment `at` (ms). */
export function todayProps(
  trades: Trade[],
  journal: Record<DateKey, JournalEntry>,
  settings: Settings,
  name: string,
  hidden: boolean,
  at: number,
): TodayWidgetProps {
  const when = new Date(at);
  const day = toKey(when);
  const today = trades.filter((t) => t.date === day);
  const count = today.length;
  const net = dayNet(trades, day);
  const { dailyLossLimit: limit, dailyGoal: goal } = settings;
  const cooldown = activeCooldown(trades, settings, at);

  let room = '';
  let used = -1;
  if (limit !== null && limit > 0) {
    used = Math.min(1, Math.max(0, -net) / limit);
    room = net <= -limit ? 'Loss limit hit' : `${formatMoney(limit + Math.min(net, 0))} to your limit`;
  } else if (goal !== null && goal > 0) {
    room = net >= goal ? 'Daily goal reached' : `${formatMoney(goal - net)} to your goal`;
  }

  // The same evening nudges as the mascot: tag today's trades, then write the review.
  let nudge = '';
  if (when.getHours() >= NUDGE_HOUR && count > 0) {
    const untagged = today.filter((t) => t.setups.length === 0).length;
    if (untagged > 0) nudge = `${plural(untagged, 'trade')} to tag`;
    else if (!journal[day]?.review) nudge = 'Write today’s review';
  }

  const week = weekOf(trades, day);
  const top = topInsight(recentInsights(trades, day));
  const mood = cooldown ? 'sleepy' : moodFor(net, count, settings, lossStreakOn(trades, day), TILT_LOSSES);
  return {
    name,
    day: formatDay(day),
    net: formatPnl(net),
    netShort: formatCompactPnl(net),
    tone: toneOf(net),
    trades: count === 0 ? 'No trades yet' : plural(count, 'trade'),
    room,
    used,
    cooldown: cooldown?.kind ?? '',
    cooldownStart: cooldown?.start ?? 0,
    cooldownEnd: cooldown?.end ?? 0,
    cooldownLine: !cooldown ? '' : cooldown.kind === 'limit' ? 'Done for today' : `Break until ${clock(cooldown.end)}`,
    mood: `${name} is ${MOOD_WORDS[mood]}`,
    week: week.cells,
    weekNet: formatPnl(week.net),
    weekTone: toneOf(Math.round(week.net * 100)),
    nudge,
    insight: top?.title ?? '',
    hidden,
  };
}

export interface TodayEntry {
  date: Date;
  props: TodayWidgetProps;
}

/**
 * Now, then the moments the widget should change by itself without the app: when a cooldown
 * ends, at 3 PM when the evening nudge starts, and at midnight, when today starts over. iOS plays
 * these out; Android shows the first.
 */
export function todayTimeline(
  trades: Trade[],
  journal: Record<DateKey, JournalEntry>,
  settings: Settings,
  name: string,
  hidden: boolean,
  now: number,
): TodayEntry[] {
  const props = (at: number) => todayProps(trades, journal, settings, name, hidden, at);
  const day = toKey(new Date(now));
  const midnight = fromKey(addDays(day, 1)).getTime();
  const moments = new Set<number>();
  // A cooldown can end into another that's already set to run, so follow them to the last.
  for (let at = now, c = activeCooldown(trades, settings, at); c && c.end < midnight; c = activeCooldown(trades, settings, at)) {
    at = c.end;
    moments.add(at);
  }
  // setHours, not midnight plus 15 hours, which is an hour out on daylight-saving days.
  const evening = fromKey(day).setHours(NUDGE_HOUR, 0, 0, 0);
  if (evening > now) moments.add(evening);
  moments.add(midnight);
  return [now, ...[...moments].sort((a, b) => a - b)].map((at) => ({ date: new Date(at), props: props(at) }));
}
