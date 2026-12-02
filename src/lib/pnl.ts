import { addDays, formatMonth, fromKey, mondayIndex, monthFirst, monthLast, monthPrefix, todayKey, type DateKey, type MonthCursor } from './dates';
import { cents } from './format';

export type Side = 'long' | 'short';

/** Where a trade came from: typed in the app, a CSV import, or MetaTrader 5 (EA sync or report import). */
export type TradeSource = 'manual' | 'csv' | 'mt5';

export interface Trade {
  id: string;
  symbol: string;
  side: Side;
  quantity: number;
  /** Contract multiplier: 1 for shares and crypto, 100 for US equity options, 50 for ES futures… */
  multiplier: number;
  entryPrice: number;
  exitPrice: number;
  /** Where the trade's initial stop was. Optional; when set, the trade gets an R-multiple. */
  stopPrice: number | null;
  fees: number;
  /** The day the trade was closed. */
  date: DateKey;
  note: string;
  /** What kind of trade this was, e.g. "Breakout", "VWAP reclaim". */
  setups: string[];
  /** What went wrong, e.g. "Chased", "Moved stop". */
  mistakes: string[];
  source: TradeSource;
  /** "mt5:<account>:<position id>" for MetaTrader trades, so the same position is never stored twice. */
  externalId: string | null;
  /**
   * Net P&L in account currency as the broker reported it (profit + commission + swap). When set it
   * replaces the price-based calculation, which can't convert forex P&L into the account currency.
   */
  reportedPnl: number | null;
  createdAt: number;
}

export type TradeInput = Omit<Trade, 'id' | 'createdAt'>;

type Priced = Pick<Trade, 'side' | 'quantity' | 'multiplier' | 'entryPrice' | 'exitPrice'> & {
  fees: number;
  reportedPnl?: number | null;
};

const hasReported = (t: { reportedPnl?: number | null }): t is { reportedPnl: number } =>
  t.reportedPnl !== null && t.reportedPnl !== undefined;

/** P&L before fees. For broker-reported trades it's backed out of the broker's net figure. */
export function grossPnl(t: Priced): number {
  if (hasReported(t)) return t.reportedPnl + t.fees;
  const direction = t.side === 'long' ? 1 : -1;
  return (t.exitPrice - t.entryPrice) * t.quantity * t.multiplier * direction;
}

export function netPnl(t: Priced): number {
  if (hasReported(t)) return cents(t.reportedPnl);
  return cents(grossPnl(t) - t.fees);
}

/**
 * Dollars at risk between entry and the initial stop. Null without a stop, or for broker-reported trades,
 * whose risk in account currency can't be worked out from prices.
 */
export function riskAmount(t: Pick<Trade, 'quantity' | 'multiplier' | 'entryPrice' | 'stopPrice'> & { reportedPnl?: number | null }): number | null {
  if (t.stopPrice === null || t.stopPrice === undefined || hasReported(t)) return null;
  const risk = Math.abs(t.entryPrice - t.stopPrice) * t.quantity * t.multiplier;
  return risk > 0 ? risk : null;
}

/**
 * The result in units of initial risk: +2R made twice what was risked, −1R lost exactly the planned amount.
 * Broker-reported trades (MT5) use price distance from the stop, which needs no contract size or currency.
 */
export function rMultiple(t: Priced & Pick<Trade, 'stopPrice'>): number | null {
  if (t.stopPrice === null || t.stopPrice === undefined) return null;
  if (hasReported(t)) {
    const distance = Math.abs(t.entryPrice - t.stopPrice);
    if (!distance) return null;
    return ((t.side === 'long' ? 1 : -1) * (t.exitPrice - t.entryPrice)) / distance;
  }
  const risk = riskAmount(t);
  return risk ? netPnl(t) / risk : null;
}

/** Newest first; trades on the same day keep the order they were logged in (latest on top). */
export function sortTrades(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) =>
    a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1,
  );
}

/** Rolling ranges that end today, a chosen calendar month or year, or everything. */
export type RangeKey = '7D' | '30D' | '90D' | 'MONTH' | 'YEAR' | 'ALL';

export const RANGES: { key: RangeKey; label: string }[] = [
  { key: '7D', label: '7D' },
  { key: '30D', label: '30D' },
  { key: '90D', label: '90D' },
  { key: 'MONTH', label: 'Month' },
  { key: 'YEAR', label: 'Year' },
  { key: 'ALL', label: 'All' },
];

/** First and last day a range covers (null = open-ended). MONTH and YEAR use the month or year in `at`. */
export function rangeBounds(range: RangeKey, at: MonthCursor, today: DateKey = todayKey()): { start: DateKey | null; end: DateKey | null } {
  switch (range) {
    case '7D':
      return { start: addDays(today, -6), end: null };
    case '30D':
      return { start: addDays(today, -29), end: null };
    case '90D':
      return { start: addDays(today, -89), end: null };
    case 'MONTH':
      return { start: monthFirst(at), end: monthLast(at) };
    case 'YEAR':
      return { start: `${at.year}-01-01`, end: `${at.year}-12-31` };
    case 'ALL':
      return { start: null, end: null };
  }
}

export function filterByRange(trades: Trade[], range: RangeKey, at: MonthCursor, today: DateKey = todayKey()): Trade[] {
  const { start, end } = rangeBounds(range, at, today);
  if (!start && !end) return trades;
  return trades.filter((t) => (!start || t.date >= start) && (!end || t.date <= end));
}

/** Words for the range, to follow "Net P&L, …": "last 30 days", "November 2026", "2026", "all time". */
export function describeRange(range: RangeKey, at: MonthCursor): string {
  switch (range) {
    case '7D':
      return 'last 7 days';
    case '30D':
      return 'last 30 days';
    case '90D':
      return 'last 90 days';
    case 'MONTH':
      return formatMonth(at.year, at.month);
    case 'YEAR':
      return String(at.year);
    case 'ALL':
      return 'all time';
  }
}

/** Trades in one calendar month, or a whole year when `month` is null. */
export function filterByPeriod(trades: Trade[], period: { year: number; month: number | null }): Trade[] {
  const prefix = period.month === null ? `${period.year}-` : monthPrefix({ year: period.year, month: period.month });
  return trades.filter((t) => t.date.startsWith(prefix));
}

/** Oldest to newest; trades on the same day in the order they were logged. */
/** Oldest first: by day, then in the order they were logged. */
export function chronological(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
}

export interface DayTotal {
  date: DateKey;
  net: number;
  count: number;
}

export function dailyTotals(trades: Trade[]): Map<DateKey, DayTotal> {
  const map = new Map<DateKey, DayTotal>();
  for (const t of trades) {
    const day = map.get(t.date) ?? { date: t.date, net: 0, count: 0 };
    day.net = cents(day.net + netPnl(t));
    day.count += 1;
    map.set(t.date, day);
  }
  return map;
}

/** Net P&L of the trades closed on one day. */
export function dayNet(trades: Trade[], day: DateKey): number {
  let net = 0;
  for (const t of trades) if (t.date === day) net += netPnl(t);
  return cents(net);
}

export interface Summary {
  net: number;
  fees: number;
  trades: number;
  wins: number;
  losses: number;
  /** Wins ÷ (wins + losses). Break-even trades are left out. Null when there are no decided trades. */
  winRate: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  /** Gross profit ÷ gross loss. Infinity when there are wins but no losses. */
  profitFactor: number | null;
  /** Average net P&L per trade. */
  expectancy: number | null;
  /** Average R across trades that have a stop. */
  avgR: number | null;
  /** How many trades have a stop (and so an R-multiple). */
  withStop: number;
  bestDay: DayTotal | null;
  worstDay: DayTotal | null;
  greenDays: number;
  redDays: number;
  /** Largest drop from a high point of running P&L, measured on end-of-day totals, as a positive amount. */
  maxDrawdown: number;
  /** The high point and the low that the largest drop ran between. */
  drawdownPeak: DateKey | null;
  drawdownTrough: DateKey | null;
  /** How far running P&L is below its high point now; 0 at a new high. */
  currentDrawdown: number;
  /** Most wins and losses in a row. Break-even trades neither extend nor break a run. */
  longestWinStreak: number;
  longestLossStreak: number;
  /** The run the latest trades are on: 3 means three wins in a row, −2 two losses, 0 no decided trades yet. */
  currentStreak: number;
}

export interface Drawdown {
  max: number;
  peak: DateKey | null;
  trough: DateKey | null;
  current: number;
}

/** Drawdown along an equity curve, which starts from zero, so a period that opens with losses counts too. */
export function drawdown(points: EquityPoint[]): Drawdown {
  let high = 0;
  let highDate: DateKey | null = points[0]?.date ?? null;
  const out: Drawdown = { max: 0, peak: null, trough: null, current: 0 };
  for (const pt of points) {
    if (pt.value > high) {
      high = pt.value;
      highDate = pt.date;
    }
    const drop = cents(high - pt.value);
    if (drop > out.max) {
      out.max = drop;
      out.peak = highDate;
      out.trough = pt.date;
    }
  }
  const last = points[points.length - 1];
  out.current = last ? cents(high - last.value) : 0;
  return out;
}

export interface Streaks {
  longestWin: number;
  longestLoss: number;
  current: number;
}

/** Runs of wins and losses in the order trades closed. Break-even trades are skipped. */
export function streaks(trades: Trade[]): Streaks {
  const out: Streaks = { longestWin: 0, longestLoss: 0, current: 0 };
  for (const t of chronological(trades)) {
    const p = netPnl(t);
    if (p > 0) out.current = out.current > 0 ? out.current + 1 : 1;
    else if (p < 0) out.current = out.current < 0 ? out.current - 1 : -1;
    else continue;
    out.longestWin = Math.max(out.longestWin, out.current);
    out.longestLoss = Math.max(out.longestLoss, -out.current);
  }
  return out;
}

/** After this many losses in a row on one day, the app suggests taking a break. */
export const TILT_LOSSES = 3;

/** Losses in a row at the end of one day's trades, in the order they were logged. Break-even trades are skipped. */
export function lossStreakOn(trades: Trade[], day: DateKey): number {
  const run = streaks(trades.filter((t) => t.date === day)).current;
  return run < 0 ? -run : 0;
}

export function summarize(trades: Trade[]): Summary {
  let net = 0;
  let fees = 0;
  let wins = 0;
  let losses = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let rSum = 0;
  let withStop = 0;

  for (const t of trades) {
    const p = netPnl(t);
    net += p;
    fees += t.fees;
    if (p > 0) {
      wins += 1;
      grossProfit += p;
    } else if (p < 0) {
      losses += 1;
      grossLoss += -p;
    }
    const r = rMultiple(t);
    if (r !== null) {
      rSum += r;
      withStop += 1;
    }
  }

  const days = [...dailyTotals(trades).values()];
  let bestDay: DayTotal | null = null;
  let worstDay: DayTotal | null = null;
  for (const d of days) {
    if (d.net > 0 && (!bestDay || d.net > bestDay.net)) bestDay = d;
    if (d.net < 0 && (!worstDay || d.net < worstDay.net)) worstDay = d;
  }

  const decided = wins + losses;
  const dd = drawdown(equityCurve(trades));
  const runs = streaks(trades);
  return {
    net: cents(net),
    fees: cents(fees),
    trades: trades.length,
    wins,
    losses,
    winRate: decided ? wins / decided : null,
    avgWin: wins ? cents(grossProfit / wins) : null,
    avgLoss: losses ? cents(-grossLoss / losses) : null,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : null,
    expectancy: trades.length ? cents(net / trades.length) : null,
    avgR: withStop ? rSum / withStop : null,
    withStop,
    bestDay,
    worstDay,
    greenDays: days.filter((d) => d.net > 0).length,
    redDays: days.filter((d) => d.net < 0).length,
    maxDrawdown: dd.max,
    drawdownPeak: dd.peak,
    drawdownTrough: dd.trough,
    currentDrawdown: dd.current,
    longestWinStreak: runs.longestWin,
    longestLossStreak: runs.longestLoss,
    currentStreak: runs.current,
  };
}

export interface EquityPoint {
  date: DateKey;
  value: number;
}

/**
 * Cumulative net P&L at the end of each trading day, starting from a zero point
 * the day before the first trade so the curve always begins on the baseline.
 */
export function equityCurve(trades: Trade[]): EquityPoint[] {
  const days = [...dailyTotals(trades).values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (days.length === 0) return [];
  const points: EquityPoint[] = [{ date: addDays(days[0].date, -1), value: 0 }];
  let running = 0;
  for (const d of days) {
    running = cents(running + d.net);
    points.push({ date: d.date, value: running });
  }
  return points;
}

// ---------------------------------------------------------------------------------------------
// Breakdowns

export type BreakdownKey = 'symbol' | 'setup' | 'mistake' | 'weekday' | 'side';

export const BREAKDOWNS: { key: BreakdownKey; label: string }[] = [
  { key: 'symbol', label: 'Symbol' },
  { key: 'setup', label: 'Setup' },
  { key: 'mistake', label: 'Mistake' },
  { key: 'weekday', label: 'Day' },
  { key: 'side', label: 'Side' },
];

export interface Group {
  key: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  net: number;
  /** Average R of the group's trades that have a stop. */
  avgR: number | null;
  /** True for the "no setup" / "no mistakes" bucket. */
  untagged?: boolean;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Groups trades and totals each group. A trade with two setups counts in both,
 * so setup groups can add up to more than the total.
 */
export function breakdown(trades: Trade[], by: BreakdownKey): Group[] {
  const groups = new Map<string, Group & { rSum: number; rCount: number; order: number }>();
  const add = (key: string, label: string, t: Trade, order = 0, untagged = false) => {
    const g = groups.get(key) ?? { key, label, trades: 0, wins: 0, losses: 0, net: 0, avgR: null, rSum: 0, rCount: 0, order, untagged };
    const p = netPnl(t);
    g.trades += 1;
    g.net = cents(g.net + p);
    if (p > 0) g.wins += 1;
    else if (p < 0) g.losses += 1;
    const r = rMultiple(t);
    if (r !== null) {
      g.rSum += r;
      g.rCount += 1;
    }
    groups.set(key, g);
  };

  for (const t of trades) {
    switch (by) {
      case 'symbol':
        add(t.symbol, t.symbol, t);
        break;
      case 'side':
        add(t.side, t.side === 'long' ? 'Long' : 'Short', t, t.side === 'long' ? 0 : 1);
        break;
      case 'weekday': {
        const i = mondayIndex(fromKey(t.date));
        add(String(i), WEEKDAYS[i], t, i);
        break;
      }
      case 'setup':
      case 'mistake': {
        const tags = by === 'setup' ? t.setups : t.mistakes;
        if (tags.length === 0) add('__none', by === 'setup' ? 'No setup tagged' : 'No mistakes', t, 0, true);
        for (const tag of tags) add(tag.toLowerCase(), tag, t);
        break;
      }
    }
  }

  const list = [...groups.values()].map(({ rSum, rCount, ...g }) => ({ ...g, avgR: rCount ? rSum / rCount : null }));
  if (by === 'weekday' || by === 'side') return list.sort((a, b) => a.order - b.order);
  // Mistakes: most costly first. Everything else: best first. The untagged bucket always goes last.
  const dir = by === 'mistake' ? 1 : -1;
  return list.sort((a, b) => (a.untagged ? 1 : b.untagged ? -1 : dir * (a.net - b.net)));
}

// ---------------------------------------------------------------------------------------------
// Tags

/** Trims, collapses spaces and caps length; returns '' for nothing usable. */
export function cleanTag(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 30);
}

/** Adds a tag unless it's already there (ignoring case). */
export function addTag(tags: string[], raw: string): string[] {
  const tag = cleanTag(raw);
  if (!tag || tags.length >= 10 || tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return tags;
  return [...tags, tag];
}

/** Every tag used so far, most used first, keeping the casing of its first use. */
export function tagSuggestions(trades: Trade[], kind: 'setups' | 'mistakes'): string[] {
  const counts = new Map<string, { tag: string; n: number }>();
  for (const t of trades) {
    for (const tag of t[kind]) {
      const k = tag.toLowerCase();
      const c = counts.get(k) ?? { tag, n: 0 };
      c.n += 1;
      counts.set(k, c);
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).map((c) => c.tag);
}

type Optional = 'stopPrice' | 'setups' | 'mistakes' | 'source' | 'externalId' | 'reportedPnl';

/** True when normalizeTrade would change nothing: every newer field already holds a value it keeps. */
export function isNormalized(t: Partial<Trade>): boolean {
  return (
    t.stopPrice !== undefined &&
    t.setups != null &&
    t.mistakes != null &&
    t.source != null &&
    t.externalId !== undefined &&
    t.reportedPnl !== undefined
  );
}

/** Older cached trades predate stops, tags and MT5 fields; fill in the new fields. */
export function normalizeTrade(t: Partial<Trade> & Omit<Trade, Optional>): Trade {
  return {
    ...t,
    stopPrice: t.stopPrice ?? null,
    setups: t.setups ?? [],
    mistakes: t.mistakes ?? [],
    source: t.source ?? 'manual',
    externalId: t.externalId ?? null,
    reportedPnl: t.reportedPnl ?? null,
  };
}

export function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
