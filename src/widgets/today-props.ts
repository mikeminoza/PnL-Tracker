import { activeCooldown } from '../lib/cooldown';
import { addDays, formatDay, fromKey, toKey } from '../lib/dates';
import { formatMoney, formatPnl } from '../lib/format';
import { moodFor, type Mood } from '../lib/game';
import { TILT_LOSSES, dayNet, lossStreakOn, type Trade } from '../lib/pnl';
import type { Settings } from '../lib/store';

/**
 * What the home-screen widget shows, worked out in the app. The widget itself can't run app code,
 * so everything arrives ready to print. Plain strings and numbers only: it's stored as JSON.
 */
export interface TodayWidgetProps {
  /** The mascot's name. */
  name: string;
  /** "Wed, Dec 2": the day the numbers are for, so a widget that hasn't refreshed says so. */
  day: string;
  /** "+$120.50" and its colour. */
  net: string;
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

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The widget's content at moment `at` (ms). */
export function todayProps(trades: Trade[], settings: Settings, name: string, hidden: boolean, at: number): TodayWidgetProps {
  const day = toKey(new Date(at));
  const count = trades.filter((t) => t.date === day).length;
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

  const mood = cooldown ? 'sleepy' : moodFor(net, count, settings, lossStreakOn(trades, day), TILT_LOSSES);
  return {
    name,
    day: formatDay(day),
    net: formatPnl(net),
    tone: net > 0 ? 'gain' : net < 0 ? 'loss' : 'flat',
    trades: count === 0 ? 'No trades yet' : plural(count, 'trade'),
    room,
    used,
    cooldown: cooldown?.kind ?? '',
    cooldownStart: cooldown?.start ?? 0,
    cooldownEnd: cooldown?.end ?? 0,
    cooldownLine: !cooldown ? '' : cooldown.kind === 'limit' ? 'Done for today' : `Break until ${clock(cooldown.end)}`,
    mood: `${name} is ${MOOD_WORDS[mood]}`,
    hidden,
  };
}

export interface TodayEntry {
  date: Date;
  props: TodayWidgetProps;
}

/**
 * Now, then the moments the widget should change by itself without the app: when a cooldown
 * ends, and at midnight, when today starts over. iOS plays these out; Android shows the first.
 */
export function todayTimeline(trades: Trade[], settings: Settings, name: string, hidden: boolean, now: number): TodayEntry[] {
  const entries: TodayEntry[] = [{ date: new Date(now), props: todayProps(trades, settings, name, hidden, now) }];
  const midnight = fromKey(addDays(toKey(new Date(now)), 1)).getTime();
  let at = now;
  // A cooldown can end into another that's already set to run, so follow them to the last.
  for (let c = activeCooldown(trades, settings, at); c && c.end < midnight; c = activeCooldown(trades, settings, at)) {
    at = c.end;
    entries.push({ date: new Date(at), props: todayProps(trades, settings, name, hidden, at) });
  }
  entries.push({ date: new Date(midnight), props: todayProps(trades, settings, name, hidden, midnight) });
  return entries;
}
