import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { removeAllPhotos } from './profile';
import { NOT_SIGNED_IN, useTrades } from './store';
import { sessionStorageKey, supabase } from './supabase';

interface AuthState {
  session: Session | null;
  /** True once the saved session (if any) has been read from storage. */
  ready: boolean;
  /** True after arriving from a password reset link, until a new password is set. */
  recovery: boolean;
  /**
   * On the web, why the link that opened the page (an email link or Google) signed nobody in:
   * "elsewhere" when it was asked for on another device or browser, "failed" when it expired, was
   * used already, or is an old-style link. Cleared once anyone is signed in.
   */
  linkProblem: 'elsewhere' | 'failed' | null;
}

const page = Platform.OS === 'web' && typeof window !== 'undefined' ? parseAuthParams(window.location.href) : null;
const pageCode = !!page?.get('code');
/** The reason Supabase gave in the link, when it refused it (expired or used). */
export const pageLinkError = page?.get('error_description') ?? page?.get('error') ?? null;
// Read now, before Supabase swaps the code and forgets it: whether this browser holds the secret the
// link's code goes with, which only the browser that asked for the link has.
const verifierHere = pageCode && hasSavedVerifier();
// Links sent before the switch to one-time codes carried the session itself (#access_token=…): they’re refused now.
const oldLink = !!page?.get('access_token');

function hasSavedVerifier(): boolean {
  try {
    return !!window.localStorage.getItem(`${sessionStorageKey}-code-verifier`);
  } catch {
    return false;
  }
}

// On the web a reset link opens /reset-password?code=…; Supabase swaps the code for a session and reports
// PASSWORD_RECOVERY, but the flag is set now so nothing opens the app before it does. Only when this
// browser can swap it: otherwise whoever is signed in here already didn't come from the link.
const openedFromResetLink = verifierHere && window.location.pathname.startsWith('/reset-password');

export const useAuth = create<AuthState>(() => ({
  session: null,
  ready: false,
  recovery: openedFromResetLink,
  linkProblem: pageLinkError || oldLink ? 'failed' : pageCode && !verifierHere ? 'elsewhere' : null,
}));

const SIGNED_OUT_KEY = 'pnl-tracker/signed-out-at';

/** Signed out with the button in this browser in the last few seconds, perhaps in another tab. */
function signedOutJustNow(): boolean {
  try {
    return Date.now() - Number(window.localStorage.getItem(SIGNED_OUT_KEY) ?? 0) < 10_000;
  } catch {
    return false;
  }
}

/**
 * The session saved on this device, read straight from storage. Offline, Supabase reports no session
 * when the saved one has expired and can't be refreshed, but it keeps it and refreshes it (signing
 * back in by itself) once the connection returns. Its access token may have expired: the app only
 * uses its user, and the store checks with Supabase before syncing (signedInAs in store.ts).
 */
async function rememberedSession(): Promise<Session | null> {
  try {
    const raw = await AsyncStorage.getItem(sessionStorageKey);
    const saved = raw ? (JSON.parse(raw) as Partial<Session> | null) : null;
    return saved?.user?.id && saved.refresh_token ? (saved as Session) : null;
  } catch {
    return null;
  }
}

/** Mirrors Supabase's session into the store. Returns an unsubscribe function. */
export function startAuthListener(): () => void {
  let settled = false;
  // Open the app from the saved session straight away: offline, Supabase spends half a minute retrying
  // the refresh before it reports anything.
  void rememberedSession().then((saved) => {
    if (!settled && saved) useAuth.setState({ session: saved, ready: true });
  });

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    // On the web, Supabase reads a reset link's code from the URL and reports this event.
    if (event === 'PASSWORD_RECOVERY') useAuth.setState({ recovery: true });
    if (session) {
      settled = true;
      const trades = useTrades.getState();
      // Another account than the one whose copy is on this device (kept when a session ends by itself):
      // clear it now, so not even the first screen shows it before the sync replaces it.
      if (trades.ownerId && trades.ownerId !== session.user.id) trades.reset();
      // A notice about the link that opened the page no longer applies once someone is signed in.
      useAuth.setState({ session, ready: true, linkProblem: null });
      // A sync refused while the session couldn't be refreshed (offline) goes ahead now that it has been.
      // Supabase holds on to a failed refresh for a minute, so the one when the connection came back
      // was likely refused too.
      if ((event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') && trades.ownerId === session.user.id && trades.syncMessage === NOT_SIGNED_IN) {
        void trades.syncFor(session.user.id);
      }
      return;
    }
    if (event === 'INITIAL_SESSION') {
      // No session at launch: either nobody is signed in, or the saved one couldn't be refreshed offline.
      void rememberedSession().then((saved) => {
        settled = true;
        useAuth.setState(
          saved
            ? { session: saved, ready: true }
            : // A link this browser asked for, and still no session: the code didn't work (expired or used).
              { session: null, ready: true, recovery: false, ...(verifierHere ? { linkProblem: 'failed' as const } : {}) },
        );
      });
      return;
    }
    settled = true;
    // Signed out with the button in another tab of this browser: clear this tab's copy too, or it could
    // write the account's data back after the sign-out cleared it.
    if (Platform.OS === 'web' && signedOutJustNow()) useTrades.getState().reset();
    // Signed out: here (signOut clears this device), or the session ended elsewhere. Then the trades and any
    // changes still waiting stay saved for this account, out of sight behind the sign-in screen: signing
    // back in uploads them, and another account signing in replaces them (sync in store.ts).
    useAuth.setState({ session: null, ready: true, recovery: false });
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithEmail(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

/** Returns true when Supabase wants the user to confirm their email before signing in. */
export async function signUpWithEmail(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: redirectUrl() },
  });
  if (error) throw error;
  return { needsConfirmation: !data.session };
}

/** Google sign-in through the browser. Resolves false if the user closed the browser without finishing. */
export async function signInWithGoogle(): Promise<boolean> {
  const redirectTo = redirectUrl();

  if (Platform.OS === 'web') {
    // Full-page redirect; Supabase reads the session from the URL when the page comes back.
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw error;
    return true;
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return false;
  await createSessionFromUrl(result.url);
  return true;
}

/** Emails a reset link. Supabase doesn't say whether the email has an account, and neither does the app. */
export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: redirectUrl('/reset-password'),
  });
  if (error) throw error;
}

/** Sets a new password for the signed-in user (after a reset link, or from the Account tab). */
export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  useAuth.setState({ recovery: false });
}

/**
 * Signs out of this device only. Signing out everywhere would also sign out the user's other devices,
 * where changes made offline may still be waiting to upload. It works offline too: Supabase forgets the
 * session here first, and the server request only cancels it there.
 */
export async function signOut() {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(SIGNED_OUT_KEY, String(Date.now()));
    } catch {
      // Other tabs then keep their copy until they're reloaded.
    }
  }
  await supabase.auth.signOut({ scope: 'local' });
  useTrades.getState().reset();
}

/** Deletes the account and all its trades on the server, then signs out on this device. */
export async function deleteAccount() {
  // Files aren't rows the account's deletion reaches, so the profile photo goes first.
  const userId = useAuth.getState().session?.user.id;
  if (userId) await removeAllPhotos(userId);
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
  useTrades.getState().reset();
}

/**
 * Where Supabase sends the user back to after Google or an email link. On the web it's a page on this
 * site (`path`, default the home page). On native every link lands on the auth-callback route, which
 * looks at the link's `type` to decide where to go: exp://…/--/auth-callback in Expo Go,
 * pnltracker://auth-callback in a build.
 */
export function redirectUrl(path = ''): string {
  if (Platform.OS === 'web') return typeof window !== 'undefined' ? window.location.origin + path : '';
  return Linking.createURL('auth-callback');
}

/** Collects the parameters Supabase adds to a redirect, from both the query string and the #fragment. */
export function parseAuthParams(url: string): URLSearchParams {
  const params = new URLSearchParams();
  for (const part of [url.split('?')[1]?.split('#')[0], url.split('#')[1]]) {
    if (part) new URLSearchParams(part).forEach((v, k) => params.set(k, v));
  }
  return params;
}

/**
 * Signs in with the one-time code Supabase put in a redirect URL (?code=…). The code only works with
 * the secret this device saved when it asked for the link, so a link from anyone else signs nobody in.
 * Returns the link type: "recovery" for a password reset link.
 */
export async function createSessionFromUrl(url: string): Promise<{ type: string | null }> {
  const params = parseAuthParams(url);
  const errorDescription = params.get('error_description');
  if (errorDescription) throw new Error(errorDescription);

  const code = params.get('code');
  if (!code) throw new Error('The link didn’t include a sign-in code. Try again.');

  // On Android the Google redirect reaches both signInWithGoogle and the auth-callback route, and a code
  // works only once: they share one exchange.
  let exchange = exchanges.get(code);
  if (!exchange) {
    exchange = supabase.auth.exchangeCodeForSession(code).then(({ data, error }) => {
      if (error) throw error;
      // Supabase also returns the link's type ("recovery" for a reset), though its types leave it out.
      const { redirectType } = data as { redirectType?: string | null };
      return { type: redirectType ?? null };
    });
    exchanges.set(code, exchange);
  }
  return exchange;
}

const exchanges = new Map<string, Promise<{ type: string | null }>>();
