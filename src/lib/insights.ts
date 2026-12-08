import { addDays, fromKey, mondayIndex, type DateKey } from './dates';
import { formatPercent, formatR } from './format';
import { chronological, netPnl, rMultiple, type Trade } from './pnl';

/**
 * Findings about the person's own trading, written as short sentences with the numbers behind
 * them: which setups, days, symbols and habits make or lose money. Pure and offline, from the
 * trades alone. Every finding needs enough trades behind it to be more than noise.
 */

export type InsightTone = 'good' | 'bad';

export interface Insight {
  /** Stable per kind and subject, e.g. "setup-worst:reversal". */
  id: string;
  tone: InsightTone;
  /** One short sentence: "“Reversal” is losing you money." */
  title: string;
  /** The numbers behind it. */
  detail: string;
  /** What to try, when there's something clear to try. */
  action: string | null;
  /** What it's worth in money, as a positive amount, to rank by. */
  impact: number;
  /** Trades behind it. */
  trades: number;
  /** For a weekday finding: 0 (Monday) to 6. */
  weekday?: number;
}

export interface InsightReport {
  /** Trades looked at. */
  trades: number;
  /** False below MIN_TRADES, when there are no findings yet. */
  enough: boolean;
  /** Costliest first. */
  bad: Insight[];
  /** Biggest first. */
  good: Insight[];
  /** Trades with no setup tag, which setup findings can't see. */
  untagged: number;
}

/** Trades needed in the period before anything is said. */
export const MIN_TRADES = 10;
/** Trades a setup, day, symbol or side needs before it gets a finding. */
export const MIN_GROUP = 5;
/** Mistakes are rarer, so fewer will do. */
const MIN_MISTAKE = 3;
/** A finding has to be worth at least this share of all the money traded (wins and losses together). */
const MATERIAL = 0.02;
/** Days the Overview, the mascot and the widget look back. */
export const INSIGHT_DAYS = 90;

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MINUS = '−';
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const smallDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$1,240", or "$8.50" under $10, where the cents still say something. */
function money(n: number): string {
  const a = Math.abs(n);
  return (n < 0 ? MINUS : '') + (a < 10 ? smallDollars : dollars).format(a);
}
/** "+$1,240", "−$380". */
function signed(n: number): string {
  if (Math.round(Math.abs(n) * 100) === 0) return '$0';
  return (n > 0 ? '+' : MINUS) + money(Math.abs(n));
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const ratio = (x: number) => `${(Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '')}×`;

interface Stats {
  n: number;
  net: number;
  wins: number;
  losses: number;
  /** Sum and count of R, for the trades that have a stop. */
  rSum: number;
  rN: number;
}

function stats(trades: Trade[]): Stats {
  const s: Stats = { n: 0, net: 0, wins: 0, losses: 0, rSum: 0, rN: 0 };
  for (const t of trades) {
    const p = netPnl(t);
    s.n++;
    s.net += p;
    if (p > 0) s.wins++;
    else if (p < 0) s.losses++;
    const r = rMultiple(t);
    if (r !== null) {
      s.rSum += r;
      s.rN++;
    }
  }
  return s;
}

/** "+$1,240 over 18 trades, 67% won, +0.8R a trade on average" */
function line(s: Stats): string {
  const decided = s.wins + s.losses;
  const won = decided > 0 ? `, ${formatPercent(s.wins / decided)} won` : '';
  // R covers only the trades with a stop, so it can point the other way from the money. Then it confuses
  // more than it tells, and stays out.
  const avgR = s.rN >= MIN_GROUP ? s.rSum / s.rN : null;
  const r = avgR !== null && Math.sign(avgR) === Math.sign(s.net) ? `, ${formatR(avgR)} a trade on average` : '';
  return `${signed(s.net)} over ${plural(s.n, 'trade')}${won}${r}.`;
}

interface Bucket {
  label: string;
  trades: Trade[];
}

/** Trades grouped by key; a trade under several keys (two setups) counts in each. */
function group(trades: Trade[], keysOf: (t: Trade) => { key: string; label: string }[]): Map<string, Bucket> {
  const out = new Map<string, Bucket>();
  for (const t of trades) {
    for (const { key, label } of keysOf(t)) {
      const b = out.get(key);
      if (b) b.trades.push(t);
      else out.set(key, { label, trades: [t] });
    }
  }
  return out;
}

const tagKeys = (tags: string[]) => tags.map((tag) => ({ key: tag.toLowerCase(), label: tag }));

/** The best and worst of a grouping, among groups with at least `min` trades. */
function extremes(groups: Map<string, Bucket>, min: number) {
  const ranked = [...groups.entries()]
    .map(([key, b]) => ({ key, label: b.label, s: stats(b.trades) }))
    .filter((g) => g.s.n >= min)
    .sort((a, b) => b.s.net - a.s.net);
  return {
    count: ranked.length,
    best: ranked.length > 0 && ranked[0].s.net > 0 ? ranked[0] : null,
    worst: ranked.length > 0 && ranked[ranked.length - 1].s.net < 0 ? ranked[ranked.length - 1] : null,
  };
}

export function findInsights(trades: Trade[]): InsightReport {
  const untagged = trades.filter((t) => t.setups.length === 0).length;
  if (trades.length < MIN_TRADES) return { trades: trades.length, enough: false, bad: [], good: [], untagged };
  const all = stats(trades);
  const out: Insight[] = [];

  // Setups.
  const setups = extremes(group(trades, (t) => tagKeys(t.setups)), MIN_GROUP);
  // "Best" only means something with another setup to compare it with.
  if (setups.best && setups.count >= 2) {
    out.push({
      id: `setup-best:${setups.best.key}`,
      tone: 'good',
      title: `“${setups.best.label}” is your best setup`,
      detail: line(setups.best.s),
      action: 'This is your edge. Wait for it, and keep tagging it so the numbers stay honest.',
      impact: setups.best.s.net,
      trades: setups.best.s.n,
    });
  }
  // With one setup, its "worst" is just the whole account, which the Overview already says.
  if (setups.worst && setups.count >= 2) {
    out.push({
      id: `setup-worst:${setups.worst.key}`,
      tone: 'bad',
      title: `“${setups.worst.label}” is losing you money`,
      detail: line(setups.worst.s),
      action: 'Bench it for a week, or trade it smaller until you know why it fails.',
      impact: -setups.worst.s.net,
      trades: setups.worst.s.n,
    });
  }

  // The costliest mistake, and what the rest of the trades made without it.
  const mistakes = extremes(group(trades, (t) => tagKeys(t.mistakes)), MIN_MISTAKE);
  if (mistakes.worst) {
    const key = mistakes.worst.key;
    const rest = stats(trades.filter((t) => !t.mistakes.some((m) => m.toLowerCase() === key)));
    out.push({
      id: `mistake:${key}`,
      tone: 'bad',
      title: `“${mistakes.worst.label}” cost you ${money(-mistakes.worst.s.net)}`,
      detail: `${line(mistakes.worst.s)} The rest of your trades made ${signed(rest.net)}.`,
      action: 'Put it on tomorrow’s plan as the one thing not to do.',
      impact: -mistakes.worst.s.net,
      trades: mistakes.worst.s.n,
    });
  }

  // Trades taken after two losses in a row the same day.
  const afterLosses: Trade[] = [];
  const otherwise: Trade[] = [];
  let day = '';
  let run = 0;
  for (const t of chronological(trades)) {
    if (t.date !== day) {
      day = t.date;
      run = 0;
    }
    (run >= 2 ? afterLosses : otherwise).push(t);
    const p = netPnl(t);
    // Like the tilt alert, a break-even trade neither extends nor ends a run.
    if (p < 0) run++;
    else if (p > 0) run = 0;
  }
  if (afterLosses.length >= MIN_GROUP) {
    const a = stats(afterLosses);
    const o = stats(otherwise);
    const avgAfter = a.net / a.n;
    const avgOther = o.n > 0 ? o.net / o.n : 0;
    // Clearly worse than usual: below zero, and when the rest loses too, by half as much again.
    if (avgAfter < 0 && (avgOther >= 0 || avgAfter <= avgOther * 1.5)) {
      out.push({
        id: 'after-losses',
        tone: 'bad',
        title: 'After 2 losses in a row, your next trades lose',
        detail: `They average ${signed(avgAfter)} a trade over ${plural(a.n, 'trade')}, against ${signed(avgOther)} the rest of the time.`,
        action: `A break after the 2nd loss of the day would have saved ${money(-a.net)}.`,
        impact: -a.net,
        trades: a.n,
      });
    }
  }

  // Losses with and without a stop.
  const lossesWith = trades.filter((t) => t.stopPrice !== null && netPnl(t) < 0);
  const lossesWithout = trades.filter((t) => t.stopPrice === null && netPnl(t) < 0);
  if (lossesWith.length >= MIN_MISTAKE && lossesWithout.length >= MIN_MISTAKE) {
    const avgWith = -stats(lossesWith).net / lossesWith.length;
    const avgWithout = -stats(lossesWithout).net / lossesWithout.length;
    if (avgWith > 0 && avgWithout >= avgWith * 1.3) {
      const noStop = trades.filter((t) => t.stopPrice === null).length;
      out.push({
        id: 'stops',
        tone: 'bad',
        title: `Losses without a stop run ${ratio(avgWithout / avgWith)} bigger`,
        detail: `A losing trade with no stop averages ${money(avgWithout)}, against ${money(avgWith)} with one. ${noStop} of your ${trades.length} trades had no stop.`,
        action: 'Set the stop before you enter, every time.',
        impact: (avgWithout - avgWith) * lossesWithout.length,
        trades: lossesWithout.length,
      });
    }
  }

  // Weekdays.
  const days = extremes(
    group(trades, (t) => {
      const i = mondayIndex(fromKey(t.date));
      return [{ key: String(i), label: WEEKDAYS[i] }];
    }),
    MIN_GROUP,
  );
  if (days.worst && days.best) {
    const i = Number(days.worst.key);
    out.push({
      id: `day-worst:${i}`,
      tone: 'bad',
      title: `${WEEKDAYS[i]}s are your worst day`,
      detail: line(days.worst.s),
      action: `Trade smaller on ${WEEKDAYS[i]}s, or sit one out and see.`,
      impact: -days.worst.s.net,
      trades: days.worst.s.n,
      weekday: i,
    });
  }
  if (days.best && days.count >= 2) {
    const i = Number(days.best.key);
    out.push({
      id: `day-best:${i}`,
      tone: 'good',
      title: `${WEEKDAYS[i]}s are your best day`,
      detail: line(days.best.s),
      action: null,
      impact: days.best.s.net,
      trades: days.best.s.n,
      weekday: i,
    });
  }

  // Symbols.
  const symbols = extremes(
    group(trades, (t) => [{ key: t.symbol.toUpperCase(), label: t.symbol }]),
    MIN_GROUP,
  );
  if (symbols.worst && symbols.count >= 2) {
    out.push({
      id: `symbol-worst:${symbols.worst.key}`,
      tone: 'bad',
      title: `${symbols.worst.label} is where you lose most`,
      detail: line(symbols.worst.s),
      action: `Leave ${symbols.worst.label} alone for a week and compare.`,
      impact: -symbols.worst.s.net,
      trades: symbols.worst.s.n,
    });
  }
  if (symbols.best && symbols.count >= 2) {
    out.push({
      id: `symbol-best:${symbols.best.key}`,
      tone: 'good',
      title: `${symbols.best.label} is your best market`,
      detail: line(symbols.best.s),
      action: null,
      impact: symbols.best.s.net,
      trades: symbols.best.s.n,
    });
  }

  // Long against short, when one side makes money and the other loses it.
  const longs = stats(trades.filter((t) => t.side === 'long'));
  const shorts = stats(trades.filter((t) => t.side === 'short'));
  if (longs.n >= MIN_GROUP && shorts.n >= MIN_GROUP && Math.sign(longs.net) * Math.sign(shorts.net) < 0) {
    const [lose, win, loseName, winName] = longs.net < 0 ? [longs, shorts, 'longs', 'shorts'] : [shorts, longs, 'shorts', 'longs'];
    out.push({
      id: `side:${loseName}`,
      tone: 'bad',
      title: `Your ${loseName} are losing money`,
      detail: `${loseName.charAt(0).toUpperCase()}${loseName.slice(1)}: ${line(lose)} ${winName.charAt(0).toUpperCase()}${winName.slice(1)}: ${line(win)}`,
      action: `Take only ${winName} for a week and compare.`,
      impact: -lose.net,
      trades: lose.n,
    });
  }

  // Trades past the Nth of the day: the cap that would have saved the most.
  const byDay = new Map<DateKey, Trade[]>();
  for (const t of chronological(trades)) {
    const list = byDay.get(t.date);
    if (list) list.push(t);
    else byDay.set(t.date, [t]);
  }
  let cap: Insight | null = null;
  for (let max = 2; max <= 5; max++) {
    const late: Trade[] = [];
    const early: Trade[] = [];
    let busyDays = 0;
    for (const list of byDay.values()) {
      if (list.length > max) busyDays++;
      late.push(...list.slice(max));
      early.push(...list.slice(0, max));
    }
    const l = stats(late);
    if (l.n < MIN_GROUP || busyDays < 2 || l.net >= 0) continue;
    if (!cap || -l.net > cap.impact) {
      cap = {
        id: `cap:${max}`,
        tone: 'bad',
        title: `Your trades after the ${ordinal(max)} of the day lose`,
        detail: `${signed(l.net)} over ${plural(l.n, 'trade')} on ${plural(busyDays, 'day')}. The first ${max} each day made ${signed(stats(early).net)}.`,
        action: `Cap yourself at ${max} trades a day.`,
        impact: -l.net,
        trades: l.n,
      };
    }
  }
  if (cap) out.push(cap);

  // Size of wins against size of losses.
  const decided = all.wins + all.losses;
  if (all.wins >= MIN_GROUP && all.losses >= MIN_MISTAKE) {
    const winsNet = trades.reduce((sum, t) => sum + Math.max(0, netPnl(t)), 0);
    const lossesNet = -trades.reduce((sum, t) => sum + Math.min(0, netPnl(t)), 0);
    const avgWin = winsNet / all.wins;
    const avgLoss = lossesNet / all.losses;
    const rate = all.wins / decided;
    if (rate >= 0.5 && avgLoss >= avgWin * 1.3) {
      out.push({
        id: 'sizes-bad',
        tone: 'bad',
        title: 'Your losses are bigger than your wins',
        detail: `You win ${formatPercent(rate)} of trades, but the average loss (${money(avgLoss)}) is ${ratio(avgLoss / avgWin)} the average win (${money(avgWin)}).`,
        action: 'Take losses at the stop, and give winners room to reach the target.',
        impact: (avgLoss - avgWin) * all.losses,
        trades: decided,
      });
    } else if (rate < 0.5 && avgWin >= avgLoss * 1.5) {
      out.push({
        id: 'sizes-good',
        tone: 'good',
        title: 'Your winners pay for your losers',
        detail: `You win ${formatPercent(rate)} of trades, but the average win (${money(avgWin)}) is ${ratio(avgWin / avgLoss)} the average loss (${money(avgLoss)}).`,
        action: 'Keep cutting losers early. That’s what makes this work.',
        impact: (avgWin - avgLoss) * all.wins,
        trades: decided,
      });
    }
  }

  // A finding worth less than a sliver of everything traded is noise, however it ranks.
  const traded = trades.reduce((sum, t) => sum + Math.abs(netPnl(t)), 0);
  const floor = Math.max(1, traded * MATERIAL);
  const kept = out.filter((i) => i.impact >= floor);
  const byImpact = (a: Insight, b: Insight) => b.impact - a.impact;
  return {
    trades: trades.length,
    enough: true,
    bad: kept.filter((i) => i.tone === 'bad').sort(byImpact),
    good: kept.filter((i) => i.tone === 'good').sort(byImpact),
    untagged,
  };
}

/** The finding most worth a look: the costliest leak, else the biggest edge. */
export function topInsight(report: InsightReport): Insight | null {
  return report.bad[0] ?? report.good[0] ?? null;
}

let cache: { trades: Trade[]; today: DateKey; report: InsightReport } | null = null;

/**
 * Findings over the last INSIGHT_DAYS days, cached by identity like computeGame, so the Overview
 * card, the mascot and the widget share one pass.
 */
export function recentInsights(trades: Trade[], today: DateKey): InsightReport {
  if (cache && cache.trades === trades && cache.today === today) return cache.report;
  const from = addDays(today, -(INSIGHT_DAYS - 1));
  const report = findInsights(trades.filter((t) => t.date >= from && t.date <= today));
  cache = { trades, today, report };
  return report;
}

/** "It’s Friday, your worst day. Keep it small?" when today is the person’s worst weekday, else null. */
export function weekdayWarning(report: InsightReport, today: DateKey): string | null {
  const i = mondayIndex(fromKey(today));
  const worst = report.bad.find((b) => b.weekday === i);
  if (!worst) return null;
  return `It’s ${WEEKDAYS[i]}, your worst day. Keep it small?`;
}
