import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Motion is kept to a few purposeful moments: figures count to their value,
 * the equity curve draws itself in, bars grow, and controls respond to touch.
 * All of it is skipped when the person has asked their device to reduce motion.
 */

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

/** Animates a number from its previous value (or from zero the first time) to `value`. When not `enabled`, it's just `value`, with no per-frame work. */
export function useCountUp(value: number, { duration = 700, fromZero = true, enabled = true } = {}): number {
  const reduce = useReducedMotion();
  const on = enabled && !reduce;
  const [shown, setShown] = useState(fromZero ? 0 : value);
  const current = useRef(fromZero ? 0 : value);

  useEffect(() => {
    if (!on) {
      current.current = value;
      return;
    }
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
  }, [value, duration, on]);

  return on ? shown : value;
}
