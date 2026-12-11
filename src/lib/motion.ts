import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Motion is kept to a few purposeful moments: figures count to their value,
 * the equity curve draws itself in, bars grow, and controls respond to touch.
 * All of it is skipped when the person has asked their device to reduce motion,
 * or has turned animations off in the app (useReduceMotion).
 */

const GiB = 1024 ** 3;

/**
 * Old or low-memory phones get a lighter mascot: no idle loops, glances, waves or spinning
 * rings, and its moves drawn at 30 fps, played only when tapped or a costume is picked.
 *
 * iPhones report the year their model came out. Android's year class tops out years ago, so
 * there RAM is the signal: a 3 GB phone reports about 2.8 GB, a 4 GB one about 3.7 GB.
 * Chrome on the web reports memory rounded down to a power of two.
 */
export const LITE_MOTION = isLowEndDevice();

/**
 * How much moves, chosen on the Account tab for this phone (it's about the phone, so it isn't synced):
 * "auto" is full motion, or lighter on a phone LITE_MOTION finds slow; "lighter" is the lighter
 * mascot whatever the phone; "off" is no animation at all, as with the system's Reduce Motion.
 */
export type MotionChoice = 'auto' | 'lighter' | 'off';

export const useMotionChoice = create<{ choice: MotionChoice }>()(
  persist(() => ({ choice: 'auto' as MotionChoice }), {
    name: 'pnl-tracker/motion',
    storage: createJSONStorage(() => AsyncStorage),
  }),
);

/** True when nothing should animate: the device asks to reduce motion, or animations are off here. */
export function useReduceMotion(): boolean {
  const system = useReducedMotion();
  const off = useMotionChoice((s) => s.choice === 'off');
  return system || off;
}

/** True for the lighter mascot: chosen, or picked by "auto" on a slow phone. */
export function useLiteMotion(): boolean {
  return useMotionChoice((s) => s.choice === 'lighter' || (s.choice === 'auto' && LITE_MOTION));
}

function isLowEndDevice(): boolean {
  if (Platform.OS === 'ios') return (Device.deviceYearClass ?? Infinity) < 2017;
  if (Platform.OS === 'android') return (Device.totalMemory ?? Infinity) < 3.5 * GiB;
  const memory = (globalThis as { navigator?: { deviceMemory?: number } }).navigator?.deviceMemory;
  return memory !== undefined && memory <= 2;
}

// One AppState listener, shared by everything that animates.
const frontListeners = new Set<() => void>();
let appStateSub: { remove: () => void } | null = null;

function subscribeFront(listener: () => void) {
  frontListeners.add(listener);
  appStateSub ??= AppState.addEventListener('change', () => frontListeners.forEach((l) => l()));
  return () => {
    frontListeners.delete(listener);
    if (frontListeners.size === 0) {
      appStateSub?.remove();
      appStateSub = null;
    }
  };
}

const appInFront = () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive';

/** False while the app is in the background or behind the app switcher, so idle animation can rest. */
export function useAppInFront(): boolean {
  return useSyncExternalStore(subscribeFront, appInFront, appInFront);
}

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

/** Animates a number from its previous value (or from zero the first time) to `value`. When not `enabled`, it's just `value`, with no per-frame work. */
export function useCountUp(value: number, { duration = 700, fromZero = true, enabled = true } = {}): number {
  const reduce = useReduceMotion();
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
