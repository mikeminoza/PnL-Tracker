import * as Network from 'expo-network';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { TabBar } from '@/components/tab-bar';
import { useAuth } from '@/lib/auth';
import { useTrades } from '@/lib/store';
import { saveTimeZone } from '@/lib/time-zone';
import { usePalette } from '@/lib/theme';

const RETRY_EVERY_MS = 30_000;

export default function TabsLayout() {
  const p = usePalette();
  const userId = useAuth((s) => s.session?.user.id);
  const recovery = useAuth((s) => s.recovery);

  // Keep this device and Supabase in step: on sign-in, when the connection returns,
  // when the app comes back to the foreground, and every 30 seconds while changes are waiting.
  useEffect(() => {
    if (!userId) return;
    const store = useTrades.getState;
    // The account also keeps this device's time zone, which dates MT5 trades by the trader's day.
    const sync = () => void store().syncFor(userId).then(() => saveTimeZone(userId));
    sync();

    const network = Network.addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) sync();
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    const retry = setInterval(() => {
      if (store().outbox.length > 0) void store().flush();
    }, RETRY_EVERY_MS);

    return () => {
      network.remove();
      appState.remove();
      clearInterval(retry);
    };
  }, [userId]);

  // Signed in from a reset link (e.g. Supabase fell back to the home page): ask for the new password first.
  if (recovery) return <Redirect href="/reset-password" />;

  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: p.paper } }}>
      <Tabs.Screen name="index" options={{ title: 'Overview' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar' }} />
      <Tabs.Screen name="trades" options={{ title: 'Trades' }} />
      <Tabs.Screen name="account" options={{ title: 'Account' }} />
    </Tabs>
  );
}
