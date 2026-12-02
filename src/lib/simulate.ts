import { formatMoney } from './format';
import { TILT_LOSSES, chronological, netPnl, type Trade } from './pnl';
import type { Settings } from './store';

/**
 * What following your own rules would have made: the same trades, replayed with each rule
 * applied. A trade a rule would have kept you out of is simply left out; nothing else changes.
 */

export type RuleKey = 'limit' | 'tilt' | 'mistakes' | 'stops';

export interface RuleResult {
  key: RuleKey;
  /** "Stop at your loss limit" */
  title: string;
  /** "Stop for the day once you're down $400." */
  rule: string;
  /** Net P&L with the rule followed. */
  net: number;
  /** `net` minus what actually happened: positive when the rule would have helped. */
  diff: number;
  /** Trades the rule would have kept you out of. */
  skipped: number;
}

export interface Simulation {
  actual: number;
  /** One entry per rule that applies to these trades, most helpful first. */
  rules: RuleResult[];
  /** Every rule at once, when more than one applies. */
  all: { net: number; diff: number; skipped: number } | null;
}

interface Active {
  limit: number | null;
  tilt: boolean;
  mistakes: boolean;
  stops: boolean;
}

/** The trades kept when the given rules are followed, day by day in the order they were logged. */
function kept(trades: Trade[], rules: Active): Trade[] {
  const out: Trade[] = [];
  let day = '';
  let net = 0;
  let run = 0;
  let stopped = false;
  for (const t of chronological(trades)) {
    if (t.date !== day) {
      day = t.date;
      net = 0;
      run = 0;
      stopped = false;
    }
    // Done for the day: the limit or a losing run already said stop.
    if (stopped) continue;
    if (rules.mistakes && t.mistakes.length > 0) continue;
    if (rules.stops && t.stopPrice === null) continue;
    out.push(t);
    const p = netPnl(t);
    net += p;
    // Like the tilt alert, break-even trades neither extend nor end a losing run.
    if (p < 0) run++;
    else if (p > 0) run = 0;
    if ((rules.limit !== null && net <= -rules.limit) || (rules.tilt && run >= TILT_LOSSES)) stopped = true;
  }
  return out;
}

const total = (trades: Trade[]) => trades.reduce((sum, t) => sum + netPnl(t), 0);

export function simulateRules(trades: Trade[], settings: Settings): Simulation {
  const actual = total(trades);
  const none: Active = { limit: null, tilt: false, mistakes: false, stops: false };
  const results: RuleResult[] = [];
  const all: Active = { ...none };

  const add = (key: RuleKey, title: string, rule: string, only: Partial<Active>) => {
    const left = kept(trades, { ...none, ...only });
    const net = total(left);
    results.push({ key, title, rule, net, diff: net - actual, skipped: trades.length - left.length });
    Object.assign(all, only);
  };

  const limit = settings.dailyLossLimit;
  if (limit) add('limit', 'Stop at your loss limit', `Stop for the day once you’re down ${formatMoney(limit)}.`, { limit });
  add('tilt', `Stop after ${TILT_LOSSES} losses in a row`, `Stop for the day after ${TILT_LOSSES} losing trades in a row.`, { tilt: true });
  // Tag-based rules only mean something once some trades carry the tag.
  if (trades.some((t) => t.mistakes.length > 0)) add('mistakes', 'Skip the mistakes', 'Leave out every trade you tagged with a mistake.', { mistakes: true });
  const withStop = trades.filter((t) => t.stopPrice !== null).length;
  if (withStop > 0 && withStop < trades.length) add('stops', 'Only trade with a stop', 'Leave out every trade that had no stop.', { stops: true });

  results.sort((a, b) => b.diff - a.diff);
  let combined: Simulation['all'] = null;
  if (results.length > 1) {
    const left = kept(trades, all);
    const net = total(left);
    combined = { net, diff: net - actual, skipped: trades.length - left.length };
  }
  return { actual, rules: results, all: combined };
}
