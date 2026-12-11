import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** False until .env.local holds a real project URL and key; the app then shows setup steps instead of crashing. */
export const isSupabaseConfigured = /^https?:\/\//.test(url) && !url.includes('your-project-ref') && key.length > 20;

/** The project address and publishable key, for things outside the app that talk to it (the MT5 EA). */
export const supabaseUrl = url.replace(/\/+$/, '');
export const supabasePublishableKey = key;

const baseUrl = isSupabaseConfigured ? url : 'https://not-configured.supabase.co';

/**
 * Where the session is saved: the name Supabase uses by default, spelled out so the app can read the
 * saved session itself (see rememberedSession in auth.ts). Changing it would sign everyone out.
 */
export const sessionStorageKey = `sb-${new URL(baseUrl).hostname.split('.')[0]}-auth-token`;

export const supabase = createClient(
  baseUrl,
  isSupabaseConfigured ? key : 'not-configured',
  {
    auth: {
      storage: AsyncStorage,
      storageKey: sessionStorageKey,
      autoRefreshToken: true,
      persistSession: true,
      // Links back from Google and from emails carry a one-time code, and only the app or browser that
      // asked for the link holds the secret it's swapped with. So nobody can sign someone into another
      // account with a crafted link, and an intercepted link is useless elsewhere.
      flowType: 'pkce',
      // On the web, Google sign-in and email links return to the page with the code in the URL.
      detectSessionInUrl: Platform.OS === 'web',
    },
  },
);

// Only refresh the session while the app is in the foreground (native only).
if (Platform.OS !== 'web' && isSupabaseConfigured) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
