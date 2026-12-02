import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Heavy screens (many mascots, long lists) render their top first and the rest just after.
 *
 * The native stack only starts sliding a screen in once its first render is done, so everything
 * rendered up front is time spent staring at the previous screen after a tap.
 */

type TransitionEvents = { addListener: (type: 'transitionEnd', listener: () => void) => () => void };

/** True once the screen has finished sliding in, or after `fallback` ms if the navigator never says. */
export function useAfterTransition(fallback = Platform.OS === 'web' ? 16 : 500): boolean {
  // The core navigation type doesn't list the native stack's transition events.
  const navigation = useNavigation() as unknown as TransitionEvents;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    const done = () => setReady(true);
    const timer = setTimeout(done, fallback);
    const off = navigation.addListener('transitionEnd', done);
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [navigation, fallback, ready]);
  return ready;
}

/** How many of `total` items to draw: none until `ready`, then `step` more each frame, so a long list mounts in small pieces instead of one long freeze. */
export function useStagger(total: number, ready: boolean, step = 1): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!ready || shown >= total) return;
    const frame = requestAnimationFrame(() => setShown((n) => Math.min(total, n + step)));
    return () => cancelAnimationFrame(frame);
  }, [ready, shown, total, step]);
  return ready ? Math.min(shown, total) : 0;
}
