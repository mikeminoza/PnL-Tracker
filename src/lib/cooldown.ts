import { addDays, fromKey, toKey, type DateKey } from './dates';
import { TILT_LOSSES, chronological, netPnl, type Trade } from './pnl';
import type { Settings } from './store';

/**
 * Cooldowns: a break the app asks for after a bad run. A losing run of TILT_LOSSES trades starts
 * a 15-minute one, and another loss in the same run starts it again; crossing the daily loss limit
 * starts one that lasts until midnight. Trades taken inside one get the COOLDOWN_TAG mistake, so
 * the breakdown and the rule simulator show what trading through a break cost.
 *
 * A trade's time is when it reached the app (`createdAt`): for MetaTrader that's within moments
 * of the close, for a trade typed in by hand it's when it was logged.
 */

export const COOLDOWN_MS = 15 * 60_000;
export const COOLDOWN_TAG = 'During cooldown';

export interface Cooldown {
  kind: 'tilt' | 'limit';
  /** When the trade that started it reached the app, and when it ends (ms since epoch). */
  start: number;
  end: number;
  /** Losses in a row, and the day's net, at the trade that started it. */
  losses: number;
  net: number;
}

/** The cooldowns one day's trades set off, oldest first. */
export function cooldownsOn(trades: Trade[], day: DateKey, settings: Settings): Cooldown[] {
  const limit = settings.dailyLossLimit;
  const midnight = fromKey(addDays(day, 1)).getTime();
  const out: Cooldown[] = [];
  let net = 0;
  let run = 0;
  let limitHit = false;
  for (const t of chronological(trades.filter((x) => x.date === day))) {
    const p = netPnl(t);
    net += p;
    // Like the tilt alert, break-even trades neither extend nor end a losing run.
    if (p < 0) run++;
    else if (p > 0) run = 0;
    if (!limitHit && limit !== null && limit > 0 && net <= -limit) {
      limitHit = true;
      out.push({ kind: 'limit', start: t.createdAt, end: Math.max(midnight, t.createdAt), losses: run, net });
    } else if (p < 0 && run >= TILT_LOSSES) {
      out.push({ kind: 'tilt', start: t.createdAt, end: t.createdAt + COOLDOWN_MS, losses: run, net });
    }
  }
  return out;
}

let cache: { trades: Trade[]; settings: Settings; day: DateKey; windows: Cooldown[] } | null = null;

/** Today's cooldowns, worked out once per change to the trades, so repeated checks are cheap. */
function windowsFor(trades: Trade[], settings: Settings, day: DateKey): Cooldown[] {
  if (cache && cache.trades === trades && cache.settings === settings && cache.day === day) return cache.windows;
  const windows = cooldownsOn(trades, day, settings);
  cache = { trades, settings, day, windows };
  return windows;
}

/**
 * The cooldown running at `now`, or null. The loss limit's wins over a losing run's, since it lasts
 * longer; of two runs, the later one. Returns the same object until it ends.
 */
export function activeCooldown(trades: Trade[], settings: Settings, now: number): Cooldown | null {
  let best: Cooldown | null = null;
  for (const w of windowsFor(trades, settings, toKey(new Date(now)))) {
    if (now < w.start || now >= w.end) continue;
    if (!best || (w.kind === 'limit' && best.kind !== 'limit') || (w.kind === best.kind && w.end > best.end)) best = w;
  }
  return best;
}

/**
 * MetaTrader trades among `fresh` (just arrived on this device) that closed inside a cooldown an
 * earlier trade started, with the tag added. Trades logged by hand are left alone: the trade form
 * already suggested the tag, and the person may have taken it off.
 */
export function tagCooldownTrades(all: Trade[], fresh: Trade[], settings: Settings): Trade[] {
  const byDay = new Map<DateKey, Cooldown[]>();
  const out: Trade[] = [];
  for (const t of fresh) {
    if (t.source !== 'mt5' || t.mistakes.includes(COOLDOWN_TAG)) continue;
    let windows = byDay.get(t.date);
    if (!windows) {
      windows = cooldownsOn(all, t.date, settings);
      byDay.set(t.date, windows);
    }
    if (windows.some((w) => t.createdAt > w.start && t.createdAt < w.end)) out.push({ ...t, mistakes: [...t.mistakes, COOLDOWN_TAG] });
  }
  return out;
}

/** "12 min left", "under a minute left", or for the loss limit "rest of the day". */
export function timeLeft(c: Cooldown, now: number): string {
  if (c.kind === 'limit') return 'rest of the day';
  const minutes = Math.ceil((c.end - now) / 60_000);
  return minutes <= 1 ? 'under a minute left' : `${minutes} min left`;
}
