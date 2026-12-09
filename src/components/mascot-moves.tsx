// Plain drawing functions: a move's frames are recorded by calling them outside React (see svg-picture.ts).
'use no memo';

import type { ReactNode } from 'react';
import { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

import {
  OUTLINE,
  REST_L,
  REST_R,
  SHOULDER_L,
  SHOULDER_R,
  STROKE,
  armJoints,
  line,
  type ArmAngles,
  type BodyStyle,
  type Costume,
  type Ctx,
  type Face,
  type MoveFrame,
} from './mascot-kit';

/**
 * The mascot's poses, its arms, and what a signature move draws on each of its frames. Kept apart
 * from mascot.tsx, and free of React hooks, so a move can be drawn ahead of time (see
 * mascot-canvas.native.tsx) as well as rendered live.
 */

export type Pose = 'stand' | 'wave' | 'cheer' | 'think';

export const POSES: Record<Pose, { left: ArmAngles; right: ArmAngles }> = {
  stand: { left: REST_L, right: REST_R },
  wave: { left: REST_L, right: [-112, -160] },
  cheer: { left: [128, 158], right: [-128, -158] },
  think: { left: REST_L, right: [-118, 165] },
};

/** Arm angles: the move's frame, else the pose, else what the costume rests in. */
export function armsFor(pose: Pose, costume: Costume, frame: MoveFrame, waving: boolean): [ArmAngles, ArmAngles] {
  const base = POSES[pose];
  const left = frame.left ?? (pose === 'cheer' ? base.left : (costume.rest?.left ?? base.left));
  const right = frame.right ?? (pose === 'stand' ? (costume.rest?.right ?? base.right) : base.right);
  return [left, waving ? [right[0], -135] : right];
}

export function ctxFor(a: number | null, uid: string, left: ArmAngles, right: ArmAngles): Ctx {
  const lj = armJoints(SHOULDER_L, left);
  const rj = armJoints(SHOULDER_R, right);
  return { a, uid, hands: { left: { at: lj.hand, angle: left[1] }, right: { at: rj.hand, angle: right[1] } } };
}

/** The parts of a move drawn apart from the body: behind it (capes, wings, jetpacks) or over it (hat, arms, props, effects). */
export type MovePart = 'back' | 'over';

/** What `part` of the costume's move looks like at point `a` (0 → 1) of it. `uid` prefixes the drawing's gradient ids. */
export function drawMove(part: MovePart, a: number, uid: string, costume: Costume, pose: Pose, face: Face): ReactNode {
  const [left, right] = armsFor(pose, costume, costume.move.frame(a), false);
  const ctx = ctxFor(a, uid, left, right);
  if (part === 'back') return costume.back?.(ctx) ?? null;
  const body = costume.body;
  return (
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
  );
}

/** How many frames a move of `duration` ms is drawn in at `fps`: the first at its start, the last at its end. */
export const frameCount = (duration: number, fps: number) => Math.max(2, Math.round((duration / 1000) * fps) + 1);

/**
 * The whole body's shift, tilt and scale on each of a move's `count` frames, four numbers a frame
 * (dx, dy, rot, scale), so the UI thread can play it without calling back into the costume.
 */
export function moveSamples(move: Costume['move'], count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const f = move.frame(i / (count - 1));
    out.push(f.dx ?? 0, f.dy ?? 0, f.rot ?? 0, f.scale ?? 1);
  }
  return out;
}

export function MetalGradient({ uid, cloth }: { uid: string; cloth: BodyStyle['cloth'] }) {
  return (
    <LinearGradient id={`${uid}metal`} x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0" stopColor={cloth.light} />
      <Stop offset="0.45" stopColor={cloth.fill} />
      <Stop offset="1" stopColor={cloth.deep} />
    </LinearGradient>
  );
}

/** Plates over the shoulders, for armor. */
export function Pauldrons({ uid }: { uid: string }) {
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
export function Arm({ shoulder, angles, body, prop, upright }: { shoulder: [number, number]; angles: ArmAngles; body: BodyStyle; prop?: ReactNode; upright?: boolean }) {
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

/** Two little Z's drifting up from the helmet. */
export function Zzz() {
  const z = (x: number, y: number, s: number) => `M${x} ${y} h${s} l${-s} ${s} h${s}`;
  return (
    <G>
      <Path d={z(92, 12, 6.5)} stroke="#C9C9D1" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d={z(102, 0, 4.5)} stroke="#C9C9D1" strokeOpacity={0.7} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </G>
  );
}
