import { strFromU8, unzipSync } from 'fflate';

import { parseCsvDate, parseCsvNumber } from './csv';
import { isValidKey, type DateKey } from './dates';
import type { TradeInput } from './pnl';

/**
 * Reads the "Trade History Report" MetaTrader 5 desktop saves from
 * History > right-click > Report, as HTML or Excel (Open XML).
 *
 * Each row of its Positions table becomes one trade, identified by MT5's
 * position number. That id is what the EA sends too, so a position imported
 * from a report and later synced by the EA (or the other way round) is only
 * ever stored once.
 */

export interface Mt5Report {
  /** The MT5 login the report belongs to, when the header says. */
  account: string | null;
  trades: TradeInput[];
  skipped: { line: number; reason: string }[];
}

/** "mt5:<login>:<position>": shared with the EA so both describe a position the same way. */
export const mt5ExternalId = (account: string, position: string) => `mt5:${account}:${position}`;

export function looksLikeMt5ReportFile(name: string) {
  return /\.(html?|xlsx)$/i.test(name);
}

/** Turns the file's bytes into rows of cell text. */
export function readReportRows(bytes: Uint8Array, name: string): string[][] {
  if (/\.xlsx$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) return xlsxRows(bytes);
  return htmlRows(decodeText(bytes));
}

// ---------------------------------------------------------------------------------------------
// Text decoding (MT5 often writes its HTML reports as UTF-16)

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return utf16(bytes, 2, true);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16(bytes, 2, false);
  // UTF-16 without a byte-order mark still shows up as every other byte being 0.
  if (bytes.length > 4 && bytes[1] === 0 && bytes[3] === 0) return utf16(bytes, 0, true);
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  return strFromU8(bytes.subarray(start));
}

function utf16(bytes: Uint8Array, start: number, littleEndian: boolean): string {
  let out = '';
  const chunk: number[] = [];
  for (let i = start; i + 1 < bytes.length; i += 2) {
    chunk.push(littleEndian ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
    if (chunk.length === 8192) {
      out += String.fromCharCode(...chunk);
      chunk.length = 0;
    }
  }
  return out + String.fromCharCode(...chunk);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/gi, '&');
}

// ---------------------------------------------------------------------------------------------
// HTML tables

function htmlRows(html: string): string[][] {
  const rows: string[][] = [];
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let tr: RegExpExecArray | null;
  while ((tr = trRe.exec(html))) {
    const cells: string[] = [];
    const cellRe = /<t([dh])\b([^>]*)>([\s\S]*?)<\/t\1>/gi;
    let td: RegExpExecArray | null;
    while ((td = cellRe.exec(tr[1]))) {
      const attrs = td[2];
      // Hidden helper cells appear in header and data rows alike, so skipping them keeps columns aligned.
      if (/class\s*=\s*["'][^"']*\bhidden\b/i.test(attrs) || /display\s*:\s*none/i.test(attrs)) continue;
      const span = Number(/colspan\s*=\s*["']?(\d+)/i.exec(attrs)?.[1] ?? 1);
      const text = decodeEntities(td[3].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
      cells.push(text);
      for (let i = 1; i < span; i++) cells.push('');
    }
    if (cells.length) rows.push(cells);
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------
// Excel (.xlsx): a zip of XML files; only the first sheet and the shared strings are needed

function xlsxRows(bytes: Uint8Array): string[][] {
  const files = unzipSync(bytes, {
    filter: (f) => f.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name),
  });
  const shared: string[] = [];
  if (files['xl/sharedStrings.xml']) {
    const xml = strFromU8(files['xl/sharedStrings.xml']);
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let si: RegExpExecArray | null;
    while ((si = siRe.exec(xml))) shared.push(textRuns(si[1]));
  }
  const sheetName = Object.keys(files)
    .filter((n) => n.startsWith('xl/worksheets/'))
    .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]))[0];
  if (!sheetName) return [];
  const xml = strFromU8(files[sheetName]);

  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let row: RegExpExecArray | null;
  while ((row = rowRe.exec(xml))) {
    const cells: string[] = [];
    const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let c: RegExpExecArray | null;
    while ((c = cRe.exec(row[1]))) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1];
      const type = /\bt="([^"]+)"/.exec(c[1])?.[1];
      const body = c[2] ?? '';
      let value = '';
      if (type === 's') value = shared[Number(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1])] ?? '';
      else if (type === 'inlineStr') value = textRuns(body);
      else value = decodeEntities(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '');
      const index = ref ? columnIndex(ref) : cells.length;
      while (cells.length < index) cells.push('');
      cells[index] = value.replace(/\s+/g, ' ').trim();
    }
    if (cells.some((v) => v)) rows.push(cells);
  }
  return rows;
}

function textRuns(xml: string): string {
  const parts: string[] = [];
  const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let t: RegExpExecArray | null;
  while ((t = tRe.exec(xml))) parts.push(decodeEntities(t[1]));
  return parts.join('');
}

function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// ---------------------------------------------------------------------------------------------
// Rows to trades

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '').replace(/[.:]/g, '');

/** The MT5 login from the report header ("Account: 12345678 (USD, Broker-Server, real, Hedge)"). */
export function findAccount(rows: string[][]): string | null {
  for (const row of rows.slice(0, 15)) {
    const i = row.findIndex((c) => /^account\s*:?/i.test(c));
    if (i < 0) continue;
    const inline = /^account\s*:?\s*(\d{3,})/i.exec(row[i])?.[1];
    if (inline) return inline;
    const next = row.slice(i + 1).find((c) => /\d{3,}/.test(c));
    const digits = next ? /(\d{3,})/.exec(next)?.[1] : undefined;
    if (digits) return digits;
  }
  return null;
}

/** Where the Positions table's header row is, or -1 if this isn't an MT5 report. */
export function findPositionsHeader(rows: string[][]): number {
  return rows.findIndex((r) => {
    const cells = new Set(r.map(norm));
    return cells.has('position') && cells.has('symbol') && cells.has('type') && cells.has('volume') && cells.has('profit');
  });
}

/**
 * Excel stores some dates as day counts since 1899-12-30. The count names a calendar day, not a
 * moment, so it's turned into a date in UTC, where no time zone or daylight saving can move it.
 */
function parseReportDate(value: string): DateKey | null {
  if (/^\d{5}(\.\d+)?$/.test(value.trim())) {
    const day = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86_400_000);
    const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, '0')}-${String(day.getUTCDate()).padStart(2, '0')}`;
    return isValidKey(key) ? key : null;
  }
  // MT5 writes "2026.11.25 14:30:05", which reads the same either way round.
  return parseCsvDate(value, 'mdy');
}

export function parseMt5Report(rows: string[][], account: string): Mt5Report {
  const trades: TradeInput[] = [];
  const skipped: Mt5Report['skipped'] = [];
  const header = findPositionsHeader(rows);
  if (header < 0) return { account, trades, skipped };

  const names = rows[header].map(norm);
  const all = (name: string) => names.flatMap((n, i) => (n === name ? [i] : []));
  const col = (name: string) => names.indexOf(name);
  const [, closeTimeCol] = all('time');
  const [openPriceCol, closePriceCol] = all('price');
  const c = {
    position: col('position'),
    symbol: col('symbol'),
    type: col('type'),
    volume: col('volume'),
    sl: col('s/l'),
    commission: col('commission'),
    fee: col('fee'),
    swap: col('swap'),
    profit: col('profit'),
  };
  const num = (row: string[], i: number) => (i < 0 ? 0 : parseCsvNumber(row[i] ?? '') || 0);

  for (let r = header + 1; r < rows.length; r++) {
    const row = rows[r];
    // The table ends at the next section title ("Orders", "Deals") or a blank row.
    if (row.filter((v) => v).length < 5) break;
    const line = r + 1;
    const skip = (reason: string) => skipped.push({ line, reason });

    const position = (row[c.position] ?? '').replace(/\D/g, '');
    const symbol = (row[c.symbol] ?? '').toUpperCase().slice(0, 16);
    const type = (row[c.type] ?? '').toLowerCase();
    if (!position || !symbol) {
      skip('no position number or symbol');
      continue;
    }
    if (type !== 'buy' && type !== 'sell') {
      skip(`“${row[c.type]}” isn’t a buy or sell position`);
      continue;
    }
    const closeTime = closeTimeCol === undefined ? '' : (row[closeTimeCol] ?? '');
    const date = closeTime ? parseReportDate(closeTime) : null;
    if (!date) {
      skip('still open, or no close time');
      continue;
    }
    const quantity = parseCsvNumber(row[c.volume] ?? '');
    const entryPrice = openPriceCol === undefined ? NaN : parseCsvNumber(row[openPriceCol] ?? '');
    const exitPrice = closePriceCol === undefined ? NaN : parseCsvNumber(row[closePriceCol] ?? '');
    if (!(quantity > 0) || !(entryPrice >= 0) || !(exitPrice >= 0)) {
      skip('volume or prices are missing');
      continue;
    }

    const side = type === 'buy' ? 'long' : 'short';
    const commission = num(row, c.commission);
    const fee = num(row, c.fee);
    const swap = num(row, c.swap);
    const profit = num(row, c.profit);
    const stop = num(row, c.sl);
    const stopValid = stop > 0 && (side === 'long' ? stop < entryPrice : stop > entryPrice);

    trades.push({
      symbol,
      side,
      quantity,
      multiplier: 1,
      entryPrice,
      exitPrice,
      stopPrice: stopValid ? stop : null,
      fees: Math.max(0, -(commission + fee)),
      date,
      note: '',
      setups: [],
      mistakes: [],
      source: 'mt5',
      externalId: mt5ExternalId(account, position),
      reportedPnl: Math.round((profit + commission + swap + fee) * 100) / 100,
    });
  }
  return { account, trades, skipped };
}
