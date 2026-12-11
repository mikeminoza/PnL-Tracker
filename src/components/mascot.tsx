import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { sproutStage, type Look, type Outfit } from '@/lib/game';
import { useAppInFront, useLiteMotion, useReduceMotion } from '@/lib/motion';
import { Font } from '@/lib/theme';

import { COSTUMES } from './costumes';
import { FrameLayer, RECORDS, loadRecorder, newFrameCache, recordFrame, type Frame } from './mascot-canvas';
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
  line,
  starPath,
  type ArmAngles,
  type BodyStyle,
  type Box,
  type Costume,
  type Ctx,
  type Face,
  type MoveFrame,
  type VisorColors,
} from './mascot-kit';
import { Arm, MetalGradient, Pauldrons, Zzz, armsFor, ctxFor, drawMove, frameCount, moveSamples, type MovePart, type Pose } from './mascot-moves';

export type { Face } from './mascot-kit';
export type { Pose } from './mascot-moves';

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
const VIEW: Record<'full' | 'head', Box> = {
  full: { x: 0, y: -44, w: 120, h: 188 },
  head: { x: 8, y: -18, w: 104, h: 104 },
};
const box = (v: Box) => `${v.x} ${v.y} ${v.w} ${v.h}`;

/** The visor and what's worn over it, with room for a beard and the worried sweat drop. */
const FACE_BOX: Box = { x: 16, y: 10, w: 90, h: 90 };
/** The sprout at its biggest (drawn at 1.3× around the base of its stem), with its flower and star. */
const SPROUT_BOX: Box = { x: 30, y: -22, w: 60, h: 40 };

/** The part of `part` inside `view`. */
function within(part: Box, view: Box): Box {
  const x = Math.max(part.x, view.x);
  const y = Math.max(part.y, view.y);
  return { x, y, w: Math.min(part.x + part.w, view.x + view.w) - x, h: Math.min(part.y + part.h, view.y + view.h) - y };
}

/** A point of the drawing as a transform origin for a view covering `part`. */
const pivot = (part: Box, x: number, y: number) => `${((x - part.x) / part.w) * 100}% ${((y - part.y) / part.h) * 100}%`;

/** A hand raised to wave or scratch the helmet comes in front of the helmet, so it can move without redrawing the figure. */
const rightArmInFront = (pose: Pose) => pose === 'wave' || pose === 'think';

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
   * (see useLiteMotion). Screens pass false while they're hidden.
   */
  animate?: boolean;
  /** Tapping plays the costume's move and it says its line. */
  interactive?: boolean;
  /** Changing this plays the costume's move (also on first show, when given). */
  playKey?: string | number;
  /** Play the costume's move every few seconds while animated. */
  idleMoves?: boolean;
  /** Freeze the costume's move at this point (0 to 1), for still previews. The figure is then still. */
  moveAt?: number;
  /** 0 to 1: how far the sprout has grown in, for the opening animation. A shared value animates it without redrawing the figure. */
  grow?: number | SharedValue<number>;
  /** A soft light behind the full figure, usually the rank tier's colour. */
  glow?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A figure that can't move (a costume preview, a list avatar, one frozen partway through its move,
 * anything under Reduce Motion) is a plain memoized drawing without the animation machinery, so a
 * screen full of them stays cheap and they only redraw when what they show changes. Anything
 * that can move is the live figure.
 */
export const Mascot = memo(function Mascot(props: MascotProps) {
  const reduce = useReduceMotion();
  const { animate = false, interactive = false, playKey, grow = 1, moveAt } = props;
  const still = moveAt !== undefined || (!interactive && typeof grow === 'number' && (reduce || (!animate && playKey === undefined)));
  if (!still) return <LiveMascot {...props} />;
  return (
    <MascotStill
      outfit={props.look.outfit}
      level={props.level}
      mood={props.mood}
      pose={props.pose}
      variant={props.variant}
      size={props.size}
      moveAt={moveAt}
      grow={typeof grow === 'number' ? grow : 1}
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
          <Still uid={uid} costume={costume} full={full} face={face} glance={0} left={left} right={right} frontArm={frozenAt === null && rightArmInFront(pose)} a={frozenAt} />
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
  grow = 1,
  glow,
  style,
}: MascotProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reduce = useReduceMotion();
  const inFront = useAppInFront();
  const live = animate && !reduce && inFront;
  // On a low-end phone (or with lighter animations chosen) the figure keeps still between moves:
  // blinks, but no bounce, sway, waves or glances, and its moves are recorded at fewer frames a second.
  const lite = useLiteMotion();
  const lively = live && !lite;
  const fps = moveFps(lite);
  const full = variant === 'full';
  const view = VIEW[variant];
  const unit = size / view.w;
  const height = view.h * unit;
  const costume = COSTUMES[look.outfit];
  const stage = sproutStage(level);

  // The face a move makes, and its frames, recorded ahead of time on phones (see useMoveFrames).
  const moveFace: Face = costume.move.face ?? mood;
  const frames = useMoveFrames(full && !reduce, look.outfit, pose, moveFace, fps);
  const motion = useMove(full && live, costume.move, playKey, full && lively && idleMoves ? 7500 : null, frames !== null);
  const moving = motion.moving;
  const face: Face = moving ? moveFace : mood;
  // The body's shift, tilt and scale through the move, sampled on the same frames.
  const samples = useMemo(() => moveSamples(costume.move, frameCount(costume.move.duration, fps)), [costume, fps]);
  const { beat, glance, beatFace } = useIdleBeats(live && !moving, mood, !lite);
  const frontArm = full && rightArmInFront(pose);
  // The waving hand's two drawings stay (hidden) through a move, so it ending redraws nothing.
  const waveHand = lively && frontArm && pose === 'wave';
  const waveOut = useWave(waveHand && !moving);

  const [speech, setSpeech] = useState<string | null>(null);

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
  // The move's shift, tilt and scale, pivoting at the feet, also as a view: read on the UI thread
  // from the samples for the move's progress, eased between them.
  const { progress, active } = motion;
  const shiftStyle = useAnimatedStyle(() => {
    if (!active.get()) return { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }, { scale: 1 }] };
    const last = samples.length / 4 - 1;
    const at = Math.min(1, Math.max(0, progress.get())) * last;
    const i = Math.min(last - 1, Math.floor(at));
    const t = at - i;
    const dx = samples[i * 4] + (samples[i * 4 + 4] - samples[i * 4]) * t;
    const dy = samples[i * 4 + 1] + (samples[i * 4 + 5] - samples[i * 4 + 1]) * t;
    const rot = samples[i * 4 + 2] + (samples[i * 4 + 6] - samples[i * 4 + 2]) * t;
    const s = samples[i * 4 + 3] + (samples[i * 4 + 7] - samples[i * 4 + 3]) * t;
    return { transform: [{ translateX: dx * unit }, { translateY: dy * unit }, { rotate: `${rot}deg` }, { scale: s }] };
  }, [unit, samples]);
  // Blinks and winks swap the eyes for the beat's face; a glance slides both.
  const eyesStyle = useAnimatedStyle(() => ({ opacity: 1 - beat.get(), transform: [{ translateX: glance.get() * 2.6 * unit }] }), [unit]);
  const beatStyle = useAnimatedStyle(() => ({ opacity: beat.get(), transform: [{ translateX: glance.get() * 2.6 * unit }] }), [unit]);
  // A wave swaps the raised hand between two drawings of it.
  const armInStyle = useAnimatedStyle(() => ({ opacity: 1 - waveOut.get() }));
  const armOutStyle = useAnimatedStyle(() => ({ opacity: waveOut.get() }));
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

  const [left, right] = armsFor(pose, costume, NO_FRAME, false);
  const canvas = { width: size, height, viewBox: box(view) };
  const draw = (part: MovePart, a: number) => drawMove(part, a, uid, costume, pose, moveFace);
  const layer = { frames, moving, progress, draw, canvas };
  const faceBox = within(FACE_BOX, view);
  const sproutBox = within(SPROUT_BOX, view);
  // What sits over the face at rest. While a move plays, its own layer draws the hat, the arms
  // and the Z's, and this one is hidden rather than removed, so it ending redraws nothing.
  const top = !!costume.head || (frontArm && !waveHand) || mood === 'excited' || mood === 'starry' || mood === 'sleepy';
  const hideAtRest = moving ? styles.hidden : null;

  const figure = (
    <Animated.View style={[{ width: size, height }, bodyStyle]}>
      {/* The glow and the shadow stay put while the figure moves. */}
      {full && (
        <Svg {...canvas} style={StyleSheet.absoluteFill}>
          <Backdrop uid={uid} body={costume.body} glow={glow} />
        </Svg>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: at(60, 138) }, shiftStyle]}>
        {costume.back && <MoveLayer part="back" {...layer} />}
        {/* The body at rest, and (while the figure can move) the bare body a move plays over:
            torso, neck and helmet. Both stay drawn and swap by opacity, so a move starting or
            ending redraws neither. */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, hideAtRest]}>
          <Svg {...canvas}>
            <BodyDefs uid={uid} costume={costume} full={full} />
            <UnderFace uid={uid} costume={costume} full={full} moving={false} left={left} right={right} frontArm={frontArm} />
          </Svg>
        </View>
        {full && live && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, !moving && styles.hidden]}>
            <Svg {...canvas}>
              <BodyDefs uid={uid} costume={costume} full={full} />
              <UnderFace uid={uid} costume={costume} full={full} moving left={left} right={right} frontArm={frontArm} />
            </Svg>
          </View>
        )}
        <Patch part={faceBox} view={view} unit={unit} style={eyesStyle}>
          <Eyes uid={`${uid}e`} visor={costume.visor} face={face} />
        </Patch>
        {/* Kept while a tab is hidden too, so coming back to it redraws nothing. */}
        {beatFace && (
          <Patch part={faceBox} view={view} unit={unit} style={beatStyle}>
            <Eyes uid={`${uid}b`} visor={costume.visor} face={beatFace} />
          </Patch>
        )}
        {costume.face && (
          <Patch part={faceBox} view={view} unit={unit}>
            <Defs>
              <HelmetClip id={`${uid}mhelmetClip`} />
            </Defs>
            {costume.face(ctxFor(moving ? 0 : null, `${uid}m`, left, right))}
          </Patch>
        )}
        <MoveLayer part="over" {...layer} />
        {top && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, hideAtRest]}>
            <Svg {...canvas}>
              <OverFace uid={uid} costume={costume} face={mood} left={left} right={right} frontArm={frontArm && !waveHand} />
            </Svg>
          </View>
        )}
        {waveHand && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, hideAtRest]}>
            <RaisedArm style={armInStyle} canvas={canvas} uid={uid} costume={costume} left={left} right={right} />
            <RaisedArm style={armOutStyle} canvas={canvas} uid={uid} costume={costume} left={left} right={[right[0], -135]} />
          </View>
        )}
        <Patch part={sproutBox} view={view} unit={unit} style={[{ transformOrigin: pivot(sproutBox, 60, 15) }, sproutStyle]}>
          <Sprout uid={uid} stage={stage} grow={1} />
        </Patch>
      </Animated.View>
    </Animated.View>
  );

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
  const reduce = useReduceMotion();
  const inFront = useAppInFront();
  const chip = Math.max(16, Math.round(size * 0.36));
  const inset = Math.max(2, size * 0.06);

  const spin = useSharedValue(0);
  const lite = useLiteMotion();
  const spinning = tier.legend && !reduce && !lite && inFront;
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

/** How many frames a second a move is recorded in: fewer for lighter motion, as low-end phones record slower and have less memory to keep them in. */
const moveFps = (lite: boolean) => (lite ? 30 : 60);

/** A move's recorded frames: what's behind the body (when the costume has anything there) and what's over it. */
interface MoveFrames {
  back: Frame[] | null;
  over: Frame[];
}

/**
 * What a figure's move layers draw from: its recorded frames; 'svg' to draw the move live with
 * react-native-svg instead (on the web, or if it couldn't be recorded); null while it's recorded.
 */
type MoveSource = MoveFrames | 'svg' | null;

interface Recording {
  promise: Promise<MoveFrames | null>;
  /** Set once it's done: the frames, or null if the drawing couldn't be recorded. */
  done?: { frames: MoveFrames | null };
}

/** Recordings by costume, pose and face, shared by every figure. The few used last are kept. */
const recordings = new Map<string, Recording>();
const RECORDINGS_KEPT = 4;

/** How long one slice of recording may run before the JS thread gets a frame back. */
const RECORD_SLICE_MS = 6;

const recordingKey = (outfit: Outfit, pose: Pose, face: Face, fps: number) => `${outfit}|${pose}|${face === 'sleepy' ? 'zzz' : ''}|${fps}`;

/**
 * Records every frame of a costume's move in a pose, a slice at a time between frames so the app
 * stays responsive: a fraction of a second of drawing on a phone, once per costume and pose.
 */
function recordMove(outfit: Outfit, pose: Pose, face: Face, fps: number): Recording {
  const key = recordingKey(outfit, pose, face, fps);
  const hit = recordings.get(key);
  if (hit) {
    recordings.delete(key);
    recordings.set(key, hit);
    return hit;
  }
  const costume = COSTUMES[outfit];
  const count = frameCount(costume.move.duration, fps);
  const recording: Recording = {
    promise: new Promise((resolve) => {
      const cache = newFrameCache();
      const back: Frame[] = [];
      const over: Frame[] = [];
      let i = 0;
      const slice = () => {
        const until = Date.now() + RECORD_SLICE_MS;
        try {
          while (i < count && Date.now() < until) {
            const a = i / (count - 1);
            if (costume.back) back.push(recordFrame(drawMove('back', a, 'm', costume, pose, face), VIEW.full, cache));
            over.push(recordFrame(drawMove('over', a, 'm', costume, pose, face), VIEW.full, cache));
            i += 1;
          }
        } catch (error) {
          if (__DEV__) console.warn(`Couldn't record the ${outfit} move; drawing it live instead.`, error);
          recording.done = { frames: null };
          resolve(null);
          return;
        }
        if (i < count) {
          setTimeout(slice, 0);
          return;
        }
        const frames: MoveFrames = { back: costume.back ? back : null, over };
        recording.done = { frames };
        resolve(frames);
      };
      // Skia loads with the first recording, not with the app.
      void loadRecorder().then((loaded) => {
        if (loaded) {
          setTimeout(slice, 0);
          return;
        }
        recording.done = { frames: null };
        resolve(null);
      });
    }),
  };
  recordings.set(key, recording);
  for (const old of recordings.keys()) {
    if (recordings.size <= RECORDINGS_KEPT) break;
    recordings.delete(old);
  }
  return recording;
}

/**
 * Where a figure's move is drawn from (see MoveSource). Phones record the frames once the figure
 * can move, so they're ready before its first move; until then this is null.
 */
function useMoveFrames(on: boolean, outfit: Outfit, pose: Pose, face: Face, fps: number): MoveSource {
  const key = recordingKey(outfit, pose, face, fps);
  const [recorded, setRecorded] = useState<{ key: string; frames: MoveFrames | null } | null>(null);
  useEffect(() => {
    if (!on || !RECORDS) return;
    let current = true;
    void recordMove(outfit, pose, face, fps).promise.then((frames) => {
      if (current) setRecorded({ key, frames });
    });
    return () => {
      current = false;
    };
  }, [on, key, outfit, pose, face, fps]);
  if (!RECORDS) return 'svg';
  // A recording already done (another figure's, or this one's before a costume change) is used at once.
  const done = recorded?.key === key ? recorded : recordings.get(key)?.done;
  if (!done) return null;
  return done.frames ?? 'svg';
}

/**
 * Whether a move is playing, kept outside React state: plays start and stop from effects, timers
 * and the end of the UI thread's animation, and the mascot re-renders only when it changes.
 */
class Playing {
  private on = false;
  private listeners = new Set<() => void>();
  get = () => this.on;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    this.listeners.forEach((listener) => listener());
  }
}

/**
 * Plays a costume's move: `progress` runs 0 → 1 over its duration on the UI thread, and `active`
 * is true from its start to its end. Plays when `playKey` changes (and on first show when given),
 * every `idleEvery` ms, or when asked; a play asked for before the frames are `ready` starts as
 * soon as they are.
 *
 * Only the start and the end re-render the mascot. In between, the UI thread reads the progress
 * for the body's shift and for the frame to show, and the JS thread isn't involved at all.
 */
function useMove(enabled: boolean, move: Costume['move'], playKey: unknown, idleEvery: number | null, ready: boolean) {
  const progress = useSharedValue(0);
  const active = useSharedValue(false);
  const [playing] = useState(() => new Playing());
  const moving = useSyncExternalStore(playing.subscribe, playing.get, playing.get);
  // The costume can change while a move plays (picking a costume plays its move), so a play reads the latest.
  const current = useRef(move);
  useEffect(() => {
    current.current = move;
  });
  // Plays are counted, so the end of one that was cut short doesn't end the next.
  const plays = useRef(0);
  const waiting = useRef(false);

  const finish = useCallback(
    (play: number) => {
      if (play !== plays.current) return;
      active.set(false);
      playing.set(false);
    },
    [active, playing],
  );

  const halt = useCallback(() => {
    plays.current += 1;
    cancelAnimation(progress);
    active.set(false);
    playing.set(false);
  }, [progress, active, playing]);

  const start = useCallback(() => {
    waiting.current = false;
    plays.current += 1;
    const play = plays.current;
    cancelAnimation(progress);
    progress.set(0);
    active.set(true);
    playing.set(true);
    progress.set(
      withTiming(1, { duration: current.current.duration, easing: Easing.linear }, (finished) => {
        if (finished) scheduleOnRN(finish, play);
      }),
    );
  }, [progress, active, playing, finish]);

  const play = useCallback(() => {
    if (!enabled) return;
    if (ready) start();
    else waiting.current = true;
  }, [enabled, ready, start]);

  useEffect(() => () => cancelAnimation(progress), [progress]);
  useEffect(() => {
    if (enabled) return;
    waiting.current = false;
    halt();
  }, [enabled, halt]);
  // New frames are on their way (another costume or pose): what was playing stops, and a play that waited for them starts.
  useEffect(() => {
    if (!ready) halt();
    else if (waiting.current && enabled) start();
  }, [ready, enabled, halt, start]);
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
  return { progress, active, moving: enabled && moving, play };
}

/**
 * Idle beats: a quick blink every few seconds, a slower wink now and then when happy, and an
 * occasional glance to the side (open eyes only, when `glances`). The beat's face is drawn ahead
 * of time in a layer of its own: a beat shows it over the eyes for a moment, and a glance slides
 * both, so neither redraws anything. Returns that face (null when the mood has no beat) and
 * shared values: `beat` is 1 while it shows, `glance` is −1, 0 or 1.
 */
function useIdleBeats(on: boolean, mood: Face, glances: boolean) {
  const beat = useSharedValue(0);
  const glance = useSharedValue(0);
  const opensEyes = mood === 'calm' || mood === 'worried' || mood === 'focused';
  const winks = mood === 'happy';
  const beatFace: Face | 'blink' | null = winks ? 'wink' : opensEyes ? 'blink' : null;
  const beating = on && beatFace !== null;
  const glancing = on && opensEyes && glances;
  useEffect(() => {
    if (!beating) return;
    let reset: ReturnType<typeof setTimeout>;
    const timer = setInterval(
      () => {
        beat.set(1);
        reset = setTimeout(() => beat.set(0), winks ? 650 : 140);
      },
      winks ? 5200 : 3800,
    );
    return () => {
      clearInterval(timer);
      clearTimeout(reset);
      beat.set(0);
    };
  }, [beating, winks, beat]);
  useEffect(() => {
    if (!glancing) return;
    let back: ReturnType<typeof setTimeout>;
    let side = 1;
    const timer = setInterval(() => {
      side = -side;
      glance.set(side);
      back = setTimeout(() => glance.set(0), 900);
    }, 6100);
    return () => {
      clearInterval(timer);
      clearTimeout(back);
      glance.set(0);
    };
  }, [glancing, glance]);
  return { beat, glance, beatFace };
}

/** A burst of three quick waves every few seconds. The shared value is 1 while the hand is swung out. */
function useWave(on: boolean): SharedValue<number> {
  const out = useSharedValue(0);
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout>;
    let flips = 0;
    const flip = () => {
      flips += 1;
      out.set(flips % 2);
      timer = setTimeout(flips < 6 ? flip : rest, 170);
    };
    const rest = () => {
      out.set(0);
      flips = 0;
      timer = setTimeout(flip, 3600);
    };
    timer = setTimeout(flip, 250);
    return () => {
      clearTimeout(timer);
      out.set(0);
    };
  }, [on, out]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Drawing in layers
//
// react-native-svg redraws a whole <Svg> whenever anything inside it changes (on Android, into a
// fresh bitmap, in software), so a live figure is drawn in layers that are drawn once and then
// moved, swapped or hidden as views, and a move's moving parts are recorded ahead of time:
//
//   backdrop (glow, shadow)                      never redrawn; stays put during a move
//   └ view moved by the body's shift             a transform on the UI thread, no redraw
//     ├ back layer: cape, wings, tail…           the move's recorded frames, shown during one
//     ├ body: back pieces, torso, arms behind    redrawn when the pose or costume changes;
//     │   the helmet, neck, helmet               hidden during a move
//     ├ bare body: torso, neck, helmet           drawn while the figure can move, shown during one
//     ├ eyes (a patch over the visor)            a glance slides it; redrawn when the mood changes
//     ├ blink or wink (same patch)               drawn once, shown for a moment by each beat
//     ├ mask, glasses, beard (same patch)        the costume's face piece
//     ├ over layer: hat, arms, props, effects    the move's recorded frames, shown during one
//     ├ hat, a raised hand, sparkles, Z's        at rest; hidden during a move
//     ├ the waving hand, in and out              two drawings, a wave swaps them; hidden during a move
//     └ sprout (a patch of its own)              sways and grows as a view
//
// On a phone a move redraws nothing on the JS thread: the UI thread picks the recorded frame for
// its progress and the GPU draws it (mascot-canvas.native.tsx). On the web, or if a costume's
// move can't be recorded, the move layers are drawn live with react-native-svg instead.
// Costume previews and other figures that never move are one drawing (Still).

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

const NO_FRAME: MoveFrame = {};

type LayerStyle = ComponentProps<typeof Animated.View>['style'];

/** An <Svg> of just `part` of the drawing, placed where that part sits, so redrawing it fills a smaller bitmap. */
function Patch({ part, view, unit, style, children }: { part: Box; view: Box; unit: number; style?: LayerStyle; children: ReactNode }) {
  const width = part.w * unit;
  const height = part.h * unit;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: (part.x - view.x) * unit, top: (part.y - view.y) * unit, width, height }, style]}>
      <Svg width={width} height={height} viewBox={box(part)}>
        {children}
      </Svg>
    </Animated.View>
  );
}

/**
 * Everything under the face: back pieces, torso, the arms that sit behind the helmet, neck and
 * helmet. While a move plays, just the torso, neck and helmet: the rest moves in layers around it.
 */
function UnderFace({
  uid,
  costume,
  full,
  moving,
  left,
  right,
  frontArm,
}: {
  uid: string;
  costume: Costume;
  full: boolean;
  moving: boolean;
  left: ArmAngles;
  right: ArmAngles;
  frontArm: boolean;
}) {
  const body = costume.body;
  // During a move any progress will do: torso pieces only check whether one is playing (a sheathed sword leaves the belt).
  const ctx = moving ? ctxFor(0, uid, REST_L, REST_R) : ctxFor(null, uid, left, right);
  return (
    <>
      {full && !moving && costume.back?.(ctx)}
      {full && <Torso uid={uid} costume={costume} ctx={ctx} />}
      {full && !moving && <Arm shoulder={SHOULDER_L} angles={left} body={body} prop={costume.hold?.left?.(ctx)} upright={costume.upright?.left} />}
      {full && !moving && !frontArm && <Arm shoulder={SHOULDER_R} angles={right} body={body} prop={costume.hold?.right?.(ctx)} upright={costume.upright?.right} />}
      {full && !moving && body.pauldrons && <Pauldrons uid={uid} />}
      <Neck uid={uid} body={body} />
      <Helmet uid={uid} visor={costume.visor} />
    </>
  );
}

/** The eyes' glow and the face on the visor, with their own gradient (`uid` is this drawing's own). */
function Eyes({ uid, visor, face }: { uid: string; visor: VisorColors; face: Face | 'blink' }) {
  return (
    <>
      <Defs>
        <EyeGradient id={`${uid}eye`} visor={visor} />
      </Defs>
      <EyeGlow uid={uid} face={face} />
      <FaceParts face={face} />
    </>
  );
}

/** At rest, what goes over the face: the hat, a hand raised in front of the helmet (unless it's waving), sparkles and Z's. */
function OverFace({ uid, costume, face, left, right, frontArm }: { uid: string; costume: Costume; face: Face; left: ArmAngles; right: ArmAngles; frontArm: boolean }) {
  const ctx = ctxFor(null, uid, left, right);
  return (
    <>
      {costume.head?.(ctx)}
      {frontArm && <Arm shoulder={SHOULDER_R} angles={right} body={costume.body} prop={costume.hold?.right?.(ctx)} upright={costume.upright?.right} />}
      {(face === 'excited' || face === 'starry') && <Sparkles />}
      {face === 'sleepy' && <Zzz />}
    </>
  );
}

/** The waving hand at one end of its swing; a wave shows one drawing and hides the other. */
function RaisedArm({
  style,
  canvas,
  uid,
  costume,
  left,
  right,
}: {
  style: LayerStyle;
  canvas: LayerCanvas;
  uid: string;
  costume: Costume;
  left: ArmAngles;
  right: ArmAngles;
}) {
  const ctx = ctxFor(null, uid, left, right);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg {...canvas}>
        <Arm shoulder={SHOULDER_R} angles={right} body={costume.body} prop={costume.hold?.right?.(ctx)} upright={costume.upright?.right} />
      </Svg>
    </Animated.View>
  );
}

/** The size and view box of a full-size layer. */
type LayerCanvas = { width: number; height: number; viewBox: string };

/**
 * The moving parts behind the body (`back`) or in front of it (`over`) while a move plays. With
 * recorded frames it stays mounted, hidden between moves, so a move starting or ending mounts
 * nothing; drawn live, it's there only while the move plays.
 */
function MoveLayer({
  part,
  frames,
  moving,
  progress,
  draw,
  canvas,
}: {
  part: MovePart;
  frames: MoveSource;
  moving: boolean;
  progress: SharedValue<number>;
  draw: (part: MovePart, a: number) => ReactNode;
  canvas: LayerCanvas;
}) {
  if (frames === null) return null;
  if (frames === 'svg') return moving ? <LiveMoveLayer part={part} progress={progress} draw={draw} canvas={canvas} /> : null;
  const recorded = part === 'back' ? frames.back : frames.over;
  if (!recorded) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, !moving && styles.hidden]}>
      <FrameLayer frames={recorded} progress={progress} width={canvas.width} height={canvas.height} scale={canvas.width / VIEW.full.w} />
    </View>
  );
}

/** A move layer drawn live with react-native-svg, redrawn for each step of the move's progress. */
function LiveMoveLayer({ part, progress, draw, canvas }: { part: MovePart; progress: SharedValue<number>; draw: (part: MovePart, a: number) => ReactNode; canvas: LayerCanvas }) {
  const [a, setA] = useState(0);
  useAnimatedReaction(
    () => progress.get(),
    (now, before) => {
      if (now !== before) scheduleOnRN(setA, now);
    },
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg {...canvas}>{draw(part, a)}</Svg>
    </View>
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
      <EyeGradient id={`${uid}eye`} visor={visor} />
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
      <HelmetClip id={`${uid}helmetClip`} />
    </Defs>
  );
}

function EyeGradient({ id, visor }: { id: string; visor: VisorColors }) {
  return (
    <RadialGradient id={id} cx="50%" cy="50%" r="50%">
      <Stop offset="0" stopColor={visor.glow} stopOpacity={0.55} />
      <Stop offset="1" stopColor={visor.glow} stopOpacity={0} />
    </RadialGradient>
  );
}

/** The helmet's outline, for costume pieces drawn only on the helmet (a mask, an eye patch's strap). */
function HelmetClip({ id }: { id: string }) {
  return (
    <ClipPath id={id}>
      <Rect x={22} y={14} width={76} height={68} rx={33} />
    </ClipPath>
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

const styles = StyleSheet.create({
  hidden: {
    opacity: 0,
  },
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
