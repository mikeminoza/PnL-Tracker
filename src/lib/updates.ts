import * as Updates from 'expo-updates';
import { AppState, Platform } from 'react-native';

/**
 * Over-the-air updates only exist in release builds on a phone. On the web the module reports itself as enabled
 * anyway, and in Expo Go or development its methods reject, so everything here checks this first.
 */
export const updatesActive = Platform.OS !== 'web' && !__DEV__ && Updates.isEnabled;

// expo-updates already checks once at launch. Phones keep apps alive in the background for hours, so check again when
// the app returns to the foreground, but at most every 15 minutes: Expo rate-limits checks and asks not to poll.
const RECHECK_AFTER_MS = 15 * 60_000;

/** Checks for and downloads new updates when the app comes back to the foreground. Returns a stop function. */
export function startUpdateWatcher(): () => void {
  if (!updatesActive) return () => {};
  let lastCheck = Date.now();
  let busy = false;

  const check = async () => {
    busy = true;
    lastCheck = Date.now();
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) await Updates.fetchUpdateAsync();
    } catch {
      // Offline or Expo unreachable: the next launch or foreground tries again.
    } finally {
      busy = false;
    }
  };

  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active' && !busy && Date.now() - lastCheck >= RECHECK_AFTER_MS) void check();
  });
  return () => sub.remove();
}

/**
 * Restarts into the downloaded update. Trades and the outbox are saved on the phone, so nothing is lost. The reload
 * screen uses the app's own background so the restart doesn't flash white.
 */
export function restartIntoUpdate(background: string): void {
  // If the reload fails, the update still applies the next time the app is opened.
  Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: background, fade: true } }).catch(() => {});
}
