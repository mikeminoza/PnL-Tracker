import { supabase } from './supabase';

/** The phone's or browser's time zone, e.g. "America/New_York". Null where the platform can't tell. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

let saved: string | null = null;
let saving: Promise<void> | null = null;

/**
 * Saves the device's time zone on the account, so the server dates MT5 trades by the trader's own
 * day rather than the broker's (see supabase/migrations/20261210000000_trader_time_zone.sql). Once
 * per account and zone while the app runs; it tries again on the next call when it couldn't. Only the
 * time zone column is sent, so the daily goal and loss limit are left alone.
 */
export function saveTimeZone(userId: string): Promise<void> {
  const zone = deviceTimeZone();
  if (!zone || saved === `${userId}|${zone}`) return Promise.resolve();
  saving ??= (async () => {
    try {
      const { error } = await supabase.from('user_settings').upsert({ user_id: userId, time_zone: zone }, { onConflict: 'user_id' });
      // Offline, or the database doesn't have the column yet: the next sync tries again.
      if (!error) saved = `${userId}|${zone}`;
    } catch {
      // Same: try again later.
    } finally {
      saving = null;
    }
  })();
  return saving;
}
