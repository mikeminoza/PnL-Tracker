import type { Widget } from 'expo-widgets';
import { AppState, Platform } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useAvatar } from '@/lib/avatar';
import { DEFAULT_LOOK } from '@/lib/game';
import { useLock } from '@/lib/lock';
import { useTrades } from '@/lib/store';

import { todayTimeline, type TodayEntry, type TodayWidgetProps } from './today-props';

/**
 * Keeps the home-screen widget in step with the app: whenever trades, the journal, limits, the mascot's name or
 * the app lock change, and when the app comes back to the front (a new day may have started).
 * iOS gets a timeline that also flips when a cooldown ends and at midnight; Android gets the
 * current picture. Builds without the widget extension (Expo Go, older builds) skip all of this.
 */

const DEBOUNCE_MS = 1_000;

let widget: Promise<Widget<TodayWidgetProps> | null> | null = null;
function loadWidget() {
  // Loaded lazily: the native module is missing from builds made before the widget existed.
  widget ??= import('./today-widget').then((m) => m.default).catch(() => null);
  return widget;
}

let last = '';
/** Same content as last time, ignoring when "now" is, so an unchanged day sends nothing. */
const fingerprint = (entries: TodayEntry[]) => JSON.stringify(entries.map((e, i) => [i === 0 ? 0 : e.date.getTime(), e.props]));

async function publish() {
  const target = await loadWidget();
  if (!target) return;
  const { trades, journal, settings, ownerId, hydrated } = useTrades.getState();
  const { session, ready } = useAuth.getState();
  if (!hydrated || !ready) return;
  // Signed out, or the session ended by itself (the device copy is kept for signing back in): nothing
  // of that account stays on the home screen, not even the mascot's name.
  const signedIn = !!ownerId && session?.user.id === ownerId;
  const name = signedIn ? useAvatar.getState().look.name : DEFAULT_LOOK.name;
  const hidden = useLock.getState().enabled;
  const entries = signedIn
    ? todayTimeline(trades, journal, settings, name, hidden, Date.now())
    : todayTimeline([], {}, { dailyGoal: null, dailyLossLimit: null }, name, hidden, Date.now());
  const print = fingerprint(entries);
  if (print === last) return;
  try {
    if (Platform.OS === 'ios') target.updateTimeline(entries);
    else target.updateSnapshot(entries[0].props);
    last = print;
  } catch {
    // The widget isn't on the home screen or the extension isn't ready; the next change tries again.
  }
}

export function startWidgetPublisher(): () => void {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void publish(), DEBOUNCE_MS);
  };
  const stops = [
    useTrades.subscribe((s, prev) => {
      if (s.trades !== prev.trades || s.journal !== prev.journal || s.settings !== prev.settings || s.ownerId !== prev.ownerId || s.hydrated !== prev.hydrated) schedule();
    }),
    useAvatar.subscribe((s, prev) => {
      if (s.look.name !== prev.look.name) schedule();
    }),
    useLock.subscribe((s, prev) => {
      if (s.enabled !== prev.enabled) schedule();
    }),
    useAuth.subscribe((s, prev) => {
      if (s.session?.user.id !== prev.session?.user.id || s.ready !== prev.ready) schedule();
    }),
  ];
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') schedule();
  });
  schedule();
  return () => {
    clearTimeout(timer);
    for (const stop of stops) stop();
    appState.remove();
  };
}
