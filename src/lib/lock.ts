import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Optional Face ID / fingerprint lock. It's a setting on this device only
 * (another phone signed in to the same account has its own). When on, the
 * app locks at launch and after it has been in the background for a while.
 */
const RELOCK_AFTER_MS = 30_000;

interface LockState {
  enabled: boolean;
  locked: boolean;
  hydrated: boolean;
}

export const useLock = create<LockState>()(
  persist((): LockState => ({ enabled: false, locked: false, hydrated: false }), {
    name: 'pnl-tracker/lock',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ enabled: s.enabled }),
    // Locked from the start when the lock is on.
    onRehydrateStorage: () => (state) => useLock.setState({ hydrated: true, locked: !!state?.enabled }),
  }),
);

export interface BiometricSupport {
  available: boolean;
  /** What the phone calls it: Face ID, Touch ID, Fingerprint… */
  label: string;
  /** Why it can't be turned on, as a sentence. */
  reason?: string;
}

export async function biometricSupport(): Promise<BiometricSupport> {
  if (Platform.OS === 'web') return { available: false, label: 'Face ID or fingerprint', reason: 'The lock is only available in the phone app.' };
  try {
    if (!(await LocalAuthentication.hasHardwareAsync())) {
      return { available: false, label: 'Face ID or fingerprint', reason: 'This device has no Face ID or fingerprint sensor.' };
    }
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
    const finger = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
    const label = face ? (Platform.OS === 'ios' ? 'Face ID' : 'Face unlock') : finger ? (Platform.OS === 'ios' ? 'Touch ID' : 'Fingerprint') : 'Biometrics';
    if (!(await LocalAuthentication.isEnrolledAsync())) {
      return { available: false, label, reason: `Set up ${label} in your phone’s settings first.` };
    }
    return { available: true, label };
  } catch {
    return { available: false, label: 'Face ID or fingerprint', reason: 'This device’s biometric sensor isn’t available.' };
  }
}

/** Shows the system prompt. The phone's passcode works as a fallback. */
export async function authenticate(promptMessage: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: 'Cancel' });
    return result.success;
  } catch {
    return false;
  }
}

export async function setLockEnabled(enabled: boolean, label: string): Promise<boolean> {
  // Turning it on proves the sensor works for this person before relying on it.
  if (enabled && !(await authenticate(`Turn on ${label} lock`))) return false;
  useLock.setState({ enabled, locked: false });
  return true;
}

let backgroundedAt: number | null = null;

/**
 * Whether the app is locked, or will lock as it comes to the front. A link that opens a backgrounded
 * app arrives before the app is active, so before it locks again.
 */
export function lockedOrLocking(): boolean {
  const { enabled, locked } = useLock.getState();
  return enabled && (locked || (backgroundedAt !== null && Date.now() - backgroundedAt > RELOCK_AFTER_MS));
}

/**
 * A link that opened the app while it was locked: its screen would show above the lock (a modal
 * presented after the lock is drawn covers it on iOS), so it waits here and opens once unlocked.
 */
export const useHeldLink = create<{ href: string | null }>(() => ({ href: null }));

/** Locks again when the app comes back after RELOCK_AFTER_MS in the background. */
export function startLockWatcher(): () => void {
  if (Platform.OS === 'web') return () => {};
  backgroundedAt = null;
  const sub = AppState.addEventListener('change', (state) => {
    // Only 'background' counts: the Face ID prompt itself briefly makes the app 'inactive'.
    if (state === 'background') backgroundedAt = Date.now();
    if (state === 'active' && backgroundedAt !== null) {
      if (Date.now() - backgroundedAt > RELOCK_AFTER_MS && useLock.getState().enabled) useLock.setState({ locked: true });
      backgroundedAt = null;
    }
  });
  return () => sub.remove();
}
