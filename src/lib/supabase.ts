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

export const supabase = createClient(
  isSupabaseConfigured ? url : 'https://not-configured.supabase.co',
  isSupabaseConfigured ? key : 'not-configured',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      // On the web, Google sign-in returns to the page with the session in the URL.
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
