import { addDays, fromKey, todayKey } from './dates';
import { makeId, type Trade } from './pnl';

/** Small deterministic PRNG so the demo data looks the same every time. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const INSTRUMENTS = [
  { symbol: 'NVDA', price: 182, qty: [20, 150], step: 10, multiplier: 1, fee: 1, vol: 1 },
  { symbol: 'AAPL', price: 231, qty: [20, 120], step: 10, multiplier: 1, fee: 1, vol: 0.8 },
  { symbol: 'TSLA', price: 344, qty: [10, 80], step: 10, multiplier: 1, fee: 1, vol: 1.3 },
  { symbol: 'SPY', price: 671, qty: [10, 60], step: 10, multiplier: 1, fee: 1, vol: 0.5 },
  { symbol: 'ES', price: 6720, qty: [1, 2], step: 1, multiplier: 50, fee: 4.5, vol: 0.3 },
  { symbol: 'MNQ', price: 24800, qty: [1, 6], step: 1, multiplier: 2, fee: 1.24, vol: 0.5 },
  { symbol: 'BTC', price: 96500, qty: [0.05, 0.4], step: 0.01, multiplier: 1, fee: 6, vol: 1.2 },
] as const;

const SETUPS = ['Opening range breakout', 'VWAP reclaim', 'Pullback', 'Earnings drift', 'Gap fade'];
const MISTAKES = ['Chased', 'Moved stop', 'Oversized', 'No plan'];
const WIN_NOTES = ['', '', 'Held to target', 'Clean entry, followed the plan'];
const LOSS_NOTES = ['', '', 'Stopped out, followed plan', 'Should have waited for confirmation'];

/** Roughly two months of weekday trading with a modest upward drift, stops on most trades and some tags. */
export function sampleTrades(): Trade[] {
  const rand = mulberry32(42);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
  const today = todayKey();
  const trades: Trade[] = [];
  let createdAt = Date.now() - 1000 * 60 * 60 * 24 * 70;

  for (let back = 62; back >= 0; back--) {
    const date = addDays(today, -back);
    const weekday = fromKey(date).getDay();
    if (weekday === 0 || weekday === 6) continue;
    if (rand() < 0.18) continue; // some days off

    const count = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const inst = pick(INSTRUMENTS);
      const side = rand() < 0.68 ? 'long' : 'short';
      const [qMin, qMax] = inst.qty;
      const rawQty = qMin + rand() * (qMax - qMin);
      const quantity = round(Math.max(inst.step, Math.round(rawQty / inst.step) * inst.step), 2);
      const entryPrice = round(inst.price * (1 + (rand() - 0.5) * 0.06), 2);

      // Risk about 0.5% of price; winners run 0.5R to 3R, losers mostly stop out near −1R.
      const riskPct = inst.vol * (0.003 + rand() * 0.004);
      const stopDistance = entryPrice * riskPct;
      const mistake = rand() < 0.3 ? pick(MISTAKES) : null;
      // Trades with a mistake win less often.
      const win = rand() < (mistake ? 0.35 : 0.58);
      const rResult = win ? 0.5 + rand() * 2.5 : -(0.6 + rand() * (mistake === 'Moved stop' ? 1.4 : 0.5));
      const dir = side === 'long' ? 1 : -1;
      const exitPrice = round(entryPrice + dir * rResult * stopDistance, 2);
      const stopPrice = rand() < 0.85 ? round(entryPrice - dir * stopDistance, 2) : null;
      const fees = round(inst.fee * (inst.multiplier > 1 ? quantity * 2 : 1), 2);

      createdAt += 1000 * 60 * 37;
      trades.push({
        id: makeId() + i,
        symbol: inst.symbol,
        side,
        quantity,
        multiplier: inst.multiplier,
        entryPrice,
        exitPrice,
        stopPrice,
        fees,
        date,
        note: pick(win ? WIN_NOTES : LOSS_NOTES),
        setups: rand() < 0.85 ? [pick(SETUPS)] : [],
        mistakes: mistake ? [mistake] : [],
        source: 'manual',
        externalId: null,
        reportedPnl: null,
        createdAt,
      });
    }
  }
  return trades;
}

function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}
