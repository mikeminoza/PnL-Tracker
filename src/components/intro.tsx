import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { create } from 'zustand';

import { useAvatar, useGame, useMood } from '@/lib/avatar';
import { useReduceMotion } from '@/lib/motion';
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
  const reduce = useReduceMotion();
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
  const [smiling, setSmiling] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leaveAt = Math.min(LONGEST, SMILE + COSTUMES[look.outfit].move.duration + 250);

  // Everything here animates on the UI thread; only the smile and the exit re-render.
  const overlay = useSharedValue(1);
  const pop = useSharedValue(0);
  const grow = useSharedValue(0);
  const textIn = useSharedValue(0);
  const bar = useSharedValue(0);
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.get() }));
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get() * 1.6),
    transform: [{ translateY: (1 - pop.get()) * 36 }, { scale: 0.55 + 0.45 * pop.get() }],
  }));
  const textStyle = useAnimatedStyle(() => ({ opacity: textIn.get(), transform: [{ translateY: (1 - textIn.get()) * 10 }] }));
  const progress = level.progress;
  const barStyle = useAnimatedStyle(() => ({ width: `${progress * bar.get() * 100}%` }), [progress]);

  useEffect(() => {
    pop.set(withSpring(1, { damping: 11, stiffness: 140 }));
    // The sprout springs up, overshooting a little instead of just scaling.
    grow.set(withDelay(GROW[0], withTiming(1, { duration: GROW[1] - GROW[0], easing: Easing.out(Easing.back(1.2)) })));
    textIn.set(withDelay(TEXT[0], withTiming(1, { duration: TEXT[1] - TEXT[0], easing: Easing.linear })));
    bar.set(withDelay(BAR[0], withTiming(1, { duration: BAR[1] - BAR[0], easing: Easing.out(Easing.cubic) })));
    const smile = setTimeout(() => setSmiling(true), POP + SMILE);
    const leave = setTimeout(() => setLeaving(true), leaveAt);
    return () => {
      clearTimeout(smile);
      clearTimeout(leave);
    };
  }, [pop, grow, textIn, bar, leaveAt]);

  useEffect(() => {
    if (!leaving) return;
    overlay.set(withTiming(0, { duration: FADE, easing: Easing.in(Easing.quad) }));
    const timer = setTimeout(onDone, FADE);
    return () => clearTimeout(timer);
  }, [leaving, overlay, onDone]);

  // Opens calm, then shows off its costume's signature move. On a tough day it shows how the
  // day is going once the move is done.
  const final: Face = mood === 'calm' ? 'happy' : mood;
  const face: Face = !smiling ? 'calm' : final;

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
        <Animated.View style={[styles.text, textStyle]}>
          <Txt variant="h2">{greeting()}</Txt>
          <Txt variant="small">
            Level {level.level} · {level.title}
          </Txt>
          <View style={[styles.track, { backgroundColor: p.surface }]}>
            <Animated.View style={[styles.fill, { backgroundColor: p.gain }, barStyle]} />
          </View>
        </Animated.View>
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
