/**
 * A long list saved as several smaller pieces (a month of trades each, say), so a change rewrites
 * only the pieces it touched and no single saved value grows without limit. Android's
 * AsyncStorage can't read back a value much over 2 MB, which one list of every trade reaches at
 * a few thousand trades.
 *
 * `runs` records the original order, as [piece, how many] in a row, so joining the pieces gives
 * back exactly the list that was split. Pure, so it's easy to test.
 */

export type Runs = [piece: string, count: number][];

export function splitList<T>(list: readonly T[], pieceOf: (item: T) => string): { runs: Runs; pieces: Map<string, T[]> } {
  const runs: Runs = [];
  const pieces = new Map<string, T[]>();
  for (const item of list) {
    const piece = pieceOf(item);
    const last = runs[runs.length - 1];
    if (last && last[0] === piece) last[1]++;
    else runs.push([piece, 1]);
    let items = pieces.get(piece);
    if (!items) pieces.set(piece, (items = []));
    items.push(item);
  }
  return { runs, pieces };
}

/**
 * The list splitList cut up, in its original order. Should the pieces not match the runs (a save
 * cut short), whatever is there is still returned, the extras at the end, rather than dropped.
 */
export function joinList<T>(runs: Runs, pieces: ReadonlyMap<string, readonly T[]>): T[] {
  const used = new Map<string, number>();
  const out: T[] = [];
  for (const [piece, count] of runs) {
    const items = pieces.get(piece);
    const from = used.get(piece) ?? 0;
    const to = Math.min(from + count, items?.length ?? 0);
    for (let i = from; i < to; i++) out.push(items![i]);
    used.set(piece, to);
  }
  for (const [piece, items] of pieces) {
    for (let i = used.get(piece) ?? 0; i < items.length; i++) out.push(items[i]);
  }
  return out;
}

/** Same items, in the same order. */
export function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
