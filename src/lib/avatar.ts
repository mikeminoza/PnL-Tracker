import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@supabase/supabase-js';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { fromKey, todayKey } from './dates';
import { DEFAULT_LOOK, computeGame, moodFor, sameLook, toLook, type BadgeId, type GameState, type LockedWeek, type Look, type Mood } from './game';
import { TILT_LOSSES, dayNet, lossStreakOn } from './pnl';
import { quipFor } from './quips';
import { useTrades } from './store';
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

/** How the avatar feels about today: see moodFor. */
export function useMood(): Mood {
  const trades = useTrades((s) => s.trades);
  const journal = useTrades((s) => s.journal);
  const settings = useTrades((s) => s.settings);
  const today = todayKey();
  const count = trades.filter((t) => t.date === today).length;

  // The most recent day with a trade or a journal entry, up to today.
  let last: string | null = null;
  for (const t of trades) if (t.date <= today && (!last || t.date > last)) last = t.date;
  for (const day of Object.keys(journal)) if (day <= today && (!last || day > last)) last = day;
  const idleDays = last ? Math.round((fromKey(today).getTime() - fromKey(last).getTime()) / 86_400_000) : null;

  return moodFor(dayNet(trades, today), count, settings, lossStreakOn(trades, today), TILT_LOSSES, idleDays);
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
  const net = dayNet(trades, today);
  return quipFor({
    game,
    mood,
    name,
    todayCount: trades.filter((t) => t.date === today).length,
    lossRun: lossStreakOn(trades, today),
    limitHit: settings.dailyLossLimit !== null && net <= -settings.dailyLossLimit,
    hasPlan: !!journal[today]?.plan,
    hasReview: !!journal[today]?.review,
    hour: now.getHours(),
    weekday: now.getDay(),
    hasTrades: trades.length > 0 || Object.keys(journal).length > 0,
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
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ ownerId: s.ownerId, look: s.look, dirty: s.dirty, seenLevel: s.seenLevel, seenBadges: s.seenBadges, weekPicks: s.weekPicks }),
      // Older caches may hold an outdated look or no week picks; fill those in.
      onRehydrateStorage: () => (state) =>
        useAvatar.setState({ hydrated: true, look: toLook(state?.look) ?? DEFAULT_LOOK, weekPicks: state?.weekPicks ?? null }),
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
