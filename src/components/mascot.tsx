import { memo, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { sproutStage, type Look, type Outfit } from '@/lib/game';
import { LITE_MOTION, useAppInFront } from '@/lib/motion';
import { Font } from '@/lib/theme';

import { COSTUMES } from './costumes';
import {
  GOLD,
  INNER,
  OUTLINE,
  PINK,
  REST_L,
  REST_R,
  SHOULDER_L,
  SHOULDER_R,
  STROKE,
  armJoints,
  line,
  starPath,
  type ArmAngles,
  type BodyStyle,
  type Costume,
  type Ctx,
  type Face,
  type MoveFrame,
  type VisorColors,
} from './mascot-kit';

export type { Face } from './mascot-kit';

/**
 * The app's mascot: a short, chubby little trader in a space helmet, with a sprout on top that
 * grows as the person levels up. It wears one costume at a time (costumes.tsx), each with its
 * own signature move, and its face and pose follow the day.
 *
 * `variant="head"` is the helmet alone, square, for avatars; `"full"` is the whole figure.
 */

// ---------------------------------------------------------------------------------------------
// Rank tiers: the avatar's badge gets richer as the level goes up

export interface Tier {
  name: string;
  /** Ring gradient, light to dark. */
  ring: [string, string];
  /** Disc gradient, centre to edge. */
  disc: [string, string];
  /** Soft light behind the full figure. */
  glow: string;
  chip: string;
  chipText: string;
  sparkle: boolean;
  /** The top tier: the ring turns slowly. */
  legend: boolean;
}

export function tierFor(level: number): Tier {
  if (level >= 10)
    return { name: 'Legend', ring: ['#FF8AE2', '#7AE7FF'], disc: ['#3A2656', '#120C1C'], glow: '#C9A2FF', chip: GOLD, chipText: '#1A1206', sparkle: true, legend: true };
  if (level >= 9)
    return { name: 'Diamond', ring: ['#D9FBFF', '#5FC9E8'], disc: ['#17505D', '#071A1F'], glow: '#6EE7F2', chip: '#A6F3FF', chipText: '#06262D', sparkle: true, legend: false };
  if (level >= 7)
    return { name: 'Gold', ring: ['#FFE9A6', '#D9A21E'], disc: ['#5C4813', '#1E1706'], glow: GOLD, chip: GOLD, chipText: '#1A1206', sparkle: true, legend: false };
  if (level >= 5)
    return { name: 'Silver', ring: ['#FFFFFF', '#9AA3B5'], disc: ['#454B5A', '#171A21'], glow: '#C9D1DE', chip: '#E3E8F1', chipText: '#14171D', sparkle: false, legend: false };
  if (level >= 3)
    return { name: 'Bronze', ring: ['#F6C08F', '#A8662E'], disc: ['#56361C', '#1C1109'], glow: '#E09A5C', chip: '#EDAE73', chipText: '#24140A', sparkle: false, legend: false };
  return { name: 'Iron', ring: ['#B9C6D6', '#4A5668'], disc: ['#2C3440', '#0F1217'], glow: '#7C93B0', chip: '#9FB0C6', chipText: '#0F141B', sparkle: false, legend: false };
}

// ---------------------------------------------------------------------------------------------
// Poses

// The full figure has headroom above it, so moves that rise (flying, hopping, floating) stay in view.
const VIEW = {
  full: { x: 0, y: -44, w: 120, h: 188 },
  head: { x: 8, y: -18, w: 104, h: 104 },
};
const box = (v: (typeof VIEW)['full']) => `${v.x} ${v.y} ${v.w} ${v.h}`;

export type Pose = 'stand' | 'wave' | 'cheer' | 'think';

const POSES: Record<Pose, { left: ArmAngles; right: ArmAngles }> = {
  stand: { left: REST_L, right: REST_R },
  wave: { left: REST_L, right: [-112, -160] },
  cheer: { left: [128, 158], right: [-128, -158] },
  think: { left: REST_L, right: [-118, 165] },
};

/** The pose that fits a mood: waving on a green day, cheering at the goal, head-scratching while planning. */
export function poseFor(mood: Face): Pose {
  switch (mood) {
    case 'happy':
    case 'wink':
      return 'wave';
    case 'excited':
    case 'starry':
      return 'cheer';
    case 'calm':
      return 'think';
    default:
      return 'stand';
  }
}

// ---------------------------------------------------------------------------------------------
// The mascot

interface MascotProps {
  look: Look;
  level: number;
  mood?: Face;
  /** Arms only show on the full figure. */
  pose?: Pose;
  variant?: 'full' | 'head';
  /** Width in points. */
  size?: number;
  /**
   * Idle life: a bounce, a swaying sprout, blinks, winks, glances, waves, and the costume's move
   * now and then. Skipped with Reduce Motion and while the app is in the background. Low-end
   * phones keep the blinks and winks, and play the move only when tapped or a costume is picked
   * (see LITE_MOTION). Screens pass false while they're hidden.
   */
  animate?: boolean;
  /** Tapping plays the costume's move and it says its line. */
  interactive?: boolean;
  /** Changing this plays the costume's move (also on first show, when given). */
  playKey?: string | number;
  /** Play the costume's move every few seconds while animated. */
  idleMoves?: boolean;
  /** Freeze the costume's move at this point (0 to 1), for still previews. */
  moveAt?: number;
  /** 0 to 1: how far the sprout has grown in, for the opening animation. A shared value animates it without redrawing the figure. */
  grow?: number | SharedValue<number>;
  /** A soft light behind the full figure, usually the rank tier's colour. */
  glow?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A figure that can't move (a costume preview, a list avatar, anything under Reduce Motion) is a
 * plain memoized drawing without the animation machinery, so a screen full of them stays cheap
 * and they only redraw when what they show changes. Anything that can move is the live figure.
 */
export const Mascot = memo(function Mascot(props: MascotProps) {
  const reduce = useReducedMotion();
  const { animate = false, interactive = false, playKey, grow = 1 } = props;
  const still = !interactive && typeof grow === 'number' && (reduce || (!animate && playKey === undefined));
  if (!still) return <LiveMascot {...props} />;
  return (
    <MascotStill
      outfit={props.look.outfit}
      level={props.level}
      mood={props.mood}
      pose={props.pose}
      variant={props.variant}
      size={props.size}
      moveAt={props.moveAt}
      grow={grow}
      glow={props.glow}
      style={props.style}
    />
  );
});

/** The whole figure as one drawing, at rest or frozen at `moveAt` of its move. Takes the outfit rather than the look, so a new look object with the same outfit doesn't redraw it. */
const MascotStill = memo(function MascotStill({
  outfit,
  level,
  mood = 'happy',
  pose = 'stand',
  variant = 'full',
  size = 120,
  moveAt,
  grow,
  glow,
  style,
}: Omit<MascotProps, 'look' | 'grow' | 'animate' | 'interactive' | 'playKey' | 'idleMoves'> & { outfit: Outfit; grow: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const full = variant === 'full';
  const view = VIEW[variant];
  const height = (size * view.h) / view.w;
  const costume = COSTUMES[outfit];
  const frozenAt = full && moveAt !== undefined ? moveAt : null;
  const frame: MoveFrame = frozenAt !== null ? costume.move.frame(frozenAt) : {};
  const face: Face = frozenAt !== null ? (costume.move.face ?? mood) : mood;
  const [left, right] = armsFor(pose, costume, frame, false);
  // Whole-body motion for a frozen move, pivoting at the feet.
  const s = frame.scale ?? 1;
  const transform =
    frozenAt === null ? undefined : `translate(${frame.dx ?? 0} ${frame.dy ?? 0}) rotate(${frame.rot ?? 0} 60 138) translate(60 138) scale(${s}) translate(-60 -138)`;

  return (
    <View style={[{ width: size, height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={height} viewBox={box(view)}>
        <BodyDefs uid={uid} costume={costume} full={full} />
        {full && <Backdrop uid={uid} body={costume.body} glow={glow} />}
        <G transform={transform}>
          <Still uid={uid} costume={costume} full={full} face={face} glance={0} left={left} right={right} frontArm={frozenAt === null && pose === 'think'} a={frozenAt} />
          <Sprout uid={uid} stage={sproutStage(level)} grow={grow} />
        </G>
      </Svg>
    </View>
  );
});

function LiveMascot({
  look,
  level,
  mood = 'happy',
  pose = 'stand',
  variant = 'full',
  size = 120,
  animate = false,
  interactive = false,
  playKey,
  idleMoves = true,
  moveAt,
  grow = 1,
  glow,
  style,
}: MascotProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reduce = useReducedMotion();
  const inFront = useAppInFront();
  const live = animate && !reduce && inFront;
  // On a low-end phone the figure keeps still between moves: blinks, but no bounce, sway, waves or glances.
  const lively = live && !LITE_MOTION;
  const full = variant === 'full';
  const view = VIEW[variant];
  const height = (size * view.h) / view.w;
  const costume = COSTUMES[look.outfit];
  const stage = sproutStage(level);
  const frozenAt = full && moveAt !== undefined ? moveAt : null;
  const growing = typeof grow !== 'number';
  // A figure that can play its move is drawn in layers, so a move only redraws the parts that
  // move (see "Drawing in layers" below). Still figures, like the costume picker's, stay one drawing.
  const layered = full && frozenAt === null && (animate || playKey !== undefined || growing);
  const sproutApart = layered || live || growing;

  const shift = useSharedValue<BodyShift>(NO_SHIFT);
  const motion = useMove(layered && live, costume.move, playKey, layered && lively && idleMoves ? 7500 : null, shift);
  const moving = frozenAt !== null || motion.moving;
  const frame: MoveFrame = frozenAt !== null ? costume.move.frame(frozenAt) : {};

  const [speech, setSpeech] = useState<string | null>(null);
  const idle = useIdleFace(live && !moving, mood, !LITE_MOTION);
  const face: Face | 'blink' = moving ? (costume.move.face ?? mood) : idle.face;
  const waving = useWave(lively && full && pose === 'wave' && !moving);

  // Gentle squash-and-stretch bounce; a quicker bounce when cheering. Feet stay planted.
  const cheer = pose === 'cheer';
  const bounce = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(bounce);
    bounce.set(0);
    if (lively && full) bounce.set(withRepeat(withTiming(1, { duration: cheer ? 620 : 2600, easing: Easing.linear }), -1));
  }, [lively, full, cheer, bounce]);

  // A quick pop whenever the mood changes.
  const pop = useSharedValue(1);
  const lastMood = useRef(mood);
  useEffect(() => {
    if (lastMood.current === mood) return;
    lastMood.current = mood;
    if (live) pop.set(withSequence(withTiming(1.08, { duration: 110 }), withSpring(1, { damping: 8, stiffness: 220 })));
  }, [mood, live, pop]);

  const bobbing = lively && full;
  const bodyStyle = useAnimatedStyle(() => {
    const lift = bobbing ? (1 - Math.cos(bounce.get() * 2 * Math.PI)) / 2 : 0.5;
    const sy = 1 + (lift - 0.5) * (cheer ? 0.09 : 0.035);
    const sx = 2 - sy;
    const p = pop.get();
    const rise = bobbing ? lift * size * (cheer ? 0.07 : 0.022) : 0;
    return { transform: [{ translateY: -rise + (height * (1 - sy * p)) / 2 }, { scaleX: sx * p }, { scaleY: sy * p }] };
  }, [bobbing, cheer, size, height]);

  // The sprout sways gently around the base of its stem.
  const sway = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(sway);
    sway.set(0);
    if (lively) {
      const e = Easing.inOut(Easing.sin);
      sway.set(withRepeat(withSequence(withTiming(1, { duration: 1500, easing: e }), withTiming(-1, { duration: 1500, easing: e })), -1));
    }
  }, [lively, sway]);
  // The sprout sways, and grows in for the opening animation, as a view, so neither redraws it.
  const sproutStyle = useAnimatedStyle(
    () => ({ transform: [{ rotate: `${sway.get() * 5}deg` }, { scale: typeof grow === 'number' ? grow : grow.get() }] }),
    [grow],
  );
  // The move's shift, tilt and scale, pivoting at the feet, also as a view.
  const unit = size / view.w;
  const shiftStyle = useAnimatedStyle(() => {
    const m = shift.get();
    return { transform: [{ translateX: m.dx * unit }, { translateY: m.dy * unit }, { rotate: `${m.rot}deg` }, { scale: m.s }] };
  }, [unit]);
  /** A point of the drawing as a transform origin. */
  const at = (x: number, y: number) => `${((x - view.x) / view.w) * 100}% ${((y - view.y) / view.h) * 100}%`;

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const poke = () => {
    motion.play();
    setSpeech(costume.line);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSpeech(null), 1600);
  };

  const [left, right] = armsFor(pose, costume, frame, waving);
  const still = (
    <Still
      uid={uid}
      costume={costume}
      full={full}
      face={face}
      glance={idle.glance}
      left={left}
      right={right}
      frontArm={!moving && pose === 'think'}
      a={frozenAt}
    />
  );
  const canvas = { width: size, height, viewBox: box(view) };

  let figure: ReactNode;
  if (layered) {
    figure = (
      <Animated.View style={[{ width: size, height }, bodyStyle]}>
        {/* The glow and the shadow stay put while the figure moves. */}
        <Svg {...canvas} style={StyleSheet.absoluteFill}>
          <Backdrop uid={uid} body={costume.body} glow={glow} />
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: at(60, 138) }, shiftStyle]}>
          {moving && costume.back && <MoveLayer part="back" clock={motion.clock} uid={uid} costume={costume} pose={pose} face={face} canvas={canvas} />}
          <Svg {...canvas} style={StyleSheet.absoluteFill}>
            <BodyDefs uid={uid} costume={costume} full />
            {moving ? <MovingBody uid={uid} costume={costume} face={face} /> : still}
          </Svg>
          {moving && <MoveLayer part="over" clock={motion.clock} uid={uid} costume={costume} pose={pose} face={face} canvas={canvas} />}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transformOrigin: at(60, 15) }, sproutStyle]}>
            <Svg {...canvas}>
              <Sprout uid={uid} stage={stage} grow={1} />
            </Svg>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    );
  } else {
    // Whole-body motion for a frozen move, pivoting at the feet.
    const s = frame.scale ?? 1;
    const transform =
      frozenAt === null ? undefined : `translate(${frame.dx ?? 0} ${frame.dy ?? 0}) rotate(${frame.rot ?? 0} 60 138) translate(60 138) scale(${s}) translate(-60 -138)`;
    figure = (
      <Animated.View style={[{ width: size, height }, bodyStyle]}>
        <Svg {...canvas}>
          <BodyDefs uid={uid} costume={costume} full={full} />
          {full && <Backdrop uid={uid} body={costume.body} glow={glow} />}
          <G transform={transform}>
            {still}
            {!sproutApart && <Sprout uid={uid} stage={stage} grow={typeof grow === 'number' ? grow : 1} />}
          </G>
        </Svg>
        {/* A swaying sprout gets its own layer, so it can move without redrawing the rest. */}
        {sproutApart && (
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transformOrigin: at(60, 15) }, sproutStyle]}>
            <Svg {...canvas}>
              <G transform={transform}>
                <Sprout uid={uid} stage={stage} grow={1} />
              </G>
            </Svg>
          </Animated.View>
        )}
      </Animated.View>
    );
  }

  return (
    <View style={[{ width: size, height }, style]} accessibilityElementsHidden={!interactive} importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}>
      {interactive ? (
        <Pressable onPress={poke} accessibilityRole="button" accessibilityLabel={`Poke ${look.name}`}>
          {figure}
        </Pressable>
      ) : (
        figure
      )}
      {speech && (
        <View pointerEvents="none" style={[styles.bubble, { top: size * 0.3, left: size * 0.62 }]}>
          <Text style={styles.bubbleText} numberOfLines={1}>
            {speech}
          </Text>
        </View>
      )}
    </View>
  );
}

/**
 * A round rank badge: the helmet (with the costume's hat and face pieces) on a disc and ring
 * coloured by level tier, with sparkles at the top tiers and the level in a chip.
 */
export function MascotAvatar({
  look,
  level,
  mood,
  size = 48,
  showLevel = true,
  animate = false,
  ring,
}: {
  look: Look;
  level: number;
  mood?: Face;
  size?: number;
  showLevel?: boolean;
  /** Blinks, glances and a swaying sprout. */
  animate?: boolean;
  /** Overrides the tier ring, e.g. to mark a selected option. */
  ring?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const tier = tierFor(level);
  const reduce = useReducedMotion();
  const inFront = useAppInFront();
  const chip = Math.max(16, Math.round(size * 0.36));
  const inset = Math.max(2, size * 0.06);

  const spin = useSharedValue(0);
  const spinning = tier.legend && !reduce && !LITE_MOTION && inFront;
  useEffect(() => {
    cancelAnimation(spin);
    spin.set(0);
    if (spinning) spin.set(withRepeat(withTiming(360, { duration: 6000, easing: Easing.linear }), -1));
  }, [spinning, spin]);
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.get()}deg` }] }));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`${uid}disc`} cx="50%" cy="32%" r="70%">
            <Stop offset="0" stopColor={tier.disc[0]} />
            <Stop offset="1" stopColor={tier.disc[1]} />
          </RadialGradient>
        </Defs>
        <Circle cx={50} cy={50} r={48} fill={`url(#${uid}disc)`} />
      </Svg>
      <View style={[styles.avatarClip, { top: inset, left: inset, right: inset, bottom: inset, borderRadius: size }]}>
        <Mascot look={look} level={level} mood={mood} variant="head" size={size - inset * 2} animate={animate} />
      </View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, spinStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id={`${uid}ring`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={ring ?? tier.ring[0]} />
              <Stop offset="1" stopColor={ring ?? tier.ring[1]} />
            </LinearGradient>
          </Defs>
          <Circle cx={50} cy={50} r={47} stroke={`url(#${uid}ring)`} strokeWidth={size >= 80 ? 3.5 : 5} fill="none" />
        </Svg>
      </Animated.View>
      {tier.sparkle && (
        <Svg width={size * 1.24} height={size * 1.24} viewBox="0 0 124 124" style={[styles.sparkles, { top: -size * 0.12, left: -size * 0.12 }]} pointerEvents="none">
          <Path d={starPath(104, 18, 7)} fill={tier.ring[0]} />
          <Path d={starPath(14, 40, 5)} fill={tier.ring[0]} fillOpacity={0.85} />
          <Path d={starPath(22, 106, 4)} fill={tier.ring[0]} fillOpacity={0.7} />
        </Svg>
      )}
      {showLevel && (
        <View style={[styles.chip, { minWidth: chip, height: chip, borderRadius: chip / 2, backgroundColor: tier.chip }]}>
          <Text style={{ color: tier.chipText, fontFamily: Font.bodyBold, fontSize: chip * 0.55, lineHeight: chip * 0.7 }}>{level}</Text>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// Motion

/** The whole body's shift, tilt (degrees, around the feet) and scale during a move. */
interface BodyShift {
  dx: number;
  dy: number;
  rot: number;
  s: number;
}

const NO_SHIFT: BodyShift = { dx: 0, dy: 0, rot: 0, s: 1 };
const shiftOf = (f: MoveFrame): BodyShift => ({ dx: f.dx ?? 0, dy: f.dy ?? 0, rot: f.rot ?? 0, s: f.scale ?? 1 });

/**
 * Whether a move is playing, and its progress 0 → 1. The mascot listens for the start and the end;
 * only the layers drawing the moving parts listen to the progress.
 */
class MoveClock {
  private a = 0;
  private playing = false;
  private listeners = new Set<() => void>();
  get = () => this.a;
  isPlaying = () => this.playing;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  start() {
    this.a = 0;
    this.playing = true;
    this.emit();
  }
  set(a: number) {
    this.a = a;
    this.emit();
  }
  end() {
    if (!this.playing) return;
    this.playing = false;
    this.emit();
  }
  private emit() {
    this.listeners.forEach((listener) => listener());
  }
}

/**
 * Low-end phones draw a move every other frame at 60 Hz. Each drawn frame redraws the moving
 * layers' whole pictures (on Android, a fresh full-size bitmap per layer), so halving the frames
 * halves the work, and a cartoon move still reads fine at 30 fps.
 */
const MOVE_FRAME_MS = LITE_MOTION ? 30 : 0;

/**
 * Plays a costume's move: its progress runs 0 → 1 over the move's duration. Plays when `playKey`
 * changes (and on first show when given), every `idleEvery` ms, or when asked.
 *
 * Only the start and the end re-render the mascot. In between, each frame sets the body's shift
 * (applied as a view transform on the UI thread) and ticks the clock, which re-renders just the
 * small layers with the moving parts.
 */
function useMove(enabled: boolean, move: Costume['move'], playKey: unknown, idleEvery: number | null, shift: SharedValue<BodyShift>) {
  const [clock] = useState(() => new MoveClock());
  const moving = useSyncExternalStore(clock.subscribe, clock.isPlaying, clock.isPlaying);
  const raf = useRef(0);
  // The costume can change while a move plays (picking a costume plays its move), so ticks read the latest.
  const current = useRef(move);
  useEffect(() => {
    current.current = move;
  });

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    shift.set(NO_SHIFT);
    clock.end();
  }, [clock, shift]);

  const play = useCallback(() => {
    if (!enabled) return;
    cancelAnimationFrame(raf.current);
    shift.set(shiftOf(current.current.frame(0)));
    clock.start();
    const t0 = Date.now();
    let drawn = t0;
    const tick = () => {
      const m = current.current;
      const now = Date.now();
      const k = (now - t0) / m.duration;
      if (k >= 1) {
        stop();
        return;
      }
      if (now - drawn >= MOVE_FRAME_MS) {
        drawn = now;
        shift.set(shiftOf(m.frame(k)));
        clock.set(k);
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [enabled, clock, shift, stop]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => {
    if (!enabled) stop();
  }, [enabled, stop]);
  // Plays each key once: a screen that pauses while hidden doesn't replay the move when it comes back.
  const played = useRef<unknown>(undefined);
  useEffect(() => {
    if (playKey === undefined || !enabled || played.current === playKey) return;
    played.current = playKey;
    play();
  }, [playKey, enabled, play]);
  useEffect(() => {
    if (!idleEvery) return;
    const timer = setInterval(play, idleEvery);
    return () => clearInterval(timer);
  }, [idleEvery, play]);
  return { clock, moving: enabled && moving, play };
}

/**
 * The face to draw right now and where the eyes are looking: a quick blink every few seconds
 * and an occasional glance to the side (open eyes only, when `glances`), and a slower wink now
 * and then when happy. Each one redraws the whole figure, so low-end phones skip the glances.
 */
function useIdleFace(on: boolean, mood: Face, glances: boolean): { face: Face | 'blink'; glance: number } {
  const [beat, setBeat] = useState<'blink' | 'wink' | null>(null);
  const [glance, setGlance] = useState(0);
  const opensEyes = mood === 'calm' || mood === 'worried' || mood === 'focused';
  const winks = mood === 'happy';
  const glancing = on && opensEyes && glances;
  useEffect(() => {
    if (!on || (!opensEyes && !winks)) return;
    let reset: ReturnType<typeof setTimeout>;
    const timer = setInterval(
      () => {
        setBeat(winks ? 'wink' : 'blink');
        reset = setTimeout(() => setBeat(null), winks ? 650 : 140);
      },
      winks ? 5200 : 3800,
    );
    return () => {
      clearInterval(timer);
      clearTimeout(reset);
      setBeat(null);
    };
  }, [on, opensEyes, winks]);
  useEffect(() => {
    if (!glancing) return;
    let back: ReturnType<typeof setTimeout>;
    let side = 1;
    const timer = setInterval(() => {
      side = -side;
      setGlance(side);
      back = setTimeout(() => setGlance(0), 900);
    }, 6100);
    return () => {
      clearInterval(timer);
      clearTimeout(back);
      setGlance(0);
    };
  }, [glancing]);
  return { face: on && beat ? beat : mood, glance: glancing ? glance : 0 };
}

/** A burst of three quick waves every few seconds; true while the hand is swung out. */
function useWave(on: boolean): boolean {
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout>;
    let flips = 0;
    const flip = () => {
      flips += 1;
      setOut((v) => !v);
      timer = setTimeout(flips < 6 ? flip : rest, 170);
    };
    const rest = () => {
      setOut(false);
      flips = 0;
      timer = setTimeout(flip, 3600);
    };
    timer = setTimeout(flip, 250);
    return () => {
      clearTimeout(timer);
      setOut(false);
    };
  }, [on]);
  return on && out;
}

// ---------------------------------------------------------------------------------------------
// Drawing in layers
//
// react-native-svg redraws a whole <Svg> whenever anything inside it changes, so a figure that
// plays its move is split up while it moves:
//
//   backdrop (glow, shadow)                    never redrawn during a move
//   └ view moved by the body's shift           a transform on the UI thread, no redraw
//     ├ back layer: cape, wings, tail…         redrawn each frame (only costumes with a back)
//     ├ body: torso, neck, helmet, face        drawn once when the move starts
//     ├ over layer: hat, arms, props, effects  redrawn each frame
//     └ sprout                                 sways as a view
//
// At rest the whole figure is one drawing again (Still), since the arms then sit between the
// torso and the helmet.

/** Arm angles: the move's frame, else the pose, else what the costume rests in. */
function armsFor(pose: Pose, costume: Costume, frame: MoveFrame, waving: boolean): [ArmAngles, ArmAngles] {
  const base = POSES[pose];
  const left = frame.left ?? (pose === 'cheer' ? base.left : (costume.rest?.left ?? base.left));
  const right = frame.right ?? (pose === 'stand' ? (costume.rest?.right ?? base.right) : base.right);
  return [left, waving ? [right[0], -135] : right];
}

function ctxFor(a: number | null, uid: string, left: ArmAngles, right: ArmAngles): Ctx {
  const lj = armJoints(SHOULDER_L, left);
  const rj = armJoints(SHOULDER_R, right);
  return { a, uid, hands: { left: { at: lj.hand, angle: left[1] }, right: { at: rj.hand, angle: right[1] } } };
}

/** The whole figure in one drawing: at rest, or frozen at point `a` of its move. */
function Still({
  uid,
  costume,
  full,
  face,
  glance,
  left,
  right,
  frontArm,
  a,
}: {
  uid: string;
  costume: Costume;
  full: boolean;
  face: Face | 'blink';
  glance: number;
  left: ArmAngles;
  right: ArmAngles;
  /** The hand scratching the helmet goes in front of it. */
  frontArm: boolean;
  a: number | null;
}) {
  const moving = a !== null;
  const ctx = ctxFor(a, uid, left, right);
  const body = costume.body;
  const leftArm = <Arm shoulder={SHOULDER_L} angles={left} body={body} prop={costume.hold?.left?.(ctx)} upright={costume.upright?.left} />;
  const rightArm = <Arm shoulder={SHOULDER_R} angles={right} body={body} prop={costume.hold?.right?.(ctx)} upright={costume.upright?.right} />;
  return (
    <>
      {full && costume.back?.(ctx)}
      {full && <Torso uid={uid} costume={costume} ctx={ctx} />}
      {full && !moving && leftArm}
      {full && !moving && !frontArm && rightArm}
      {full && body.pauldrons && !moving && <Pauldrons uid={uid} />}
      <Helm uid={uid} costume={costume} face={face} glance={glance} ctx={ctx} />
      {costume.head?.(ctx)}
      {/* During a move the arms come in front of the helmet, so swords, wands and mugs held up stay in view. */}
      {full && moving && leftArm}
      {full && (frontArm || moving) && rightArm}
      {full && body.pauldrons && moving && <Pauldrons uid={uid} />}
      {(face === 'excited' || face === 'starry') && !moving && <Sparkles />}
      {face === 'sleepy' && <Zzz />}
      {full && a !== null && costume.move.effect?.(a, ctx)}
    </>
  );
}

/** Neck, helmet, face, and what the costume wears over the visor. */
function Helm({ uid, costume, face, glance, ctx }: { uid: string; costume: Costume; face: Face | 'blink'; glance: number; ctx: Ctx }) {
  return (
    <>
      <Neck uid={uid} body={costume.body} />
      <Helmet uid={uid} visor={costume.visor} />
      <EyeGlow uid={uid} face={face} />
      <G transform={`translate(${glance * 2.6} 0)`}>
        <FaceParts face={face} />
      </G>
      {costume.face?.(ctx)}
    </>
  );
}

/** What holds still during a move: drawn once when it starts. */
function MovingBody({ uid, costume, face }: { uid: string; costume: Costume; face: Face | 'blink' }) {
  // Any progress will do: torso pieces only check whether a move is playing (a sheathed sword leaves the belt).
  const ctx = ctxFor(0, uid, REST_L, REST_R);
  return (
    <>
      <Torso uid={uid} costume={costume} ctx={ctx} />
      <Helm uid={uid} costume={costume} face={face} glance={0} ctx={ctx} />
    </>
  );
}

/** The moving parts behind the body (`back`) or in front of it (`over`), redrawn on every tick of the move. */
function MoveLayer({
  part,
  clock,
  uid,
  costume,
  pose,
  face,
  canvas,
}: {
  part: 'back' | 'over';
  clock: MoveClock;
  uid: string;
  costume: Costume;
  pose: Pose;
  face: Face | 'blink';
  canvas: { width: number; height: number; viewBox: string };
}) {
  const a = useSyncExternalStore(clock.subscribe, clock.get, clock.get);
  const [left, right] = armsFor(pose, costume, costume.move.frame(a), false);
  const ctx = ctxFor(a, uid, left, right);
  const body = costume.body;
  return (
    <Svg {...canvas} style={StyleSheet.absoluteFill} pointerEvents="none">
      {part === 'back' ? (
        costume.back?.(ctx)
      ) : (
        <>
          {body.pauldrons && (
            <Defs>
              <MetalGradient uid={uid} cloth={body.cloth} />
            </Defs>
          )}
          {costume.head?.(ctx)}
          <Arm shoulder={SHOULDER_L} angles={left} body={body} prop={costume.hold?.left?.(ctx)} upright={costume.upright?.left} />
          <Arm shoulder={SHOULDER_R} angles={right} body={body} prop={costume.hold?.right?.(ctx)} upright={costume.upright?.right} />
          {body.pauldrons && <Pauldrons uid={uid} />}
          {face === 'sleepy' && <Zzz />}
          {costume.move.effect?.(a, ctx)}
        </>
      )}
    </Svg>
  );
}

/** Gradients and clips for the figure; the round avatar only needs the helmet's. */
function BodyDefs({ uid, costume, full }: { uid: string; costume: Costume; full: boolean }) {
  const { body, visor } = costume;
  const legs = !body.shape || body.shape === 'torso';
  return (
    <Defs>
      <RadialGradient id={`${uid}helmet`} cx="38%" cy="26%" r="78%">
        <Stop offset="0" stopColor="#FFFFFF" />
        <Stop offset="0.55" stopColor="#EEF0F6" />
        <Stop offset="1" stopColor="#BFC2CF" />
      </RadialGradient>
      <LinearGradient id={`${uid}visor`} x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={visor.top} />
        <Stop offset="1" stopColor={visor.bottom} />
      </LinearGradient>
      <RadialGradient id={`${uid}eye`} cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor={visor.glow} stopOpacity={0.55} />
        <Stop offset="1" stopColor={visor.glow} stopOpacity={0} />
      </RadialGradient>
      {full && !body.metal && (
        <LinearGradient id={`${uid}cloth`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={body.cloth.light} />
          <Stop offset="0.3" stopColor={body.cloth.fill} />
          <Stop offset="0.78" stopColor={body.cloth.fill} />
          <Stop offset="1" stopColor={body.cloth.shade} />
        </LinearGradient>
      )}
      {(body.metal || body.pauldrons || body.neck === 'gorget') && <MetalGradient uid={uid} cloth={body.cloth} />}
      {(body.neck === 'hood' || body.neck === 'robeHood') && (
        <LinearGradient id={`${uid}neck`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={body.cloth.shade} />
          <Stop offset="1" stopColor={body.cloth.deep} />
        </LinearGradient>
      )}
      {full && legs && (
        <LinearGradient id={`${uid}legs`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={body.legs[0]} />
          <Stop offset="1" stopColor={body.legs[1]} />
        </LinearGradient>
      )}
      {full && (
        <ClipPath id={`${uid}torso`}>
          <Path d={shapeOf(body)} />
        </ClipPath>
      )}
      <ClipPath id={`${uid}helmetClip`}>
        <Rect x={22} y={14} width={76} height={68} rx={33} />
      </ClipPath>
    </Defs>
  );
}

function MetalGradient({ uid, cloth }: { uid: string; cloth: BodyStyle['cloth'] }) {
  return (
    <LinearGradient id={`${uid}metal`} x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0" stopColor={cloth.light} />
      <Stop offset="0.45" stopColor={cloth.fill} />
      <Stop offset="1" stopColor={cloth.deep} />
    </LinearGradient>
  );
}

/** The soft light behind the full figure and its shadow on the ground. */
function Backdrop({ uid, body, glow }: { uid: string; body: BodyStyle; glow?: string }) {
  return (
    <>
      <Defs>
        <RadialGradient id={`${uid}shadow`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#000000" stopOpacity={0.6} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
        {glow && (
          <RadialGradient id={`${uid}glow`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={glow} stopOpacity={0.34} />
            <Stop offset="0.6" stopColor={glow} stopOpacity={0.1} />
            <Stop offset="1" stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        )}
      </Defs>
      {glow && <Ellipse cx={60} cy={60} rx={64} ry={74} fill={`url(#${uid}glow)`} />}
      <Ellipse cx={60} cy={139} rx={body.shape === 'sheet' ? 28 : 38} ry={5.5} fill={`url(#${uid}shadow)`} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Body

const TORSO = 'M36 84 C30 95 28 106 29 117 Q30 125 37 125 L83 125 Q90 125 91 117 C92 106 90 95 84 84 Z';
const ROBE = 'M36 84 C30 97 26 116 25 131 Q25 137 31 137 L89 137 Q95 137 95 131 C94 116 90 97 84 84 Z';
const SHEET =
  'M36 84 C29 98 27 114 27 129 Q31 125 36 130 Q41 135 47 129 Q53 124 59 130 Q64 135 70 129 Q76 124 81 130 Q86 135 92 129 C93 114 91 98 84 84 Z';

function shapeOf(body: BodyStyle) {
  return body.shape === 'robe' ? ROBE : body.shape === 'sheet' ? SHEET : TORSO;
}

function Torso({ uid, costume, ctx }: { uid: string; costume: Costume; ctx: Ctx }) {
  const body = costume.body;
  const shape = shapeOf(body);
  const legs = !body.shape || body.shape === 'torso';
  return (
    <G>
      {legs && (
        <G>
          {/* Stubby legs and boots */}
          <Rect x={40} y={118} width={17} height={14} rx={6} fill={`url(#${uid}legs)`} {...line} />
          <Rect x={63} y={118} width={17} height={14} rx={6} fill={`url(#${uid}legs)`} {...line} />
          {body.pauldrons && <Circle cx={48.5} cy={127} r={3.6} fill={body.elbow} stroke={OUTLINE} strokeWidth={1.3} />}
          {body.pauldrons && <Circle cx={71.5} cy={127} r={3.6} fill={body.elbow} stroke={OUTLINE} strokeWidth={1.3} />}
          <Rect x={37.5} y={129} width={21} height={9} rx={4.5} fill={body.boots} {...line} />
          <Rect x={61.5} y={129} width={21} height={9} rx={4.5} fill={body.boots} {...line} />
          <Path d="M41.5 131.5 L48.5 131.5 M65.5 131.5 L72.5 131.5" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={1.4} strokeLinecap="round" />
        </G>
      )}

      <Path d={shape} fill={`url(#${body.metal ? `${uid}metal` : `${uid}cloth`})`} />
      <G clipPath={`url(#${uid}torso)`}>{costume.details?.(body.cloth)}</G>
      <Path d={shape} fill="none" {...line} />

      {body.shape === 'robe' && (
        <G>
          <Rect x={42} y={133} width={15} height={7} rx={3.5} fill={body.boots} {...line} />
          <Rect x={63} y={133} width={15} height={7} rx={3.5} fill={body.boots} {...line} />
        </G>
      )}
      {costume.front?.(ctx)}
    </G>
  );
}

/** What sits around the neck under the helmet; drawn over the shoulders so the sleeves come out from under it. */
function Neck({ uid, body }: { uid: string; body: BodyStyle }) {
  const c = body.cloth;
  switch (body.neck) {
    case 'hood':
    case 'robeHood':
      return (
        <G>
          <Path d="M28 84 Q30 73 60 73 Q90 73 92 84 Q76 97 60 97 Q44 97 28 84 Z" fill={`url(#${uid}neck)`} {...line} />
          {body.neck === 'robeHood' && <Path d="M30.5 86.5 Q60 101.5 89.5 86.5" stroke={GOLD} strokeWidth={2.6} fill="none" />}
        </G>
      );
    case 'ring':
      return (
        <G>
          <Ellipse cx={60} cy={85} rx={32} ry={9} fill="#B9BFCC" {...line} />
          <Ellipse cx={60} cy={84.5} rx={26.5} ry={5.8} stroke="#8D95A5" strokeWidth={INNER} fill="none" />
          <Circle cx={33} cy={86} r={1.4} fill="#6B7384" />
          <Circle cx={87} cy={86} r={1.4} fill="#6B7384" />
        </G>
      );
    case 'collar':
      return (
        <G>
          <Ellipse cx={60} cy={85} rx={30} ry={8} fill={c.deep} {...line} />
          <Path d="M46 83 L56 93.5 L58.5 84 Z" fill="#F4F5F8" stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />
          <Path d="M74 83 L64 93.5 L61.5 84 Z" fill="#F4F5F8" stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />
        </G>
      );
    case 'wrap':
      return (
        <G>
          <Ellipse cx={60} cy={85} rx={31} ry={9} fill={c.deep} {...line} />
          <Path d="M35 83 Q60 92.5 85 83 M37 88 Q60 96 83 88" stroke={c.shade} strokeWidth={1.4} fill="none" />
        </G>
      );
    case 'gorget':
      return (
        <G>
          <Ellipse cx={60} cy={85} rx={32} ry={9.5} fill={`url(#${uid}metal)`} {...line} />
          <Path d="M33 84 Q60 94 87 84 M35 88.5 Q60 98 85 88.5" stroke={c.deep} strokeWidth={1.3} fill="none" />
        </G>
      );
    case 'fur':
      return (
        <G>
          <Path
            d="M27 86 Q26 78 33 78 Q36 73 42 76 Q47 71 53 75 Q60 70 67 75 Q73 71 78 76 Q84 73 87 78 Q94 78 93 86 Q88 95 78 93 Q70 99 60 96 Q50 99 42 93 Q32 95 27 86 Z"
            fill="#8B5E3C"
            {...line}
          />
          <Path d="M36 84 Q38 88 36 91 M48 85 Q50 90 48 93 M72 85 Q70 90 72 93 M84 84 Q82 88 84 91" stroke="#5E3D24" strokeWidth={1.2} fill="none" strokeLinecap="round" />
        </G>
      );
    case 'bandana':
      return (
        <G>
          <Ellipse cx={60} cy={85} rx={30} ry={8} fill="#D93A44" {...line} />
          <Path d="M50 88 L60 102 L70 88 Z" fill="#D93A44" {...line} />
          <Circle cx={45} cy={85} r={1.2} fill="#FFFFFF" />
          <Circle cx={60} cy={92} r={1.2} fill="#FFFFFF" />
          <Circle cx={75} cy={85} r={1.2} fill="#FFFFFF" />
        </G>
      );
    case 'ermine':
      return (
        <G>
          <Ellipse cx={60} cy={86} rx={34} ry={10} fill="#FBFBFF" {...line} />
          {[34, 44, 54, 66, 76, 86].map((x, i) => (
            <Path key={x} d={`M${x} ${i % 2 ? 88 : 84} l0 3`} stroke="#15151A" strokeWidth={1.8} strokeLinecap="round" />
          ))}
        </G>
      );
    case 'none':
      return <Ellipse cx={60} cy={84} rx={26} ry={6.5} fill={c.shade} {...line} />;
  }
}

/** Plates over the shoulders, for armor. */
function Pauldrons({ uid }: { uid: string }) {
  const plate = (
    <G>
      <Path d="M20 98 Q18 84 34 81 Q42.5 82.5 42 92 Q31 90.5 20 98 Z" fill={`url(#${uid}metal)`} {...line} />
      <Path d="M23.5 92.5 Q29.5 87.5 38 88" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={1.3} fill="none" strokeLinecap="round" />
      <Circle cx={34.5} cy={85} r={1.2} fill={OUTLINE} fillOpacity={0.6} />
    </G>
  );
  return (
    <G>
      {plate}
      <G transform="translate(120 0) scale(-1 1)">{plate}</G>
    </G>
  );
}

/** A short, puffy sleeve from the shoulder through the elbow to the cuff, a prop if held, then a round glove. */
function Arm({ shoulder, angles, body, prop, upright }: { shoulder: [number, number]; angles: ArmAngles; body: BodyStyle; prop?: ReactNode; upright?: boolean }) {
  const [sx, sy] = shoulder;
  const { elbow, cuff, hand } = armJoints(shoulder, angles);
  const d = `M${sx} ${sy} L${elbow[0].toFixed(2)} ${elbow[1].toFixed(2)} L${cuff[0].toFixed(2)} ${cuff[1].toFixed(2)}`;
  return (
    <G>
      <Path d={d} stroke={OUTLINE} strokeWidth={15.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d={d} stroke={body.sleeve.fill} strokeWidth={10.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d={d} stroke={body.sleeve.light} strokeOpacity={0.55} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" transform="translate(-1.6 -1.4)" />
      {body.elbow && <Circle cx={elbow[0]} cy={elbow[1]} r={4.8} fill={body.elbow} stroke={OUTLINE} strokeWidth={1.6} />}
      <Circle cx={cuff[0]} cy={cuff[1]} r={6.4} fill={body.sleeve.cuff} stroke={OUTLINE} strokeWidth={STROKE} />
      {prop && <G transform={`translate(${hand[0].toFixed(2)} ${hand[1].toFixed(2)})${upright ? '' : ` rotate(${angles[1].toFixed(1)})`}`}>{prop}</G>}
      <Circle cx={hand[0]} cy={hand[1]} r={5.8} fill={body.hand} stroke={OUTLINE} strokeWidth={STROKE} />
      <Circle cx={hand[0] - 1.7} cy={hand[1] - 1.8} r={1.5} fill="#FFFFFF" fillOpacity={0.35} />
    </G>
  );
}

// ---------------------------------------------------------------------------------------------
// Helmet and face

function Helmet({ uid, visor }: { uid: string; visor: VisorColors }) {
  return (
    <G>
      <Rect x={22} y={14} width={76} height={68} rx={33} fill={`url(#${uid}helmet)`} stroke={OUTLINE} strokeWidth={STROKE} />
      {/* Rim light along the top left, and bolts on the sides */}
      <Path d="M29.5 44 Q29.5 22 51 18.5" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" fill="none" />
      <Circle cx={24.5} cy={50} r={2.6} fill="#D7D9E3" stroke={OUTLINE} strokeWidth={1.2} />
      <Circle cx={95.5} cy={50} r={2.6} fill="#C9CBD6" stroke={OUTLINE} strokeWidth={1.2} />
      {/* Visor glass */}
      <Rect x={31} y={26} width={58} height={44} rx={19} fill={`url(#${uid}visor)`} stroke="#0B0B0F" strokeWidth={1.8} />
      <Path d="M72 66.3 Q81.5 64.5 84.5 56" stroke={visor.reflect} strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Path d="M37.5 44 Q37.5 32 49 30" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={4} strokeLinecap="round" fill="none" />
      <Circle cx={37.8} cy={49.5} r={1.9} fill="#FFFFFF" fillOpacity={0.42} />
      <Path d="M76 30.5 L81.5 31.5" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={2.4} strokeLinecap="round" />
    </G>
  );
}

/** A soft light around each eye, like LEDs behind the glass. */
function EyeGlow({ uid, face }: { uid: string; face: Face | 'blink' }) {
  if (face === 'blink') return null;
  return (
    <G opacity={face === 'sleepy' ? 0.45 : 1}>
      <Ellipse cx={46.5} cy={49.5} rx={12} ry={11} fill={`url(#${uid}eye)`} />
      <Ellipse cx={73.5} cy={49.5} rx={12} ry={11} fill={`url(#${uid}eye)`} />
    </G>
  );
}

/** Eyes (and sometimes brows, cheeks and a mouth) on the visor. Eyes sit at x 46.5 and 73.5, y 49.5. */
function FaceParts({ face }: { face: Face | 'blink' }) {
  const eye = { stroke: '#FFFFFF', strokeWidth: 3.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const pill = (x: number, h = 12, y = 43.5) => <Rect x={x} y={y} width={7} height={h} rx={3.5} fill="#FFFFFF" />;
  const shine = (x: number, y = 45.5) => <Circle cx={x} cy={y} r={1.3} fill="#121215" fillOpacity={0.55} />;
  const blush = (opacity: number) => (
    <>
      <Ellipse cx={41} cy={59} rx={4.6} ry={2.4} fill={PINK} fillOpacity={opacity} />
      <Ellipse cx={79} cy={59} rx={4.6} ry={2.4} fill={PINK} fillOpacity={opacity} />
    </>
  );
  switch (face) {
    case 'happy':
      return (
        <G>
          <Path d="M39 52 Q46.5 42.5 54 52" {...eye} />
          <Path d="M66 52 Q73.5 42.5 81 52" {...eye} />
          {blush(0.32)}
        </G>
      );
    case 'wink':
      return (
        <G>
          {pill(43)}
          {shine(45)}
          <Path d="M66 52 Q73.5 42.5 81 52" {...eye} />
          <Path d="M55 59.5 Q60 64 65 59.5" {...eye} strokeWidth={2.4} />
          {blush(0.42)}
        </G>
      );
    case 'starry':
      return (
        <G>
          <Path d={starPath(46.5, 49, 7, 2.3)} fill={GOLD} />
          <Path d={starPath(73.5, 49, 7, 2.3)} fill={GOLD} />
          <Path d="M54 58 Q60 67.5 66 58 Z" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={1.2} strokeLinejoin="round" />
          {blush(0.5)}
        </G>
      );
    case 'excited':
      return (
        <G>
          <Path d="M38.5 52.5 Q46.5 41.5 54.5 52.5" {...eye} strokeWidth={4.2} />
          <Path d="M65.5 52.5 Q73.5 41.5 81.5 52.5" {...eye} strokeWidth={4.2} />
          <Path d="M54.5 58.5 Q60 66 65.5 58.5 Z" fill="#FFFFFF" />
          {blush(0.55)}
        </G>
      );
    case 'calm':
      return (
        <G>
          {pill(43)}
          {pill(70)}
          {shine(45)}
          {shine(72)}
        </G>
      );
    case 'blink':
      return (
        <G>
          <Path d="M42.5 50 L50.5 50" {...eye} />
          <Path d="M69.5 50 L77.5 50" {...eye} />
        </G>
      );
    case 'focused':
      return (
        <G>
          <Path d="M40.5 42 L52 45.5" {...eye} strokeWidth={2.8} />
          <Path d="M68 45.5 L79.5 42" {...eye} strokeWidth={2.8} />
          {pill(43, 8, 47.5)}
          {pill(70, 8, 47.5)}
          <Path d="M56 61 L64 61" {...eye} strokeWidth={2.4} />
        </G>
      );
    case 'worried':
      return (
        <G>
          <Path d="M40.5 44.5 L51 41" {...eye} strokeWidth={2.6} />
          <Path d="M69 41 L79.5 44.5" {...eye} strokeWidth={2.6} />
          <Ellipse cx={46.5} cy={51} rx={3} ry={4.2} fill="#FFFFFF" />
          <Ellipse cx={73.5} cy={51} rx={3} ry={4.2} fill="#FFFFFF" />
          <Path d="M52.5 61.5 Q56.25 58.5 60 61.5 Q63.75 64.5 67.5 61.5" {...eye} strokeWidth={2.3} />
          {/* Sweat drop on the helmet */}
          <Path d="M93 21 Q98.5 29 93 33 Q87.5 29 93 21 Z" fill="#8FD3FF" stroke={OUTLINE} strokeWidth={1.6} />
          <Circle cx={91.6} cy={28.5} r={1.1} fill="#FFFFFF" fillOpacity={0.8} />
        </G>
      );
    case 'sleepy':
      return (
        <G>
          <Path d="M40.5 49.5 Q46.5 55 52.5 49.5" {...eye} strokeWidth={3.2} />
          <Path d="M67.5 49.5 Q73.5 55 79.5 49.5" {...eye} strokeWidth={3.2} />
          <Ellipse cx={60} cy={61} rx={2.3} ry={2.8} fill="#FFFFFF" fillOpacity={0.85} />
        </G>
      );
  }
}

// ---------------------------------------------------------------------------------------------
// The sprout

/** A leaf pointing along `angle` (degrees, 0 = right, −90 = up) from (x, y), lit toward its tip. */
function Leaf({ x, y, length, angle, fill }: { x: number; y: number; length: number; angle: number; fill: string }) {
  const w = length * 0.42;
  return (
    <G transform={`translate(${x} ${y}) rotate(${angle})`}>
      <Path d={`M0 0 Q${length * 0.5} ${-w} ${length} 0 Q${length * 0.5} ${w} 0 0 Z`} fill={fill} stroke={OUTLINE} strokeWidth={1.9} strokeLinejoin="round" />
      <Path d={`M${length * 0.18} 0 L${length * 0.72} 0`} stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={1.1} strokeLinecap="round" />
    </G>
  );
}

function Flower({ x, y, petal, center }: { x: number; y: number; petal: string; center: string }) {
  const petals: ReactNode[] = [];
  for (let i = 0; i < 5; i++) {
    const a = ((i * 72 - 90) * Math.PI) / 180;
    petals.push(<Circle key={i} cx={x + Math.cos(a) * 4.6} cy={y + Math.sin(a) * 4.6} r={3.9} fill={petal} stroke={OUTLINE} strokeWidth={1.5} />);
  }
  return (
    <G>
      {petals}
      <Circle cx={x} cy={y} r={3} fill={center} stroke={OUTLINE} strokeWidth={1.4} />
      <Circle cx={x - 0.9} cy={y - 0.9} r={0.9} fill="#FFFFFF" fillOpacity={0.7} />
    </G>
  );
}

function Sprout({ uid, stage, grow }: { uid: string; stage: number; grow: number }) {
  if (grow <= 0) return null;
  const golden = stage >= 5;
  const leaf = `url(#${uid}leaf)`;
  const top = [9, 5, 2, 2, 2, 2][stage];
  // Drawn at 1.3× around the base of the stem; everything stays below y −9.6 so it fits the view box.
  return (
    <G>
      <Defs>
        <LinearGradient id={`${uid}leaf`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={golden ? '#A9B832' : '#1FAF66'} />
          <Stop offset="1" stopColor={golden ? '#F1F59A' : '#8BF5BF'} />
        </LinearGradient>
      </Defs>
      <G transform={`translate(60 15) scale(${grow * 1.3}) translate(-60 -15)`}>
        <Path d={`M60 15 Q61 ${(15 + top) / 2} 60 ${top}`} stroke={OUTLINE} strokeWidth={3.6} fill="none" strokeLinecap="round" />
        <Path d={`M60 15 Q61 ${(15 + top) / 2} 60 ${top}`} stroke="#2DB872" strokeWidth={1.6} fill="none" strokeLinecap="round" />
        {stage === 0 && (
          <>
            <Leaf x={60} y={10} length={7} angle={-150} fill={leaf} />
            <Leaf x={60} y={10} length={7.5} angle={-30} fill={leaf} />
          </>
        )}
        {stage === 1 && (
          <>
            <Leaf x={60} y={7} length={11} angle={-158} fill={leaf} />
            <Leaf x={60} y={6} length={14} angle={-24} fill={leaf} />
          </>
        )}
        {stage >= 2 && (
          <>
            <Leaf x={60} y={11} length={8.5} angle={-165} fill={leaf} />
            <Leaf x={60} y={10.5} length={9.5} angle={-15} fill={leaf} />
            <Leaf x={60} y={5.5} length={10.5} angle={-140} fill={leaf} />
            <Leaf x={60} y={5} length={12} angle={-38} fill={leaf} />
          </>
        )}
        {stage === 3 && <Path d="M60 -7 Q65 -2 60 2.5 Q55 -2 60 -7 Z" fill={PINK} stroke={OUTLINE} strokeWidth={1.6} strokeLinejoin="round" />}
        {stage === 4 && <Flower x={60} y={-1} petal={PINK} center={GOLD} />}
        {stage === 5 && <Flower x={60} y={-1} petal={GOLD} center="#FFF3C4" />}
        {stage === 5 && <Path d={starPath(71.5, -3, 3)} fill={GOLD} />}
      </G>
    </G>
  );
}

function Sparkles() {
  return (
    <G>
      <Path d={starPath(12, 30, 4.5)} fill={GOLD} />
      <Path d={starPath(106, 44, 3.6)} fill={GOLD} />
      <Path d={starPath(100, 16, 2.6)} fill={GOLD} />
      <Path d={starPath(18, 60, 2.4)} fill={GOLD} />
    </G>
  );
}

/** Two little Z's drifting up from the helmet. */
function Zzz() {
  const z = (x: number, y: number, s: number) => `M${x} ${y} h${s} l${-s} ${s} h${s}`;
  return (
    <G>
      <Path d={z(92, 12, 6.5)} stroke="#C9C9D1" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d={z(102, 0, 4.5)} stroke="#C9C9D1" strokeOpacity={0.7} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </G>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  bubbleText: {
    color: '#0B0B0C',
    fontFamily: Font.bodyBold,
    fontSize: 12,
  },
  avatarClip: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  sparkles: {
    position: 'absolute',
  },
  chip: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    paddingHorizontal: 3,
    borderWidth: 2,
    borderColor: '#0B0B0C',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
