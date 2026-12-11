import { useEffect, useMemo } from 'react';
import { AppState, Platform } from 'react-native';

import { useAuth } from './auth';
import { useAvatar, useGame } from './avatar';
import { todayKey, type DateKey } from './dates';
import { friendlyError } from './errors';
import { DEFAULT_LOOK, MAX_LEVEL, cleanName, toLook, type Look } from './game';
import { TILT_LOSSES, dailyTotals, streaks, type Trade } from './pnl';
import { reportGrade, reportPeriod, type Grade } from './report';
import { useTrades, type JournalEntry, type Settings } from './store';
import { isSupabaseConfigured, supabase } from './supabase';

/**
 * Accountability buddies: two people pair up with an invite code, and each sees the other's
 * card: mascot, level, this week's discipline grade, weekly challenges done and a streak of
 * disciplined trading days. Never P&L, trades or the journal; the card is all a buddy can read
 * (see supabase/migrations/20261203000000_buddies.sql).
 *
 * The card is worked out on the phone from the data already there, and useBuddyPublisher keeps
 * the server's copy current.
 */

export const MAX_BUDDIES = 10;
export const CHALLENGES_PER_WEEK = 3;

/** What a buddy sees. */
export interface BuddyCard {
  look: Look;
  level: number;
  /** This week's discipline grade from the report card; null in a week without trades. */
  grade: Grade | null;
  /** The Monday of the week the grade and challenges belong to. */
  weekStart: DateKey;
  challengesDone: number;
  /** Trading days in a row, most recent first, inside the loss limit and without a losing run. */
  streak: number;
}

export interface Buddy {
  id: string;
  /** When the two of you paired up. */
  since: number;
  /** Null until they've opened a version of the app that publishes a card. */
  card: (BuddyCard & { updatedAt: number }) | null;
}

export interface Invite {
  /** 8 characters, e.g. "K7QM3XRT"; show it with formatCode. */
  code: string;
  expiresAt: number;
}

// ---------------------------------------------------------------------------------------------
// The streak

/**
 * Disciplined days: trading days in a row, counting back from the most recent, that stayed inside
 * the daily loss limit (when one is set) and never had TILT_LOSSES losses in a row. Days without
 * trades don't count and don't break it. Trades dated after `today` are left out, as the game does.
 */
export function disciplinedStreak(trades: Trade[], dailyLossLimit: number | null, today: DateKey = todayKey()): number {
  const byDay = new Map<DateKey, Trade[]>();
  for (const t of trades) {
    if (t.date > today) continue;
    const day = byDay.get(t.date);
    if (day) day.push(t);
    else byDay.set(t.date, [t]);
  }
  const nets = dailyTotals(trades);
  const days = [...byDay.keys()].sort().reverse();
  let streak = 0;
  for (const day of days) {
    // Inside the limit means above it, as everywhere else in the app: ending exactly at −limit is past it.
    if (dailyLossLimit && (nets.get(day)?.net ?? 0) <= -dailyLossLimit) break;
    if (streaks(byDay.get(day) ?? []).longestLoss >= TILT_LOSSES) break;
    streak++;
  }
  return streak;
}

// ---------------------------------------------------------------------------------------------
// Building the card

/** Drops half of a broken emoji (cleanName cuts by length), which the server would refuse. */
function wellFormed(text: string): string {
  return Array.from(text)
    .filter((ch) => ch.length === 2 || ch.charCodeAt(0) < 0xd800 || ch.charCodeAt(0) > 0xdfff)
    .join('');
}

/** The card for this phone's data. `monday` is the week the game's challenges are for. */
export function buildCard({
  look,
  level,
  monday,
  challenges,
  trades,
  journal,
  settings,
  today = todayKey(),
}: {
  look: Look;
  level: number;
  monday: DateKey;
  challenges: { done: boolean }[];
  trades: Trade[];
  journal: Record<DateKey, JournalEntry>;
  settings: Settings;
  today?: DateKey;
}): BuddyCard {
  return {
    look: { outfit: look.outfit, name: wellFormed(cleanName(look.name)) || DEFAULT_LOOK.name },
    level: Math.max(1, Math.round(level)),
    grade: reportGrade(trades, reportPeriod('week', monday), journal, settings),
    weekStart: monday,
    challengesDone: Math.min(CHALLENGES_PER_WEEK, challenges.filter((c) => c.done).length),
    streak: disciplinedStreak(trades, settings.dailyLossLimit, today),
  };
}

// ---------------------------------------------------------------------------------------------
// Invite codes

const CODE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/** Forgives case, spaces and dashes, and O, I or L typed for 0, 1 and 1, the same way the server does. */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

export const isValidCode = (code: string) => CODE.test(code);

/** "K7QM-3XRT": easier to read out and to type. */
export function formatCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/**
 * Opens the buddy screen with the code filled in. A web address when the site is known (the web app,
 * or EXPO_PUBLIC_SITE_URL in the phone apps): most messengers only make web addresses tappable, and
 * a friend without the app can use it in the browser. Otherwise the app's own link, which only works
 * where the app is installed.
 */
export function inviteLink(code: string): string {
  const site = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : process.env.EXPO_PUBLIC_SITE_URL;
  const query = `buddy?code=${encodeURIComponent(code)}`;
  return site ? `${site.replace(/\/+$/, '')}/${query}` : `pnltracker://${query}`;
}

export function inviteMessage(code: string): string {
  return [
    'Be my trading accountability buddy on Lotling? We’d see each other’s level, discipline grade and streak, never our P&L.',
    '',
    `My invite code: ${formatCode(code)}`,
    `Or open: ${inviteLink(code)}`,
    '',
    'It works for 7 days.',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------
// Talking to Supabase

/** Marks problems the server (or this file) explains in a sentence of its own. */
const BUDDY_HINT = 'buddy';

class BuddyProblem extends Error {
  readonly hint = BUDDY_HINT;
}

/** A sentence for the screen: the server's own for invite problems, otherwise friendlyError's. */
export function buddyError(error: unknown): string {
  if (typeof error === 'object' && error && 'hint' in error && (error as { hint: unknown }).hint === BUDDY_HINT && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return friendlyError(error);
}

/** Your live invite code, made on the server if you have none. `replace` swaps it for a new one, so the old one stops working. */
export async function createInvite(replace = false): Promise<Invite> {
  const { data, error } = await supabase.rpc('create_buddy_invite', { p_replace: replace });
  if (error) throw error;
  const row = data as { code?: string; expires_at?: string } | null;
  if (!row?.code || !row.expires_at) throw new BuddyProblem('Couldn’t make an invite code. Try again.');
  return { code: row.code, expiresAt: Date.parse(row.expires_at) };
}

/** Pairs you with the owner of `raw` (as typed). Returns their id and mascot name (null before their first card). */
export async function acceptInvite(raw: string): Promise<{ buddyId: string; name: string | null }> {
  const code = normalizeCode(raw);
  if (!isValidCode(code)) throw new BuddyProblem('Invite codes are 8 letters and numbers, like K7QM-3XRT.');
  const { data, error } = await supabase.rpc('accept_buddy_invite', { p_code: code });
  if (error) throw error;
  const row = data as { buddy_id: string; name: string | null };
  return { buddyId: row.buddy_id, name: row.name ? (toLook({ name: row.name })?.name ?? null) : null };
}

interface CardRow {
  user_id: string;
  name: string;
  outfit: string;
  level: number;
  grade: string | null;
  week_start: string;
  challenges_done: number;
  streak: number;
  updated_at: string;
}

const CARD_COLUMNS = 'user_id, name, outfit, level, grade, week_start, challenges_done, streak, updated_at';
const GRADES: readonly string[] = ['A', 'B', 'C', 'D', 'F'];
const whole = (n: unknown, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(Number(n)) || min));

/** A card as stored, made safe to draw: an unknown costume becomes the hoodie, numbers stay in range. */
function fromCardRow(r: CardRow): BuddyCard & { updatedAt: number } {
  return {
    look: toLook({ outfit: r.outfit, name: r.name }) ?? DEFAULT_LOOK,
    level: whole(r.level, 1, MAX_LEVEL),
    grade: r.grade !== null && GRADES.includes(r.grade) ? (r.grade as Grade) : null,
    weekStart: r.week_start,
    challengesDone: whole(r.challenges_done, 0, CHALLENGES_PER_WEEK),
    streak: whole(r.streak, 0, Number.MAX_SAFE_INTEGER),
    updatedAt: Date.parse(r.updated_at),
  };
}

/** Your buddies, oldest pairing first, each with their card if they've published one. */
export async function fetchBuddies(): Promise<Buddy[]> {
  // Row level security limits links to your own rows and cards to yours and your buddies'.
  const links = await supabase.from('buddy_links').select('buddy_id, created_at').order('created_at', { ascending: true });
  if (links.error) throw links.error;
  const rows = (links.data ?? []) as { buddy_id: string; created_at: string }[];
  if (rows.length === 0) return [];

  const cards = await supabase
    .from('buddy_cards')
    .select(CARD_COLUMNS)
    .in('user_id', rows.map((r) => r.buddy_id));
  if (cards.error) throw cards.error;
  const byId = new Map(((cards.data ?? []) as CardRow[]).map((c) => [c.user_id, c]));

  return rows.map((r) => {
    const card = byId.get(r.buddy_id);
    return { id: r.buddy_id, since: Date.parse(r.created_at), card: card ? fromCardRow(card) : null };
  });
}

/** Unpairs you both: they leave your list and you leave theirs. */
export async function removeBuddy(id: string): Promise<void> {
  const { error } = await supabase.rpc('remove_buddy', { p_buddy: id });
  if (error) throw error;
}

/** Saves `card` as what `userId`'s buddies see. Throws on failure; useBuddyPublisher calls it quietly. */
export async function publishCard(userId: string, card: BuddyCard): Promise<void> {
  const { error } = await supabase.from('buddy_cards').upsert(
    {
      user_id: userId,
      name: card.look.name,
      outfit: card.look.outfit,
      level: card.level,
      grade: card.grade,
      week_start: card.weekStart,
      challenges_done: card.challengesDone,
      streak: card.streak,
    },
    { onConflict: 'user_id' },
  );
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// Keeping your card current

/** Lets a burst of edits settle before sending. */
const SETTLE_MS = 3_000;
/** At most about one upload a minute. */
const MIN_GAP_MS = 60_000;
/** Resend an unchanged card when the last upload is this old, so "updated 3 days ago" means away for 3 days. */
const REFRESH_MS = 12 * 60 * 60_000;

/** The newest card for the signed-in user, and the last one the server accepted. */
let wanted: { userId: string; card: BuddyCard; key: string } | null = null;
let sent: { userId: string; key: string; at: number } | null = null;
let lastTry = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let sending = false;

const upToDate = (w: { userId: string; key: string }) =>
  sent !== null && sent.userId === w.userId && sent.key === w.key && Date.now() - sent.at < REFRESH_MS;

function plan() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!wanted || upToDate(wanted)) return;
  const wait = Math.max(SETTLE_MS, lastTry + MIN_GAP_MS - Date.now());
  timer = setTimeout(() => {
    timer = null;
    void send();
  }, wait);
}

async function send() {
  const w = wanted;
  if (!w || sending || upToDate(w) || useAuth.getState().session?.user.id !== w.userId) return;
  sending = true;
  lastTry = Date.now();
  try {
    await publishCard(w.userId, w.card);
    sent = { userId: w.userId, key: w.key, at: Date.now() };
  } catch {
    // Offline, or the migration hasn't been run yet: stay quiet and try again on the next change.
  } finally {
    sending = false;
  }
  // A newer card came in while this one was on its way.
  if (wanted && wanted !== w) plan();
}

function want(userId: string, card: BuddyCard) {
  const key = JSON.stringify(card);
  if (wanted && wanted.userId === userId && wanted.key === key && timer) return;
  wanted = { userId, card, key };
  plan();
}

function stop() {
  wanted = null;
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Sends the card soon (still at most about once a minute) if the server's copy is missing or old, e.g. right after pairing up. */
export function publishCardSoon() {
  plan();
}

/** Your own card, from the trades, journal, limits, game and avatar on this phone. */
export function useOwnCard(): BuddyCard {
  const trades = useTrades((s) => s.trades);
  const journal = useTrades((s) => s.journal);
  const settings = useTrades((s) => s.settings);
  const look = useAvatar((s) => s.look);
  const game = useGame();
  return useMemo(
    () =>
      buildCard({
        look,
        level: game.level.level,
        monday: game.week.start,
        challenges: game.week.challenges,
        trades,
        journal,
        settings,
      }),
    [look, game, trades, journal, settings],
  );
}

/**
 * Keeps the signed-in user's card current: works it out from the data on this phone (useOwnCard)
 * and uploads it a few seconds after something on it changes, at most about once a minute. Silent
 * on failure; the next change (or coming back to the app) tries again. Does nothing while signed
 * out, before this user's data has loaded, or without Supabase.
 */
/** When the app started: a card goes up only from data downloaded since. */
const startedAt = Date.now();

export function useBuddyPublisher() {
  const userId = useAuth((s) => s.session?.user.id ?? null);
  const dataOwner = useTrades((s) => s.ownerId);
  // Downloaded in this run, not just the copy kept on the phone: a phone left unused for weeks would
  // otherwise put up its old streak and level before the download corrects them.
  const loaded = useTrades((s) => s.status === 'ready' && s.syncState !== 'syncing' && (s.lastSyncedAt ?? 0) >= startedAt);
  const lookOwner = useAvatar((s) => s.ownerId);
  const card = useOwnCard();

  // Only this user's own data, once loaded: never an empty card from a phone that hasn't synced yet.
  const active = isSupabaseConfigured && userId !== null && dataOwner === userId && lookOwner === userId && loaded;

  useEffect(() => {
    if (active && userId) want(userId, card);
  }, [active, userId, card]);

  useEffect(() => {
    if (!userId) {
      stop();
      return;
    }
    // Back in the app: retry a card that didn't go up, or refresh an old one.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') plan();
    });
    return () => sub.remove();
  }, [userId]);
}

// ---------------------------------------------------------------------------------------------
// Words

/** "just now", "5 min ago", "3 hours ago", "2 days ago", "3 weeks ago". */
export function updatedAgo(at: number, now = Date.now()): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 9) return `${weeks} weeks ago`;
  return 'over 2 months ago';
}
