import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Motion is kept to a few purposeful moments: figures count to their value,
 * the equity curve draws itself in, bars grow, and controls respond to touch.
 * All of it is skipped when the person has asked their device to reduce motion.
 */

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

/** Animates a number from its previous value (or from zero the first time) to `value`. */
export function useCountUp(value: number, { duration = 700, fromZero = true } = {}): number {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(fromZero ? 0 : value);
  const current = useRef(fromZero ? 0 : value);

  useEffect(() => {
    if (reduce) return;
    const start = current.current;
    if (start === value) return;
    const t0 = Date.now();
    let frame = 0;
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / duration);
      const next = start + (value - start) * easeOutCubic(k);
      current.current = next;
      setShown(next);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, reduce]);

  return reduce ? value : shown;
}

/** 0 → 1 over `duration`, restarting whenever `key` changes (e.g. a new chart range). */
export function useProgress(key: unknown, duration = 900): number {
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const t0 = Date.now();
    let frame = 0;
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / duration);
      setProgress(easeOutCubic(k));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, duration, reduce]);

  return reduce ? 1 : progress;
}
