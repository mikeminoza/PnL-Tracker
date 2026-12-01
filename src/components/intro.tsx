import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';

import { useAvatar, useGame, useMood } from '@/lib/avatar';
import { usePalette, Space } from '@/lib/theme';

import { COSTUMES } from './costumes';
import { Mascot, tierFor, type Face } from './mascot';
import { Txt } from './ui';

/** True while the opening animation is on screen, so the level-up dialog waits for it. */
export const useIntro = create<{ playing: boolean }>(() => ({ playing: true }));

// Once per launch of the app, not every time the component remounts.
let played = false;

const POP = 0;
const GROW = [350, 1050] as const;
const SMILE = 950;
const TEXT = [700, 1100] as const;
const BAR = [950, 1750] as const;
const FADE = 350;
/** Leave once the costume's move has finished, but never later than this. */
const LONGEST = 3300;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const span = (t: number, [a, b]: readonly [number, number]) => clamp((t - a) / (b - a));
/** Overshoots a little, so the sprout springs up instead of just scaling. */
const easeOutBack = (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/**
 * The opening animation: the avatar pops in, its sprout grows, it blinks and smiles, and the
 * level and XP fill in. About two and a half seconds; a tap skips it, and it never plays when
 * the device asks to reduce motion.
 */
export function Intro() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(() => !played && !reduce);

  useEffect(() => {
    played = true;
    if (!show) useIntro.setState({ playing: false });
  }, [show]);

  const done = useCallback(() => {
    setShow(false);
    useIntro.setState({ playing: false });
  }, []);

  if (!show) return null;
  return <IntroOverlay onDone={done} />;
}

function IntroOverlay({ onDone }: { onDone: () => void }) {
  const p = usePalette();
  const look = useAvatar((s) => s.look);
  const { level } = useGame();
  const mood = useMood();
  const [t, setT] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const leaveAt = Math.min(LONGEST, SMILE + COSTUMES[look.outfit].move.duration + 250);

  const overlay = useSharedValue(1);
  const pop = useSharedValue(0);
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.get() }));
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get() * 1.6),
    transform: [{ translateY: (1 - pop.get()) * 36 }, { scale: 0.55 + 0.45 * pop.get() }],
  }));

  // One clock drives the sprout, the face, the text and the bar.
  useEffect(() => {
    pop.set(withSpring(1, { damping: 11, stiffness: 140 }));
    const t0 = Date.now();
    let frame = 0;
    const tick = () => {
      const now = Date.now() - t0;
      setT(now);
      if (now < leaveAt) frame = requestAnimationFrame(tick);
      else setLeaving(true);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [pop, leaveAt]);

  useEffect(() => {
    if (!leaving) return;
    overlay.set(withTiming(0, { duration: FADE, easing: Easing.in(Easing.quad) }));
    const timer = setTimeout(onDone, FADE);
    return () => clearTimeout(timer);
  }, [leaving, overlay, onDone]);

  const grow = easeOutBack(span(t, GROW));
  // Opens calm, then shows off its costume's signature move. On a tough day it shows how the
  // day is going once the move is done.
  const final: Face = mood === 'calm' ? 'happy' : mood;
  const smiling = t >= POP + SMILE;
  const face: Face = !smiling ? 'calm' : final;
  const textIn = span(t, TEXT);
  const bar = level.progress * (1 - Math.pow(1 - span(t, BAR), 3));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: p.paper }, overlayStyle]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setLeaving(true)} accessibilityRole="button" accessibilityLabel="Skip" />
      <View style={styles.center} pointerEvents="none">
        <Animated.View style={popStyle}>
          <Mascot
            look={look}
            level={level.level}
            mood={face}
            size={160}
            grow={grow}
            animate={smiling}
            playKey={smiling ? 'intro' : undefined}
            idleMoves={false}
            glow={tierFor(level.level).glow}
          />
        </Animated.View>
        <View style={[styles.text, { opacity: textIn, transform: [{ translateY: (1 - textIn) * 10 }] }]}>
          <Txt variant="h2">{greeting()}</Txt>
          <Txt variant="small">
            Level {level.level} · {level.title}
          </Txt>
          <View style={[styles.track, { backgroundColor: p.surface }]}>
            <View style={[styles.fill, { width: `${bar * 100}%`, backgroundColor: p.gain }]} />
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    zIndex: 50,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xl,
  },
  text: {
    alignItems: 'center',
    gap: Space.xs,
  },
  track: {
    width: 180,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: Space.sm,
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
});
