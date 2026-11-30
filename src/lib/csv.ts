import { isValidKey, toKey, type DateKey } from './dates';
import { addTag, type Side, type Trade, type TradeInput } from './pnl';

/**
 * Generic broker CSV import: parse the file, guess which column is which,
 * let the person correct the guesses, then turn each row into a trade (or a
 * reason it was skipped).
 */

// ---------------------------------------------------------------------------------------------
// Parsing

/** RFC 4180-style parser: quoted fields, "" escapes, CRLF or LF, comma / semicolon / tab delimiters. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const delimiter = detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== '')).map((r) => r.map((f) => f.trim()));
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const outsideQuotes = firstLine.replace(/"[^"]*"/g, '');
  const counts = [',', ';', '\t'].map((d) => ({ d, n: outsideQuotes.split(d).length - 1 }));
  return counts.sort((a, b) => b.n - a.n)[0].n > 0 ? counts[0].d : ',';
}

// ---------------------------------------------------------------------------------------------
// Columns

export type FieldKey =
  | 'symbol'
  | 'side'
  | 'quantity'
  | 'entryPrice'
  | 'exitPrice'
  | 'date'
  | 'fees'
  | 'stopPrice'
  | 'multiplier'
  | 'setups'
  | 'mistakes'
  | 'note';

export interface FieldInfo {
  key: FieldKey;
  label: string;
  required: boolean;
  hint?: string;
  synonyms: string[];
}

export const FIELDS: FieldInfo[] = [
  { key: 'symbol', label: 'Symbol', required: true, synonyms: ['symbol', 'ticker', 'instrument', 'contract', 'underlying', 'asset', 'market', 'security', 'product'] },
  { key: 'date', label: 'Close date', required: true, synonyms: ['close date', 'closed on', 'closed', 'exit date', 'exit time', 'close time', 'closed at', 'sell date', 'trade date', 'date', 'time'] },
  { key: 'quantity', label: 'Quantity', required: true, synonyms: ['quantity', 'qty', 'size', 'shares', 'contracts', 'units', 'lots', 'volume', 'amount'] },
  { key: 'entryPrice', label: 'Entry price', required: true, synonyms: ['entry price', 'avg entry price', 'average entry', 'entry', 'open price', 'buy price', 'avg buy price', 'price in', 'entry px'] },
  { key: 'exitPrice', label: 'Exit price', required: true, synonyms: ['exit price', 'avg exit price', 'average exit', 'exit', 'close price', 'sell price', 'avg sell price', 'price out', 'exit px'] },
  { key: 'side', label: 'Side', required: false, hint: 'Long/short or buy/sell. Without it, negative quantities count as shorts.', synonyms: ['side', 'direction', 'long/short', 'buy/sell', 'b/s', 'position', 'action', 'type'] },
  { key: 'fees', label: 'Fees', required: false, synonyms: ['fees', 'fee', 'commission', 'commissions', 'comm', 'costs', 'total fees'] },
  { key: 'stopPrice', label: 'Stop loss', required: false, synonyms: ['stop loss', 'stop price', 'initial stop', 'stop', 'sl'] },
  { key: 'multiplier', label: 'Multiplier', required: false, hint: 'Defaults to 1. Use 100 for options.', synonyms: ['multiplier', 'point value', 'contract size', 'mult'] },
  { key: 'setups', label: 'Setups', required: false, hint: 'Several in one cell can be split by commas or semicolons.', synonyms: ['setup', 'setups', 'strategy', 'strategies', 'playbook', 'tags', 'tag'] },
  { key: 'mistakes', label: 'Mistakes', required: false, synonyms: ['mistake', 'mistakes', 'errors', 'error'] },
  { key: 'note', label: 'Note', required: false, synonyms: ['note', 'notes', 'comment', 'comments', 'memo', 'description'] },
];

export type Mapping = Partial<Record<FieldKey, number>>;

const normalizeHeader = (h: string) => h.toLowerCase().replace(/[_\-.()#]/g, ' ').replace(/\s+/g, ' ').trim();

/** Best guess at which column holds what. Exact name matches win; then partial matches. Each column is used once. */
export function guessMapping(headers: string[]): Mapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: Mapping = {};
  for (const pass of ['exact', 'partial'] as const) {
    for (const field of FIELDS) {
      if (mapping[field.key] !== undefined) continue;
      for (const syn of field.synonyms) {
        const i = normalized.findIndex(
          (h, idx) => !used.has(idx) && (pass === 'exact' ? h === syn : syn.length > 3 && h.includes(syn)),
        );
        if (i >= 0) {
          mapping[field.key] = i;
          used.add(i);
          break;
        }
      }
    }
  }
  return mapping;
}

// ---------------------------------------------------------------------------------------------
// Values

export type DateOrder = 'mdy' | 'dmy';

/** Looks at the dates to tell 11/30 (month first) from 30/11 (day first). Null when every date fits both. */
export function detectDateOrder(values: string[]): DateOrder | null {
  for (const v of values) {
    const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/);
    if (!m) continue;
    if (Number(m[1]) > 12) return 'dmy';
    if (Number(m[2]) > 12) return 'mdy';
  }
  return null;
}

export function parseCsvDate(value: string, order: DateOrder): DateKey | null {
  const s = value.trim();
  const make = (y: number, m: number, d: number) => {
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return isValidKey(key) ? key : null;
  };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return make(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    return order === 'mdy' ? make(y, a, b) : make(y, b, a);
  }
  // Written-out dates like "Nov 30, 2026".
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : toKey(new Date(t));
}

/** "$1,234.50", "(12.30)", "1.234,50", "-3" → numbers. NaN when it isn't one. */
export function parseCsvNumber(value: string): number {
  let s = value.trim().replace(/[$€£¥\s]/g, '');
  if (s === '') return NaN;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const n = Number(s);
  return negative ? -n : n;
}

export function parseSide(value: string): Side | null {
  const s = value.trim().toLowerCase();
  if (['long', 'l', 'buy', 'b', 'bot', 'bought', 'buy to open', 'bto', 'buy to cover'].includes(s)) return 'long';
  if (['short', 's', 'sell', 'sld', 'sold', 'sell short', 'ss', 'sell to open', 'sto'].includes(s)) return 'short';
  return null;
}

function splitTags(value: string): string[] {
  return value.split(/[;,|]/).reduce<string[]>((tags, t) => addTag(tags, t), []);
}

// ---------------------------------------------------------------------------------------------
// Rows to trades

export interface ImportOptions {
  dateOrder: DateOrder;
  /** The price columns are buy and sell prices, so for shorts the sell price is the entry. */
  buySellPrices: boolean;
}

export interface ImportResult {
  trades: TradeInput[];
  skipped: { line: number; reason: string }[];
  duplicates: number;
}

const tradeKey = (t: Pick<Trade, 'symbol' | 'side' | 'date' | 'quantity' | 'entryPrice' | 'exitPrice'>) =>
  [t.symbol, t.side, t.date, t.quantity, t.entryPrice, t.exitPrice].join('|');

export function convertRows(rows: string[][], mapping: Mapping, options: ImportOptions, existing: Trade[]): ImportResult {
  const known = new Set(existing.map(tradeKey));
  const trades: TradeInput[] = [];
  const skipped: ImportResult['skipped'] = [];
  let duplicates = 0;
  const cell = (row: string[], key: FieldKey) => (mapping[key] === undefined ? '' : (row[mapping[key]!] ?? ''));

  rows.forEach((row, index) => {
    const line = index + 2; // +1 for the header row, +1 because people count lines from 1
    const skip = (reason: string) => skipped.push({ line, reason });

    const symbol = cell(row, 'symbol').toUpperCase().slice(0, 16);
    if (!symbol) return skip('no symbol');

    const date = parseCsvDate(cell(row, 'date'), options.dateOrder);
    if (!date) return skip(`couldn’t read the date “${cell(row, 'date')}”`);

    const rawQty = parseCsvNumber(cell(row, 'quantity'));
    if (!Number.isFinite(rawQty) || rawQty === 0) return skip('quantity is missing or 0');

    const sideText = cell(row, 'side');
    const side = mapping.side !== undefined && sideText ? parseSide(sideText) : rawQty < 0 ? 'short' : 'long';
    if (!side) return skip(`couldn’t tell long from short in “${sideText}”`);

    let entryPrice = parseCsvNumber(cell(row, 'entryPrice'));
    let exitPrice = parseCsvNumber(cell(row, 'exitPrice'));
    if (!(entryPrice >= 0) || !(exitPrice >= 0)) return skip('entry or exit price is missing');
    if (options.buySellPrices && side === 'short') [entryPrice, exitPrice] = [exitPrice, entryPrice];

    const feesText = cell(row, 'fees');
    const fees = feesText ? Math.abs(parseCsvNumber(feesText)) : 0;
    if (!Number.isFinite(fees)) return skip(`couldn’t read the fees “${feesText}”`);

    const multText = cell(row, 'multiplier');
    const multiplier = multText ? parseCsvNumber(multText) : 1;
    if (!(multiplier > 0)) return skip(`couldn’t read the multiplier “${multText}”`);

    const stopText = cell(row, 'stopPrice');
    const stop = stopText ? parseCsvNumber(stopText) : NaN;
    // A stop on the wrong side of the entry can't give a meaningful R, so it's left out rather than skipping the trade.
    const stopValid = stop >= 0 && stop !== entryPrice && (side === 'long' ? stop < entryPrice : stop > entryPrice);

    const trade: TradeInput = {
      symbol,
      side,
      quantity: Math.abs(rawQty),
      multiplier,
      entryPrice,
      exitPrice,
      stopPrice: stopValid ? stop : null,
      fees,
      date,
      note: cell(row, 'note').slice(0, 2000),
      setups: splitTags(cell(row, 'setups')),
      mistakes: splitTags(cell(row, 'mistakes')),
      source: 'csv',
      externalId: null,
      reportedPnl: null,
    };

    const key = tradeKey(trade);
    if (known.has(key)) {
      duplicates += 1;
      return;
    }
    known.add(key);
    trades.push(trade);
  });

  return { trades, skipped, duplicates };
}
