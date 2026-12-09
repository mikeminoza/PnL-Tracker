import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { Report } from './report';
import { deviceStorage } from './store';

/**
 * What goes on the pictures the app shares, as last chosen on this phone: someone who hides their
 * dollar amounts once shouldn't have to remember to hide them every time.
 */

export type ShareStat = 'winRate' | 'profitFactor' | 'avgR' | 'days' | 'drawdown' | 'best' | 'worst';
export type ShareHighlight = 'setup' | 'mistake' | 'symbol';

export const SHARE_STATS: { key: ShareStat; label: string; money?: boolean }[] = [
  { key: 'winRate', label: 'Win rate' },
  { key: 'profitFactor', label: 'Profit factor' },
  { key: 'avgR', label: 'Average R' },
  { key: 'days', label: 'Green days' },
  { key: 'drawdown', label: 'Max drawdown', money: true },
  { key: 'best', label: 'Best trade', money: true },
  { key: 'worst', label: 'Worst trade', money: true },
];

export const SHARE_HIGHLIGHTS: { key: ShareHighlight; label: string }[] = [
  { key: 'setup', label: 'Best setup' },
  { key: 'mistake', label: 'Costliest mistake' },
  { key: 'symbol', label: 'Best symbol' },
];

export const MAX_SHARE_STATS = 4;
export const MAX_SHARE_HIGHLIGHTS = 2;

export interface ReportShareOptions {
  /** Dollar figures; off shows the win rate, R and counts instead. */
  amounts: boolean;
  stats: ShareStat[];
  highlights: ShareHighlight[];
  grade: boolean;
  chart: boolean;
}

export interface InviteShareOptions {
  /** Level, discipline grade and streak under the name. Never money. */
  stats: boolean;
}

interface SharePrefs {
  report: ReportShareOptions;
  invite: InviteShareOptions;
}

const DEFAULTS: SharePrefs = {
  report: { amounts: true, stats: ['winRate', 'profitFactor', 'avgR', 'drawdown'], highlights: ['setup'], grade: true, chart: true },
  invite: { stats: true },
};

const pickFrom = <K extends string>(value: unknown, keys: readonly K[], fallback: K[]): K[] =>
  Array.isArray(value) ? [...new Set(value.filter((k): k is K => keys.includes(k as K)))] : fallback;

const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

/** Saved choices with anything unknown or missing (from an older version) put back to the default. */
function tidy(saved: unknown): SharePrefs {
  const s = (saved ?? {}) as { report?: Partial<Record<keyof ReportShareOptions, unknown>>; invite?: Partial<Record<keyof InviteShareOptions, unknown>> };
  const r = s.report ?? {};
  const d = DEFAULTS.report;
  return {
    report: {
      amounts: flag(r.amounts, d.amounts),
      stats: pickFrom(r.stats, SHARE_STATS.map((o) => o.key), d.stats),
      highlights: pickFrom(r.highlights, SHARE_HIGHLIGHTS.map((o) => o.key), d.highlights),
      grade: flag(r.grade, d.grade),
      chart: flag(r.chart, d.chart),
    },
    invite: { stats: flag(s.invite?.stats, DEFAULTS.invite.stats) },
  };
}

export const useSharePrefs = create<SharePrefs>()(
  persist(() => DEFAULTS, {
    name: 'pnl-tracker/share',
    version: 1,
    storage: deviceStorage(),
    merge: (saved, current) => ({ ...current, ...tidy(saved) }),
  }),
);

export function setReportShare(patch: Partial<ReportShareOptions>) {
  useSharePrefs.setState((s) => ({ report: { ...s.report, ...patch } }));
}

export function setInviteShare(patch: Partial<InviteShareOptions>) {
  useSharePrefs.setState((s) => ({ invite: { ...s.invite, ...patch } }));
}

// What's on the picture. A choice that can't show right now (a dollar figure with amounts hidden,
// a highlight the period doesn't have) stays chosen for later but doesn't count towards the limit,
// so the chips always match the picture.

const isMoney = (key: ShareStat) => !!SHARE_STATS.find((o) => o.key === key)?.money;

export function highlightGroup(report: Report, key: ShareHighlight) {
  return key === 'setup' ? report.bestSetup : key === 'mistake' ? report.costliestMistake : report.bestSymbol;
}

export const statShows = (options: ReportShareOptions) => (key: ShareStat) => options.amounts || !isMoney(key);
export const highlightShows = (report: Report) => (key: ShareHighlight) => !!highlightGroup(report, key);

/** The choices that are on the picture: those that can show, in the order they were picked, up to `max`. */
export const shown = <K>(list: readonly K[], shows: (key: K) => boolean, max: number): K[] => list.filter(shows).slice(0, max);

/** Takes `key` off the picture, or puts it on when there's room. */
export function toggleShown<K>(list: readonly K[], key: K, shows: (key: K) => boolean, max: number): K[] {
  const now = shown(list, shows, max);
  if (now.includes(key)) return list.filter((k) => k !== key);
  if (now.length >= max) return [...list];
  return [...list.filter((k) => k !== key), key];
}
