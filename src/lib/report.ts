import { addDays, formatMonth, formatSpan, fromKey, monthFirst, monthLast, monthOf, shiftMonth, weekStart, type DateKey } from './dates';
import { formatMoney, formatPercent, formatPnl, formatR } from './format';
import { breakdown, dailyTotals, netPnl, rMultiple, summarize, type DayTotal, type Group, type Summary, type Trade } from './pnl';
import type { JournalEntry, Settings } from './store';

/**
 * A weekly or monthly report card: the period's numbers, its highlights, and a grade for
 * discipline (stops, mistakes, the loss limit, a written plan), not for profit.
 */

export type ReportKind = 'week' | 'month';

export interface ReportPeriod {
  kind: ReportKind;
  start: DateKey;
  end: DateKey;
}

/** The Monday-to-Sunday week, or the calendar month, that `day` falls in. */
export function reportPeriod(kind: ReportKind, day: DateKey): ReportPeriod {
  if (kind === 'week') {
    const start = weekStart(day);
    return { kind, start, end: addDays(start, 6) };
  }
  const m = monthOf(day);
  return { kind, start: monthFirst(m), end: monthLast(m) };
}

export function shiftReport(p: ReportPeriod, delta: number): ReportPeriod {
  if (p.kind === 'week') return reportPeriod('week', addDays(p.start, 7 * delta));
  return reportPeriod('month', monthFirst(shiftMonth(monthOf(p.start), delta)));
}

/** "November 2026", or "Nov 24 – 30, 2026" for a week. */
export function formatReportPeriod(p: ReportPeriod): string {
  if (p.kind === 'month') {
    const m = monthOf(p.start);
    return formatMonth(m.year, m.month);
  }
  const startYear = fromKey(p.start).getFullYear();
  const endYear = fromKey(p.end).getFullYear();
  // formatSpan already names both years when a week runs across New Year.
  return startYear === endYear ? `${formatSpan(p.start, p.end)}, ${endYear}` : formatSpan(p.start, p.end);
}

export interface DisciplineCheck {
  label: string;
  hit: number;
  of: number;
}

export interface Report {
  period: ReportPeriod;
  trades: Trade[];
  summary: Summary;
  /** The week or month before, for comparison. */
  previous: { net: number; trades: number };
  bestTrade: Trade | null;
  worstTrade: Trade | null;
  bestSetup: Group | null;
  costliestMistake: Group | null;
  bestSymbol: Group | null;
  worstSymbol: Group | null;
  /** Days with trades, oldest first. */
  days: DayTotal[];
  checks: DisciplineCheck[];
  /** Share of the checks met, 0 to 1, averaged across the checks that apply. Null with no trades. */
  score: number | null;
  grade: Grade | null;
}

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export function gradeFor(score: number): Grade {
  if (score >= 0.9) return 'A';
  if (score >= 0.8) return 'B';
  if (score >= 0.7) return 'C';
  if (score >= 0.6) return 'D';
  return 'F';
}

const within = (trades: Trade[], p: ReportPeriod) => trades.filter((t) => t.date >= p.start && t.date <= p.end);

/**
 * The discipline checks for a period's trades. `withStop` counts the trades that have an
 * R-multiple (as Summary.withStop does) and `days` holds their daily totals.
 */
function disciplineChecks(
  trades: Trade[],
  withStop: number,
  days: DayTotal[],
  journal: Record<DateKey, JournalEntry>,
  settings: Settings,
): DisciplineCheck[] {
  const checks: DisciplineCheck[] = [
    { label: 'Trades with a stop', hit: withStop, of: trades.length },
    { label: 'Trades with no mistake tagged', hit: trades.filter((t) => t.mistakes.length === 0).length, of: trades.length },
  ];
  const limit = settings.dailyLossLimit;
  if (limit) {
    checks.push({ label: 'Days inside your loss limit', hit: days.filter((d) => d.net > -limit).length, of: days.length });
  }
  checks.push({ label: 'Trading days with a written plan', hit: days.filter((d) => !!journal[d.date]?.plan).length, of: days.length });
  return checks;
}

function disciplineScore(checks: DisciplineCheck[]): number | null {
  const applicable = checks.filter((c) => c.of > 0);
  return applicable.length ? applicable.reduce((sum, c) => sum + c.hit / c.of, 0) / applicable.length : null;
}

/** The grade buildReport gives the period, without building the rest of the report card. */
export function reportGrade(all: Trade[], period: ReportPeriod, journal: Record<DateKey, JournalEntry>, settings: Settings): Grade | null {
  const trades = within(all, period);
  let withStop = 0;
  for (const t of trades) if (rMultiple(t) !== null) withStop++;
  const score = disciplineScore(disciplineChecks(trades, withStop, [...dailyTotals(trades).values()], journal, settings));
  return score === null ? null : gradeFor(score);
}

export function buildReport(all: Trade[], period: ReportPeriod, journal: Record<DateKey, JournalEntry>, settings: Settings): Report {
  const trades = within(all, period);
  const before = within(all, shiftReport(period, -1));
  const summary = summarize(trades);
  const days = [...dailyTotals(trades).values()].sort((a, b) => (a.date < b.date ? -1 : 1));

  let bestTrade: Trade | null = null;
  let worstTrade: Trade | null = null;
  for (const t of trades) {
    const p = netPnl(t);
    if (p > 0 && (!bestTrade || p > netPnl(bestTrade))) bestTrade = t;
    if (p < 0 && (!worstTrade || p < netPnl(worstTrade))) worstTrade = t;
  }

  const setups = breakdown(trades, 'setup').filter((g) => !g.untagged);
  const mistakes = breakdown(trades, 'mistake').filter((g) => !g.untagged);
  const symbols = breakdown(trades, 'symbol');
  const bestSymbol = symbols[0] && symbols[0].net > 0 ? symbols[0] : null;
  const lastSymbol = symbols[symbols.length - 1];
  const worstSymbol = lastSymbol && lastSymbol.net < 0 ? lastSymbol : null;

  const checks = disciplineChecks(trades, summary.withStop, days, journal, settings);
  const score = disciplineScore(checks);

  return {
    period,
    trades,
    summary,
    previous: { net: before.reduce((sum, t) => sum + netPnl(t), 0), trades: before.length },
    bestTrade,
    worstTrade,
    bestSetup: setups[0] && setups[0].net > 0 ? setups[0] : null,
    // Mistakes are sorted most costly first.
    costliestMistake: mistakes[0] && mistakes[0].net < 0 ? mistakes[0] : null,
    bestSymbol,
    worstSymbol: worstSymbol && worstSymbol.key !== bestSymbol?.key ? worstSymbol : null,
    days,
    checks,
    score,
    grade: score === null ? null : gradeFor(score),
  };
}

/** Plain text for sharing in a message or a notes app. */
/** The report card as text. Without amounts (the share sheet's switch), no dollar figure appears. */
export function reportText(r: Report, { amounts = true }: { amounts?: boolean } = {}): string {
  const s = r.summary;
  const unit = r.period.kind;
  const lines = [`Lotling report card, ${r.period.kind === 'week' ? 'week of ' : ''}${formatReportPeriod(r.period)}`];
  if (s.trades === 0) {
    lines.push(`No trades closed this ${unit}.`);
    return lines.join('\n');
  }
  const count = `${s.trades} ${s.trades === 1 ? 'trade' : 'trades'}`;
  const winRate = s.winRate !== null ? ` (${formatPercent(s.winRate)} win rate)` : '';
  lines.push(amounts ? `Net P&L: ${formatPnl(s.net)} from ${count}${winRate}` : `${count}${winRate}`);
  if (amounts && r.previous.trades > 0) lines.push(`Previous ${unit}: ${formatPnl(r.previous.net)}`);
  const figures = [
    s.profitFactor !== null ? `Profit factor ${s.profitFactor === Infinity ? 'no losses' : s.profitFactor.toFixed(2)}` : null,
    s.avgR !== null ? `Average ${formatR(s.avgR)}` : null,
    amounts && s.maxDrawdown > 0 ? `Max drawdown ${formatMoney(-s.maxDrawdown)}` : null,
  ].filter(Boolean);
  if (figures.length) lines.push(figures.join(' · '));
  if (r.bestSetup) lines.push(`Best setup: ${r.bestSetup.label}${amounts ? `, ${formatPnl(r.bestSetup.net)}` : ''}`);
  if (r.costliestMistake) lines.push(`Costliest mistake: ${r.costliestMistake.label}${amounts ? `, ${formatPnl(r.costliestMistake.net)}` : ''}`);
  if (r.grade && r.score !== null) {
    lines.push(`Discipline: ${r.grade} (${formatPercent(r.score)})`);
    for (const c of r.checks) if (c.of > 0) lines.push(`  · ${c.label}: ${c.hit} of ${c.of}`);
  }
  return lines.join('\n');
}
