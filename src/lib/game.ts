import { COOLDOWN_TAG } from './cooldown';
import { addDays, fromKey, todayKey, weekStart, type DateKey } from './dates';
import { formatMoney, formatPnl } from './format';
import { chronological, netPnl, streaks, type Trade } from './pnl';
import { reportGrade, reportPeriod } from './report';
import type { JournalEntry, Settings } from './store';

/**
 * Levels, weekly challenges and badges.
 *
 * Everything here is worked out from trades, journal entries and limits, the same way the
 * report card is, so it needs no tables of its own: it works offline, matches on every
 * device, and counts history logged before the feature existed.
 *
 * Most XP rewards discipline (stops, plans, reviews, respecting the loss limit). Results count
 * too, but less: a green week, a day at the daily goal, profit milestones. Losses never take XP
 * away, and nothing rewards the number of trades, so nothing nudges anyone to trade more.
 */

// ---------------------------------------------------------------------------------------------
// Levels

// A month of steady journaling lands around level 5; the top takes most of a year.
export const LEVELS = [
  { xp: 0, title: 'Rookie' },
  { xp: 100, title: 'Apprentice' },
  { xp: 300, title: 'Trader' },
  { xp: 600, title: 'Pro' },
  { xp: 1000, title: 'Veteran' },
  { xp: 1500, title: 'Ace' },
  { xp: 2200, title: 'Master' },
  { xp: 3000, title: 'Grandmaster' },
  { xp: 4000, title: 'Market Wizard' },
  { xp: 5500, title: 'Legend' },
] as const;

export const MAX_LEVEL = LEVELS.length;

export interface LevelInfo {
  /** 1 to MAX_LEVEL. */
  level: number;
  title: string;
  xp: number;
  /** XP where this level starts, and where the next one does (null at the top). */
  floor: number;
  next: number | null;
  /** How far through this level, 0 to 1 (1 at the top level). */
  progress: number;
}

export function levelFor(xp: number): LevelInfo {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].xp) i++;
  const floor = LEVELS[i].xp;
  const next = i + 1 < LEVELS.length ? LEVELS[i + 1].xp : null;
  return { level: i + 1, title: LEVELS[i].title, xp, floor, next, progress: next === null ? 1 : (xp - floor) / (next - floor) };
}

/** How grown the avatar's sprout is: 0 a tiny shoot … 5 a golden flower. */
export function sproutStage(level: number): number {
  if (level <= 1) return 0;
  if (level === 2) return 1;
  if (level <= 4) return 2;
  if (level <= 6) return 3;
  if (level <= 8) return 4;
  return 5;
}

// ---------------------------------------------------------------------------------------------
// The avatar's look: one complete costume and a name. Each costume unlocks with a level or a
// badge, and has its own signature move (drawn in components/costumes.tsx).

export type Outfit =
  | 'hoodie'
  | 'astronaut'
  | 'bunny'
  | 'chef'
  | 'detective'
  | 'cowboy'
  | 'scientist'
  | 'pirate'
  | 'ninja'
  | 'rockstar'
  | 'dino'
  | 'wizard'
  | 'viking'
  | 'samurai'
  | 'knight'
  | 'hero'
  | 'king'
  | 'ghost'
  | 'angel'
  | 'banker';

export interface Look {
  outfit: Outfit;
  /** What the mascot is called, shown on the progress screen. */
  name: string;
}

export const NAME_MAX = 16;
export const DEFAULT_LOOK: Look = { outfit: 'hoodie', name: 'Lotling' };

export type Unlock = { level: number } | { badge: BadgeId };

/** Two costumes for most levels from 2 to 8, then the hero, the king, and three badge costumes. */
export const OUTFITS: { id: Outfit; label: string; move: string; unlock: Unlock }[] = [
  { id: 'hoodie', label: 'Hoodie', move: 'Waves hello', unlock: { level: 1 } },
  { id: 'astronaut', label: 'Astronaut', move: 'Jetpack liftoff', unlock: { level: 2 } },
  { id: 'bunny', label: 'Bunny', move: 'Hop hop', unlock: { level: 2 } },
  { id: 'chef', label: 'Chef', move: 'Pancake flip', unlock: { level: 3 } },
  { id: 'detective', label: 'Detective', move: 'Inspects for clues', unlock: { level: 3 } },
  { id: 'cowboy', label: 'Cowboy', move: 'Lasso spin', unlock: { level: 4 } },
  { id: 'scientist', label: 'Scientist', move: 'Bubbling experiment', unlock: { level: 4 } },
  { id: 'pirate', label: 'Pirate', move: 'Ahoy with the cutlass', unlock: { level: 5 } },
  { id: 'ninja', label: 'Ninja', move: 'Shuriken throw', unlock: { level: 5 } },
  { id: 'rockstar', label: 'Rockstar', move: 'Guitar solo', unlock: { level: 6 } },
  { id: 'dino', label: 'Dino', move: 'Mighty roar', unlock: { level: 6 } },
  { id: 'wizard', label: 'Wizard', move: 'Casts a spell', unlock: { level: 7 } },
  { id: 'viking', label: 'Viking', move: 'Raises a mug', unlock: { level: 7 } },
  { id: 'samurai', label: 'Samurai', move: 'Sword slash', unlock: { level: 8 } },
  { id: 'knight', label: 'Knight', move: 'Sword and shield', unlock: { level: 8 } },
  { id: 'hero', label: 'Superhero', move: 'Flies up', unlock: { level: 9 } },
  { id: 'king', label: 'King', move: 'Royal decree', unlock: { level: 10 } },
  { id: 'ghost', label: 'Ghost', move: 'Boo!', unlock: { badge: 'journal-10' } },
  { id: 'angel', label: 'Angel', move: 'Flaps its wings', unlock: { badge: 'perfect-week' } },
  { id: 'banker', label: 'Banker', move: 'Makes it rain', unlock: { badge: 'profit-1k' } },
];

/** Looks saved before costumes existed named their outfits differently. */
const LEGACY: Record<string, Outfit> = { space: 'astronaut', suit: 'banker', robe: 'wizard', armor: 'knight', gold: 'king' };

/**
 * A look read from somewhere untrusted (the account profile, an old cache). An unknown costume
 * falls back to the hoodie, older outfit names map to their costume, and the name is tidied.
 * Null if it isn't an object at all.
 */
export function toLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const raw = typeof o.outfit === 'string' ? (LEGACY[o.outfit] ?? o.outfit) : undefined;
  return {
    outfit: OUTFITS.some((x) => x.id === raw) ? (raw as Outfit) : DEFAULT_LOOK.outfit,
    name: cleanName(typeof o.name === 'string' ? o.name : ''),
  };
}

export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || DEFAULT_LOOK.name;
}

export const sameLook = (a: Look, b: Look) => a.outfit === b.outfit && a.name === b.name;

export function isUnlocked(unlock: Unlock, level: number, earned: ReadonlySet<BadgeId>): boolean {
  return 'level' in unlock ? level >= unlock.level : earned.has(unlock.badge);
}

export function unlockLabel(unlock: Unlock): string {
  if ('level' in unlock) return `Level ${unlock.level}`;
  return `Badge: ${BADGES.find((b) => b.id === unlock.badge)?.title ?? unlock.badge}`;
}

// ---------------------------------------------------------------------------------------------
// Weekly challenges: three a week, the same three for everyone in a given week

/** Habits: picked from where last week was weakest. */
type HabitId = 'stops' | 'setups' | 'plans' | 'reviews' | 'limit' | 'noTilt' | 'lossNotes' | 'greenWeek' | 'goalDay';
/** Patterns: aimed at the costliest leak in the person's own last four weeks, with a parameter (a weekday, symbol, setup or count). */
type PatternId = 'skipDay' | 'skipSymbol' | 'skipSetup' | 'capTrades' | 'cooldown';
export type ChallengeId = HabitId | PatternId;

const CHALLENGES: Record<HabitId, { title: string; detail: string }> = {
  stops: { title: 'Stop on every trade', detail: 'Set a stop loss on every trade this week, with at least 3 trades.' },
  setups: { title: 'Name every setup', detail: 'Tag a setup on every trade this week, with at least 3 trades.' },
  plans: { title: 'Plan ahead', detail: 'Write a pre-market plan in the journal on 3 days this week.' },
  reviews: { title: 'Look back', detail: 'Write an end-of-day review in the journal on 3 days this week.' },
  limit: { title: 'Respect the limit', detail: 'Stay inside your daily loss limit on every day you trade, at least 2 days.' },
  noTilt: { title: 'No tilt', detail: 'Never take 3 losses in a row on one day, with at least 3 trades.' },
  lossNotes: { title: 'Learn from losses', detail: 'Write a note on every losing trade this week, at least 2 of them.' },
  greenWeek: { title: 'Green week', detail: 'Finish the week in profit, with at least 3 trades.' },
  goalDay: { title: 'Hit your goal', detail: 'Reach your daily goal on at least one day this week.' },
};

const POOL: HabitId[] = ['stops', 'setups', 'plans', 'reviews', 'limit', 'noTilt', 'lossNotes', 'greenWeek', 'goalDay'];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A challenge's title and rule; pattern challenges fill in their parameter. */
function describe(id: ChallengeId, param: string | undefined): { title: string; detail: string } {
  switch (id) {
    case 'skipDay': {
      const day = WEEKDAYS[Number(param)] ?? 'that day';
      return { title: `Sit out ${day}`, detail: `Don’t trade on ${day} this week, and take at least 3 trades on other days.` };
    }
    case 'skipSymbol':
      return { title: `Leave ${param} alone`, detail: `No ${param} trades this week, with at least 3 trades in other symbols.` };
    case 'skipSetup':
      return { title: `Bench “${param}”`, detail: `No trades tagged “${param}” this week, with at least 3 trades.` };
    case 'capTrades':
      return { title: `${param} trades a day, tops`, detail: `Take no more than ${param} trades on any day this week, trading on at least 2 days.` };
    case 'cooldown':
      return { title: 'Honor the cooldown', detail: 'Take no trades during a cooldown this week, with at least 3 trades.' };
    default:
      return CHALLENGES[id];
  }
}

export const CHALLENGE_XP = 50;
export const PERFECT_WEEK_XP = 50;
export const PLAN_XP = 10;
export const REVIEW_XP = 10;
export const LIMIT_DAY_XP = 5;
/** A trading day where every trade has a setup, so the review gets tagged and not just written. */
export const TAGGED_DAY_XP = 5;
/**
 * Only days from here on earn TAGGED_DAY_XP. History tagged before it existed doesn't, so adding it
 * doesn't hand out XP in bulk and move levels people already reached.
 */
export const TAGGED_FROM: DateKey = '2026-12-08';
/** Results: a week that ends in profit (3+ trades), and each day the daily goal is reached. */
export const GREEN_WEEK_XP = 20;
export const GOAL_DAY_XP = 10;
export const BADGE_XP = 50;

export interface Challenge {
  id: ChallengeId;
  title: string;
  detail: string;
  done: boolean;
  /** False when it can't be played, e.g. "Respect the limit" with no loss limit set. */
  available: boolean;
  /** 0 to 1, for a progress bar. */
  progress: number;
  /** Where it stands, e.g. "2 of 3 days". */
  label: string;
  /** Why it was picked this week, when last week pointed at it, e.g. "3 of 8 trades last week had no stop." */
  why: string | null;
}

/** One of a week's three challenges, with the reason it was chosen (if any). */
export interface Pick {
  id: ChallengeId;
  why: string | null;
  /** For a pattern challenge: the weekday (0 Sunday – 6), symbol, setup or daily trade cap it's about. */
  param?: string;
}

/** Small deterministic PRNG, so a week's challenges are always the same three. */
function seeded(text: string) {
  let seed = 0;
  for (let i = 0; i < text.length; i++) seed = (Math.imul(seed, 31) + text.charCodeAt(i)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * How strongly last week points at each challenge, 0 to 1, and why. Missing means no need.
 * Risk habits weigh most (a losing run, the loss limit, stops), then journaling (notes on
 * losses, plans, reviews, setups), then results (a red week, a missed goal).
 */
type Needs = Partial<Record<ChallengeId, { need: number; why: string }>>;

/** The most the date's randomness adds to a challenge's score: enough to vary quiet weeks, too little to beat a real weak spot. */
const JITTER = 0.2;

function needsFrom(prev: WeekData | undefined, limit: number | null, goal: number | null): Needs {
  const out: Needs = {};
  if (!prev) return out;
  const trades = prev.trades;
  const n = trades.length;
  if (n === 0) return out;
  const tradesWord = `${plural(n, 'trade')} last week`;

  const noStop = trades.filter((t) => t.stopPrice === null).length;
  if (noStop) out.stops = { need: noStop / n, why: `${noStop} of ${n} ${tradesWord} had no stop.` };
  const noSetup = trades.filter((t) => t.setups.length === 0).length;
  if (noSetup) out.setups = { need: (noSetup / n) * 0.7, why: `${noSetup} of ${n} ${tradesWord} had no setup tagged.` };

  const losers = trades.filter((t) => netPnl(t) < 0);
  const bare = losers.filter((t) => t.note.trim() === '').length;
  if (bare) out.lossNotes = { need: (bare / losers.length) * 0.8, why: `${bare} losing ${plural(bare, 'trade')} last week had no note.` };

  const worst = worstLossRun(trades);
  if (worst >= 3) out.noTilt = { need: 1, why: `Last week had ${worst} losses in a row on one day.` };
  else if (worst === 2) out.noTilt = { need: 0.35, why: 'Last week had 2 losses in a row on one day.' };

  const days = dayNets(trades);
  if (limit) {
    const over = days.filter((net) => net <= -limit).length;
    if (over) out.limit = { need: 0.6 + (0.4 * over) / days.length, why: `Last week went past your loss limit on ${over} ${plural(over, 'day')}.` };
  }
  const net = trades.reduce((sum, t) => sum + netPnl(t), 0);
  if (n >= 3 && net < 0) out.greenWeek = { need: 0.5, why: `Last week finished at ${formatPnl(net)}.` };
  if (goal && !days.some((d) => d >= goal)) out.goalDay = { need: 0.3, why: `No day last week reached your ${formatMoney(goal)} goal.` };

  // Journal habits, judged on the days that had trades.
  const tradingDays = [...new Set(trades.map((t) => t.date))];
  const missing = (field: 'plan' | 'review') => tradingDays.filter((d) => !prev.entries.some((e) => e.day === d && e[field])).length;
  const noPlan = missing('plan');
  if (noPlan) out.plans = { need: (noPlan / tradingDays.length) * 0.8, why: `${noPlan} of ${tradingDays.length} trading ${plural(tradingDays.length, 'day')} last week had no plan.` };
  const noReview = missing('review');
  if (noReview) out.reviews = { need: (noReview / tradingDays.length) * 0.7, why: `${noReview} of ${tradingDays.length} trading ${plural(tradingDays.length, 'day')} last week had no review.` };
  return out;
}

/**
 * Weeks from this Monday on also get one challenge aimed at the costliest pattern in the four
 * weeks before. Earlier weeks keep the three they always had, so past XP and levels don't move.
 */
export const PATTERNS_FROM: DateKey = '2026-12-07';
export const PATTERN_WEEKS = 4;
/** A pattern needs at least this many trades behind it before it's worth a challenge. */
const PATTERN_MIN_TRADES = 4;

export interface Leak {
  id: PatternId;
  param?: string;
  /** What it cost over the four weeks, as a positive amount. */
  loss: number;
  why: string;
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const SPAN = 'over the last 4 weeks';

/**
 * Where the last four weeks lost money in a way one week can avoid, costliest first: a weekday, a
 * symbol, a setup, trades past the Nth of the day, or trades taken during a cooldown. Each needs
 * enough trades to be more than noise, and a weekday, symbol or setup must leave plenty else to
 * trade, so no challenge amounts to "stop trading".
 */
export function leaksFrom(history: Trade[]): Leak[] {
  const out: Leak[] = [];
  const n = history.length;
  if (n < PATTERN_MIN_TRADES * 2) return out;

  const worstGroup = (keysOf: (t: Trade) => string[], build: (key: string, net: number, count: number) => Leak) => {
    const groups = new Map<string, { net: number; count: number }>();
    for (const t of history) {
      for (const key of keysOf(t)) {
        const g = groups.get(key) ?? { net: 0, count: 0 };
        g.net += netPnl(t);
        g.count++;
        groups.set(key, g);
      }
    }
    if (groups.size < 2) return;
    let worst: { key: string; net: number; count: number } | null = null;
    for (const [key, g] of groups) {
      if (g.count < PATTERN_MIN_TRADES || g.count > n * 0.6 || g.net >= 0) continue;
      if (!worst || g.net < worst.net) worst = { key, ...g };
    }
    if (worst) out.push(build(worst.key, worst.net, worst.count));
  };

  worstGroup(
    (t) => [String(fromKey(t.date).getDay())],
    (day, net, count) => ({ id: 'skipDay', param: day, loss: -net, why: `${WEEKDAYS[Number(day)]} trades lost ${formatMoney(-net)} ${SPAN} (${count} trades).` }),
  );
  worstGroup(
    (t) => [t.symbol],
    (symbol, net, count) => ({ id: 'skipSymbol', param: symbol, loss: -net, why: `${symbol} lost ${formatMoney(-net)} ${SPAN} (${count} trades).` }),
  );
  worstGroup(
    (t) => t.setups,
    (setup, net, count) => ({ id: 'skipSetup', param: setup, loss: -net, why: `“${setup}” trades lost ${formatMoney(-net)} ${SPAN} (${count} trades).` }),
  );

  // Trades past the Nth of the day: the cap that would have saved the most.
  const byDay = new Map<DateKey, Trade[]>();
  for (const t of chronological(history)) {
    const day = byDay.get(t.date);
    if (day) day.push(t);
    else byDay.set(t.date, [t]);
  }
  let cap: Leak | null = null;
  for (let max = 2; max <= 6; max++) {
    let net = 0;
    let count = 0;
    let days = 0;
    for (const trades of byDay.values()) {
      if (trades.length <= max) continue;
      days++;
      for (const t of trades.slice(max)) {
        net += netPnl(t);
        count++;
      }
    }
    if (count < PATTERN_MIN_TRADES || days < 2 || net >= 0) continue;
    if (!cap || -net > cap.loss) {
      cap = { id: 'capTrades', param: String(max), loss: -net, why: `Trades after your ${ordinal(max)} of the day lost ${formatMoney(-net)} ${SPAN} (${count} trades).` };
    }
  }
  if (cap) out.push(cap);

  const during = history.filter((t) => t.mistakes.includes(COOLDOWN_TAG));
  const duringNet = during.reduce((sum, t) => sum + netPnl(t), 0);
  if (during.length >= 2 && duringNet < 0) {
    out.push({ id: 'cooldown', loss: -duringNet, why: `${during.length} trades taken during a cooldown lost ${formatMoney(-duringNet)} ${SPAN}.` });
  }

  return out.sort((a, b) => b.loss - a.loss);
}

/**
 * The three challenges for the week that starts on `monday`: the ones last week's trades and
 * journal point at most, never last week's three again, and never one that can't be played
 * (no loss limit or daily goal set). A little randomness seeded by the date breaks ties, so a
 * clean week still gets a varied set. From PATTERNS_FROM on, when the four weeks before
 * (`history`) show a costly pattern, the first of the three is aimed at it instead. The same
 * inputs always give the same three.
 */
export function pickChallenges(
  monday: DateKey,
  prev: WeekData | undefined,
  lastWeek: ChallengeId[],
  limit: number | null,
  goal: number | null,
  history: Trade[] = [],
): Pick[] {
  const rand = seeded(monday);
  const need = needsFrom(prev, limit, goal);
  const playable = POOL.filter((id) => (id !== 'limit' || !!limit) && (id !== 'goalDay' || !!goal));
  const fresh = playable.filter((id) => !lastWeek.includes(id));
  const pool = fresh.length >= 3 ? fresh : playable;
  const habits: Pick[] = pool
    .map((id) => ({ id, score: (need[id]?.need ?? 0) + rand() * JITTER }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ id }) => ({ id, why: need[id] && need[id].need >= 0.25 ? need[id].why : null }));
  if (monday < PATTERNS_FROM) return habits;
  // Not the same kind of pattern two weeks running, so one stubborn leak doesn't crowd out the rest.
  const leak = leaksFrom(history).find((l) => !lastWeek.includes(l.id));
  if (!leak) return habits;
  return [{ id: leak.id, why: leak.why, param: leak.param }, ...habits.slice(0, 2)];
}

export interface WeekData {
  /** The week's Monday, and today (so a weekday still to come isn't judged yet). */
  start: DateKey;
  today: DateKey;
  trades: Trade[];
  /** Journal entries in the week, up to today. */
  entries: JournalEntry[];
  limit: number | null;
  goal: number | null;
}

const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
const needs = (have: number, min: number, what: string) => (have < min ? ` (needs ${min} ${what})` : '');

type Progress = Omit<Challenge, 'id' | 'title' | 'detail' | 'why'>;

/** "Don't do X this week, with at least 3 trades": broken by the first trade that does X. */
function avoid(w: WeekData, broke: (t: Trade) => boolean, what: string, brokenLabel: (count: number) => string): Progress {
  const n = w.trades.length;
  const bad = w.trades.filter(broke).length;
  if (bad > 0) return { done: false, available: true, progress: 0, label: brokenLabel(bad) };
  return {
    done: n >= 3,
    available: true,
    progress: Math.min(n, 3) / 3,
    label: n === 0 ? 'No trades yet this week' : `${n} ${plural(n, 'trade')}, ${what}${needs(n, 3, 'trades')}`,
  };
}

function evaluate(id: ChallengeId, w: WeekData, param?: string): Progress {
  const n = w.trades.length;
  switch (id) {
    case 'skipDay': {
      const weekday = Number(param);
      const name = WEEKDAYS[weekday] ?? 'that day';
      const date = addDays(w.start, (weekday + 6) % 7);
      const on = w.trades.filter((t) => t.date === date).length;
      const others = n - on;
      if (on > 0) return { done: false, available: true, progress: 0, label: `Traded ${on} ${plural(on, 'time')} on ${name}` };
      // Done once the day is over without a trade, with enough trades on the other days.
      const over = date < w.today;
      return {
        done: over && others >= 3,
        available: true,
        progress: ((over ? 1 : 0) + Math.min(others, 3) / 3) / 2,
        label: `${over ? `Sat out ${name}` : `${name} still to come`}, ${others} ${plural(others, 'trade')} on other days${needs(others, 3, 'trades')}`,
      };
    }
    case 'skipSymbol':
      return avoid(w, (t) => t.symbol === param, `none in ${param}`, (k) => `${k} ${param} ${plural(k, 'trade')} this week`);
    case 'skipSetup':
      return avoid(w, (t) => !!param && t.setups.includes(param), `none tagged “${param}”`, (k) => `${k} “${param}” ${plural(k, 'trade')} this week`);
    case 'cooldown':
      return avoid(w, (t) => t.mistakes.includes(COOLDOWN_TAG), 'none during a cooldown', (k) => `${k} ${plural(k, 'trade')} during a cooldown`);
    case 'capTrades': {
      const max = Number(param);
      const counts = new Map<DateKey, number>();
      for (const t of w.trades) counts.set(t.date, (counts.get(t.date) ?? 0) + 1);
      const busiest = Math.max(0, ...counts.values());
      if (busiest > max) return { done: false, available: true, progress: 0, label: `${busiest} trades on one day` };
      const days = counts.size;
      return {
        done: days >= 2,
        available: true,
        progress: Math.min(days, 2) / 2,
        label: days === 0 ? 'No trading days yet this week' : `${days} ${plural(days, 'day')} at ${max} or fewer${needs(days, 2, 'trading days')}`,
      };
    }
    case 'stops':
    case 'setups': {
      const hit = w.trades.filter((t) => (id === 'stops' ? t.stopPrice !== null : t.setups.length > 0)).length;
      return {
        done: n >= 3 && hit === n,
        available: true,
        progress: n ? hit / Math.max(n, 3) : 0,
        label: n === 0 ? 'No trades yet this week' : `${hit} of ${n} with ${id === 'stops' ? 'a stop' : 'a setup'}${needs(n, 3, 'trades')}`,
      };
    }
    case 'plans':
    case 'reviews': {
      const hit = w.entries.filter((e) => !!(id === 'plans' ? e.plan : e.review)).length;
      return { done: hit >= 3, available: true, progress: Math.min(hit, 3) / 3, label: `${Math.min(hit, 3)} of 3 days` };
    }
    case 'limit': {
      if (!w.limit) return { done: false, available: false, progress: 0, label: 'Set a daily loss limit in Account to play this one' };
      const limit = w.limit;
      const days = dayNets(w.trades);
      const inside = days.filter((net) => net > -limit).length;
      return {
        done: days.length >= 2 && inside === days.length,
        available: true,
        progress: days.length ? inside / Math.max(days.length, 2) : 0,
        label: days.length === 0 ? 'No trading days yet this week' : `${inside} of ${days.length} ${plural(days.length, 'day')} inside the limit${needs(days.length, 2, 'trading days')}`,
      };
    }
    case 'noTilt': {
      const worst = worstLossRun(w.trades);
      if (worst >= 3) return { done: false, available: true, progress: 0, label: `Had ${worst} losses in a row on one day` };
      return {
        done: n >= 3,
        available: true,
        progress: Math.min(n, 3) / 3,
        label: n === 0 ? 'No trades yet this week' : `${n} ${plural(n, 'trade')}, no 3-loss runs${needs(n, 3, 'trades')}`,
      };
    }
    case 'greenWeek': {
      const net = w.trades.reduce((sum, t) => sum + netPnl(t), 0);
      return {
        done: n >= 3 && net > 0,
        available: true,
        // Empty until the week is in profit, so the bar never shows green on a red week.
        progress: net > 0 ? Math.min(n, 3) / 3 : 0,
        label: n === 0 ? 'No trades yet this week' : `${formatPnl(net)} this week${needs(n, 3, 'trades')}`,
      };
    }
    case 'goalDay': {
      if (!w.goal) return { done: false, available: false, progress: 0, label: 'Set a daily goal in Account to play this one' };
      const best = Math.max(0, ...dayNets(w.trades));
      return {
        done: best >= w.goal,
        available: true,
        progress: Math.min(1, best / w.goal),
        label: best >= w.goal ? `Hit it: ${formatPnl(best)}` : `Best day ${formatPnl(best)} of ${formatMoney(w.goal)}`,
      };
    }
    case 'lossNotes': {
      const losers = w.trades.filter((t) => netPnl(t) < 0);
      const noted = losers.filter((t) => t.note.trim() !== '').length;
      return {
        done: losers.length >= 2 && noted === losers.length,
        available: true,
        progress: losers.length ? noted / Math.max(losers.length, 2) : 0,
        label: losers.length === 0 ? 'No losing trades yet this week' : `${noted} of ${losers.length} with a note${needs(losers.length, 2, 'losing trades')}`,
      };
    }
  }
}

function dayNets(trades: Trade[]): number[] {
  const byDay = new Map<DateKey, number>();
  for (const t of trades) byDay.set(t.date, (byDay.get(t.date) ?? 0) + netPnl(t));
  return [...byDay.values()];
}

/** The longest run of losses inside any single day. */
function worstLossRun(trades: Trade[]): number {
  const byDay = new Map<DateKey, Trade[]>();
  for (const t of trades) {
    const day = byDay.get(t.date);
    if (day) day.push(t);
    else byDay.set(t.date, [t]);
  }
  let worst = 0;
  for (const day of byDay.values()) worst = Math.max(worst, streaks(day).longestLoss);
  return worst;
}

function weekChallenges(picks: Pick[], w: WeekData): Challenge[] {
  return picks.map(({ id, why, param }) => ({ id, ...describe(id, param), ...evaluate(id, w, param), why }));
}

// ---------------------------------------------------------------------------------------------
// Badges: one-off milestones

export type BadgeId =
  | 'first-trade'
  | 'journal-10'
  | 'plan-streak-5'
  | 'perfect-week'
  | 'challenges-10'
  | 'grade-a'
  | 'stops-50'
  | 'limit-20'
  | 'trades-100'
  | 'journal-50'
  | 'profit-1k'
  | 'profit-10k'
  | 'profit-100k';

/** `money` badges count dollars of all-time net P&L rather than a number of things. */
export const BADGES: { id: BadgeId; title: string; detail: string; target: number; money?: boolean }[] = [
  { id: 'first-trade', title: 'First entry', detail: 'Log your first trade.', target: 1 },
  { id: 'journal-10', title: 'Dear diary', detail: 'Write in the journal on 10 days.', target: 10 },
  { id: 'plan-streak-5', title: 'Prepared', detail: 'Write a pre-market plan on 5 trading days in a row.', target: 5 },
  { id: 'perfect-week', title: 'Perfect week', detail: 'Finish all 3 challenges in one week.', target: 1 },
  { id: 'challenges-10', title: 'Challenger', detail: 'Finish 10 weekly challenges.', target: 10 },
  { id: 'grade-a', title: 'Straight A', detail: 'Get an A for discipline in a week with at least 3 trades.', target: 1 },
  { id: 'stops-50', title: 'Safety first', detail: 'Set a stop on 50 trades in a row.', target: 50 },
  { id: 'limit-20', title: 'Iron discipline', detail: 'Stay inside your loss limit on 20 trading days in a row.', target: 20 },
  { id: 'trades-100', title: 'Centurion', detail: 'Journal 100 trades.', target: 100 },
  { id: 'journal-50', title: 'Habit formed', detail: 'Write in the journal on 50 days.', target: 50 },
  { id: 'profit-1k', title: 'In the green', detail: 'Reach +$1,000 net P&L, all time.', target: 1_000, money: true },
  { id: 'profit-10k', title: 'Five figures', detail: 'Reach +$10,000 net P&L, all time.', target: 10_000, money: true },
  { id: 'profit-100k', title: 'Six figures', detail: 'Reach +$100,000 net P&L, all time.', target: 100_000, money: true },
];

export interface Badge {
  id: BadgeId;
  title: string;
  detail: string;
  earned: boolean;
  /** Best so far toward the target, capped at the target (never below zero). */
  count: number;
  target: number;
  money?: boolean;
}

function totalNet(trades: Trade[]): number {
  return trades.reduce((sum, t) => sum + netPnl(t), 0);
}

/** The longest run of consecutive items that pass `test`. */
function longestRun<T>(items: T[], test: (item: T) => boolean): number {
  let run = 0;
  let best = 0;
  for (const item of items) {
    run = test(item) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Everything together

export interface GameState {
  xp: number;
  level: LevelInfo;
  /** This week's challenges, and the picks behind them (to lock for the rest of the week). */
  week: { start: DateKey; end: DateKey; challenges: Challenge[]; picks: Pick[] };
  badges: Badge[];
  earned: ReadonlySet<BadgeId>;
  /** Where the XP came from, for the progress screen. */
  sources: { label: string; xp: number }[];
  challengesDone: number;
}

let cache: { args: unknown[]; state: GameState } | null = null;

/** This week's three challenges as first shown, kept so they don't change mid-week. */
export interface LockedWeek {
  week: DateKey;
  picks: Pick[];
}

/**
 * The whole game state. Screens call this with the store's arrays, so the last result is
 * cached by identity: the Overview, the progress screen and the level-up check share one run.
 * `locked` holds this week's picks once they've been shown, so logging or editing last week's
 * trades mid-week doesn't swap this week's challenges.
 */
export function computeGame(
  trades: Trade[],
  journal: Record<DateKey, JournalEntry>,
  settings: Settings,
  today: DateKey = todayKey(),
  locked: LockedWeek | null = null,
): GameState {
  const args = [trades, journal, settings, today, locked];
  if (cache && cache.args.every((a, i) => a === args[i])) return cache.state;
  const state = compute(trades, journal, settings, today, locked);
  cache = { args, state };
  return state;
}

function compute(all: Trade[], journal: Record<DateKey, JournalEntry>, settings: Settings, today: DateKey, locked: LockedWeek | null): GameState {
  const trades = all.filter((t) => t.date <= today);
  const entries = Object.values(journal).filter((e) => e.day <= today && (e.plan || e.review));
  const limit = settings.dailyLossLimit;
  const goal = settings.dailyGoal;

  // Group by week (Monday start).
  const thisWeek = weekStart(today);
  const weeks = new Map<DateKey, WeekData>([[thisWeek, { start: thisWeek, today, trades: [], entries: [], limit, goal }]]);
  const weekOf = (day: DateKey) => {
    const key = weekStart(day);
    let w = weeks.get(key);
    if (!w) weeks.set(key, (w = { start: key, today, trades: [], entries: [], limit, goal }));
    return w;
  };
  for (const t of trades) weekOf(t.date).trades.push(t);
  for (const e of entries) weekOf(e.day).entries.push(e);

  let challengesDone = 0;
  let perfectWeeks = 0;
  let aWeeks = 0;
  let greenWeeks = 0;
  let current: Challenge[] = [];
  let currentPicks: Pick[] = [];
  // Walk every week from the first one with anything in it, so each week's picks can avoid the
  // week before's (even across empty weeks). Each week's picks come from the week before's data.
  const first = [...weeks.keys()].sort()[0] ?? thisWeek;
  const historyBefore = (monday: DateKey) => {
    const out: Trade[] = [];
    for (let k = 1; k <= PATTERN_WEEKS; k++) out.push(...(weeks.get(addDays(monday, -7 * k))?.trades ?? []));
    return out;
  };
  let lastWeek: ChallengeId[] = [];
  for (let monday = first; monday <= thisWeek; monday = addDays(monday, 7)) {
    const w = weeks.get(monday);
    const picks =
      monday === thisWeek && locked?.week === thisWeek
        ? locked.picks
        : pickChallenges(monday, weeks.get(addDays(monday, -7)), lastWeek, limit, goal, monday < PATTERNS_FROM ? [] : historyBefore(monday));
    lastWeek = picks.map((p) => p.id);
    if (monday === thisWeek) currentPicks = picks;
    if (!w) continue;
    const list = weekChallenges(picks, w);
    const done = list.filter((c) => c.done).length;
    challengesDone += done;
    if (done === list.length) perfectWeeks++;
    if (monday === thisWeek) current = list;
    if (w.trades.length >= 3 && w.trades.reduce((sum, t) => sum + netPnl(t), 0) > 0) greenWeeks++;
    if (w.trades.length >= 3 && reportGrade(w.trades, reportPeriod('week', monday), journal, settings) === 'A') aWeeks++;
  }

  // Trading days in order, with their net, for the runs.
  const days = new Map<DateKey, number>();
  for (const t of trades) days.set(t.date, (days.get(t.date) ?? 0) + netPnl(t));
  const dayList = [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const chronological = [...trades].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
  // All-time net P&L for the profit badges, never below zero for their progress counters.
  const profit = Math.max(0, totalNet(trades));

  const counts: Record<BadgeId, number> = {
    'first-trade': trades.length,
    'journal-10': entries.length,
    'plan-streak-5': longestRun(dayList, ([day]) => !!journal[day]?.plan),
    'perfect-week': perfectWeeks,
    'challenges-10': challengesDone,
    'grade-a': aWeeks,
    'stops-50': longestRun(chronological, (t) => t.stopPrice !== null),
    'limit-20': limit ? longestRun(dayList, ([, net]) => net > -limit) : 0,
    'trades-100': trades.length,
    'journal-50': entries.length,
    'profit-1k': profit,
    'profit-10k': profit,
    'profit-100k': profit,
  };
  const badges: Badge[] = BADGES.map((b) => ({ ...b, count: Math.min(counts[b.id], b.target), earned: counts[b.id] >= b.target }));
  const earned = new Set(badges.filter((b) => b.earned).map((b) => b.id));

  const plans = entries.filter((e) => e.plan).length;
  const reviews = entries.filter((e) => e.review).length;
  const limitDays = limit ? dayList.filter(([, net]) => net > -limit).length : 0;
  const goalDays = goal ? dayList.filter(([, net]) => net >= goal).length : 0;
  const untaggedDays = new Set(trades.filter((t) => t.setups.length === 0).map((t) => t.date));
  const taggedDays = dayList.filter(([day]) => day >= TAGGED_FROM && !untaggedDays.has(day)).length;
  const sources = [
    { label: `${challengesDone} ${plural(challengesDone, 'challenge')} finished`, xp: challengesDone * CHALLENGE_XP },
    { label: `${perfectWeeks} perfect ${plural(perfectWeeks, 'week')}`, xp: perfectWeeks * PERFECT_WEEK_XP },
    { label: `${plans} pre-market ${plural(plans, 'plan')}`, xp: plans * PLAN_XP },
    { label: `${reviews} end-of-day ${plural(reviews, 'review')}`, xp: reviews * REVIEW_XP },
    { label: `${taggedDays} fully tagged ${plural(taggedDays, 'day')}`, xp: taggedDays * TAGGED_DAY_XP },
    { label: `${limitDays} ${plural(limitDays, 'day')} inside your loss limit`, xp: limitDays * LIMIT_DAY_XP },
    { label: `${greenWeeks} green ${plural(greenWeeks, 'week')}`, xp: greenWeeks * GREEN_WEEK_XP },
    { label: `${goalDays} ${plural(goalDays, 'day')} at your daily goal`, xp: goalDays * GOAL_DAY_XP },
    { label: `${earned.size} ${plural(earned.size, 'badge')}`, xp: earned.size * BADGE_XP },
  ];
  const xp = sources.reduce((sum, s) => sum + s.xp, 0);

  return {
    xp,
    level: levelFor(xp),
    week: { start: thisWeek, end: addDays(thisWeek, 6), challenges: current, picks: currentPicks },
    badges,
    earned,
    sources,
    challengesDone,
  };
}

// ---------------------------------------------------------------------------------------------
// The avatar's mood follows today

export type Mood = 'happy' | 'calm' | 'worried' | 'excited' | 'focused' | 'sleepy';

/** Days without a trade or a journal entry before the avatar starts to doze. */
export const SLEEPY_AFTER_DAYS = 7;

/**
 * Worried after the loss limit or a losing run, excited at the daily goal, happy on a green day,
 * focused on a red one, sleepy after a week away, and calm otherwise. `idleDays` is how long since
 * the last trade or journal entry, or null for a brand-new account.
 */
export function moodFor(todayNet: number, todayCount: number, settings: Settings, lossRun: number, tiltAt: number, idleDays: number | null = null): Mood {
  const { dailyGoal, dailyLossLimit } = settings;
  if ((dailyLossLimit !== null && todayNet <= -dailyLossLimit) || lossRun >= tiltAt) return 'worried';
  if (dailyGoal !== null && todayNet >= dailyGoal) return 'excited';
  if (todayCount > 0 && todayNet > 0) return 'happy';
  if (todayCount > 0 && todayNet < 0) return 'focused';
  if (idleDays !== null && idleDays >= SLEEPY_AFTER_DAYS) return 'sleepy';
  return 'calm';
}
