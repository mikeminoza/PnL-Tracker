import type { BuddyCard } from './buddy';
import type { DateKey } from './dates';
import type { Grade } from './report';

/**
 * The buddies' weekly leaderboard: you and your buddies, ranked by this week's discipline, never
 * by money. Most weekly challenges done comes first, then the better discipline grade, then the
 * longer streak of disciplined days. It starts over every Monday: a card still on last week counts
 * as nothing done yet this week (its streak still counts, as streaks carry across weeks).
 */

export interface BoardEntry {
  id: string;
  card: BuddyCard;
  /** This phone's own card. */
  you?: boolean;
}

export interface BoardRow extends BoardEntry {
  /** 1 for the leader. People level on all three share a place: 1, 2, 2, 4. */
  place: number;
  /** This week's numbers: zero challenges and no grade when the card is from an older week. */
  challengesDone: number;
  grade: Grade | null;
  streak: number;
}

const GRADE_ORDER: Record<Grade, number> = { A: 5, B: 4, C: 3, D: 2, F: 1 };
const gradeScore = (grade: Grade | null) => (grade ? GRADE_ORDER[grade] : 0);

/** Positive when `a` ranks below `b`. */
function compare(a: BoardRow, b: BoardRow): number {
  return b.challengesDone - a.challengesDone || gradeScore(b.grade) - gradeScore(a.grade) || b.streak - a.streak;
}

/** Everyone on the board, best first. `thisWeek` is the Monday of the current week on this phone. */
export function weekBoard(entries: BoardEntry[], thisWeek: DateKey): BoardRow[] {
  const rows: BoardRow[] = entries.map((e) => {
    const current = e.card.weekStart >= thisWeek;
    return {
      ...e,
      place: 0,
      challengesDone: current ? e.card.challengesDone : 0,
      grade: current ? e.card.grade : null,
      streak: e.card.streak,
    };
  });
  // Level ties keep you first, then the order given (oldest buddy first).
  rows.sort((a, b) => compare(a, b) || Number(!!b.you) - Number(!!a.you));
  rows.forEach((row, i) => {
    row.place = i > 0 && compare(rows[i - 1], row) === 0 ? rows[i - 1].place : i + 1;
  });
  return rows;
}

/**
 * You and every buddy who has a card, ranked for this week; null until at least one buddy has a
 * card, as there's nobody to race before that.
 */
export function buddyBoard(
  own: BuddyCard,
  buddies: readonly { id: string; card: BuddyCard | null }[],
  thisWeek: DateKey,
): BoardRow[] | null {
  const others: BoardEntry[] = [];
  for (const b of buddies) if (b.card) others.push({ id: b.id, card: b.card });
  return others.length > 0 ? weekBoard([{ id: 'you', card: own, you: true }, ...others], thisWeek) : null;
}

/** A line about where you stand, or null when you aren't on the board. */
export function standing(rows: BoardRow[]): string | null {
  const you = rows.find((r) => r.you);
  if (!you || rows.length < 2) return null;
  const shared = rows.filter((r) => r.place === you.place).length > 1;
  if (you.place === 1) return shared ? 'You’re tied for first this week.' : 'You’re leading this week. Keep it up.';
  const ahead = rows.find((r) => r.place === you.place - 1) ?? rows.filter((r) => r.place < you.place).at(-1);
  if (ahead && ahead.challengesDone > you.challengesDone) {
    const gap = ahead.challengesDone - you.challengesDone;
    return `${gap} more ${gap === 1 ? 'challenge' : 'challenges'} to catch ${ahead.card.look.name}.`;
  }
  return shared ? `You’re tied for ${ordinal(you.place)} this week.` : `You’re ${ordinal(you.place)} this week.`;
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
}
