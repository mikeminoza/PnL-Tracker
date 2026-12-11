import { isValidKey, toKey, type DateKey } from './dates';
import { addTag, type Side, type Trade, type TradeInput } from './pnl';

/**
 * Generic broker CSV import: parse the file, guess which column is which,
 * let the person correct the guesses, then turn the rows into trades (or
 * reasons they were skipped).
 *
 * A file comes in one of two layouts. In a trades file each row is a whole
 * trade, with an entry and an exit price. In a fills file each row is one buy
 * or sell, the way most brokers export executions, and the rows are paired
 * into trades: see convertFills.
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
  | 'price'
  | 'date'
  | 'time'
  | 'fees'
  | 'stopPrice'
  | 'multiplier'
  | 'setups'
  | 'mistakes'
  | 'note';

/** A trades file has one row per trade; a fills file one row per buy or sell. */
export type Layout = 'trades' | 'fills';

export interface FieldInfo {
  key: FieldKey;
  label: string;
  required: boolean;
  hint?: string;
  synonyms: string[];
}

interface FieldSpec extends FieldInfo {
  /** Only used in this layout. */
  only?: Layout;
  /** Label, hint and whether it's required when the file is fills, where these differ. */
  fills?: Partial<Pick<FieldInfo, 'label' | 'required' | 'hint'>>;
}

// The order guessMapping tries them in: a field earlier in the list gets first pick of the columns,
// so the specific price fields come before the plain "price" of a fills file.
const SPECS: FieldSpec[] = [
  { key: 'symbol', label: 'Symbol', required: true, synonyms: ['symbol', 'ticker', 'instrument', 'contract', 'underlying', 'asset', 'market', 'security', 'product', 'pair'] },
  {
    key: 'date',
    label: 'Close date',
    required: true,
    fills: { label: 'Date', hint: 'With the time in the same column, fills on one day are put in order by it.' },
    synonyms: ['close date', 'closed on', 'closed', 'exit date', 'exit time', 'close time', 'closed at', 'sell date', 'trade date', 'date', 'time'],
  },
  {
    key: 'time',
    label: 'Time',
    required: false,
    only: 'fills',
    hint: 'Puts fills on one day in order. Not needed when the date column has the time in it.',
    synonyms: ['time', 'fill time', 'exec time', 'execution time', 'trade time', 'time of day'],
  },
  {
    key: 'quantity',
    label: 'Quantity',
    required: true,
    synonyms: ['quantity', 'qty', 'size', 'shares', 'contracts', 'units', 'lots', 'filled qty', 'fill qty', 'exec qty', 'filled', 'executed', 'volume', 'amount'],
  },
  { key: 'entryPrice', label: 'Entry price', required: true, only: 'trades', synonyms: ['entry price', 'avg entry price', 'average entry', 'entry', 'open price', 'buy price', 'avg buy price', 'price in', 'entry px'] },
  { key: 'exitPrice', label: 'Exit price', required: true, only: 'trades', synonyms: ['exit price', 'avg exit price', 'average exit', 'exit', 'close price', 'sell price', 'avg sell price', 'price out', 'exit px'] },
  {
    key: 'side',
    label: 'Side',
    required: false,
    hint: 'Long/short or buy/sell. Without it, negative quantities count as shorts.',
    fills: { label: 'Buy or sell', hint: 'Without it, negative quantities count as sells.' },
    synonyms: ['side', 'direction', 'long/short', 'buy/sell', 'b/s', 'position', 'action', 'type'],
  },
  { key: 'fees', label: 'Fees', required: false, synonyms: ['fees', 'fee', 'commission', 'commissions', 'comm', 'costs', 'total fees'] },
  {
    key: 'stopPrice',
    label: 'Stop loss',
    required: false,
    fills: { hint: 'Taken from the first fill of each trade.' },
    synonyms: ['stop loss', 'stop price', 'initial stop', 'stop', 'sl'],
  },
  {
    key: 'price',
    label: 'Price',
    required: true,
    only: 'fills',
    synonyms: ['fill price', 'avg fill price', 'average fill price', 'filled price', 'avg price', 'average price', 'execution price', 'exec price', 'trade price', 't price', 'price'],
  },
  { key: 'multiplier', label: 'Multiplier', required: false, hint: 'Defaults to 1. Use 100 for options.', synonyms: ['multiplier', 'point value', 'contract size', 'mult'] },
  { key: 'setups', label: 'Setups', required: false, hint: 'Several in one cell can be split by commas or semicolons.', synonyms: ['setup', 'setups', 'strategy', 'strategies', 'playbook', 'tags', 'tag'] },
  { key: 'mistakes', label: 'Mistakes', required: false, synonyms: ['mistake', 'mistakes', 'errors', 'error'] },
  { key: 'note', label: 'Note', required: false, synonyms: ['note', 'notes', 'comment', 'comments', 'memo', 'description'] },
];

const SHOWN: Record<Layout, FieldKey[]> = {
  trades: ['symbol', 'date', 'quantity', 'entryPrice', 'exitPrice', 'side', 'fees', 'stopPrice', 'multiplier', 'setups', 'mistakes', 'note'],
  fills: ['symbol', 'date', 'time', 'side', 'quantity', 'price', 'fees', 'multiplier', 'stopPrice', 'setups', 'mistakes', 'note'],
};

/** The columns to match for a layout, in the order they're shown. */
export function fieldsFor(layout: Layout): FieldInfo[] {
  return SHOWN[layout].map((key) => {
    const s = SPECS.find((spec) => spec.key === key)!;
    const info: FieldInfo = { key: s.key, label: s.label, required: s.required, hint: s.hint, synonyms: s.synonyms };
    return layout === 'fills' ? { ...info, ...s.fills } : info;
  });
}

/** One row per trade, the original layout: kept for callers that don't deal in layouts. */
export const FIELDS: FieldInfo[] = fieldsFor('trades');

export type Mapping = Partial<Record<FieldKey, number>>;

/** Fills when there's a plain price column and no exit price; otherwise each row is a trade. */
export function guessLayout(mapping: Mapping): Layout {
  return mapping.exitPrice === undefined && mapping.price !== undefined ? 'fills' : 'trades';
}

/** Only the columns a layout uses, so one guessed for the other layout doesn't count. */
export function mappingFor(mapping: Mapping, layout: Layout): Mapping {
  const keys = new Set(SHOWN[layout]);
  return Object.fromEntries(Object.entries(mapping).filter(([k]) => keys.has(k as FieldKey)));
}

const normalizeHeader = (h: string) => h.toLowerCase().replace(/[_\-.()#]/g, ' ').replace(/\s+/g, ' ').trim();

/** Best guess at which column holds what. Exact name matches win; then partial matches. Each column is used once. */
export function guessMapping(headers: string[]): Mapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: Mapping = {};
  for (const pass of ['exact', 'partial'] as const) {
    for (const field of SPECS) {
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
  // A moment with its offset from UTC ("2026-12-01T04:30:00Z", "…+02:00"): the day it was here.
  const zoned = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})$/i);
  if (zoned) {
    const offset = zoned[3].toUpperCase() === 'Z' ? 'Z' : zoned[3].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
    const t = Date.parse(`${zoned[1]}T${zoned[2]}${offset}`);
    if (!Number.isNaN(t)) return toKey(new Date(t));
  }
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

/** What a file's numbers use for the decimal point: "1,234.50" or "1.234,50". */
export type DecimalMark = '.' | ',';

const bare = (value: string) => value.trim().replace(/[$€£¥\s()]/g, '').replace(/^-/, '');

/**
 * Which decimal mark a file uses, from numbers that can only be read one way ("12,5", "1.234,50",
 * "0,100" say comma; "12.5", "1,234.50" say dot). A dot unless the commas win: "1.075" and
 * "1,075" alone could be either, and in trading files they're usually prices.
 */
export function detectDecimalMark(values: string[]): DecimalMark {
  let comma = 0;
  let dot = 0;
  for (const v of values) {
    const s = bare(v);
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d+,(\d{1,2}|\d{4,})$/.test(s) || /^0,\d+$/.test(s)) comma += 1;
    else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s) || /^\d+\.(\d{1,2}|\d{4,})$/.test(s) || /^0\.\d+$/.test(s)) dot += 1;
  }
  return comma > dot ? ',' : '.';
}

/**
 * "$1,234.50", "(12.30)", "1.234,50", "-3" → numbers. NaN when it isn't one. `decimal` settles the
 * ones that could be read either way: with a dot, "1.075" is 1.075 and "1,075" is 1075; with a comma,
 * the other way round.
 */
export function parseCsvNumber(value: string, decimal: DecimalMark = '.'): number {
  let s = value.trim().replace(/[$€£¥\s]/g, '');
  if (s === '') return NaN;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  const dotThousands = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/;
  if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (decimal === '.') {
    if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
    else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  } else if (dotThousands.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const n = Number(s);
  return negative ? -n : n;
}

/**
 * Seconds into the day from the time in a cell: "14:03", "2:03:09 PM", "2026-11-30T14:03:09.250Z".
 * Null when there's no time. Only used to put fills in order, so time zones don't matter.
 */
export function parseTimeOfDay(value: string): number | null {
  const m = value.match(/(?:^|\D)(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?(?:\s*([AaPp])\.?[Mm]\.?)?/);
  if (!m) return null;
  let hours = Number(m[1]);
  const minutes = Number(m[2]);
  const seconds = Number(m[3] ?? 0) + (m[4] ? Number(`0.${m[4]}`) : 0);
  if (hours > 23 || minutes > 59 || seconds >= 61) return null;
  const meridiem = m[5]?.toLowerCase();
  if (meridiem === 'p' && hours < 12) hours += 12;
  if (meridiem === 'a' && hours === 12) hours = 0;
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Which way a fill went, and whether its text says it opens or closes a position ("sell to close",
 * "BTC"). Null when the cell isn't a buy or a sell.
 */
export function parseFill(value: string): { buy: boolean; closing: boolean | null } | null {
  const s = value.trim().toLowerCase().replace(/\s+/g, ' ');
  const closing = /\bto close\b|\bto cover\b|^(btc|stc|cover)$/.test(s) ? true : /\bto open\b|^(bto|sto|ss|sell short|short sell)$/.test(s) ? false : null;
  if (['buy', 'b', 'bot', 'bought', 'long', 'l', 'bto', 'btc', 'cover'].includes(s) || s.startsWith('buy')) return { buy: true, closing };
  if (['sell', 's', 'sld', 'sold', 'short', 'ss', 'sto', 'stc', 'sell short', 'short sell'].includes(s) || s.startsWith('sell')) return { buy: false, closing };
  return null;
}

/**
 * A whole trade's direction. A side that names the closing order says the trade went the other way:
 * "buy to cover" closes a short, "sell to close" a long.
 */
export function parseSide(value: string): Side | null {
  const s = value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (['long', 'l', 'buy', 'b', 'bot', 'bought', 'buy to open', 'bto', 'sell to close', 'stc'].includes(s)) return 'long';
  if (['short', 's', 'sell', 'sld', 'sold', 'sell short', 'short sell', 'ss', 'sell to open', 'sto', 'buy to cover', 'btc', 'cover'].includes(s))
    return 'short';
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
  /** From detectDecimalMark; a dot when left out. */
  decimal?: DecimalMark;
  /**
   * Fills files: which of the positions that don't end flat (their keys, from
   * ImportResult.maybeOpenBefore) were open before the first row, rather than still open after the last.
   */
  openBefore?: string[];
}

export interface OpenPosition {
  symbol: string;
  side: Side;
  quantity: number;
  /** In maybeOpenBefore: what options.openBefore names it by. */
  key?: string;
}

export interface ImportResult {
  trades: TradeInput[];
  skipped: { line: number; reason: string }[];
  duplicates: number;
  /** Fills files: how many rows were read as a buy or a sell. */
  fills?: number;
  /** Fills files: positions still open after the last row, left out until a later file closes them. */
  open?: OpenPosition[];
  /** Fills files: every row went the same way, which usually means the buy/sell column is missing. */
  oneWay?: boolean;
  /**
   * Fills files: positions that may have been open before the first row instead of after the last: the
   * file doesn't end flat for them, and their first fill would close them. The file alone can't tell
   * which (options.openBefore picks, for each), so the import screen asks.
   */
  maybeOpenBefore?: OpenPosition[];
  /** Fills files, with openBefore: how many buys and sells closed positions opened before the file, left out. */
  carriedFills?: number;
}

const tradeKey = (t: Pick<Trade, 'symbol' | 'side' | 'date' | 'quantity' | 'entryPrice' | 'exitPrice'>) =>
  [t.symbol, t.side, t.date, t.quantity, t.entryPrice, t.exitPrice].join('|');

/**
 * Matches a file's trades against the account's, one for one: importing a file twice adds nothing the
 * second time, while three identical scalps in one file are three trades. Returns whether the trade is
 * already in the account (and uses up that match).
 */
function duplicateChecker(existing: Trade[]): (t: TradeInput) => boolean {
  const left = new Map<string, number>();
  for (const t of existing) left.set(tradeKey(t), (left.get(tradeKey(t)) ?? 0) + 1);
  return (t) => {
    const key = tradeKey(t);
    const n = left.get(key) ?? 0;
    if (n > 0) left.set(key, n - 1);
    return n > 0;
  };
}

/** Seconds into the day from a time column, or from a date column that has the time in it. */
function rowTime(timeText: string): number | null {
  return parseTimeOfDay(timeText);
}

/**
 * The order to read rows in: oldest first. Many brokers list the newest first; a file that mostly runs
 * backwards is turned round, then sorted by date (and time, when every row has one), keeping the file's
 * order for rows that tie. Trades are stamped in this order, which streaks and tilt alerts rely on.
 */
function chronological<T extends { date: DateKey; time: number | null }>(items: T[]): T[] {
  const timed = items.every((i) => i.time !== null);
  const compare = (a: T, b: T) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : timed ? a.time! - b.time! : 0);
  let forward = 0;
  let backward = 0;
  for (let i = 1; i < items.length; i++) {
    const c = compare(items[i - 1], items[i]);
    if (c < 0) forward += 1;
    else if (c > 0) backward += 1;
  }
  const ordered = backward > forward ? [...items].reverse() : [...items];
  return ordered.sort(compare); // stable, so ties keep the file's order
}

export function convertRows(rows: string[][], mapping: Mapping, options: ImportOptions, existing: Trade[]): ImportResult {
  const isDuplicate = duplicateChecker(existing);
  const read: { trade: TradeInput; date: DateKey; time: number | null }[] = [];
  const trades: TradeInput[] = [];
  const skipped: ImportResult['skipped'] = [];
  let duplicates = 0;
  const cell = (row: string[], key: FieldKey) => (mapping[key] === undefined ? '' : (row[mapping[key]!] ?? ''));
  const num = (text: string) => parseCsvNumber(text, options.decimal);

  rows.forEach((row, index) => {
    const line = index + 2; // +1 for the header row, +1 because people count lines from 1
    const skip = (reason: string) => skipped.push({ line, reason });

    const symbol = cell(row, 'symbol').toUpperCase().slice(0, 16);
    if (!symbol) return skip('no symbol');

    const date = parseCsvDate(cell(row, 'date'), options.dateOrder);
    if (!date) return skip(`couldn’t read the date “${cell(row, 'date')}”`);

    const rawQty = num(cell(row, 'quantity'));
    if (!Number.isFinite(rawQty) || rawQty === 0) return skip('quantity is missing or 0');

    const sideText = cell(row, 'side');
    const side = mapping.side !== undefined && sideText ? parseSide(sideText) : rawQty < 0 ? 'short' : 'long';
    if (!side) return skip(`couldn’t tell long from short in “${sideText}”`);

    let entryPrice = num(cell(row, 'entryPrice'));
    let exitPrice = num(cell(row, 'exitPrice'));
    if (!(entryPrice >= 0) || !(exitPrice >= 0)) return skip('entry or exit price is missing');
    if (options.buySellPrices && side === 'short') [entryPrice, exitPrice] = [exitPrice, entryPrice];

    const feesText = cell(row, 'fees');
    const fees = feesText ? Math.abs(num(feesText)) : 0;
    if (!Number.isFinite(fees)) return skip(`couldn’t read the fees “${feesText}”`);

    const multText = cell(row, 'multiplier');
    const multiplier = multText ? num(multText) : 1;
    if (!(multiplier > 0)) return skip(`couldn’t read the multiplier “${multText}”`);

    const stopText = cell(row, 'stopPrice');
    const stop = stopText ? num(stopText) : NaN;
    // A stop of 0 means none (MT4 and cTrader write 0); one on the wrong side of the entry can't give a
    // meaningful R. Either way it's left out rather than skipping the trade.
    const stopValid = stop > 0 && stop !== entryPrice && (side === 'long' ? stop < entryPrice : stop > entryPrice);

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

    read.push({ trade, date, time: rowTime(cell(row, 'date')) });
  });

  for (const { trade } of chronological(read)) {
    if (isDuplicate(trade)) duplicates += 1;
    else trades.push(trade);
  }
  return { trades, skipped, duplicates };
}

// ---------------------------------------------------------------------------------------------
// Fills to trades

/** Rounds away float noise (0.1 + 0.2), so the same fills always make the same trade, and duplicates match. */
const tidy = (n: number) => Math.round(n * 1e9) / 1e9;

interface Fill {
  line: number;
  symbol: string;
  /** Positions are kept per symbol and multiplier. */
  key: string;
  date: DateKey;
  time: number | null;
  buy: boolean;
  closing: boolean | null;
  quantity: number;
  price: number;
  fees: number;
  multiplier: number;
  stop: number;
  note: string;
  setups: string[];
  mistakes: string[];
}

interface Position {
  symbol: string;
  side: Side;
  multiplier: number;
  /** How much is still open: always positive. */
  size: number;
  /** Opened before the file, so its entry is unknown: the fills that close it make no trade. */
  carried: boolean;
  entryQty: number;
  entryValue: number;
  exitQty: number;
  exitValue: number;
  fees: number;
  stop: number;
  notes: string[];
  setups: string[];
  mistakes: string[];
}

/**
 * Pairs a file of buys and sells into trades. Each symbol's fills are taken in time order, and a trade
 * runs from flat back to flat: the fills that add to the position average into its entry price, the
 * ones that reduce it average into its exit price, and the fees add up. That gives the round trip's
 * exact P&L however it was scaled in and out. A fill bigger than the position closes it and opens the
 * other way with the rest, its fees split by quantity.
 *
 * Left out: positions still open after the last row, and a fill that says it closes ("sell to close")
 * when nothing is open, which means the file starts after the position was opened. A symbol that
 * doesn't end flat may instead have been open before the first row (options.openBefore): its first
 * fills then close that position, and make no trade since its entry isn't in the file.
 */
export function convertFills(
  rows: string[][],
  mapping: Mapping,
  options: Pick<ImportOptions, 'dateOrder' | 'decimal' | 'openBefore'>,
  existing: Trade[],
): ImportResult {
  const isDuplicate = duplicateChecker(existing);
  const skipped: ImportResult['skipped'] = [];
  const cell = (row: string[], key: FieldKey) => (mapping[key] === undefined ? '' : (row[mapping[key]!] ?? ''));
  const num = (text: string) => parseCsvNumber(text, options.decimal);

  // Read each row.
  const read: Fill[] = [];
  rows.forEach((row, index) => {
    const line = index + 2; // +1 for the header row, +1 because people count lines from 1
    const skip = (reason: string) => skipped.push({ line, reason });

    const symbol = cell(row, 'symbol').toUpperCase();
    if (!symbol) return skip('no symbol');

    const dateText = cell(row, 'date');
    const date = parseCsvDate(dateText, options.dateOrder);
    if (!date) return skip(`couldn’t read the date “${dateText}”`);

    const rawQty = num(cell(row, 'quantity'));
    if (!Number.isFinite(rawQty) || rawQty === 0) return skip('quantity is missing or 0');

    const sideText = cell(row, 'side');
    const way = mapping.side !== undefined && sideText ? parseFill(sideText) : { buy: rawQty > 0, closing: null };
    if (!way) return skip(`couldn’t tell buy from sell in “${sideText}”`);

    const price = num(cell(row, 'price'));
    if (!(price >= 0)) return skip('price is missing');

    const feesText = cell(row, 'fees');
    const fees = feesText ? Math.abs(num(feesText)) : 0;
    if (!Number.isFinite(fees)) return skip(`couldn’t read the fees “${feesText}”`);

    const multText = cell(row, 'multiplier');
    const multiplier = multText ? num(multText) : 1;
    if (!(multiplier > 0)) return skip(`couldn’t read the multiplier “${multText}”`);

    const stopText = cell(row, 'stopPrice');
    const timeText = mapping.time !== undefined ? cell(row, 'time') : dateText;

    read.push({
      line,
      symbol,
      key: `${symbol}|${multiplier}`,
      date,
      time: parseTimeOfDay(timeText),
      buy: way.buy,
      closing: way.closing,
      quantity: Math.abs(rawQty),
      price,
      fees,
      multiplier,
      stop: stopText ? num(stopText) : NaN,
      note: cell(row, 'note').slice(0, 2000),
      setups: splitTags(cell(row, 'setups')),
      mistakes: splitTags(cell(row, 'mistakes')),
    });
  });

  // Put them in time order: a newest-first file is turned round before sorting, so fills on one day
  // without a time still keep their real order.
  const fills = chronological(read);

  // Walk through them with one open position per symbol.
  const trades: TradeInput[] = [];
  let duplicates = 0;
  let carriedFills = 0;
  const open = new Map<string, Position>();

  const start = (f: Fill, quantity: number, fees: number, withDetails: boolean): Position => ({
    symbol: f.symbol,
    side: f.buy ? 'long' : 'short',
    multiplier: f.multiplier,
    size: quantity,
    carried: false,
    entryQty: quantity,
    entryValue: quantity * f.price,
    exitQty: 0,
    exitValue: 0,
    fees,
    stop: f.stop,
    notes: withDetails && f.note ? [f.note] : [],
    setups: withDetails ? f.setups : [],
    mistakes: withDetails ? f.mistakes : [],
  });

  const finish = (pos: Position, date: DateKey) => {
    const entryPrice = tidy(pos.entryValue / pos.entryQty);
    const exitPrice = tidy(pos.exitValue / pos.exitQty);
    const stopValid = pos.stop > 0 && pos.stop !== entryPrice && (pos.side === 'long' ? pos.stop < entryPrice : pos.stop > entryPrice);
    const trade: TradeInput = {
      symbol: pos.symbol.slice(0, 16),
      side: pos.side,
      quantity: tidy(pos.entryQty),
      multiplier: pos.multiplier,
      entryPrice,
      exitPrice,
      stopPrice: stopValid ? pos.stop : null,
      fees: tidy(pos.fees),
      date,
      note: pos.notes.join(' · ').slice(0, 2000),
      setups: pos.setups,
      mistakes: pos.mistakes,
      source: 'csv',
      externalId: null,
      reportedPnl: null,
    };
    if (isDuplicate(trade)) duplicates += 1;
    else trades.push(trade);
  };

  // Where each symbol would end if the file started flat. One that doesn't end flat, and whose first
  // fill would close the position that makes it end flat, may have been open before the file instead.
  const net = new Map<string, number>();
  const first = new Map<string, Fill>();
  for (const f of fills) {
    net.set(f.key, (net.get(f.key) ?? 0) + (f.buy ? f.quantity : -f.quantity));
    if (!first.has(f.key)) first.set(f.key, f);
  }
  const before = new Map<string, Position>();
  for (const [key, n] of net) {
    const f = first.get(key)!;
    // A first fill that says it opened ("buy to open") can't have closed anything.
    if (Math.abs(n) <= 1e-9 * f.quantity || n > 0 !== f.buy || f.closing === false) continue;
    before.set(key, { ...start(f, tidy(Math.abs(n)), 0, false), side: n > 0 ? 'short' : 'long', carried: true });
  }
  for (const [key, pos] of before) if (options.openBefore?.includes(key)) open.set(key, { ...pos });

  for (const f of fills) {
    const pos = open.get(f.key);
    if (!pos) {
      if (f.closing === true) {
        skipped.push({ line: f.line, reason: `${f.buy ? 'buys' : 'sells'} to close, but nothing earlier in the file opened the position` });
      } else open.set(f.key, start(f, f.quantity, f.fees, true));
      continue;
    }

    if (pos.carried) {
      // Part of a position opened before the file: no entry to pair with, so no trade until it's flat.
      carriedFills += 1;
      if ((pos.side === 'long') === f.buy) {
        pos.size += f.quantity;
        continue;
      }
      const closed = Math.min(f.quantity, pos.size);
      pos.size -= closed;
      if (pos.size > 1e-9 * f.quantity) continue;
      open.delete(f.key);
      const rest = f.quantity - closed;
      if (rest > 1e-9 * f.quantity) open.set(f.key, start(f, rest, f.fees * (rest / f.quantity), false));
      continue;
    }

    if (f.note && !pos.notes.includes(f.note)) pos.notes.push(f.note);
    pos.setups = f.setups.reduce((tags, t) => addTag(tags, t), pos.setups);
    pos.mistakes = f.mistakes.reduce((tags, t) => addTag(tags, t), pos.mistakes);

    if ((pos.side === 'long') === f.buy) {
      pos.size += f.quantity;
      pos.entryQty += f.quantity;
      pos.entryValue += f.quantity * f.price;
      pos.fees += f.fees;
      continue;
    }

    const closed = Math.min(f.quantity, pos.size);
    const share = closed / f.quantity;
    pos.size -= closed;
    pos.exitQty += closed;
    pos.exitValue += closed * f.price;
    pos.fees += f.fees * share;
    if (pos.size > 1e-9 * pos.entryQty) continue;

    open.delete(f.key);
    finish(pos, f.date);
    const rest = f.quantity - closed;
    if (rest > 1e-9 * f.quantity) open.set(f.key, start(f, rest, f.fees * (1 - share), false));
  }

  return {
    trades,
    skipped: skipped.sort((a, b) => a.line - b.line),
    duplicates,
    fills: fills.length,
    open: [...open.values()].map((p) => ({ symbol: p.symbol.slice(0, 16), side: p.side, quantity: tidy(p.size) })),
    oneWay: fills.length > 1 && fills.every((f) => f.buy === fills[0].buy),
    maybeOpenBefore: [...before].map(([key, p]) => ({ symbol: p.symbol.slice(0, 16), side: p.side, quantity: p.size, key })),
    carriedFills,
  };
}
