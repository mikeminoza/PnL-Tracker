import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, usePathname, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { ConfirmHost } from '@/components/confirm';
import { Intro, useIntro } from '@/components/intro';
import { LevelUpHost } from '@/components/level-up';
import { LockScreen } from '@/components/lock-screen';
import { OfflineHost } from '@/components/offline';
import { SetupNeeded } from '@/components/setup-needed';
import { startAuthListener, useAuth } from '@/lib/auth';
import { syncAvatar, useAvatar } from '@/lib/avatar';
import { useBuddyPublisher } from '@/lib/buddy';
import { useIncomingFile } from '@/lib/incoming-file';
import { takeIncomingInvite, useIncomingInvite } from '@/lib/incoming-invite';
import { startLockWatcher, useHeldLink, useLock } from '@/lib/lock';
import { configureNotifications } from '@/lib/notify';
import { useTrades } from '@/lib/store';
import { isSupabaseConfigured } from '@/lib/supabase';
import { useIsDark, usePalette } from '@/lib/theme';
import { startUpdateWatcher } from '@/lib/updates';
import { startWidgetPublisher } from '@/widgets/publisher';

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
  const avatarReady = useAvatar((s) => s.hydrated);
  const introPlaying = useIntro((s) => s.playing);
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });

  // Take the avatar saved on the account, or send this device's unsaved change, whenever the user loads or refreshes.
  const user = session?.user ?? null;
  useEffect(() => {
    if (avatarReady) syncAvatar(user);
  }, [avatarReady, user]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      useAuth.setState({ ready: true });
      return;
    }
    return startAuthListener();
  }, []);

  useEffect(() => startLockWatcher(), []);
  useEffect(() => startUpdateWatcher(), []);
  useEffect(() => startWidgetPublisher(), []);

  const ready = (fontsLoaded || !!fontError) && hydrated && lockReady && authReady && avatarReady;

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
              <Stack.Screen name="insights" options={{ presentation: 'modal' }} />
              <Stack.Screen name="progress" options={{ presentation: 'modal' }} />
              <Stack.Screen name="levels" options={{ presentation: 'modal' }} />
              <Stack.Screen name="buddy" options={{ presentation: 'modal' }} />
              <Stack.Screen name="profile" options={{ presentation: 'modal' }} />
            </Stack.Protected>
            <Stack.Protected guard={!session}>
              <Stack.Screen name="sign-in" />
              <Stack.Screen name="forgot-password" />
            </Stack.Protected>
            {/* Open either way: links from emails land here before (or without) a session. */}
            <Stack.Screen name="auth-callback" />
            <Stack.Screen name="reset-password" />
          </Stack>
          {/* The opening animation and level-ups wait until the app is unlocked. */}
          {session && !locked ? (
            <>
              <Intro />
              <LevelUpHost />
            </>
          ) : null}
          {/* The lock only guards a signed-in app; the sign-in screen has nothing private on it. */}
          {locked && session ? <LockCover /> : null}
          {/* Signed in, it waits for the lock screen and the opening animation; signed out, it shows straight away. */}
          <OfflineHost hold={!!session && (locked || introPlaying)} />
          <ConfirmHost />
          <BuddyPublisher />
          <OpenedFile />
          <OpenedInvite />
          <HeldLink />
        </>
      ) : (
        <SetupNeeded />
      )}
    </ThemeProvider>
  );
}

/**
 * Keeps the card buddies see (level, grade, challenges, streak; never P&L) current while signed in.
 * Its own component, so the trade and game changes it watches re-render nothing else.
 */
function BuddyPublisher() {
  useBuddyPublisher();
  return null;
}

/**
 * A buddy invite link opened while signed out (see src/lib/incoming-invite.ts) opens the buddy screen
 * with its code once someone is signed in. Signed in already, the link went there itself.
 */
function OpenedInvite() {
  const waiting = useIncomingInvite((s) => s.code !== null);
  const signedIn = useAuth((s) => !!s.session);
  const locked = useLock((s) => s.locked);
  const pathname = usePathname();
  useEffect(() => {
    if (!waiting || !signedIn || locked) return;
    const code = takeIncomingInvite();
    if (code && pathname !== '/buddy') router.push({ pathname: '/buddy', params: { code } });
  }, [waiting, signedIn, locked, pathname]);
  return null;
}

/** A link that arrived while the app was locked (see +native-intent.tsx) opens once it's unlocked. */
function HeldLink() {
  const href = useHeldLink((s) => s.href);
  const signedIn = useAuth((s) => !!s.session);
  const locked = useLock((s) => s.locked);
  useEffect(() => {
    if (!href || !signedIn || locked) return;
    useHeldLink.setState({ href: null });
    router.push(href as Href);
  }, [href, signedIn, locked]);
  return null;
}

/**
 * The lock, drawn again whenever the screen under it changes: on iOS a modal presented after the lock
 * would otherwise cover it. Links wait until unlocking (HeldLink), but this also covers anything else.
 */
function LockCover() {
  const pathname = usePathname();
  return <LockScreen key={pathname} />;
}

/**
 * A file opened with Lotling from another app (see src/lib/incoming-file.ts) opens the import screen,
 * straight away when signed in, or right after signing in. The import screen takes the file itself.
 */
function OpenedFile() {
  const waiting = useIncomingFile((s) => s.uri !== null);
  const signedIn = useAuth((s) => !!s.session);
  // Not over the lock: the import screen shows the file's trades.
  const locked = useLock((s) => s.locked);
  const pathname = usePathname();
  useEffect(() => {
    if (waiting && signedIn && !locked && pathname !== '/import') router.push('/import');
  }, [waiting, signedIn, locked, pathname]);
  return null;
}
