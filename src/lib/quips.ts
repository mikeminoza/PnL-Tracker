import { LEVELS, TAGGED_DAY_XP, type GameState, type Mood } from './game';

/**
 * What the avatar says in its speech bubble on the Overview: one short line picked from the
 * person's own day, most urgent first. Pure, so it's easy to test.
 */

export interface QuipContext {
  game: GameState;
  mood: Mood;
  name: string;
  /** The cooldown running now, if any. */
  cooldown: 'tilt' | 'limit' | null;
  /** Trades closed today, and losses in a row at the end of today. */
  todayCount: number;
  lossRun: number;
  limitHit: boolean;
  /** Today's journal. */
  hasPlan: boolean;
  hasReview: boolean;
  /** Today's trades with no setup tag yet. */
  untaggedToday: number;
  /** "It’s Friday, your worst day. Keep it small?" when today is the worst weekday in Insights. */
  weekdayWarning: string | null;
  /** The top finding in Insights, as its title, or null. */
  insight: string | null;
  /** Local hour 0–23 and weekday 0 (Sunday) – 6. */
  hour: number;
  weekday: number;
  /** Any trades at all in the account. */
  hasTrades: boolean;
}

export function quipFor(c: QuipContext): string {
  const { game } = c;
  const done = game.week.challenges.filter((ch) => ch.done).length;
  const left = game.level.next === null ? null : game.level.next - game.xp;
  const weekday = c.weekday >= 1 && c.weekday <= 5;

  if (!c.hasTrades) return `Hi, I’m ${c.name}! Log a trade or write a plan and I’ll start growing.`;
  if (c.cooldown === 'tilt') return 'Rough run, so I’m napping for 15 minutes. Join me? No trades till I wake up.';
  if (c.cooldown === 'limit' || c.limitHit) return 'Loss limit reached. Done for today, back fresh tomorrow.';
  if (c.lossRun >= 3) return `${c.lossRun} losses in a row. Step away for a bit?`;
  if (c.mood === 'excited') return 'Daily goal hit! Protect the win and call it a day?';
  if (done === 3) return 'Perfect week: all three challenges done!';
  if (left !== null && left <= 40) return `Only ${left} XP to ${LEVELS[game.level.level].title}!`;
  if (c.weekdayWarning && c.todayCount === 0 && c.hour >= 5 && c.hour < 15) return c.weekdayWarning;
  if (weekday && c.hour >= 5 && c.hour < 12 && !c.hasPlan && c.todayCount === 0) return 'Morning! Write a quick plan before the open?';
  if (c.todayCount > 0 && c.hour >= 15 && !c.hasReview) return 'Trades are in. Two lines of review?';
  if (c.untaggedToday > 0 && c.hour >= 15) {
    const n = c.untaggedToday;
    return `${n === 1 ? 'One trade' : `${n} trades`} today without a setup. Tag ${n === 1 ? 'it' : 'them'} in the Calendar for +${TAGGED_DAY_XP} XP?`;
  }
  if (c.mood === 'sleepy') return 'Missed you! Log a trade or jot down a plan.';
  if (c.mood === 'focused') return 'Red day. Stick to the plan, not the P&L.';
  if (c.mood === 'happy') return 'Green day. Nice and steady.';

  // Shares the quiet hours with the challenges, so neither line goes stale.
  if (c.insight && c.hour % 2 === 0) return `${c.insight}. More in Insights.`;
  const next = game.week.challenges.find((ch) => !ch.done && ch.available);
  if (next) return `${done} of 3 challenges done. Next up: ${lowerFirst(next.title)} (${lowerFirst(next.label)}).`;
  return 'Plan the trade, trade the plan.';
}

/** "Leave ES alone" → "leave ES alone": only the first letter, so symbols and weekdays keep their capitals. */
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
