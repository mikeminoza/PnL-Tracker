// Plain drawing functions: a move's frames are recorded by calling them outside React (see svg-picture.ts).
'use no memo';

import type { ReactNode } from 'react';
import { G } from 'react-native-svg';

import type { Mood } from '@/lib/game';

/**
 * Shared pieces for drawing the mascot (mascot.tsx) and its costumes (costumes.tsx): colours,
 * small path helpers, the costume type, and easing for the signature moves.
 *
 * Coordinates are in a 120-wide box: the helmet spans x 22–98, y 14–82 with the visor at
 * x 31–89, y 26–70; the torso x 29–91, y 84–125; shoulders sit at (33, 90) and (87, 90); stubby
 * legs reach y 138. The sprout grows up from (60, 15).
 */

export const OUTLINE = '#15151A';
export const STROKE = 2.8;
export const INNER = 1.4;
export const LIMBS = '#4E4F59';
export const GOLD = '#F5C84A';
export const PINK = '#FF8FB1';
export const GREEN = '#2FD27F';
export const RED = '#E5484D';
export const WHITE = '#F7F8FC';

export const line = { stroke: OUTLINE, strokeWidth: STROKE, strokeLinejoin: 'round' as const };
export const thin = { stroke: OUTLINE, strokeWidth: INNER, strokeLinejoin: 'round' as const };

export const SHOULDER_L: Point = [33, 90];
export const SHOULDER_R: Point = [87, 90];

export type Point = [number, number];

/** A rectangle of the drawing, in its own units. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** [upper arm, forearm] in degrees: 0 points straight down, positive turns clockwise on screen. */
export type ArmAngles = [number, number];

export const REST_L: ArmAngles = [14, 6];
export const REST_R: ArmAngles = [-14, -6];

/** Every face the mascot can make: the day's moods plus a wink and starry eyes for celebrations. */
export type Face = Mood | 'wink' | 'starry';

/** A mirrored copy of the left-hand version of a part. */
export function Mirror({ children }: { children: ReactNode }) {
  return <G transform="translate(120 0) scale(-1 1)">{children}</G>;
}

/** A four-pointed star centred on (x, y). */
export function starPath(x: number, y: number, r: number, k = r * 0.32) {
  return `M${x} ${y - r} L${x + k} ${y - k} L${x + r} ${y} L${x + k} ${y + k} L${x} ${y + r} L${x - k} ${y + k} L${x - r} ${y} L${x - k} ${y - k} Z`;
}

/** A five-pointed star centred on (x, y). */
export function star5Path(x: number, y: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(x + Math.cos(a) * rr).toFixed(2)} ${(y + Math.sin(a) * rr).toFixed(2)}`);
  }
  return `M${pts.join(' L')} Z`;
}

/** A heart centred on (x, y), `s` wide. */
export function heartPath(x: number, y: number, s: number) {
  const h = s / 2;
  return `M${x} ${y + h * 0.9} C${x - s * 0.9} ${y + h * 0.1} ${x - h * 0.9} ${y - h * 1.1} ${x} ${y - h * 0.35} C${x + h * 0.9} ${y - h * 1.1} ${x + s * 0.9} ${y + h * 0.1} ${x} ${y + h * 0.9} Z`;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
/** The point `length` away from (x, y) in the direction of `angle` (0 = down, clockwise). */
export const reach = (x: number, y: number, angle: number, length: number): Point => [x - Math.sin(rad(angle)) * length, y + Math.cos(rad(angle)) * length];

/** Elbow, cuff and glove centre for an arm, matching Arm in mascot.tsx. */
export function armJoints(shoulder: Point, angles: ArmAngles) {
  const elbow = reach(shoulder[0], shoulder[1], angles[0], 11);
  const cuff = reach(elbow[0], elbow[1], angles[1], 10);
  const hand = reach(cuff[0], cuff[1], angles[1], 4.5);
  return { elbow, cuff, hand };
}

// ---------------------------------------------------------------------------------------------
// Easing for the signature moves. `a` runs 0 → 1 over a move.

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** 0 → 1 as `a` goes from `from` to `to`. */
export const seg = (a: number, from: number, to: number) => clamp01((a - from) / (to - from));
export const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
export const lerp = (x: number, y: number, k: number) => x + (y - x) * k;
/** 0 → 1 → 0, a smooth bump. */
export const bell = (k: number) => Math.sin(Math.PI * clamp01(k));

/** Arm angles keyframed over a move: [time, angles] pairs, eased between. */
export function keys(a: number, frames: [number, ArmAngles][]): ArmAngles {
  if (a <= frames[0][0]) return frames[0][1];
  for (let i = 1; i < frames.length; i++) {
    const [t1, v1] = frames[i];
    const [t0, v0] = frames[i - 1];
    if (a <= t1) {
      const k = ease((a - t0) / (t1 - t0 || 1));
      return [lerp(v0[0], v1[0], k), lerp(v0[1], v1[1], k)];
    }
  }
  return frames[frames.length - 1][1];
}

// ---------------------------------------------------------------------------------------------
// Costumes

export interface Cloth {
  light: string;
  fill: string;
  shade: string;
  deep: string;
}

export type NeckStyle = 'hood' | 'ring' | 'collar' | 'wrap' | 'robeHood' | 'gorget' | 'fur' | 'bandana' | 'ermine' | 'none';

export interface BodyStyle {
  cloth: Cloth;
  sleeve: { light: string; fill: string; cuff: string };
  hand: string;
  legs: [string, string];
  boots: string;
  neck: NeckStyle;
  /** 'robe' reaches the floor; 'sheet' is a floating ghost sheet with no feet. */
  shape?: 'torso' | 'robe' | 'sheet';
  /** Metal sheen on the torso, for armor. */
  metal?: boolean;
  elbow?: string;
  pauldrons?: boolean;
}

export interface VisorColors {
  top: string;
  bottom: string;
  glow: string;
  reflect: string;
}

/** Where things are right now, for drawing pieces that move. `a` is the move's progress, or null when idle. */
export interface Ctx {
  a: number | null;
  uid: string;
  /** Glove centres and forearm angles, in the mascot's own coordinates. */
  hands: { left: { at: Point; angle: number }; right: { at: Point; angle: number } };
}

/** One frame of a signature move. Arms not given keep their resting angles. */
export interface MoveFrame {
  left?: ArmAngles;
  right?: ArmAngles;
  /** Whole-body shift, tilt (degrees, around the feet) and scale. */
  dx?: number;
  dy?: number;
  rot?: number;
  scale?: number;
}

export interface Costume {
  body: BodyStyle;
  visor: VisorColors;
  /** What it says when tapped. */
  line: string;
  /** Resting arm angles, when the costume holds something (a guitar, a shield). */
  rest?: { left?: ArmAngles; right?: ArmAngles };
  /** Printed on the torso, clipped to it. */
  details?: (c: Cloth) => ReactNode;
  /** On top of the torso: logos, ties, belts, a guitar. Drawn under the arms. */
  front?: (ctx: Ctx) => ReactNode;
  /** Behind everything: capes, wings, tails, jetpacks. */
  back?: (ctx: Ctx) => ReactNode;
  /** On the helmet. Also shown on the round avatar. */
  head?: (ctx: Ctx) => ReactNode;
  /** Over the visor and eyes. Also shown on the round avatar. */
  face?: (ctx: Ctx) => ReactNode;
  /** Held in a hand, drawn in the glove's frame: origin at the glove, +y along the forearm. */
  hold?: { left?: (ctx: Ctx) => ReactNode; right?: (ctx: Ctx) => ReactNode };
  /** Held upright instead of along the forearm (a mug, a shield, a flask). */
  upright?: { left?: boolean; right?: boolean };
  move: {
    duration: number;
    face?: Face;
    frame: (a: number) => MoveFrame;
    /** Sparks, trails and flying things, drawn in the mascot's coordinates on top of it. */
    effect?: (a: number, ctx: Ctx) => ReactNode;
  };
}
