import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { todayKey, type DateKey } from './dates';
import { friendlyError } from './errors';
import { formatMoney, formatPnl } from './format';
import { notifyNow } from './notify';
import { TILT_LOSSES, dayNet, lossStreakOn, normalizeTrade, type Side, type Trade, type TradeInput, type TradeSource } from './pnl';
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
  | { id: string; kind: 'trades.deleteAll' }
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
  /** Which daily alerts already fired today, so each fires once. */
  alerts: Record<DateKey, { goal?: boolean; limit?: boolean; tilt?: boolean }>;
  hydrated: boolean;

  syncFor: (userId: string) => Promise<void>;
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
      return { ...d, trades: [] };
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
    case 'trades.deleteAll':
      return supabase.from('trades').delete().eq('user_id', userId);
    case 'journal.put':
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

async function downloadAll(): Promise<Data> {
  // Row level security limits every query to the signed-in user's rows.
  const trades: Trade[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await supabase
      .from('trades')
      .select(TRADE_COLUMNS)
      .order('closed_on', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, from + PAGE - 1);
    if (res.error) throw new RequestError(res.error, res.status);
    trades.push(...(res.data as TradeRow[]).map(fromRow));
    if (res.data.length < PAGE) break;
  }

  const journal: Record<DateKey, JournalEntry> = {};
  for (let from = 0; ; from += PAGE) {
    const res = await supabase.from('journal_entries').select('day, plan, review').order('day').range(from, from + PAGE - 1);
    if (res.error) throw new RequestError(res.error, res.status);
    for (const r of res.data as JournalEntry[]) journal[r.day] = r;
    if (res.data.length < PAGE) break;
  }

  const res = await supabase.from('user_settings').select('daily_goal, daily_loss_limit').maybeSingle();
  if (res.error) throw new RequestError(res.error, res.status);
  const row = res.data as { daily_goal: number | string | null; daily_loss_limit: number | string | null } | null;
  const settings: Settings = row
    ? {
        dailyGoal: row.daily_goal === null ? null : Number(row.daily_goal),
        dailyLossLimit: row.daily_loss_limit === null ? null : Number(row.daily_loss_limit),
      }
    : NO_SETTINGS;

  return { trades, journal, settings };
}

// ---------------------------------------------------------------------------------------------
// The store

const EMPTY_DATA: Data = { trades: [], journal: {}, settings: NO_SETTINGS };

export const useTrades = create<TradeState>()(
  persist(
    (set, get) => {
      let flushing: Promise<void> | null = null;

      async function uploadOutbox() {
        const userId = get().ownerId;
        if (!userId || get().outbox.length === 0) return;
        set({ syncState: 'syncing' });
        while (get().outbox.length > 0) {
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
          set((s) => ({
            outbox: s.outbox.filter((o) => o.id !== op.id),
            rejected: error
              ? [...s.rejected, { kind: op.kind, message: friendlyError(error), at: Date.now() }].slice(-10)
              : s.rejected,
          }));
        }
        set({ syncState: 'idle', syncMessage: null, lastSyncedAt: Date.now() });
      }

      /** Applies a change on the device, queues it for the server and starts uploading. */
      function commit(input: OpInput) {
        const op = { ...input, id: Crypto.randomUUID() } as Op;
        const before = get();
        const next = applyOp({ trades: before.trades, journal: before.journal, settings: before.settings }, op);
        set({ ...next, outbox: [...before.outbox, op] });
        if (op.kind.startsWith('trades.')) checkDailyAlerts(before.trades, next.trades);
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
          void notifyNow('Time for a break', `That’s ${run} losses in a row today. Step away before your next trade.`);
        }
        set({ alerts: { [today]: fired } });
      }

      const newTrade = (input: TradeInput, createdAt = Date.now()): Trade => ({ ...input, id: Crypto.randomUUID(), createdAt });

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
        alerts: {},
        hydrated: false,

        syncFor: async (userId) => {
          if (get().ownerId !== userId) {
            set({ ...EMPTY_DATA, ownerId: userId, outbox: [], rejected: [], alerts: {}, lastSyncedAt: null });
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

          set({ syncState: 'syncing' });
          try {
            let data = await downloadAll();
            if (get().ownerId !== userId) return;
            // Anything changed during the download is still queued; lay it over the server's copy.
            for (const op of get().outbox) data = applyOp(data, op);
            set({ ...data, status: 'ready', error: null, syncState: 'idle', syncMessage: null, lastSyncedAt: Date.now() });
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
          }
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
          commit({ kind: 'trades.put', trades });
        },

        deleteAll: () => commit({ kind: 'trades.deleteAll' }),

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
            alerts: {},
          }),
      };
    },
    {
      // New key for the offline-first version; the server holds the real data, so old caches can go.
      name: 'pnl-tracker/data',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        ownerId: s.ownerId,
        trades: s.trades,
        journal: s.journal,
        settings: s.settings,
        outbox: s.outbox,
        rejected: s.rejected,
        alerts: s.alerts,
        lastSyncedAt: s.lastSyncedAt,
      }),
      onRehydrateStorage: () => (state) => {
        useTrades.setState({ hydrated: true, trades: (state?.trades ?? []).map(normalizeTrade) });
      },
    },
  ),
);
