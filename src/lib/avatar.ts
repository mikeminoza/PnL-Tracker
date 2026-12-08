import type { User } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { activeCooldown, type Cooldown } from './cooldown';
import { fromKey, todayKey, type DateKey } from './dates';
import { DEFAULT_LOOK, computeGame, moodFor, sameLook, toLook, type BadgeId, type GameState, type LockedWeek, type Look, type Mood } from './game';
import { recentInsights, topInsight, weekdayWarning } from './insights';
import { TILT_LOSSES, dayNet, lossStreakOn, type Trade } from './pnl';
import { quipFor } from './quips';
import { deviceStorage, useTrades, type JournalEntry, type Settings } from './store';
import { supabase } from './supabase';

/** Level, XP, this week's challenges and badges, from the trades and journal on this device. */
export function useGame(): GameState {
  const trades = useTrades((s) => s.trades);
  const journal = useTrades((s) => s.journal);
  const settings = useTrades((s) => s.settings);
  const locked = useAvatar((s) => s.weekPicks);
  return computeGame(trades, journal, settings, todayKey(), locked);
}

/** Keeps this week's challenges as first shown, so they stay put for the rest of the week. */
export function lockWeekPicks(game: GameState) {
  const current = useAvatar.getState().weekPicks;
  if (current?.week === game.week.start) return;
  useAvatar.setState({ weekPicks: { week: game.week.start, picks: game.week.picks } });
}

/** What today looks like, worked out from the whole trade list. */
interface TodayFacts {
  mood: Mood;
  /** Trades closed today, their net, and losses in a row at the end of today. */
  count: number;
  net: number;
  lossRun: number;
  /** Today's trades with no setup tag yet. */
  untagged: number;
  /** Any trades or journal entries at all. */
  hasTrades: boolean;
}

let todayCache: { trades: Trade[]; journal: Record<DateKey, JournalEntry>; settings: Settings; today: DateKey; facts: TodayFacts } | null = null;

/**
 * Today's facts, cached by identity like computeGame, so every mascot and speech bubble on
 * screen shares one pass over the trades.
 */
function todayFacts(trades: Trade[], journal: Record<DateKey, JournalEntry>, settings: Settings, today: DateKey): TodayFacts {
  const c = todayCache;
  if (c && c.trades === trades && c.journal === journal && c.settings === settings && c.today === today) return c.facts;

  let count = 0;
  let untagged = 0;
  // The most recent day with a trade or a journal entry, up to today.
  let last: string | null = null;
  for (const t of trades) {
    if (t.date === today) {
      count++;
      if (t.setups.length === 0) untagged++;
    }
    if (t.date <= today && (!last || t.date > last)) last = t.date;
  }
  const days = Object.keys(journal);
  for (const day of days) if (day <= today && (!last || day > last)) last = day;
  const idleDays = last ? Math.round((fromKey(today).getTime() - fromKey(last).getTime()) / 86_400_000) : null;

  const net = dayNet(trades, today);
  const lossRun = lossStreakOn(trades, today);
  const facts: TodayFacts = {
    mood: moodFor(net, count, settings, lossRun, TILT_LOSSES, idleDays),
    count,
    net,
    lossRun,
    untagged,
    hasTrades: trades.length > 0 || days.length > 0,
  };
  todayCache = { trades, journal, settings, today, facts };
  return facts;
}

// The cooldown running now. Time moves it as well as the trades, so it's read like an outside
// store: checked whenever the trades change, and again the moment the current one ends.
const currentCooldown = () => {
  const { trades, settings } = useTrades.getState();
  return activeCooldown(trades, settings, Date.now());
};

function watchCooldown(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(timer);
    const c = currentCooldown();
    if (c) {
      timer = setTimeout(() => {
        onChange();
        arm();
      }, Math.max(0, c.end - Date.now()) + 250);
    }
  };
  const stop = useTrades.subscribe((s, prev) => {
    if (s.trades === prev.trades && s.settings === prev.settings) return;
    onChange();
    arm();
  });
  arm();
  return () => {
    stop();
    clearTimeout(timer);
  };
}

/** The cooldown running now (see cooldown.ts), or null. Updates itself when it ends. */
export function useCooldown(): Cooldown | null {
  return useSyncExternalStore(watchCooldown, currentCooldown, currentCooldown);
}

/** How the avatar feels about today: see moodFor. During a cooldown it naps, to show taking a break. */
export function useMood(): Mood {
  const trades = useTrades((s) => s.trades);
  const journal = useTrades((s) => s.journal);
  const settings = useTrades((s) => s.settings);
  const cooldown = useCooldown();
  const mood = todayFacts(trades, journal, settings, todayKey()).mood;
  return cooldown ? 'sleepy' : mood;
}

/** The avatar's speech-bubble line for right now: see quipFor. */
export function useQuip(): string {
  const game = useGame();
  const mood = useMood();
  const name = useAvatar((s) => s.look.name);
  const trades = useTrades((s) => s.trades);
  const journal = useTrades((s) => s.journal);
  const settings = useTrades((s) => s.settings);
  const today = todayKey();
  const now = new Date();
  const cooldown = useCooldown();
  const { count, net, lossRun, untagged, hasTrades } = todayFacts(trades, journal, settings, today);
  const insights = recentInsights(trades, today);
  return quipFor({
    game,
    mood,
    name,
    cooldown: cooldown?.kind ?? null,
    todayCount: count,
    lossRun,
    limitHit: settings.dailyLossLimit !== null && net <= -settings.dailyLossLimit,
    hasPlan: !!journal[today]?.plan,
    hasReview: !!journal[today]?.review,
    untaggedToday: untagged,
    weekdayWarning: weekdayWarning(insights, today),
    insight: topInsight(insights)?.title ?? null,
    hour: now.getHours(),
    weekday: now.getDay(),
    hasTrades,
  });
}

/**
 * The avatar's look (costume and name), saved on this device at once and on the Supabase
 * account's profile (user metadata) in the background, so it follows the person to every device
 * without a table or a migration. Also remembers which level and badges this device has already
 * celebrated, so each one is shown once, and this week's challenges as first shown.
 */

const META_KEY = 'pnl_avatar';

interface AvatarState {
  ownerId: string | null;
  look: Look;
  /** Changed on this device but not saved to the account yet. */
  dirty: boolean;
  /** Null until the first check, which records the current level and badges without a celebration. */
  seenLevel: number | null;
  seenBadges: BadgeId[] | null;
  /** This week's challenges, locked the first time they're shown. */
  weekPicks: LockedWeek | null;
  hydrated: boolean;
}

export const useAvatar = create<AvatarState>()(
  persist(
    (): AvatarState => ({ ownerId: null, look: DEFAULT_LOOK, dirty: false, seenLevel: null, seenBadges: null, weekPicks: null, hydrated: false }),
    {
      name: 'pnl-tracker/avatar',
      version: 1,
      storage: deviceStorage(),
      partialize: (s) => ({ ownerId: s.ownerId, look: s.look, dirty: s.dirty, seenLevel: s.seenLevel, seenBadges: s.seenBadges, weekPicks: s.weekPicks }),
      // Older caches may hold an outdated look or no week picks; fill those in.
      onRehydrateStorage: () => (state) => {
        const look = toLook(state?.look) ?? DEFAULT_LOOK;
        // A look that's already tidy keeps its object, so an ordinary start has nothing to write back.
        const stored = state?.look;
        const tidy = !!stored && sameLook(stored, look) && Object.keys(stored).join() === 'outfit,name';
        useAvatar.setState({ hydrated: true, look: tidy ? stored : look, weekPicks: state?.weekPicks ?? null });
      },
    },
  ),
);


function savedLook(user: User): Look | null {
  const v = user.user_metadata?.[META_KEY];
  return toLook(v);
}

/**
 * Called whenever the signed-in user changes or their profile refreshes: a new user starts from
 * their saved look; the same user takes changes made on another device, unless this device has
 * an unsaved change of its own, which is sent instead.
 */
export function syncAvatar(user: User | null) {
  if (!user) return;
  const s = useAvatar.getState();
  if (s.ownerId !== user.id) {
    useAvatar.setState({ ownerId: user.id, look: savedLook(user) ?? DEFAULT_LOOK, dirty: false, seenLevel: null, seenBadges: null, weekPicks: null });
    return;
  }
  if (s.dirty) {
    void saveToAccount();
    return;
  }
  const remote = savedLook(user);
  if (remote && !sameLook(remote, s.look)) useAvatar.setState({ look: remote });
}

export function setLook(look: Look) {
  useAvatar.setState({ look, dirty: true });
  void saveToAccount();
}

let saving = false;

/** Best effort: offline, it stays marked unsaved and goes up on the next profile refresh or app start. */
async function saveToAccount() {
  if (saving) return;
  saving = true;
  try {
    const look = useAvatar.getState().look;
    const { error } = await supabase.auth.updateUser({ data: { [META_KEY]: look } });
    if (!error && sameLook(useAvatar.getState().look, look)) useAvatar.setState({ dirty: false });
  } catch {
    // Offline or signed out; try again later.
  } finally {
    saving = false;
  }
}
