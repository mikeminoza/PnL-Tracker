import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { ConfirmHost } from '@/components/confirm';
import { LockScreen } from '@/components/lock-screen';
import { SetupNeeded } from '@/components/setup-needed';
import { startAuthListener, useAuth } from '@/lib/auth';
import { startLockWatcher, useLock } from '@/lib/lock';
import { configureNotifications } from '@/lib/notify';
import { useTrades } from '@/lib/store';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useIsDark, usePalette } from '@/lib/theme';
import { startUpdateWatcher } from '@/lib/updates';

SplashScreen.preventAutoHideAsync();
configureNotifications();

export default function RootLayout() {
  const p = usePalette();
  const isDark = useIsDark();
  const hydrated = useTrades((s) => s.hydrated);
  const lockReady = useLock((s) => s.hydrated);
  const locked = useLock((s) => s.locked);
  const session = useAuth((s) => s.session);
  const authReady = useAuth((s) => s.ready);
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });

  useEffect(() => {
    if (!isSupabaseConfigured) {
      useAuth.setState({ ready: true });
      return;
    }
    return startAuthListener();
  }, []);

  useEffect(() => startLockWatcher(), []);
  useEffect(() => startUpdateWatcher(), []);

  const ready = (fontsLoaded || !!fontError) && hydrated && lockReady && authReady;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: p.paper, card: p.surface, text: p.ink, border: p.rule, primary: p.accent },
  };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {isSupabaseConfigured ? (
        <>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.paper } }}>
            {/* Signed in: the app. Signed out: only the sign-in screens. Expo Router redirects between them. */}
            <Stack.Protected guard={!!session}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="trade" options={{ presentation: 'modal' }} />
              <Stack.Screen name="import" options={{ presentation: 'modal' }} />
              <Stack.Screen name="mt5" options={{ presentation: 'modal' }} />
              <Stack.Screen name="report" options={{ presentation: 'modal' }} />
            </Stack.Protected>
            <Stack.Protected guard={!session}>
              <Stack.Screen name="sign-in" />
              <Stack.Screen name="forgot-password" />
            </Stack.Protected>
            {/* Open either way: links from emails land here before (or without) a session. */}
            <Stack.Screen name="auth-callback" />
            <Stack.Screen name="reset-password" />
          </Stack>
          {/* The lock only guards a signed-in app; the sign-in screen has nothing private on it. */}
          {locked && session ? <LockScreen /> : null}
          <ConfirmHost />
        </>
      ) : (
        <SetupNeeded />
      )}
    </ThemeProvider>
  );
}
