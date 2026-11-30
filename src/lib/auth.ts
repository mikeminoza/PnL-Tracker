import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { useTrades } from './store';
import { supabase } from './supabase';

interface AuthState {
  session: Session | null;
  /** True once the saved session (if any) has been read from storage. */
  ready: boolean;
  /** True after arriving from a password reset link, until a new password is set. */
  recovery: boolean;
}

// On the web a reset link opens the page with #…type=recovery in the URL; read it before Supabase clears it.
const openedFromResetLink =
  Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hash.includes('type=recovery');

export const useAuth = create<AuthState>(() => ({ session: null, ready: false, recovery: openedFromResetLink }));

/** Mirrors Supabase's session into the store. Returns an unsubscribe function. */
export function startAuthListener(): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    useAuth.setState({ session, ready: true });
    // On the web, Supabase reads a reset link's tokens from the URL and reports this event.
    if (event === 'PASSWORD_RECOVERY') useAuth.setState({ recovery: true });
    // Never leave one person's trades on screen after they sign out.
    if (!session) {
      useAuth.setState({ recovery: false });
      useTrades.getState().reset();
    }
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

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  // Offline, the server call fails and Supabase keeps the session; sign out on this device anyway.
  if (error) await supabase.auth.signOut({ scope: 'local' });
  useTrades.getState().reset();
}

/** Deletes the account and all its trades on the server, then signs out on this device. */
export async function deleteAccount() {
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
 * Reads the tokens Supabase put in a redirect URL and signs in with them.
 * Returns the link type, e.g. "recovery" for a password reset link.
 */
export async function createSessionFromUrl(url: string): Promise<{ type: string | null }> {
  // Tokens come back in the fragment (#access_token=…) with the default implicit flow; errors may be in the query.
  const params = parseAuthParams(url);
  const errorDescription = params.get('error_description');
  if (errorDescription) throw new Error(errorDescription);

  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token || !refresh_token) throw new Error('The link didn’t include a sign-in session. Try again.');

  const { error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error) throw error;
  return { type: params.get('type') };
}
