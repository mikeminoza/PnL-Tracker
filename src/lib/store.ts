import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';

import { joinList, sameItems, splitList, type Runs } from './chunks';
import { COOLDOWN_MS, tagCooldownTrades } from './cooldown';
import { todayKey, type DateKey } from './dates';
import { friendlyError } from './errors';
import { formatMoney, formatPnl } from './format';
import { notifyNow } from './notify';
import { TILT_LOSSES, dayNet, isNormalized, lossStreakOn, normalizeTrade, type Side, type Trade, type TradeInput, type TradeSource } from './pnl';
import { sampleTrades } from './sample';
import { supabase } from './supabase';

/**
 * Offline-first store for everything the signed-in user owns: trades, journal
 * entries and daily limits.
 *
 * Every change is applied here at once and also appended to an outbox that is
 * saved on the device. The outbox uploads to Supabase in order whenever the
 * app can reach it (now, when the connection comes back, when the app returns
 * to the foreground, or every 30 seconds while something is waiting). A full
 * download from the server only happens once the outbox is empty, and any
 * change made during a download is laid back on top, so nothing typed offline
 * is ever overwritten by an older server copy.
 */

export interface JournalEntry {
  day: DateKey;
  plan: string;
  review: string;
}

export interface Settings {
  dailyGoal: number | null;
  dailyLossLimit: number | null;
}

const NO_SETTINGS: Settings = { dailyGoal: null, dailyLossLimit: null };

export type Op =
  | { id: string; kind: 'trades.put'; trades: Trade[] }
  /** New trades that carry an MT5 id: added only if that position isn't in the account yet. */
  | { id: string; kind: 'trades.import'; trades: Trade[] }
  | { id: string; kind: 'trades.delete'; ids: string[] }
  /**
   * Every trade made up to `at` (ms). Queued offline, it mustn't take trades that arrive before it
   * uploads (from MT5 or another device); `at` is missing from ops queued before it was added.
   */
  | { id: string; kind: 'trades.deleteAll'; at?: number }
  | { id: string; kind: 'journal.put'; entry: JournalEntry }
  | { id: string; kind: 'settings.put'; settings: Settings };

type OpInput = { [K in Op['kind']]: Omit<Extract<Op, { kind: K }>, 'id'> }[Op['kind']];

interface Data {
  trades: Trade[];
  journal: Record<DateKey, JournalEntry>;
  settings: Settings;
}

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

interface TradeState extends Data {
  /** The user whose data is on this device. */
  ownerId: string | null;
  /** Changes not yet confirmed by the server, oldest first. */
  outbox: Op[];
  /** Changes the server refused (e.g. a value it doesn't accept), so the user can be told. */
  rejected: { kind: Op['kind']; message: string; at: number }[];
  /** First-load state, used by screens that have nothing cached to show yet. */
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** A sentence ready to show when the first load failed. */
  error: string | null;
  syncState: SyncState;
  /** Why syncing is paused, as a sentence. */
  syncMessage: string | null;
  lastSyncedAt: number | null;
  /** Where the last download left off, so the next can fetch only what changed. Null: fetch everything. */
  syncMark: SyncMark | null;
  /** Which daily alerts already fired today, so each fires once. */
  alerts: Record<DateKey, { goal?: boolean; limit?: boolean; tilt?: boolean }>;
  hydrated: boolean;

  /** Uploads waiting changes, then downloads what changed on the server; `full` downloads everything. */
  syncFor: (userId: string, options?: { full?: boolean }) => Promise<void>;
  flush: () => Promise<void>;
  addTrade: (input: TradeInput) => Trade;
  addTrades: (inputs: TradeInput[]) => Trade[];
  updateTrade: (id: string, input: TradeInput) => void;
  deleteTrade: (id: string) => void;
  loadSample: () => void;
  deleteAll: () => void;
  saveJournal: (entry: JournalEntry) => void;
  saveSettings: (settings: Settings) => void;
  dismissRejected: () => void;
  reset: () => void;
}

// ---------------------------------------------------------------------------------------------
// Applying changes locally

function applyOp(d: Data, op: Op): Data {
  switch (op.kind) {
    case 'trades.put': {
      const incoming = new Map(op.trades.map((t) => [t.id, t]));
      const existing = new Set(d.trades.map((t) => t.id));
      const trades = d.trades.map((t) => incoming.get(t.id) ?? t);
      for (const t of op.trades) if (!existing.has(t.id)) trades.push(t);
      return { ...d, trades };
    }
    case 'trades.import': {
      const ids = new Set(d.trades.map((t) => t.id));
      const external = new Set(d.trades.map((t) => t.externalId).filter(Boolean));
      const fresh = op.trades.filter((t) => !ids.has(t.id) && !(t.externalId && external.has(t.externalId)));
      return { ...d, trades: [...d.trades, ...fresh] };
    }
    case 'trades.delete': {
      const ids = new Set(op.ids);
      return { ...d, trades: d.trades.filter((t) => !ids.has(t.id)) };
    }
    case 'trades.deleteAll':
      return { ...d, trades: op.at === undefined ? [] : d.trades.filter((t) => t.createdAt > op.at!) };
    case 'journal.put': {
      const journal = { ...d.journal };
      if (op.entry.plan || op.entry.review) journal[op.entry.day] = op.entry;
      else delete journal[op.entry.day];
      return { ...d, journal };
    }
    case 'settings.put':
      return { ...d, settings: op.settings };
  }
}

// ---------------------------------------------------------------------------------------------
// Saving the outbox

/** An op as saved: the trades it carries that are also in the trade list are saved as their ids. */
type SavedOp = Op & { tradeIds?: string[] };

/**
 * The trades a change carries are already saved with the trade list, a month to a key; saving them
 * again inside the outbox would put a big import's every trade in one value, past what Android can
 * read back. So they're saved as ids, and filled in from the list when loaded (with the trade as it
 * is by then: uploading a later version first changes nothing). Trades no longer in the list (deleted
 * since) are kept whole.
 */
function compactOutbox(outbox: Op[], trades: Trade[]): SavedOp[] {
  if (!outbox.some((op) => op.kind === 'trades.put' || op.kind === 'trades.import')) return outbox;
  const listed = new Set(trades.map((t) => t.id));
  return outbox.map((op) => {
    if (op.kind !== 'trades.put' && op.kind !== 'trades.import') return op;
    return { ...op, trades: op.trades.filter((t) => !listed.has(t.id)), tradeIds: op.trades.filter((t) => listed.has(t.id)).map((t) => t.id) };
  });
}

function expandOutbox(saved: SavedOp[], trades: Trade[]): Op[] {
  if (!saved.some((op) => op.tradeIds)) return saved;
  const byId = new Map(trades.map((t) => [t.id, t]));
  return saved.map(({ tradeIds, ...op }) => {
    if (!tradeIds || (op.kind !== 'trades.put' && op.kind !== 'trades.import')) return op as Op;
    const found = tradeIds.map((id) => byId.get(id)).filter((t): t is Trade => !!t);
    return { ...op, trades: [...found, ...op.trades] };
  });
}

// ---------------------------------------------------------------------------------------------
// Talking to Supabase

interface TradeRow {
  id: string;
  symbol: string;
  side: Side;
  quantity: number | string;
  multiplier: number | string;
  entry_price: number | string;
  exit_price: number | string;
  stop_price: number | string | null;
  fees: number | string;
  closed_on: string;
  note: string | null;
  setups: string[] | null;
  mistakes: string[] | null;
  source: TradeSource | null;
  external_id: string | null;
  reported_pnl: number | string | null;
  created_at: string;
  updated_at?: string;
}

const TRADE_COLUMNS =
  'id, symbol, side, quantity, multiplier, entry_price, exit_price, stop_price, fees, closed_on, note, setups, mistakes, source, external_id, reported_pnl, created_at';
const PAGE = 1000; // Supabase returns at most 1,000 rows per request by default.
const CHUNK = 500; // Rows per upload, so a big CSV import goes up in pieces.

function fromRow(r: TradeRow): Trade {
  return {
    id: r.id,
    symbol: r.symbol,
    side: r.side,
    quantity: Number(r.quantity),
    multiplier: Number(r.multiplier),
    entryPrice: Number(r.entry_price),
    exitPrice: Number(r.exit_price),
    stopPrice: r.stop_price === null ? null : Number(r.stop_price),
    fees: Number(r.fees),
    date: r.closed_on,
    note: r.note ?? '',
    setups: r.setups ?? [],
    mistakes: r.mistakes ?? [],
    source: r.source ?? 'manual',
    externalId: r.external_id,
    reportedPnl: r.reported_pnl === null ? null : Number(r.reported_pnl),
    createdAt: Date.parse(r.created_at),
  };
}

function toRow(t: Trade, userId: string) {
  return {
    id: t.id,
    user_id: userId,
    symbol: t.symbol,
    side: t.side,
    quantity: t.quantity,
    multiplier: t.multiplier,
    entry_price: t.entryPrice,
    exit_price: t.exitPrice,
    stop_price: t.stopPrice,
    fees: t.fees,
    closed_on: t.date,
    note: t.note,
    setups: t.setups,
    mistakes: t.mistakes,
    source: t.source,
    external_id: t.externalId,
    reported_pnl: t.reportedPnl,
    created_at: new Date(t.createdAt).toISOString(),
  };
}

interface DbError {
  message: string;
  code?: string;
}

/** A failed request, carrying the HTTP status so offline (0) can be told apart from a refusal. */
class RequestError extends Error {
  constructor(
    readonly error: DbError,
    readonly status: number,
  ) {
    super(error.message);
  }
}

// Missing table or column: the newest migration hasn't been run yet. Keep the change and retry later.
const SCHEMA_CODES = new Set(['42703', '42P01', 'PGRST204', 'PGRST205']);

function shouldRetry(status: number, error: DbError): boolean {
  if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) return true;
  if (error.code && SCHEMA_CODES.has(error.code)) return true;
  return /fetch|network|timeout|load failed/i.test(error.message);
}

/**
 * Whether Supabase holds a working session for this account. Offline with an expired session it
 * holds none, and requests would go out as nobody: reads would come back empty (and replace the
 * copy on this device) and deletes would do nothing, so nothing is sent until it does.
 */
async function signedInAs(userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.getSession();
    return !error && data.session?.user.id === userId;
  } catch {
    return false;
  }
}

export const NOT_SIGNED_IN = 'Can’t reach the server. Check your connection and try again.';

async function runOp(op: Op, userId: string): Promise<{ error: DbError | null; status: number }> {
  switch (op.kind) {
    case 'trades.put': {
      for (let i = 0; i < op.trades.length; i += CHUNK) {
        const rows = op.trades.slice(i, i + CHUNK).map((t) => toRow(t, userId));
        // Upsert by id, so retrying an upload that half-finished is harmless.
        const res = await supabase.from('trades').upsert(rows, { onConflict: 'id' });
        if (res.error) return res;
      }
      return { error: null, status: 200 };
    }
    case 'trades.import': {
      for (let i = 0; i < op.trades.length; i += CHUNK) {
        const rows = op.trades.slice(i, i + CHUNK).map((t) => toRow(t, userId));
        // The database keeps one row per MT5 position: anything already there (from the EA or an
        // earlier import) is skipped instead of duplicated.
        const res = await supabase.from('trades').upsert(rows, { onConflict: 'user_id,external_id', ignoreDuplicates: true });
        if (res.error) return res;
      }
      return { error: null, status: 200 };
    }
    case 'trades.delete':
      return supabase.from('trades').delete().in('id', op.ids);
    case 'trades.deleteAll': {
      const all = supabase.from('trades').delete().eq('user_id', userId);
      return op.at === undefined ? all : all.lte('created_at', new Date(op.at).toISOString());
    }
    case 'journal.put':
      // A day with both notes cleared is deleted, so it doesn't come back as an empty entry.
      if (!op.entry.plan && !op.entry.review) return supabase.from('journal_entries').delete().eq('user_id', userId).eq('day', op.entry.day);
      return supabase
        .from('journal_entries')
        .upsert({ user_id: userId, day: op.entry.day, plan: op.entry.plan, review: op.entry.review }, { onConflict: 'user_id,day' });
    case 'settings.put':
      return supabase.from('user_settings').upsert(
        { user_id: userId, daily_goal: op.settings.dailyGoal, daily_loss_limit: op.settings.dailyLossLimit },
        { onConflict: 'user_id' },
      );
  }
}

/**
 * Where the last download left off: the newest `updated_at` it saw in each table (ms, the
 * server's clock), and when everything was last downloaded.
 */
export interface SyncMark {
  trades: number;
  journal: number;
  fullAt: number;
}

interface Download {
  data: Data;
  mark: SyncMark;
}

/**
 * Rows changed this long before the newest one already seen are read again, in case a save that
 * started earlier (and so carries an earlier time) landed after that row was read.
 */
const MARK_OVERLAP_MS = 10 * 60_000;
/** Everything is downloaded again at least this often, and whenever the quick check can't be sure. */
const FULL_EVERY_MS = 24 * 60 * 60_000;

/** Newest first, as screens expect: by the day it closed, then by when it was logged. */
const newestFirst = (a: Trade, b: Trade) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt);

type JournalRow = JournalEntry & { updated_at?: string };
const fromJournalRow = (r: JournalRow): JournalEntry => ({ day: r.day, plan: r.plan, review: r.review });

/** The newest `updated_at` among `rows`, or `from` if none is newer. */
function newestChange(rows: { updated_at?: string }[], from: number): number {
  let newest = from;
  for (const r of rows) {
    // Postgres gives microseconds; not every JS engine parses more than milliseconds.
    const at = r.updated_at ? Date.parse(r.updated_at.replace(/(\.\d{3})\d+/, '$1')) : NaN;
    if (at > newest) newest = at;
  }
  return newest;
}

async function downloadSettings(): Promise<Settings> {
  const res = await supabase.from('user_settings').select('daily_goal, daily_loss_limit').maybeSingle();
  if (res.error) throw new RequestError(res.error, res.status);
  const row = res.data as { daily_goal: number | string | null; daily_loss_limit: number | string | null } | null;
  return row
    ? {
        dailyGoal: row.daily_goal === null ? null : Number(row.daily_goal),
        dailyLossLimit: row.daily_loss_limit === null ? null : Number(row.daily_loss_limit),
      }
    : NO_SETTINGS;
}

async function downloadAll(): Promise<Download> {
  const fullAt = Date.now();
  // Row level security limits every query to the signed-in user's rows.
  // Pages pick up after the last row read (by id, or by day), not at a row count: a row added or
  // removed while they're read, such as an upload from this device, then can't shift another row
  // into two pages or out of both.
  const trades: Trade[] = [];
  let tradesMark = 0;
  for (let after: string | null = null; ; ) {
    let query = supabase.from('trades').select(`${TRADE_COLUMNS}, updated_at`).order('id').limit(PAGE);
    if (after !== null) query = query.gt('id', after);
    const res = await query;
    if (res.error) throw new RequestError(res.error, res.status);
    const rows = res.data as TradeRow[];
    trades.push(...rows.map(fromRow));
    tradesMark = newestChange(rows, tradesMark);
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].id;
  }
  trades.sort(newestFirst);

  const journal: Record<DateKey, JournalEntry> = {};
  let journalMark = 0;
  for (let after: DateKey | null = null; ; ) {
    let query = supabase.from('journal_entries').select('day, plan, review, updated_at').order('day').limit(PAGE);
    if (after !== null) query = query.gt('day', after);
    const res = await query;
    if (res.error) throw new RequestError(res.error, res.status);
    const rows = res.data as JournalRow[];
    // Days cleared before clearing deleted them were kept as empty rows: they're no entry.
    for (const r of rows) if (r.plan || r.review) journal[r.day] = fromJournalRow(r);
    journalMark = newestChange(rows, journalMark);
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].day;
  }

  const settings = await downloadSettings();
  return { data: { trades, journal, settings }, mark: { trades: tradesMark, journal: journalMark, fullAt } };
}

/**
 * The quick way: only the rows changed since `mark`, laid over `base` (what this device had after
 * its last download, with every change since uploaded). Row counts confirm nothing was deleted
 * elsewhere; null when they don't match or too much changed, and everything should be downloaded.
 */
async function downloadChanges(base: Data, mark: SyncMark): Promise<Download | null> {
  const since = (at: number) => new Date(Math.max(0, at - MARK_OVERLAP_MS)).toISOString();
  const [changedTrades, tradeCount, changedDays, dayCount, settings] = await Promise.all([
    supabase.from('trades').select(`${TRADE_COLUMNS}, updated_at`).gt('updated_at', since(mark.trades)).order('updated_at').limit(PAGE),
    supabase.from('trades').select('id', { count: 'exact', head: true }),
    supabase.from('journal_entries').select('day, plan, review, updated_at').gt('updated_at', since(mark.journal)).order('updated_at').limit(PAGE),
    // Counts only days with notes, as the device keeps them.
    supabase.from('journal_entries').select('day', { count: 'exact', head: true }).or('plan.neq.,review.neq.'),
    downloadSettings(),
  ]);
  for (const res of [changedTrades, tradeCount, changedDays]) if (res.error) throw new RequestError(res.error, res.status);
  // The day count's filter is the newest part of this check: should the server refuse it, download everything instead.
  if (dayCount.error) return null;
  const tradeRows = changedTrades.data as TradeRow[];
  const dayRows = changedDays.data as JournalRow[];
  if (tradeRows.length >= PAGE || dayRows.length >= PAGE) return null;

  let trades = base.trades;
  if (tradeRows.length > 0) {
    const changed = new Map(tradeRows.map((r) => [r.id, fromRow(r)]));
    trades = base.trades.map((t) => {
      const next = changed.get(t.id);
      if (next) changed.delete(t.id);
      return next ?? t;
    });
    trades.push(...changed.values());
    trades.sort(newestFirst);
  }

  let journal = base.journal;
  if (dayRows.length > 0) {
    journal = { ...base.journal };
    for (const r of dayRows) {
      if (r.plan || r.review) journal[r.day] = fromJournalRow(r);
      else delete journal[r.day];
    }
    // In day order, as a full download gives them.
    journal = Object.fromEntries(Object.entries(journal).sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  if (trades.length !== tradeCount.count || Object.keys(journal).length !== dayCount.count) return null;
  return {
    data: { trades, journal, settings },
    mark: { trades: newestChange(tradeRows, mark.trades), journal: newestChange(dayRows, mark.journal), fullAt: mark.fullAt },
  };
}

type Fields = Record<string, unknown>;

/** Same keys in the same order, holding the same values (arrays item by item), so the same JSON. */
function sameFields(a: object, b: object): boolean {
  if (a === b) return true;
  const x = a as Fields;
  const y = b as Fields;
  const keys = Object.keys(x);
  const others = Object.keys(y);
  if (keys.length !== others.length) return false;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key !== others[i]) return false;
    const u = x[key];
    const v = y[key];
    if (u === v) continue;
    if (!Array.isArray(u) || !Array.isArray(v) || u.length !== v.length || u.some((item, j) => item !== v[j])) return false;
  }
  return true;
}

/** The downloaded trades, reusing every trade object that didn't change, and the old array if none did. */
function keepTrades(prev: Trade[], next: Trade[]): Trade[] {
  let byId: Map<string, Trade> | null = null;
  let same = prev.length === next.length;
  const out = next.map((t, i) => {
    let old: Trade | undefined = prev[i];
    if (old?.id !== t.id) {
      if (!byId) byId = new Map(prev.map((p) => [p.id, p]));
      old = byId.get(t.id);
    }
    const kept = old && sameFields(old, t) ? old : t;
    if (kept !== prev[i]) same = false;
    return kept;
  });
  return same ? prev : out;
}

/** The downloaded journal, the same way: in the download's order, reusing unchanged entries. */
function keepJournal(prev: Record<DateKey, JournalEntry>, next: Record<DateKey, JournalEntry>): Record<DateKey, JournalEntry> {
  const days = Object.keys(next);
  const before = Object.keys(prev);
  let same = days.length === before.length;
  const out: Record<DateKey, JournalEntry> = {};
  days.forEach((day, i) => {
    const old = Object.prototype.hasOwnProperty.call(prev, day) ? prev[day] : undefined;
    const entry = old && sameFields(old, next[day]) ? old : next[day];
    if (before[i] !== day || entry !== old) same = false;
    out[day] = entry;
  });
  return same ? prev : out;
}

/**
 * A download laid over what's on the device, keeping every object whose content didn't change.
 * Screens and the game then see the same arrays and skip their work, and the result saves as
 * exactly the same JSON as the download would.
 */
function keepUnchanged(prev: Data, next: Data): Data {
  return {
    trades: keepTrades(prev.trades, next.trades),
    journal: keepJournal(prev.journal, next.journal),
    settings: sameFields(prev.settings, next.settings) ? prev.settings : next.settings,
  };
}

// ---------------------------------------------------------------------------------------------
// Saving on the device

/**
 * The longest a change waits before it's written: long enough to fold the burst of updates that
 * one save or sync makes into a single write, short enough that the outbox is never at risk.
 */
const SAVE_DELAY_MS = 250;

/** Writes waiting on their timer, so all of them can happen at once when the app is put away. */
const waitingWrites = new Set<() => void>();
let watchingAppState = false;

function writeAllNow() {
  for (const write of [...waitingWrites]) write();
}

function watchAppState() {
  if (watchingAppState) return;
  watchingAppState = true;
  // Background or inactive (app switcher, lock screen, a call): write now, while the app still runs.
  AppState.addEventListener('change', (state) => {
    if (state !== 'active') writeAllNow();
  });
  // A browser tab can close without being hidden first.
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('pagehide', writeAllNow);
}

const isPlainObject = (v: unknown): v is Fields => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const toJson = (v: unknown) => JSON.stringify(v) as string | undefined;

/** JSON.stringify of a plain object built one key at a time, so `field` can reuse a key's JSON. */
function objectJson(obj: Fields, field: (key: string, value: unknown) => string | undefined): string {
  const parts: string[] = [];
  for (const key of Object.keys(obj)) {
    const json = field(key, obj[key]);
    // Like JSON.stringify, leave out keys whose value has no JSON (undefined, functions).
    if (json !== undefined) parts.push(`${JSON.stringify(key)}:${json}`);
  }
  return `{${parts.join(',')}}`;
}

const sameSave = (a: StorageValue<unknown>, b: StorageValue<unknown>) =>
  a.version === b.version && (a.state === b.state || (isPlainObject(a.state) && isPlainObject(b.state) && sameFields(a.state, b.state)));

/**
 * JSON in AsyncStorage for `persist`, for stores that change often:
 * - a change that leaves every saved field as it was (sync status, `hydrated`…) writes nothing;
 * - changes less than SAVE_DELAY_MS apart are written once, with the latest state;
 * - anything waiting is written at once when the app goes to the background or inactive;
 * - each field's JSON is kept until that field changes, so saving the outbox or the last sync
 *   time doesn't serialise every trade again;
 * - with `split`, one long list field is saved as pieces under keys of their own (see chunks.ts),
 *   and a change rewrites only the pieces it touched.
 * Reading it back gives exactly what JSON.stringify of the whole value would.
 */
export function deviceStorage<S>(split?: SplitField): PersistStorage<S> {
  /** What the device holds (or is being given). */
  let saved: StorageValue<S> | null = null;
  /** The newest value, not written yet. */
  let next: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Counts writes and removals, so a read that began before one isn't taken as what's saved. */
  let changes = 0;
  const fieldJson = new Map<string, { value: unknown; json: string | undefined }>();
  /** Each piece of the split list as the device holds it (or is being given it). */
  const pieceItems = new Map<string, unknown[]>();

  const stateJson = (state: Fields, leaveOut?: string) =>
    objectJson(state, (key, value) => {
      if (key === leaveOut) return undefined;
      if (value === null || typeof value !== 'object') return toJson(value);
      const known = fieldJson.get(key);
      if (known && known.value === value) return known.json;
      const json = toJson(value);
      fieldJson.set(key, { value, json });
      return json;
    });

  function cancel() {
    if (timer) clearTimeout(timer);
    timer = null;
    waitingWrites.delete(write);
  }

  function write() {
    cancel();
    if (!next) return;
    const { name, value } = next;
    next = null;
    saved = value;
    changes++;
    const failed = (e: unknown) => {
      // Make the next change write again rather than trust this one, every piece included.
      if (saved === value) saved = null;
      pieceItems.clear();
      console.warn(`Couldn't save ${name} on this device`, e);
    };
    try {
      const state: unknown = value.state;
      const list = split && isPlainObject(state) ? state[split.field] : undefined;
      if (!split || !Array.isArray(list)) {
        const json = objectJson(value as unknown as Fields, (key, v) => (key === 'state' && isPlainObject(v) ? stateJson(v) : toJson(v)));
        AsyncStorage.setItem(name, json).catch(failed);
        return;
      }

      const { runs, pieces } = splitList(list as unknown[], split.pieceOf);
      const writes: [string, string][] = [];
      for (const [piece, items] of pieces) {
        const known = pieceItems.get(piece);
        if (known && sameItems(known, items)) continue;
        writes.push([pieceKey(name, piece, split), JSON.stringify(items)]);
        pieceItems.set(piece, items);
      }
      const gone = [...pieceItems.keys()].filter((piece) => !pieces.has(piece));
      for (const piece of gone) pieceItems.delete(piece);

      const stored: StoredPieces = { field: split.field, runs };
      const json = objectJson({ ...value, pieces: stored } as unknown as Fields, (key, v) =>
        key === 'state' && isPlainObject(v) ? stateJson(v, split.field) : toJson(v),
      );
      // Changed pieces and the value that lists them in one call (one transaction on Android),
      // then the pieces nothing lists any more. Both are queued now, so they stay in order with
      // the writes after them.
      AsyncStorage.multiSet([...writes, [name, json]]).catch(failed);
      if (gone.length > 0) AsyncStorage.multiRemove(gone.map((piece) => pieceKey(name, piece, split))).catch(failed);
    } catch (e) {
      failed(e);
    }
  }

  return {
    getItem: async (name) => {
      const at = changes;
      const json = await AsyncStorage.getItem(name);
      const value = json === null ? null : (JSON.parse(json) as StorageValue<S> & { pieces?: StoredPieces });
      const stored = value?.pieces;
      if (value && stored) {
        delete value.pieces;
        const names = [...new Set(stored.runs.map(([piece]) => piece))];
        const found = await AsyncStorage.multiGet(names.map((piece) => pieceKey(name, piece, stored)));
        const pieces = new Map<string, unknown[]>();
        found.forEach(([, itemsJson], i) => {
          if (itemsJson !== null) pieces.set(names[i], JSON.parse(itemsJson) as unknown[]);
        });
        const state: unknown = value.state;
        if (isPlainObject(state)) state[stored.field] = joinList(stored.runs, pieces);
        if (at === changes) {
          pieceItems.clear();
          for (const [piece, items] of pieces) pieceItems.set(piece, items);
        }
      }
      // The device holds exactly this, unless something was written since the read began.
      if (at === changes) saved = value;
      return value;
    },
    setItem: (name, value) => {
      const latest = next?.value ?? saved;
      if (latest && sameSave(latest, value)) return;
      next = { name, value };
      if (!timer) {
        timer = setTimeout(write, SAVE_DELAY_MS);
        waitingWrites.add(write);
        watchAppState();
      }
    },
    removeItem: (name) => {
      cancel();
      next = null;
      saved = null;
      changes++;
      const keys = split ? [...pieceItems.keys()].map((piece) => pieceKey(name, piece, split)) : [];
      pieceItems.clear();
      return AsyncStorage.multiRemove([name, ...keys]);
    },
  };
}

/** A list field that deviceStorage saves in pieces, and which piece each item goes in. */
export interface SplitField {
  field: string;
  pieceOf: (item: unknown) => string;
}

/** Saved next to the rest of the value: which field was split, and the runs to join it back. */
interface StoredPieces {
  field: string;
  runs: Runs;
}

const pieceKey = (name: string, piece: string, split: { field: string }) => `${name}:${split.field}:${piece}`;

// ---------------------------------------------------------------------------------------------
// The store

const EMPTY_DATA: Data = { trades: [], journal: {}, settings: NO_SETTINGS };

interface SyncRun {
  userId: string;
  full: boolean;
  promise: Promise<void>;
}

export const useTrades = create<TradeState>()(
  persist(
    (set, get) => {
      let flushing: Promise<void> | null = null;
      /** The sync under way, shared by every call that comes while it runs. */
      let syncing: SyncRun | null = null;
      /**
       * For each download under way, the changes the server has accepted since it began. The
       * download may have read a table before such a change reached it, so they go back on top.
       */
      const landedDuring = new Set<Op[]>();

      async function uploadOutbox() {
        const userId = get().ownerId;
        if (!userId || get().outbox.length === 0) return;
        set({ syncState: 'syncing' });
        while (get().outbox.length > 0) {
          if (get().ownerId !== userId) return;
          // Checked before every change, not once: the session can end partway through a long queue,
          // and a delete sent as nobody "succeeds" without deleting anything, and would be dropped.
          if (!(await signedInAs(userId))) {
            if (get().ownerId === userId) set({ syncState: 'offline', syncMessage: NOT_SIGNED_IN });
            return;
          }
          if (get().ownerId !== userId) return;
          const op = get().outbox[0];
          let res: { error: DbError | null; status: number };
          try {
            res = await runOp(op, userId);
          } catch (e) {
            res = { error: { message: e instanceof Error ? e.message : String(e) }, status: 0 };
          }
          if (get().ownerId !== userId) return;
          const error = res.error;
          if (error && shouldRetry(res.status, error)) {
            // Leave it (and everything after it) for the next attempt.
            set({ syncState: res.status === 0 ? 'offline' : 'error', syncMessage: friendlyError(error) });
            return;
          }
          // A refused change isn't kept: the next download, a full one, puts the server's copy back.
          if (!error) for (const landed of landedDuring) landed.push(op);
          set((s) => ({
            outbox: s.outbox.filter((o) => o.id !== op.id),
            rejected: error
              ? [...s.rejected, { kind: op.kind, message: friendlyError(error), at: Date.now() }].slice(-10)
              : s.rejected,
            syncMark: error ? null : s.syncMark,
          }));
        }
        set({ syncState: 'idle', syncMessage: null, lastSyncedAt: Date.now() });
      }

      /** Applies a change on the device, queues it for the server and starts uploading. */
      function commit(input: OpInput, { alerts = true }: { alerts?: boolean } = {}) {
        const op = { ...input, id: Crypto.randomUUID() } as Op;
        const before = get();
        const next = applyOp({ trades: before.trades, journal: before.journal, settings: before.settings }, op);
        set({ ...next, outbox: [...before.outbox, op] });
        if (alerts && op.kind.startsWith('trades.')) checkDailyAlerts(before.trades, next.trades);
        void get().flush();
      }

      /** Fires each of today's alerts once, the moment a change crosses the goal or the loss limit. */
      function checkDailyAlerts(prev: Trade[], next: Trade[]) {
        const today = todayKey();
        const before = dayNet(prev, today);
        const after = dayNet(next, today);
        if (before === after) return;
        const { dailyGoal, dailyLossLimit } = get().settings;
        const fired = { ...get().alerts[today] };
        if (dailyLossLimit && after <= -dailyLossLimit && !fired.limit) {
          fired.limit = true;
          void notifyNow(
            'Daily loss limit hit',
            `You’re at ${formatPnl(after)} today, past your ${formatMoney(dailyLossLimit)} limit. Time to stop trading for the day.`,
          );
        }
        if (dailyGoal && after >= dailyGoal && !fired.goal) {
          fired.goal = true;
          void notifyNow('Daily goal reached', `You’re up ${formatPnl(after)} today. Your goal was ${formatMoney(dailyGoal)}.`);
        }
        // A losing run, unless the loss limit alert already told them to stop for the day.
        const run = lossStreakOn(next, today);
        if (run >= TILT_LOSSES && run > lossStreakOn(prev, today) && !fired.tilt && !fired.limit) {
          fired.tilt = true;
          void notifyNow('Time for a break', `That’s ${run} losses in a row today. Take 15 minutes before your next trade.`);
        }
        set({ alerts: { [today]: fired } });
      }

      /**
       * After a download brings trades from elsewhere (MetaTrader, another device): tags MetaTrader
       * trades taken during a cooldown, and fires today's alerts if they just closed. Old trades
       * arriving late don't alert, and a first download (new device or account) changes nothing.
       */
      function afterDownload(prev: Trade[], next: Trade[]) {
        const known = new Set(prev.map((t) => t.id));
        const fresh = next.filter((t) => !known.has(t.id));
        if (fresh.length === 0) return;
        const newest = fresh.reduce((max, t) => Math.max(max, t.createdAt), 0);
        if (newest >= Date.now() - COOLDOWN_MS) checkDailyAlerts(prev, next);
        const tagged = tagCooldownTrades(next, fresh, get().settings);
        if (tagged.length > 0) commit({ kind: 'trades.put', trades: tagged });
      }

      const newTrade = (input: TradeInput, createdAt = Date.now()): Trade => ({ ...input, id: Crypto.randomUUID(), createdAt });

      async function sync(userId: string, full: boolean) {
        if (get().ownerId !== userId) {
          set({ ...EMPTY_DATA, ownerId: userId, outbox: [], rejected: [], alerts: {}, lastSyncedAt: null, syncMark: null });
        }
        const hasCopy = () => get().lastSyncedAt !== null || get().trades.length > 0;
        set({ status: hasCopy() ? 'ready' : 'loading', error: null });

        await get().flush();
        if (get().ownerId !== userId) return;
        if (get().outbox.length > 0) {
          // Still offline: the copy on this device is the newest there is, so don't download over it.
          set({ status: hasCopy() ? 'ready' : 'error', error: get().syncMessage });
          return;
        }
        if (!(await signedInAs(userId))) {
          if (get().ownerId !== userId) return;
          set({ status: hasCopy() ? 'ready' : 'error', error: NOT_SIGNED_IN, syncState: 'offline', syncMessage: NOT_SIGNED_IN });
          return;
        }
        if (get().ownerId !== userId) return;

        set({ syncState: 'syncing' });
        const firstDownload = get().lastSyncedAt === null;
        const landed: Op[] = [];
        landedDuring.add(landed);
        try {
          // Usually only what changed since the last sync; everything when asked, once a day, or
          // whenever the quick check can't vouch for the copy on this device.
          const mark = get().syncMark;
          const now = Date.now();
          const quick = !full && mark !== null && now >= mark.fullAt && now - mark.fullAt < FULL_EVERY_MS;
          const base: Data = { trades: get().trades, journal: get().journal, settings: get().settings };
          let download = quick ? await downloadChanges(base, mark) : null;
          if (get().ownerId !== userId) return;
          download ??= await downloadAll();
          if (get().ownerId !== userId) return;
          let data = download.data;
          // Lay every change made during the download over the server's copy, oldest first: those
          // already uploaded (the download may have missed them), then those still queued.
          for (const op of [...landed, ...get().outbox]) data = applyOp(data, op);
          const prev = get().trades;
          // Usually little or nothing changed: keep those objects, so nothing downstream redoes its work.
          set({
            ...keepUnchanged(get(), data),
            status: 'ready',
            error: null,
            syncState: 'idle',
            syncMessage: null,
            lastSyncedAt: Date.now(),
            syncMark: download.mark,
          });
          if (!firstDownload) afterDownload(prev, get().trades);
          if (get().outbox.length > 0) void get().flush();
        } catch (e) {
          const status = e instanceof RequestError ? e.status : 0;
          const message = friendlyError(e instanceof RequestError ? e.error : e);
          set({
            status: hasCopy() ? 'ready' : 'error',
            error: message,
            syncState: status === 0 ? 'offline' : 'error',
            syncMessage: message,
          });
        } finally {
          landedDuring.delete(landed);
        }
      }

      return {
        ...EMPTY_DATA,
        ownerId: null,
        outbox: [],
        rejected: [],
        status: 'idle',
        error: null,
        syncState: 'idle',
        syncMessage: null,
        lastSyncedAt: null,
        syncMark: null,
        alerts: {},
        hydrated: false,

        // Sign-in, the connection coming back and the app returning to the foreground often ask at
        // once; they share one sync, like `flush`. Changes made meanwhile are laid over its download.
        // A full sync asked for during a quick one runs once that one is done.
        syncFor: (userId, options) => {
          const full = options?.full ?? false;
          const current = syncing;
          if (current && current.userId === userId && get().ownerId === userId) {
            return full && !current.full ? current.promise.then(() => get().syncFor(userId, options)) : current.promise;
          }
          const run: SyncRun = { userId, full, promise: Promise.resolve() };
          run.promise = sync(userId, full).finally(() => {
            if (syncing === run) syncing = null;
          });
          syncing = run;
          return run.promise;
        },

        flush: () => {
          if (!flushing) flushing = uploadOutbox().finally(() => (flushing = null));
          return flushing;
        },

        addTrade: (input) => {
          const trade = newTrade(input);
          commit({ kind: 'trades.put', trades: [trade] });
          return trade;
        },

        addTrades: (inputs) => {
          const start = Date.now();
          // Keep the file's order: later rows count as logged later.
          const trades = inputs.map((input, i) => newTrade(input, start + i));
          const withId = trades.filter((t) => t.externalId);
          const withoutId = trades.filter((t) => !t.externalId);
          if (withId.length) commit({ kind: 'trades.import', trades: withId });
          if (withoutId.length) commit({ kind: 'trades.put', trades: withoutId });
          return trades;
        },

        updateTrade: (id, input) => {
          const current = get().trades.find((t) => t.id === id);
          if (!current) return;
          // Where a trade came from never changes on edit: an MT5 trade keeps its position id and broker P&L.
          const identity = { source: current.source, externalId: current.externalId, reportedPnl: current.reportedPnl };
          commit({ kind: 'trades.put', trades: [{ ...current, ...input, ...identity }] });
        },

        deleteTrade: (id) => commit({ kind: 'trades.delete', ids: [id] }),

        loadSample: () => {
          const trades = sampleTrades().map((t) => ({ ...t, id: Crypto.randomUUID() }));
          // Made-up trades set off no goal, limit or losing-streak alert (nor use up today's).
          commit({ kind: 'trades.put', trades }, { alerts: false });
        },

        deleteAll: () => commit({ kind: 'trades.deleteAll', at: Date.now() }),

        saveJournal: (entry) => commit({ kind: 'journal.put', entry: { ...entry, plan: entry.plan.trim(), review: entry.review.trim() } }),

        saveSettings: (settings) => commit({ kind: 'settings.put', settings }),

        dismissRejected: () => set({ rejected: [] }),

        reset: () =>
          set({
            ...EMPTY_DATA,
            ownerId: null,
            outbox: [],
            rejected: [],
            status: 'idle',
            error: null,
            syncState: 'idle',
            syncMessage: null,
            lastSyncedAt: null,
            syncMark: null,
            alerts: {},
          }),
      };
    },
    {
      // New key for the offline-first version; the server holds the real data, so old caches can go.
      name: 'pnl-tracker/data',
      version: 2,
      // Trades are saved a month to a key: editing one rewrites that month, and no key outgrows
      // what Android can read back.
      storage: deviceStorage({ field: 'trades', pieceOf: (t) => (t as Partial<Trade>).date?.slice(0, 7) ?? 'undated' }),
      partialize: (s) => ({
        ownerId: s.ownerId,
        trades: s.trades,
        journal: s.journal,
        settings: s.settings,
        outbox: compactOutbox(s.outbox, s.trades),
        rejected: s.rejected,
        alerts: s.alerts,
        lastSyncedAt: s.lastSyncedAt,
        syncMark: s.syncMark,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<TradeState>;
        const trades = saved.trades ?? current.trades;
        return { ...current, ...saved, outbox: expandOutbox((saved.outbox as SavedOp[] | undefined) ?? current.outbox, trades) };
      },
      onRehydrateStorage: () => (state) => {
        const trades = state?.trades ?? [];
        // Rebuild the list only when an older cached trade lacks a newer field, so an ordinary start
        // keeps the loaded list (and has nothing to write back).
        useTrades.setState({ hydrated: true, trades: trades.every(isNormalized) ? trades : trades.map(normalizeTrade) });
      },
    },
  ),
);
