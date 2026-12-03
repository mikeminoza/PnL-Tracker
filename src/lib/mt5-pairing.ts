import { Platform } from 'react-native';

import { isValidCode, normalizeCode } from './buddy';
import { friendlyError } from './errors';
import { EA_BINARY_NAME } from './mt5-ea';
import { supabase } from './supabase';

/**
 * Connecting the MT5 EA with a code: the EA shows a code on its chart (mt5_pair_start), the person
 * types it in here (mt5_pair_claim), and the EA collects an ordinary sync key (mt5_pair_poll).
 * Codes use the same alphabet and format as buddy invite codes, so they share the helpers.
 */

/** Marks problems the server (or this file) explains in a sentence of its own. */
const MT5_HINT = 'mt5';

class PairingProblem extends Error {
  readonly hint = MT5_HINT;
}

/** A sentence for the screen: the server's own for pairing problems, otherwise friendlyError's. */
export function mt5Error(error: unknown): string {
  if (typeof error === 'object' && error && 'hint' in error && (error as { hint: unknown }).hint === MT5_HINT && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return friendlyError(error);
}

export interface ClaimedTerminal {
  /** The MT5 account number. */
  login: number;
  /** The broker server, e.g. "ICMarkets-Live". */
  server: string;
}

/** Connects the terminal showing `raw` (as typed) to the signed-in account. */
export async function claimPairingCode(raw: string): Promise<ClaimedTerminal> {
  const code = normalizeCode(raw);
  if (!isValidCode(code)) throw new PairingProblem('Codes are 8 letters and numbers, like K7P2-QX9M.');
  const { data, error } = await supabase.rpc('mt5_pair_claim', { p_code: code });
  if (error) throw error;
  const row = data as { login?: number; server?: string; error?: string } | null;
  if (row?.error) throw new PairingProblem(row.error);
  if (typeof row?.login !== 'number' || !row.server) throw new PairingProblem('Couldn’t connect that terminal. Try again.');
  return { login: row.login, server: row.server };
}

/**
 * Where the prebuilt EA can be downloaded: this site on the web, or the site named by
 * EXPO_PUBLIC_SITE_URL in the phone apps. Null when the phone app doesn't know the site.
 */
export function eaDownloadUrl(): string | null {
  const site = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : process.env.EXPO_PUBLIC_SITE_URL;
  if (!site) return null;
  return `${site.replace(/\/+$/, '')}/${EA_BINARY_NAME}`;
}
