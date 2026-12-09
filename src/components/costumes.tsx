// Plain drawing functions: a move's frames are recorded by calling them outside React (see svg-picture.ts).
'use no memo';

import { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import type { Outfit } from '@/lib/game';

import {
  GOLD,
  GREEN,
  INNER,
  LIMBS,
  Mirror,
  OUTLINE,
  PINK,
  REST_L,
  REST_R,
  RED,
  SHOULDER_R,
  STROKE,
  armJoints,
  bell,
  ease,
  heartPath,
  keys,
  line,
  reach,
  seg,
  star5Path,
  starPath,
  thin,
  type ArmAngles,
  type BodyStyle,
  type Cloth,
  type Costume,
  type Ctx,
  type Point,
  type VisorColors,
} from './mascot-kit';

/**
 * The twenty costumes. Each is a complete set (body, hat, face piece, things on the back, a
 * prop in hand, a visor tint) with its own signature move: a samurai slashes, a wizard casts
 * sparkles, a chef flips a pancake. Moves are keyframed over `a` = 0 → 1 (see mascot-kit).
 */

const V: Record<string, VisorColors> = {
  night: { top: '#2A3042', bottom: '#08090D', glow: '#9BFFD0', reflect: GREEN },
  emerald: { top: '#11503A', bottom: '#03150E', glow: '#7DFFC0', reflect: '#3DFFA0' },
  ocean: { top: '#123A63', bottom: '#040E1B', glow: '#8FD8FF', reflect: '#4FB8FF' },
  plum: { top: '#47205C', bottom: '#12061A', glow: '#E7B6FF', reflect: '#C77DFF' },
  ember: { top: '#5C2612', bottom: '#160704', glow: '#FFC59A', reflect: '#FF8A4F' },
  gold: { top: '#5C4A12', bottom: '#1A1404', glow: '#FFE7A0', reflect: GOLD },
  rose: { top: '#5C1F3A', bottom: '#1A0710', glow: '#FFB8D9', reflect: PINK },
  ice: { top: '#2A4A63', bottom: '#0A1622', glow: '#C9F1FF', reflect: '#8FD8FF' },
};

/** A body in one cloth colour, with gloves, legs and boots. */
function suit(cloth: Cloth, over: Partial<BodyStyle> = {}): BodyStyle {
  return {
    cloth,
    sleeve: { light: cloth.light, fill: cloth.fill, cuff: cloth.shade },
    hand: LIMBS,
    legs: ['#5E5F6A', '#33343C'],
    boots: '#2B2C33',
    neck: 'hood',
    ...over,
  };
}

const WHITE_CLOTH: Cloth = { light: '#FFFFFF', fill: '#F4F5F9', shade: '#CDD0DB', deep: '#A9ACBD' };

// ---------------------------------------------------------------------------------------------
// Small shared pieces

const folds = (c: Cloth) => (
  <Path d="M35.5 96 Q39 102 37.5 109 M84.5 96 Q81 102 82.5 109" stroke={c.deep} strokeOpacity={0.45} strokeWidth={INNER} fill="none" strokeLinecap="round" />
);

function Belt({ y, color = '#4A3424', buckle = GOLD, height = 6 }: { y: number; color?: string; buckle?: string; height?: number }) {
  return (
    <G>
      <Rect x={24} y={y} width={72} height={height} fill={color} />
      <Path d={`M24 ${y} L96 ${y} M24 ${y + height} L96 ${y + height}`} stroke={OUTLINE} strokeOpacity={0.55} strokeWidth={1} />
      <Rect x={55} y={y - 1} width={10} height={height + 2} rx={1.5} fill={buckle} stroke={OUTLINE} strokeWidth={1.1} />
    </G>
  );
}

function ChartLogo({ color = '#1FBF6E' }: { color?: string }) {
  return (
    <G>
      <Path d="M46 114 L53 107 L58 111 L69 99.5" stroke={color} strokeOpacity={0.22} strokeWidth={8.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d="M46 114 L53 107 L58 111 L69 99.5" stroke={color} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Circle cx={70.5} cy={98} r={3.8} fill={color} />
      <Circle cx={69.5} cy={97} r={1.2} fill="#FFFFFF" fillOpacity={0.6} />
    </G>
  );
}

/** A headband across the helmet with two tails fluttering off the right side. */
function Headband({ color, a, plate }: { color: string; a: number | null; plate?: boolean }) {
  const flap = a === null ? 0 : Math.sin(a * Math.PI * 10) * 3;
  return (
    <G>
      <Path d={`M94 34 Q103 ${34 + flap} 111 ${30 + flap} L109 ${37 + flap} Q102 ${40 + flap} 95 38 Z`} fill={color} {...thin} />
      <Path d={`M94 37 Q101 ${44 - flap} 107 ${48 - flap} L102 ${50 - flap} Q97 ${46 - flap} 93 40 Z`} fill={color} {...thin} />
      <Path d="M24 36 Q60 12 96 36" stroke={OUTLINE} strokeWidth={9.5} fill="none" strokeLinecap="round" />
      <Path d="M24 36 Q60 12 96 36" stroke={color} strokeWidth={6.5} fill="none" strokeLinecap="round" />
      {plate ? (
        <G>
          <Rect x={51} y={17.5} width={18} height={8.5} rx={2} fill="#C9CFD9" {...thin} />
          <Path d="M54.5 23.5 L57.5 20.5 L60 22.5 L65 19" stroke="#6B7384" strokeWidth={1.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>
      ) : (
        <Circle cx={60} cy={23.5} r={3.6} fill={RED} />
      )}
    </G>
  );
}

function Cape({ color, inner, a, trim }: { color: string; inner: string; a: number | null; trim?: string }) {
  const w = a === null ? 0 : Math.sin(a * Math.PI * 8) * 3;
  const d = `M33 84 Q60 91 87 84 L${101 + w} 133 Q${91 + w} 139 80.5 135 Q70.5 ${140 - w} 60 135 Q49.5 ${140 + w} 39.5 135 Q${29 - w} 139 ${19 - w} 133 Z`;
  return (
    <G>
      <Path d={d} fill={color} {...line} />
      <Path d={`M36 92 L${25 - w} 129 M84 92 L${95 + w} 129`} stroke={inner} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      {trim && <Path d={`M${19 - w} 133 Q${29 - w} 139 39.5 135 Q49.5 ${140 + w} 60 135 Q70.5 ${140 - w} 80.5 135 Q${91 + w} 139 ${101 + w} 133`} stroke={trim} strokeWidth={3} fill="none" />}
    </G>
  );
}

function Crown({ big }: { big?: boolean }) {
  return (
    <G transform={big ? 'translate(60 14) scale(1.15) translate(-60 -14)' : undefined}>
      <Path d="M40 23 L41 8 L50 15.5 L55.5 5 L60 13 L64.5 5 L70 15.5 L79 8 L80 23 Q60 18 40 23 Z" fill={GOLD} {...line} />
      <Path d="M44 19.5 Q60 16 76 19.5" stroke="#FFF3C4" strokeOpacity={0.7} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      <Circle cx={41} cy={8} r={2.2} fill={PINK} stroke={OUTLINE} strokeWidth={1.2} />
      <Circle cx={79} cy={8} r={2.2} fill={PINK} stroke={OUTLINE} strokeWidth={1.2} />
      <Circle cx={50} cy={19} r={1.8} fill="#8FD3FF" />
      <Circle cx={70} cy={19} r={1.8} fill={RED} />
    </G>
  );
}

/** Where a held prop's point is: `along` units past the glove in the forearm's direction. */
function tipOf(ctx: Ctx, hand: 'left' | 'right', along: number): Point {
  const h = ctx.hands[hand];
  return reach(h.at[0], h.at[1], h.angle, along);
}

/** A burst of little stars around a point, growing and fading as `k` goes 0 → 1. */
function Burst({ at, k, colors, count = 7, spread = 22 }: { at: Point; k: number; colors: string[]; count?: number; spread?: number }) {
  if (k <= 0 || k >= 1) return null;
  return (
    <G opacity={1 - k}>
      <Circle cx={at[0]} cy={at[1]} r={3 + spread * 0.6 * k} stroke={colors[0]} strokeWidth={1.6} fill="none" strokeOpacity={0.6} />
      {Array.from({ length: count }, (_, i) => {
        const ang = (i / count) * Math.PI * 2 + k * 1.5;
        const r = 4 + spread * k;
        return <Path key={i} d={starPath(at[0] + Math.cos(ang) * r, at[1] + Math.sin(ang) * r, 3.6 * (1 - 0.4 * k))} fill={colors[i % colors.length]} />;
      })}
    </G>
  );
}

/** Raise one arm, hold it while `during` runs, then lower it. */
function raise(a: number, rest: ArmAngles, up: ArmAngles, inAt = 0.25, outAt = 0.75): ArmAngles {
  return keys(a, [
    [0, rest],
    [inAt, up],
    [outAt, up],
    [1, rest],
  ]);
}

// ---------------------------------------------------------------------------------------------
// Props, drawn in the glove's frame: origin at the glove centre, +y along the forearm.

const Katana = () => (
  <G>
    <Path d="M0 -4 L0 7" stroke={OUTLINE} strokeWidth={5} strokeLinecap="round" />
    <Path d="M0 -4 L0 7" stroke="#2A1E2E" strokeWidth={3} strokeLinecap="round" />
    <Ellipse cx={0} cy={8} rx={4} ry={1.7} fill={GOLD} stroke={OUTLINE} strokeWidth={1} />
    <Path d="M-1.5 9.5 L-1.5 36 Q0.5 41 2 36 L2 9.5 Z" fill="#EEF2F7" stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />
    <Path d="M0.8 11 L0.8 34" stroke="#FFFFFF" strokeWidth={0.8} />
  </G>
);

const Sword = () => (
  <G>
    <Circle cx={0} cy={-4.5} r={2.2} fill={GOLD} stroke={OUTLINE} strokeWidth={1} />
    <Path d="M0 -3 L0 5" stroke={OUTLINE} strokeWidth={4.6} strokeLinecap="round" />
    <Path d="M0 -3 L0 5" stroke="#6B4A2B" strokeWidth={2.6} strokeLinecap="round" />
    <Path d="M-6.5 6 L6.5 6" stroke={OUTLINE} strokeWidth={4.4} strokeLinecap="round" />
    <Path d="M-6.5 6 L6.5 6" stroke={GOLD} strokeWidth={2.4} strokeLinecap="round" />
    <Path d="M-2 8 L-2 26 L0 30 L2 26 L2 8 Z" fill="#E3E8F0" stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />
    <Path d="M0 9.5 L0 26" stroke="#FFFFFF" strokeWidth={0.8} />
  </G>
);

const Cutlass = () => (
  <G>
    <Path d="M0 -3 L0 4" stroke={OUTLINE} strokeWidth={4.6} strokeLinecap="round" />
    <Path d="M0 -3 L0 4" stroke="#3A2A1E" strokeWidth={2.6} strokeLinecap="round" />
    <Path d="M-4 5 Q-6 -2 0 -4" stroke={GOLD} strokeWidth={1.6} fill="none" />
    <Path d="M-5 5 L5 5" stroke={GOLD} strokeWidth={2.4} strokeLinecap="round" />
    <Path d="M-1.6 6 Q-3.5 18 3 27 Q4 16 1.8 6 Z" fill="#E3E8F0" stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />
  </G>
);

const Wand = () => (
  <G>
    <Path d="M0 -3 L0 18" stroke={OUTLINE} strokeWidth={4.4} strokeLinecap="round" />
    <Path d="M0 -3 L0 18" stroke="#7A5434" strokeWidth={2.4} strokeLinecap="round" />
    <Path d={star5Path(0, 21.5, 5)} fill={GOLD} stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />
  </G>
);

const Scepter = () => (
  <G>
    <Path d="M0 -5 L0 21" stroke={OUTLINE} strokeWidth={4.6} strokeLinecap="round" />
    <Path d="M0 -5 L0 21" stroke={GOLD} strokeWidth={2.8} strokeLinecap="round" />
    <Circle cx={0} cy={25} r={4.6} fill="#8FD3FF" stroke={GOLD} strokeWidth={1.8} />
    <Circle cx={-1.2} cy={23.8} r={1.2} fill="#FFFFFF" />
  </G>
);

const Magnifier = () => (
  <G>
    <Path d="M0 -3 L0 9" stroke={OUTLINE} strokeWidth={5} strokeLinecap="round" />
    <Path d="M0 -3 L0 9" stroke="#4A3424" strokeWidth={3} strokeLinecap="round" />
    <Circle cx={0} cy={18} r={9} fill="#BFE6FF" fillOpacity={0.3} stroke={OUTLINE} strokeWidth={5} />
    <Circle cx={0} cy={18} r={9} fill="none" stroke={GOLD} strokeWidth={2.6} />
    <Path d="M-5 15 Q-4 12 -1 11.5" stroke="#FFFFFF" strokeWidth={1.4} fill="none" strokeLinecap="round" />
  </G>
);

function Pan({ pancake }: { pancake: boolean }) {
  return (
    <G>
      <Path d="M0 -3 L0 9" stroke={OUTLINE} strokeWidth={5} strokeLinecap="round" />
      <Path d="M0 -3 L0 9" stroke="#3A3B44" strokeWidth={3} strokeLinecap="round" />
      <Circle cx={0} cy={17} r={9} fill="#2A2B33" {...thin} />
      <Circle cx={0} cy={17} r={7} fill="#3E3F48" />
      {pancake && <PancakeShape x={0} y={17} squash={1} />}
    </G>
  );
}

function PancakeShape({ x, y, squash }: { x: number; y: number; squash: number }) {
  const ry = Math.max(1.2, 5.6 * squash);
  return (
    <G>
      <Ellipse cx={x} cy={y} rx={5.8} ry={ry} fill="#E9B26A" stroke="#B57F3D" strokeWidth={1} />
      {squash > 0.5 && <Rect x={x - 1.6} y={y - 1.6} width={3.2} height={3} rx={0.6} fill="#FFE27A" />}
    </G>
  );
}

const Carrot = () => (
  <G>
    <Path d="M-1 -2 Q-5 -9 -2 -10 Q0 -6 0 -2 Q1 -8 4 -9 Q4 -5 1 -2 Z" fill="#3DBA5F" {...thin} />
    <Path d="M-3.6 0 L3.6 0 Q2 10 0 17 Q-2 10 -3.6 0 Z" fill="#F28C38" {...thin} />
    <Path d="M-2 4 L0.5 4.5 M-1 9 L1.2 9.4" stroke="#C9631F" strokeWidth={0.9} strokeLinecap="round" />
  </G>
);

const LassoCoil = () => (
  <G>
    <Ellipse cx={1} cy={9} rx={6.5} ry={4.2} stroke={OUTLINE} strokeWidth={3.4} fill="none" />
    <Ellipse cx={1} cy={9} rx={6.5} ry={4.2} stroke="#C9A46A" strokeWidth={1.8} fill="none" />
    <Ellipse cx={-1} cy={12} rx={5.5} ry={3.6} stroke={OUTLINE} strokeWidth={3.4} fill="none" />
    <Ellipse cx={-1} cy={12} rx={5.5} ry={3.6} stroke="#C9A46A" strokeWidth={1.8} fill="none" />
  </G>
);

// Upright props: drawn around the glove, not turned with the forearm.

const Shield = () => (
  <G>
    <Circle cx={0} cy={1} r={12.5} fill="#22305A" stroke={OUTLINE} strokeWidth={4.8} />
    <Circle cx={0} cy={1} r={12.5} fill="none" stroke={GOLD} strokeWidth={2.6} />
    <Circle cx={0} cy={1} r={2.2} fill={GOLD} />
    <Path d="M-6 6 L-2 2 L0.5 4.5 L6 -2.5" stroke={GREEN} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <Path d="M-8 -5 Q-5 -9 -1 -10" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={1.6} fill="none" strokeLinecap="round" />
  </G>
);

function Mug({ tilt }: { tilt: number }) {
  return (
    <G transform={`rotate(${tilt})`}>
      <Path d="M6 -7 Q13 -7 13 -1 Q13 5 6 5" stroke={OUTLINE} strokeWidth={4.4} fill="none" />
      <Path d="M6 -7 Q13 -7 13 -1 Q13 5 6 5" stroke="#8B5E3C" strokeWidth={2.4} fill="none" />
      <Rect x={-7} y={-10} width={14} height={18} rx={2.5} fill="#A9744A" {...thin} />
      <Path d="M-7 -5 L7 -5 M-7 3 L7 3" stroke="#B9BFCC" strokeWidth={2} />
      <Path d="M-8 -10 Q-8 -15 -4 -14 Q-2 -17 1 -15 Q4 -17 6 -14 Q9 -14 8 -10 Z" fill="#FFFDF2" {...thin} />
    </G>
  );
}

const Flask = () => (
  <G>
    <Path d="M-3 -7 L3 -7 L3 2 L9.5 13 Q10.5 16.5 7 16.5 L-7 16.5 Q-10.5 16.5 -9.5 13 L-3 2 Z" fill="#E8F4FF" fillOpacity={0.6} {...thin} />
    <Path d="M-6.2 8 L6.2 8 L9.5 13 Q10.5 16.5 7 16.5 L-7 16.5 Q-10.5 16.5 -9.5 13 Z" fill="#7CFF6B" />
    <Circle cx={-2.5} cy={12} r={1.2} fill="#FFFFFF" fillOpacity={0.7} />
    <Rect x={-3.5} y={-10} width={7} height={4} rx={1} fill="#8B5E3C" {...thin} />
  </G>
);

const MoneyBag = () => (
  <G>
    <Path d="M-9 8 Q-11 21 0 21 Q11 21 9 8 Q7 2 3.5 1 L-3.5 1 Q-7 2 -9 8 Z" fill="#D9B26E" {...thin} />
    <Path d="M-4 1 L-6 -3 L6 -3 L4 1" fill="#C9A15B" {...thin} />
    <Path d="M2.4 8.5 Q-2.6 7.5 -2 10.5 Q-1.4 12.5 1.5 13 Q4 14 2 16.5 Q-0.5 17.6 -2.8 16" stroke="#1E7A45" strokeWidth={1.5} fill="none" strokeLinecap="round" />
    <Path d="M0 6.5 L0 18" stroke="#1E7A45" strokeWidth={1.3} strokeLinecap="round" />
  </G>
);

const Shuriken = () => (
  <G>
    <Path d={starPath(0, 5, 6, 1.8)} fill="#B9BFCC" {...thin} />
    <Circle cx={0} cy={5} r={1.4} fill={OUTLINE} />
  </G>
);

// ---------------------------------------------------------------------------------------------
// Pieces worn on the head and face

function WizardHat() {
  return (
    <G transform="rotate(-14 46 20)">
      <Path d="M28 22 Q34 6 30 -14 Q46 -4 62 18 Z" fill="#5B3FA8" {...line} />
      <Path d="M33 -6 Q36 4 34 14" stroke="#9A7BF0" strokeOpacity={0.7} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      <Path d={starPath(42, 7, 3.4)} fill={GOLD} />
      <Ellipse cx={45} cy={21} rx={21} ry={5} fill="#47308A" {...line} />
      <Path d="M28 18.5 Q45 23 62 18.5" stroke={GOLD} strokeWidth={2.4} fill="none" />
    </G>
  );
}

function Tricorn() {
  return (
    <G>
      <Path d="M14 32 Q18 12 38 15 Q50 4 60 6 Q70 4 82 15 Q102 12 106 32 Q90 22 60 24 Q30 22 14 32 Z" fill="#1E1E25" {...line} />
      <Path d="M17 29.5 Q32 21 60 22 Q88 21 103 29.5" stroke={GOLD} strokeWidth={2.2} fill="none" />
      <Path d="M72 13 L80 19 M80 13 L72 19" stroke="#F4F5F8" strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={76} cy={14.5} r={2.8} fill="#F4F5F8" />
      <Circle cx={75} cy={14.3} r={0.7} fill="#1E1E25" />
      <Circle cx={77} cy={14.3} r={0.7} fill="#1E1E25" />
    </G>
  );
}

/** A red macaw perched on the left shoulder. Flaps while the pirate is busy. */
function Parrot({ a }: { a: number | null }) {
  const flap = a === null ? 0 : Math.abs(Math.sin(a * Math.PI * 8)) * -45;
  return (
    <G>
      <Path d="M17 79 L12 93 L18 88 L19 94 L22 81 Z" fill="#3B82F6" {...thin} />
      <Ellipse cx={20} cy={72} rx={6.8} ry={9.5} fill={RED} {...line} />
      <G transform={`rotate(${flap} 21 68)`}>
        <Path d="M21 67 Q12 70 13 80 Q17 82 21 78 Z" fill="#3B82F6" {...thin} />
        <Path d="M13 80 Q15 76 18 75" stroke={GOLD} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      </G>
      <Circle cx={21.5} cy={61} r={6} fill={RED} {...line} />
      <Circle cx={23.5} cy={60} r={2} fill="#FFFFFF" />
      <Circle cx={24} cy={60} r={1} fill={OUTLINE} />
      <Path d="M26.5 60.5 Q31.5 61.5 28.5 67 Q27 65 26 63 Z" fill="#E9E1CF" {...thin} />
    </G>
  );
}

function VikingHorns() {
  const horn = (
    <G>
      <Path d="M32 28 Q14 26 10 4 Q20 15 38 18 Z" fill="#F2E6C9" {...line} />
      <Path d="M10 4 Q12 10 16 13 L13.5 7 Z" fill="#B8A57E" />
      <Path d="M20 22 Q24 20 25 17" stroke="#C9B68E" strokeWidth={1.2} fill="none" />
    </G>
  );
  return (
    <G>
      <Path d="M27 30 Q60 6 93 30" stroke={OUTLINE} strokeWidth={8} fill="none" strokeLinecap="round" />
      <Path d="M27 30 Q60 6 93 30" stroke="#A9B0BE" strokeWidth={5} fill="none" strokeLinecap="round" />
      <Circle cx={44} cy={20.5} r={1.4} fill="#6B7384" />
      <Circle cx={76} cy={20.5} r={1.4} fill="#6B7384" />
      {horn}
      <Mirror>{horn}</Mirror>
    </G>
  );
}

function Beard({ color, dark }: { color: string; dark: string }) {
  return (
    <G>
      <Path
        d="M35 55 Q39 64 46 62 Q50 70 56 66 Q60 74 64 66 Q70 70 74 62 Q81 64 85 55 Q89 72 75 84 Q66 92 60 88 Q54 92 45 84 Q31 72 35 55 Z"
        fill={color}
        {...line}
      />
      <Path d="M47 58 Q54 53.5 60 58 Q66 53.5 73 58 Q66 62.5 60 60.5 Q54 62.5 47 58 Z" fill={dark} {...thin} />
      <Path d="M52 72 Q54 78 52 82 M60 75 L60 84 M68 72 Q66 78 68 82" stroke={dark} strokeWidth={1.3} fill="none" strokeLinecap="round" />
    </G>
  );
}

function NinjaMask({ uid }: { uid: string }) {
  return (
    <G>
      <G clipPath={`url(#${uid}helmetClip)`}>
        <Path d="M18 55 Q60 61 102 55 L102 90 L18 90 Z" fill="#2A2B34" />
        <Path d="M18 55 Q60 61 102 55" stroke={OUTLINE} strokeWidth={STROKE} fill="none" />
        <Path d="M36 66 Q60 71 84 66" stroke="#3E3F4C" strokeWidth={1.4} fill="none" />
      </G>
    </G>
  );
}

function EyePatch({ uid }: { uid: string }) {
  return (
    <G>
      <G clipPath={`url(#${uid}helmetClip)`}>
        <Path d="M22 31 L98 66" stroke="#1B1B20" strokeWidth={2.2} />
      </G>
      <Ellipse cx={73.5} cy={50} rx={8} ry={7} fill="#1B1B20" stroke="#3A3A44" strokeWidth={1.3} />
      <Path d={starPath(73.5, 50, 2.4)} fill={GOLD} fillOpacity={0.8} />
    </G>
  );
}

function Mustache({ color = '#C98B4E' }: { color?: string }) {
  return (
    <Path
      d="M60 58 C56 55 50 55 47 58 C44 61 40 61 38.5 58.5 C39.5 63.5 46 65 51 62.5 C54.5 61 57.5 60 60 61 C62.5 60 65.5 61 69 62.5 C74 65 80.5 63.5 81.5 58.5 C80 61 76 61 73 58 C70 55 64 55 60 58 Z"
      fill={color}
      stroke={OUTLINE}
      strokeWidth={1.2}
      strokeLinejoin="round"
    />
  );
}

function Halo({ glow }: { glow: number }) {
  return (
    <G>
      <Ellipse cx={60} cy={3} rx={21} ry={5.5} stroke={GOLD} strokeOpacity={0.25 + 0.3 * glow} strokeWidth={7 + 4 * glow} fill="none" />
      <Ellipse cx={60} cy={3} rx={21} ry={5.5} stroke={GOLD} strokeWidth={3} fill="none" />
      <Path d="M45 0.5 Q52 -1.5 58 -2" stroke="#FFF6C8" strokeWidth={1.2} fill="none" strokeLinecap="round" />
    </G>
  );
}

function AngelWings({ a }: { a: number | null }) {
  const flap = a === null ? 0 : Math.sin(a * Math.PI * 6) * 22;
  const wing = (
    <G transform={`translate(-5 -2) rotate(${-flap} 46 94)`}>
      <Path d="M46 94 C34 80 20 66 6 62 C8 72 10 78 15 82 C12 87 14 93 19 96 C18 102 22 107 28 108 C30 113 37 114 43 108 Z" fill="#FBFBFF" {...line} />
      <Path d="M15 82 Q28 86 40 92 M19 96 Q30 98 41 100 M28 108 Q35 106 42 104" stroke="#C9CDD9" strokeWidth={1.3} fill="none" strokeLinecap="round" />
    </G>
  );
  return (
    <G>
      {wing}
      <Mirror>{wing}</Mirror>
    </G>
  );
}

function Jetpack({ a }: { a: number | null }) {
  const power = a === null ? 0 : Math.max(0.25, Math.sin(Math.PI * Math.min(1, a * 1.1))) * (0.85 + 0.15 * Math.sin(a * 90));
  const len = 4 + 18 * power;
  const tank = (
    <G>
      {a !== null && (
        <G>
          <Path d={`M24 113 Q${19.5 - power * 2} ${113 + len * 0.6} 24 ${113 + len} Q${28.5 + power * 2} ${113 + len * 0.6} 24 113 Z`} fill="#FF9A3C" stroke="#E5662A" strokeWidth={1} />
          <Path d={`M24 114 Q22 ${114 + len * 0.4} 24 ${114 + len * 0.7} Q26 ${114 + len * 0.4} 24 114 Z`} fill="#FFE08A" />
        </G>
      )}
      <Rect x={20.5} y={105} width={7} height={8} rx={1.5} fill="#5B6170" stroke={OUTLINE} strokeWidth={1.6} />
      <Rect x={17} y={74} width={14} height={33} rx={7} fill="#C9CFD9" {...line} />
      <Rect x={17} y={86} width={14} height={4} fill="#F28C38" />
      <Path d="M20 78 L20 102" stroke="#FFFFFF" strokeOpacity={0.6} strokeWidth={1.6} strokeLinecap="round" />
    </G>
  );
  return (
    <G>
      {tank}
      <Mirror>{tank}</Mirror>
    </G>
  );
}

// ---------------------------------------------------------------------------------------------
// Effects

function Note({ x, y, color, opacity }: { x: number; y: number; color: string; opacity: number }) {
  return (
    <G opacity={opacity}>
      <Ellipse cx={x} cy={y} rx={3} ry={2.3} fill={color} transform={`rotate(-20 ${x} ${y})`} />
      <Path d={`M${x + 2.6} ${y - 0.5} L${x + 2.6} ${y - 11} Q${x + 7} ${y - 9} ${x + 6} ${y - 5}`} stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round" />
    </G>
  );
}

function Puffs({ at, k, color, count = 5, spread = 10 }: { at: Point; k: number; color: string; count?: number; spread?: number }) {
  if (k <= 0 || k >= 1) return null;
  return (
    <G opacity={(1 - k) * 0.9}>
      {Array.from({ length: count }, (_, i) => {
        const ang = (i / count) * Math.PI * 2;
        return <Circle key={i} cx={at[0] + Math.cos(ang) * spread * k} cy={at[1] + Math.sin(ang) * spread * 0.6 * k} r={2.5 + 4 * k} fill={color} />;
      })}
    </G>
  );
}

// ---------------------------------------------------------------------------------------------
// The costumes

const SHIELD_REST: ArmAngles = [20, -30];
const GUITAR_LEFT: ArmAngles = [40, 92];
const GUITAR_RIGHT: ArmAngles = [-10, 55];

function waveArm(a: number): ArmAngles {
  const up: ArmAngles = [-112, -160];
  if (a < 0.15) return keys(a, [[0, REST_R], [0.15, up]]);
  if (a > 0.85) return keys(a, [[0.85, up], [1, REST_R]]);
  return [-112, -150 + 18 * Math.sin(((a - 0.15) / 0.7) * Math.PI * 6)];
}

export const COSTUMES: Record<Outfit, Costume> = {
  hoodie: {
    body: suit({ light: '#FFFFFF', fill: '#F2F3F8', shade: '#C9CBD8', deep: '#A9ACBD' }),
    visor: V.night,
    line: 'Hi there!',
    details: (c) => (
      <G>
        {folds(c)}
        <Rect x={24} y={117} width={72} height={10} fill={c.shade} />
        <Path d="M29 117 L91 117" stroke={c.deep} strokeOpacity={0.6} strokeWidth={INNER} />
      </G>
    ),
    front: () => (
      <G>
        <Path d="M55 92 L54 101 M65 92 L66 101" stroke={OUTLINE} strokeWidth={INNER} strokeLinecap="round" />
        <Circle cx={54} cy={102} r={1.8} fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.1} />
        <Circle cx={66} cy={102} r={1.8} fill="#FFFFFF" stroke={OUTLINE} strokeWidth={1.1} />
        <ChartLogo />
      </G>
    ),
    move: { duration: 1500, face: 'happy', frame: (a) => ({ right: waveArm(a), dy: -2 * bell(a) }) },
  },

  astronaut: {
    body: {
      cloth: { light: '#FFFFFF', fill: '#EEF0F5', shade: '#C4C9D5', deep: '#9AA1B1' },
      sleeve: { light: '#FFFFFF', fill: '#EEF0F5', cuff: '#F28C38' },
      hand: '#E4E7EE',
      legs: ['#F4F5F9', '#BFC4D0'],
      boots: '#CDD1DB',
      neck: 'ring',
    },
    visor: V.ocean,
    line: 'Liftoff!',
    details: (c) => (
      <G>
        {folds(c)}
        <Belt y={111} color="#9EA4B3" buckle="#D9DCE4" />
        <Path d="M34 121 L86 121" stroke={c.deep} strokeOpacity={0.4} strokeWidth={INNER} />
      </G>
    ),
    front: () => (
      <G>
        <Rect x={50} y={97.5} width={20} height={10.5} rx={2.5} fill="#353844" stroke={OUTLINE} strokeWidth={1.2} />
        <Circle cx={55} cy={102.75} r={1.8} fill={RED} />
        <Circle cx={60} cy={102.75} r={1.8} fill={GREEN} />
        <Circle cx={65} cy={102.75} r={1.8} fill="#4FB8FF" />
        <Circle cx={40} cy={94} r={4.2} fill="#24325C" stroke={OUTLINE} strokeWidth={1} />
        <Path d="M37.6 95.6 L39.4 93.8 L40.6 95 L42.6 92.6" stroke={GREEN} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </G>
    ),
    back: (ctx) => <Jetpack a={ctx.a} />,
    head: (ctx) => (
      <G>
        <Path d="M27 32 L19 15" stroke={OUTLINE} strokeWidth={3.2} strokeLinecap="round" />
        <Path d="M27 32 L19 15" stroke="#B9BFCC" strokeWidth={1.6} strokeLinecap="round" />
        <Circle cx={18.5} cy={13.5} r={3} fill={ctx.a !== null && Math.sin(ctx.a * 40) > 0 ? '#FF5A5A' : '#C2414A'} {...thin} />
      </G>
    ),
    move: {
      duration: 1700,
      face: 'excited',
      frame: (a) => {
        const lift = ease(seg(a, 0.05, 0.35)) - ease(seg(a, 0.7, 1));
        return {
          dy: -22 * lift + (lift > 0.95 ? Math.sin(a * 30) * 1.2 : 0),
          left: raise(a, REST_L, [45, 35], 0.25, 0.8),
          right: raise(a, REST_R, [-45, -35], 0.25, 0.8),
        };
      },
      effect: (a) => {
        const lift = ease(seg(a, 0.05, 0.35)) - ease(seg(a, 0.7, 1));
        const k = seg(a, 0.02, 0.5);
        // Smoke stays on the ground while the body rises.
        return (
          <G transform={`translate(0 ${22 * lift})`}>
            <Puffs at={[42, 138]} k={k} color="#C9CDD8" spread={14} />
            <Puffs at={[78, 138]} k={k} color="#C9CDD8" spread={14} />
          </G>
        );
      },
    },
  },

  bunny: {
    body: suit(
      { light: '#FFE1EA', fill: '#F7B8CC', shade: '#E58FAB', deep: '#C46A88' },
      { hand: '#FFFFFF', legs: ['#F7B8CC', '#E58FAB'], boots: '#FFFFFF', sleeve: { light: '#FFE1EA', fill: '#F7B8CC', cuff: '#FFFFFF' } },
    ),
    visor: V.rose,
    line: 'Boing!',
    details: (c) => (
      <G>
        <Ellipse cx={60} cy={109} rx={15} ry={13} fill="#FFF5F8" />
        {folds(c)}
      </G>
    ),
    back: () => (
      <G>
        <Circle cx={91} cy={119} r={7} fill="#FFFFFF" {...line} />
        <Path d="M87 116 Q90 114 93 116" stroke="#E5E7EF" strokeWidth={1.2} fill="none" />
      </G>
    ),
    head: (ctx) => {
      const flop = ctx.a === null ? 0 : Math.sin(ctx.a * Math.PI * 4) * 12;
      return (
        <G>
          <G transform={`rotate(${-flop} 44 22)`}>
            <Path d="M38 25 Q29 3 36 -13 Q47 -3 49 21 Z" fill="#F7B8CC" {...line} />
            <Path d="M40 20 Q35 4 38 -6 Q44 2 45.5 17 Z" fill="#FF9EBB" />
          </G>
          <G transform={`rotate(${flop} 76 22)`}>
            <Path d="M71 21 Q74 2 83 -4 Q93 -7 97 2 Q86 5 82 24 Z" fill="#F7B8CC" {...line} />
            <Path d="M74 17 Q77 5 84 0 Q90 -2 92 2 Q84 6 79 18 Z" fill="#FF9EBB" />
          </G>
        </G>
      );
    },
    face: () => (
      <G>
        <Path d={heartPath(60, 58.5, 6)} fill={PINK} />
        <Path d="M52 59 L41 57 M52 61.5 L41 62.5 M68 59 L79 57 M68 61.5 L79 62.5" stroke="#FFFFFF" strokeOpacity={0.75} strokeWidth={1.1} strokeLinecap="round" />
      </G>
    ),
    hold: { right: () => <Carrot /> },
    move: {
      duration: 1200,
      face: 'happy',
      frame: (a) => ({
        dy: -16 * Math.abs(Math.sin(a * Math.PI * 2)),
        left: raise(a, REST_L, [50, 70], 0.15, 0.85),
        right: raise(a, REST_R, [-50, -70], 0.15, 0.85),
      }),
      effect: (a) => (
        <G>
          <Puffs at={[46, 139]} k={seg(a, 0.45, 0.7)} color="#D8DCE6" count={3} spread={8} />
          <Puffs at={[74, 139]} k={seg(a, 0.45, 0.7)} color="#D8DCE6" count={3} spread={8} />
        </G>
      ),
    },
  },

  chef: {
    body: suit(WHITE_CLOTH, { neck: 'bandana', legs: ['#55565F', '#2E2F36'], boots: '#1E1E24' }),
    visor: V.emerald,
    line: 'Order up!',
    details: (c) => (
      <G>
        {folds(c)}
        {[100, 108, 116].map((y) => (
          <G key={y}>
            <Circle cx={52} cy={y} r={1.7} fill="#5B6170" />
            <Circle cx={68} cy={y} r={1.7} fill="#5B6170" />
          </G>
        ))}
        <Path d="M60 96 L60 125" stroke={c.shade} strokeWidth={1.2} />
      </G>
    ),
    head: () => (
      <G transform="rotate(-12 46 20)">
        <Circle cx={31} cy={7} r={9} fill="#FFFFFF" {...line} />
        <Circle cx={45} cy={1} r={10.5} fill="#FFFFFF" {...line} />
        <Circle cx={59} cy={7} r={9} fill="#FFFFFF" {...line} />
        <Rect x={25} y={12} width={40} height={11} rx={3} fill="#F4F5F9" {...line} />
        <Path d="M33 13 L33 22 M41 13 L41 22 M49 13 L49 22 M57 13 L57 22" stroke="#CDD0DB" strokeWidth={1.2} />
      </G>
    ),
    hold: { right: (ctx) => <Pan pancake={ctx.a === null || ctx.a < 0.3 || ctx.a > 0.8} /> },
    move: {
      duration: 1300,
      face: 'happy',
      // The pan comes round in front of the belly, jerks up, and the pancake flips in front of the face.
      frame: (a) => ({
        right: keys(a, [
          [0, REST_R],
          [0.16, [-30, 60]],
          [0.28, [-40, 100]],
          [0.38, [-30, 60]],
          [0.85, [-30, 60]],
          [1, REST_R],
        ]),
      }),
      effect: (a) => {
        const k = seg(a, 0.3, 0.8);
        if (k <= 0 || k >= 1) return null;
        const { hand } = armJoints(SHOULDER_R, [-30, 60]);
        const pan = reach(hand[0], hand[1], 60, 17);
        return <PancakeShape x={pan[0]} y={pan[1] - 46 * bell(k)} squash={Math.abs(Math.cos(k * Math.PI * 2))} />;
      },
    },
  },

  detective: {
    body: suit({ light: '#E6C893', fill: '#C9A46A', shade: '#A6824A', deep: '#7C5E31' }, { neck: 'collar', legs: ['#4A3A2A', '#2E241A'], boots: '#1E1A17' }),
    visor: V.night,
    line: 'Elementary!',
    details: (c) => (
      <G>
        <Path d="M49 84 L58 104 L46 98 L42 86 Z M71 84 L62 104 L74 98 L78 86 Z" fill={c.shade} />
        {[98, 106].map((y) => (
          <G key={y}>
            <Circle cx={53} cy={y} r={1.6} fill="#5A4026" />
            <Circle cx={67} cy={y} r={1.6} fill="#5A4026" />
          </G>
        ))}
        <Belt y={111} color={c.shade} buckle="#E6C893" />
        <Path d="M33 119 L45 119 M75 119 L87 119" stroke={c.deep} strokeWidth={1.4} />
      </G>
    ),
    head: () => (
      <G>
        <Path d="M27 30 Q20 35 15 31 Q22 25 31 26 Z" fill="#9C7A4E" {...line} />
        <Path d="M93 30 Q100 35 105 31 Q98 25 89 26 Z" fill="#9C7A4E" {...line} />
        <Path d="M29 31 Q28 10 60 9 Q92 10 91 31 Q60 24 29 31 Z" fill="#9C7A4E" {...line} />
        <Path d="M38 13 Q37 22 38 28 M50 10 L50 25 M70 10 L70 25 M82 13 Q83 22 82 28 M31 22 Q60 15 89 22" stroke="#6E5232" strokeWidth={1.2} fill="none" />
      </G>
    ),
    face: () => (
      <G>
        <Path d="M64 61 Q70 64 75 63" stroke={OUTLINE} strokeWidth={3.4} fill="none" strokeLinecap="round" />
        <Path d="M64 61 Q70 64 75 63" stroke="#6B4A2B" strokeWidth={1.8} fill="none" strokeLinecap="round" />
        <Path d="M73.5 63.5 L73.5 57.5 L80 57.5 L79 64 Q76 66 73.5 63.5 Z" fill="#6B4A2B" {...thin} />
      </G>
    ),
    hold: { right: () => <Magnifier /> },
    move: {
      duration: 1800,
      face: 'calm',
      frame: (a) => {
        const r = keys(a, [
          [0, REST_R],
          [0.22, [-150, -200]],
          [0.8, [-150, -200]],
          [1, REST_R],
        ]);
        const wobble = a > 0.22 && a < 0.8 ? 9 * Math.sin((a - 0.22) * Math.PI * 4) : 0;
        return { right: [r[0], r[1] + wobble] };
      },
      effect: (a, ctx) => {
        const k = seg(a, 0.2, 0.3) * (1 - seg(a, 0.78, 0.85));
        if (k <= 0) return null;
        const lens = tipOf(ctx, 'right', 18);
        // A big magnified eye seen through the glass.
        return (
          <G opacity={k}>
            <Rect x={lens[0] - 5} y={lens[1] - 8} width={10} height={16} rx={5} fill="#FFFFFF" />
            <Circle cx={lens[0] - 1.5} cy={lens[1] - 4} r={2} fill="#121215" fillOpacity={0.55} />
          </G>
        );
      },
    },
  },

  cowboy: {
    body: suit({ light: '#F0C48A', fill: '#D9A15B', shade: '#B57F3D', deep: '#8C5E27' }, { neck: 'bandana', legs: ['#3E5F92', '#283E61'], boots: '#6B4024' }),
    visor: V.ember,
    line: 'Yeehaw!',
    details: (c) => (
      <G>
        <Path d="M24 84 L47 84 L49 125 L24 125 Z" fill="#6B4024" />
        <Path d="M96 84 L73 84 L71 125 L96 125 Z" fill="#6B4024" />
        <Path d="M47 84 L49 125 M73 84 L71 125" stroke={OUTLINE} strokeOpacity={0.6} strokeWidth={1} />
        <Path d="M52 92 L68 92 M52 100 L68 100 M56 86 L56 110 M64 86 L64 110" stroke={c.deep} strokeOpacity={0.35} strokeWidth={1} />
        <Belt y={111} color="#4A2E17" />
      </G>
    ),
    front: () => <Path d={star5Path(39, 99, 5.5)} fill={GOLD} stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />,
    head: () => (
      <G>
        <Path d="M36 26 Q34 8 46 6 Q60 10 74 6 Q86 8 84 26 Q60 30 36 26 Z" fill="#A26A35" {...line} />
        <Path d="M37 22.5 Q60 27 83 22.5" stroke="#4A2E17" strokeWidth={3} fill="none" />
        <Path d="M12 29 Q19 20 34 22 Q60 27 86 22 Q101 20 108 29 Q98 34 84 30 Q60 34 36 30 Q22 34 12 29 Z" fill="#8C5A2B" {...line} />
      </G>
    ),
    hold: { right: (ctx) => (ctx.a === null || ctx.a < 0.12 || ctx.a > 0.9 ? <LassoCoil /> : null) },
    move: {
      duration: 1800,
      face: 'excited',
      frame: (a) => {
        const r = raise(a, REST_R, [-165, -175], 0.15, 0.85);
        const circle = a > 0.15 && a < 0.85 ? 8 * Math.sin(a * Math.PI * 10) : 0;
        return { right: [r[0], r[1] + circle] };
      },
      effect: (a, ctx) => {
        const k = seg(a, 0.12, 0.2) * (1 - seg(a, 0.82, 0.9));
        if (k <= 0) return null;
        // The loop spins above the hat, with the rope running up from the raised hand.
        const hand = ctx.hands.right.at;
        const cx = hand[0] - 16;
        const cy = hand[1] - 60;
        const th = a * Math.PI * 10;
        const knot: Point = [cx + 22 * Math.cos(th), cy + 6 * Math.sin(th)];
        return (
          <G opacity={k}>
            <Path d={`M${hand[0]} ${hand[1]} Q${hand[0] + 4} ${cy + 20} ${knot[0]} ${knot[1]}`} stroke={OUTLINE} strokeWidth={3.4} fill="none" />
            <Path d={`M${hand[0]} ${hand[1]} Q${hand[0] + 4} ${cy + 20} ${knot[0]} ${knot[1]}`} stroke="#C9A46A" strokeWidth={1.8} fill="none" />
            <Ellipse cx={cx} cy={cy} rx={22} ry={6} stroke={OUTLINE} strokeWidth={3.6} fill="none" />
            <Ellipse cx={cx} cy={cy} rx={22} ry={6} stroke="#C9A46A" strokeWidth={2} fill="none" />
            <Circle cx={knot[0]} cy={knot[1]} r={2.2} fill="#8C6A3A" />
          </G>
        );
      },
    },
  },

  scientist: {
    body: suit(
      { light: '#FFFFFF', fill: '#FAFBFD', shade: '#D9DCE5', deep: '#AEB3C2' },
      { neck: 'collar', hand: '#8FD3FF', legs: ['#4A4B55', '#2C2D34'], boots: '#1E1E24' },
    ),
    visor: V.emerald,
    line: 'Eureka!',
    details: (c) => (
      <G>
        <Path d="M52 84 L68 84 L66 125 L54 125 Z" fill="#2CB5A8" />
        <Path d="M52 84 L54 125 M68 84 L66 125" stroke={c.deep} strokeWidth={1.2} />
        <Rect x={35} y={99} width={11} height={8} rx={1} fill={c.shade} />
        <Path d="M38 99 L38 94 M41 99 L41 95 M44 99 L44 93.5" stroke={OUTLINE} strokeWidth={1.6} strokeLinecap="round" />
        <Path d="M38 99 L38 95 M41 99 L41 96 M44 99 L44 94.5" stroke="#4FB8FF" strokeWidth={0.9} />
        <Rect x={73} y={98} width={9} height={5} rx={1} fill="#FFFFFF" stroke={c.deep} strokeWidth={0.8} />
        <Path d="M74.5 100.5 L80.5 100.5" stroke="#4FB8FF" strokeWidth={1} />
        {folds(c)}
      </G>
    ),
    face: () => (
      <G>
        <Path d="M31 46 L38 47 M82 47 L89 46" stroke="#3A3B46" strokeWidth={2.4} strokeLinecap="round" />
        <Path d="M55 49 Q60 46.5 65 49" stroke="#3A3B46" strokeWidth={2.2} fill="none" />
        <Circle cx={46.5} cy={49.5} r={8.5} fill="#FFD27A" fillOpacity={0.3} stroke="#3A3B46" strokeWidth={3} />
        <Circle cx={73.5} cy={49.5} r={8.5} fill="#FFD27A" fillOpacity={0.3} stroke="#3A3B46" strokeWidth={3} />
        <Path d="M42 45 Q44 43 47 43" stroke="#FFFFFF" strokeOpacity={0.7} strokeWidth={1.1} fill="none" strokeLinecap="round" />
      </G>
    ),
    hold: { right: () => <Flask /> },
    upright: { right: true },
    move: {
      duration: 1600,
      face: 'excited',
      frame: (a) => {
        const r = raise(a, REST_R, [-80, -140], 0.25, 0.75);
        const shake = 12 * Math.sin(a * Math.PI * 16) * bell(seg(a, 0.25, 0.7));
        return { right: [r[0], r[1] + shake] };
      },
      effect: (a, ctx) => {
        const mouth: Point = [ctx.hands.right.at[0], ctx.hands.right.at[1] - 9];
        return (
          <G>
            {[0, 1, 2, 3, 4].map((i) => {
              const k = seg(a, 0.25 + i * 0.07, 0.6 + i * 0.07);
              if (k <= 0 || k >= 1) return null;
              return <Circle key={i} cx={mouth[0] + 4 * Math.sin(k * 8 + i)} cy={mouth[1] - 26 * k} r={1.8 + (i % 2)} fill="#7CFF6B" fillOpacity={(1 - k) * 0.9} stroke="#2E9A57" strokeWidth={0.6} />;
            })}
            <Puffs at={[mouth[0], mouth[1] - 6]} k={seg(a, 0.7, 0.95)} color="#E8FFE0" spread={12} />
          </G>
        );
      },
    },
  },

  pirate: {
    body: {
      cloth: { light: '#D8545D', fill: '#A8323A', shade: '#7E2229', deep: '#561419' },
      sleeve: { light: '#D8545D', fill: '#A8323A', cuff: GOLD },
      hand: LIMBS,
      legs: ['#3A2E24', '#241C16'],
      boots: '#1E1A17',
      neck: 'collar',
    },
    visor: V.night,
    line: 'Arrr!',
    details: () => (
      <G>
        <Rect x={51} y={84} width={18} height={41} fill="#F4F5F8" />
        {[88, 95, 102, 109, 116, 123].map((y) => (
          <Rect key={y} x={51} y={y} width={18} height={3} fill="#2B3A67" />
        ))}
        <Path d="M51 84 L51 125 M69 84 L69 125" stroke={OUTLINE} strokeWidth={1.2} />
        {[96, 104].map((y) => (
          <G key={y}>
            <Circle cx={47} cy={y} r={1.8} fill={GOLD} />
            <Circle cx={73} cy={y} r={1.8} fill={GOLD} />
          </G>
        ))}
        <Belt y={111} color="#4A2E17" />
      </G>
    ),
    head: (ctx) => (
      <G>
        <Tricorn />
        <Parrot a={ctx.a} />
      </G>
    ),
    face: (ctx) => <EyePatch uid={ctx.uid} />,
    hold: { right: () => <Cutlass /> },
    move: {
      duration: 1500,
      face: 'excited',
      frame: (a) => ({ rot: 6 * Math.sin(a * Math.PI * 4) * bell(a), right: raise(a, REST_R, [-150, -172], 0.22, 0.8) }),
    },
  },

  ninja: {
    body: {
      cloth: { light: '#55566A', fill: '#2C2D36', shade: '#1F2027', deep: '#121318' },
      sleeve: { light: '#55566A', fill: '#2C2D36', cuff: '#80818E' },
      hand: '#2C2D36',
      legs: ['#2C2D36', '#17181D'],
      boots: '#3A3B46',
      neck: 'wrap',
    },
    visor: V.night,
    line: 'Shh!',
    details: (c) => (
      <G>
        <Path d="M50 84 L60 100 L70 84 Z" fill="#3E3F4C" />
        <Path d="M44 84 L66 111" stroke={c.light} strokeOpacity={0.6} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M76 84 L60.5 103" stroke={c.light} strokeOpacity={0.45} strokeWidth={2.2} strokeLinecap="round" />
        <Belt y={109} color={RED} buckle={RED} height={7} />
        {folds(c)}
      </G>
    ),
    front: () => (
      <G>
        <Path d="M67 115 L63.5 124 M69 115 L72.5 123" stroke={OUTLINE} strokeWidth={4.4} strokeLinecap="round" />
        <Path d="M67 115 L63.5 124 M69 115 L72.5 123" stroke={RED} strokeWidth={2.6} strokeLinecap="round" />
      </G>
    ),
    head: (ctx) => <Headband color="#2C2D36" a={ctx.a} plate />,
    face: (ctx) => <NinjaMask uid={ctx.uid} />,
    hold: { right: (ctx) => (ctx.a !== null && ctx.a > 0.04 && ctx.a < 0.38 ? <Shuriken /> : null) },
    move: {
      duration: 1100,
      face: 'focused',
      frame: (a) => ({
        right: keys(a, [
          [0, REST_R],
          [0.25, [-40, -150]],
          [0.38, [-95, -100]],
          [0.6, [-95, -100]],
          [1, REST_R],
        ]),
        rot: -3 * bell(seg(a, 0.2, 0.6)),
      }),
      effect: (a) => {
        const k = seg(a, 0.38, 0.72);
        if (k <= 0 || k >= 1) return null;
        const start = armJoints(SHOULDER_R, [-95, -100]).hand;
        const x = start[0] + 4 + 44 * k;
        const y = start[1] - 8 * k;
        return (
          <G>
            <Path d={`M${x - 14} ${y - 2} L${x - 6} ${y - 2} M${x - 16} ${y + 2} L${x - 7} ${y + 2}`} stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1.2} strokeLinecap="round" />
            <G transform={`rotate(${900 * k} ${x} ${y})`}>
              <Path d={starPath(x, y, 6, 1.8)} fill="#B9BFCC" {...thin} />
              <Circle cx={x} cy={y} r={1.4} fill={OUTLINE} />
            </G>
          </G>
        );
      },
    },
  },

  rockstar: {
    body: suit({ light: '#4A4A56', fill: '#26262E', shade: '#18181E', deep: '#0E0E12' }, { neck: 'none', legs: ['#3B5B8C', '#25395A'], boots: '#111114', sleeve: { light: '#4A4A56', fill: '#26262E', cuff: '#B9BFCC' } }),
    visor: V.plum,
    line: 'Rock on!',
    rest: { left: GUITAR_LEFT, right: GUITAR_RIGHT },
    details: () => (
      <G>
        <Path d="M50 84 L60 104 L70 84 Z" fill={RED} />
        <Path d="M50 84 L60 104 L70 84" stroke={OUTLINE} strokeOpacity={0.6} strokeWidth={1} fill="none" />
        {[36, 42, 78, 84].map((x) => (
          <Circle key={x} cx={x} cy={93} r={1.3} fill="#C9CFD9" />
        ))}
      </G>
    ),
    front: () => (
      // The guitar sits across the body, under the arms.
      <G>
        <Path d="M53 104 L12 95" stroke={OUTLINE} strokeWidth={7} strokeLinecap="round" />
        <Path d="M53 104 L12 95" stroke="#8B5E3C" strokeWidth={4.4} strokeLinecap="round" />
        <Rect x={4} y={90} width={10} height={8} rx={2} fill="#26262E" {...thin} transform="rotate(12 9 94)" />
        <Ellipse cx={56} cy={104} rx={9} ry={7} fill={RED} {...line} transform="rotate(-12 56 104)" />
        <Ellipse cx={67} cy={110} rx={12.5} ry={9.5} fill={RED} {...line} transform="rotate(-12 67 110)" />
        <Path d="M60 108 L70 106 L72 113 L63 115 Z" fill="#FFFFFF" fillOpacity={0.9} {...thin} />
        <Rect x={63} y={106} width={8} height={2.5} rx={0.6} fill={OUTLINE} transform="rotate(-12 67 107)" />
        <Path d="M69 110 L13 98 M69 112 L13 96" stroke="#E9EDF3" strokeOpacity={0.7} strokeWidth={0.6} />
      </G>
    ),
    face: () => (
      <G>
        <Path d="M54.5 48 Q60 45.5 65.5 48" stroke="#FFFFFF" strokeWidth={2} fill="none" />
        <Path d={star5Path(46.5, 49.5, 9.5)} fill={GOLD} fillOpacity={0.85} stroke="#FFFFFF" strokeWidth={1.8} strokeLinejoin="round" />
        <Path d={star5Path(73.5, 49.5, 9.5)} fill={PINK} fillOpacity={0.85} stroke="#FFFFFF" strokeWidth={1.8} strokeLinejoin="round" />
      </G>
    ),
    move: {
      duration: 1700,
      face: 'excited',
      frame: (a) => ({
        right: [GUITAR_RIGHT[0], GUITAR_RIGHT[1] + 16 * Math.sin(a * Math.PI * 14) * bell(seg(a, 0.05, 0.95))],
        dy: -3 * Math.abs(Math.sin(a * Math.PI * 6)),
        rot: 4 * Math.sin(a * Math.PI * 6) * bell(a),
      }),
      effect: (a) => (
        <G>
          {[0, 1, 2].map((i) => {
            const k = seg(a, i * 0.22, i * 0.22 + 0.55);
            if (k <= 0 || k >= 1) return null;
            return <Note key={i} x={72 + i * 9 + 5 * Math.sin(k * 6)} y={100 - 46 * k} color={[GOLD, PINK, '#8FD8FF'][i]} opacity={1 - k} />;
          })}
        </G>
      ),
    },
  },

  dino: {
    body: suit(
      { light: '#8EE6AE', fill: '#4CC47A', shade: '#2E9A57', deep: '#1E6E3D' },
      { neck: 'none', hand: '#4CC47A', legs: ['#4CC47A', '#2E9A57'], boots: '#3FA866', sleeve: { light: '#8EE6AE', fill: '#4CC47A', cuff: '#4CC47A' } },
    ),
    visor: V.emerald,
    line: 'RAWR!',
    details: () => (
      <G>
        <Ellipse cx={60} cy={109} rx={16} ry={14} fill="#E8F7B8" />
        <Path d="M46 103 Q60 106 74 103 M45 110 Q60 113 75 110 M47 117 Q60 120 73 117" stroke="#C9DE8A" strokeWidth={1.4} fill="none" />
      </G>
    ),
    back: (ctx) => {
      const wag = ctx.a === null ? 0 : 12 * Math.sin(ctx.a * Math.PI * 8);
      return (
        <G transform={`rotate(${wag} 84 120)`}>
          <Path d="M80 112 Q100 114 112 130 Q102 129 97 127 L99 134 Q90 128 82 126 Z" fill="#4CC47A" {...line} />
          <Path d="M92 115 L95 108 L98 117 M101 119 L106 114 L106 123" fill="#F5A623" stroke={OUTLINE} strokeWidth={1.1} strokeLinejoin="round" />
        </G>
      );
    },
    head: () => (
      <G>
        {[
          [40, 16],
          [49, 11],
          [71, 11],
          [80, 16],
        ].map(([x, y]) => (
          <Path key={x} d={`M${x - 4} ${y + 4} L${x} ${y - 5} L${x + 4} ${y + 4} Z`} fill="#F5A623" {...thin} />
        ))}
        <Path d="M22 50 Q20 12 60 9 Q100 12 98 50 Q96 34 88 28 Q74 20 60 20 Q46 20 32 28 Q24 34 22 50 Z" fill="#4CC47A" {...line} />
        <Circle cx={38} cy={23} r={4.2} fill="#FFFFFF" {...thin} />
        <Circle cx={82} cy={23} r={4.2} fill="#FFFFFF" {...thin} />
        <Circle cx={39} cy={23.5} r={2} fill={OUTLINE} />
        <Circle cx={81} cy={23.5} r={2} fill={OUTLINE} />
        <Path d="M42 27 L45 32 L48 27 Z M52 26 L55 31 L58 26 Z M62 26 L65 31 L68 26 Z M72 27 L75 32 L78 27 Z" fill="#FFFFFF" stroke={OUTLINE} strokeWidth={0.9} strokeLinejoin="round" />
      </G>
    ),
    move: {
      duration: 1300,
      face: 'excited',
      frame: (a) => {
        const roar = bell(seg(a, 0.12, 0.88));
        return {
          left: raise(a, REST_L, [120, 150], 0.18, 0.82),
          right: raise(a, REST_R, [-120, -150], 0.18, 0.82),
          dx: 1.8 * Math.sin(a * Math.PI * 28) * roar,
          scale: 1 + 0.05 * roar,
        };
      },
      effect: (a) => {
        const k = seg(a, 0.2, 0.85);
        if (k <= 0 || k >= 1) return null;
        const o = 4 * ((k * 3) % 1);
        return (
          <G opacity={bell(k)} stroke="#FFFFFF" strokeWidth={1.8} fill="none" strokeLinecap="round">
            <Path d={`M${14 - o} 38 Q${8 - o} 48 ${14 - o} 58`} />
            <Path d={`M${8 - o} 34 Q${0 - o} 48 ${8 - o} 62`} />
            <Path d={`M${106 + o} 38 Q${112 + o} 48 ${106 + o} 58`} />
            <Path d={`M${112 + o} 34 Q${120 + o} 48 ${112 + o} 62`} />
          </G>
        );
      },
    },
  },

  wizard: {
    body: {
      cloth: { light: '#9A7BF0', fill: '#5B3FA8', shade: '#47308A', deep: '#2E1F66' },
      sleeve: { light: '#9A7BF0', fill: '#5B3FA8', cuff: GOLD },
      hand: LIMBS,
      legs: ['#5E5F6A', '#33343C'],
      boots: '#2B2C33',
      neck: 'robeHood',
      shape: 'robe',
    },
    visor: V.plum,
    line: 'Abracadabra!',
    details: () => (
      <G>
        <Path d={starPath(42, 104, 3)} fill={GOLD} />
        <Path d={starPath(77, 119, 2.6)} fill={GOLD} />
        <Path d={starPath(43, 125, 2.2)} fill={GOLD} fillOpacity={0.8} />
        <Path d="M76 95 A5 5 0 1 0 81 102 A4 4 0 1 1 76 95 Z" fill={GOLD} />
        <Rect x={57.5} y={84} width={5} height={56} fill={GOLD} />
        <Path d="M57.5 84 L57.5 140 M62.5 84 L62.5 140" stroke={OUTLINE} strokeOpacity={0.5} strokeWidth={0.9} />
        <Path d="M25 131.5 Q60 137 95 131.5" stroke={GOLD} strokeWidth={3} fill="none" />
      </G>
    ),
    head: () => <WizardHat />,
    hold: { right: () => <Wand /> },
    move: {
      duration: 1500,
      face: 'starry',
      frame: (a) => {
        const r = raise(a, REST_R, [-150, -172], 0.22, 0.75);
        const swirl = a > 0.22 && a < 0.75 ? 12 * Math.sin((a - 0.22) * Math.PI * 9) : 0;
        return { right: [r[0], r[1] + swirl] };
      },
      effect: (a, ctx) => <Burst at={tipOf(ctx, 'right', 21.5)} k={seg(a, 0.25, 0.9)} colors={[GOLD, '#C9A2FF', '#8FD8FF']} />,
    },
  },

  viking: {
    body: suit(
      { light: '#7AA0E0', fill: '#3E6BB0', shade: '#2E528A', deep: '#1F3A66' },
      { neck: 'fur', legs: ['#6B4A2E', '#4A321E'], boots: '#8B5E3C', sleeve: { light: '#7AA0E0', fill: '#3E6BB0', cuff: '#8B5E3C' } },
    ),
    visor: V.ice,
    line: 'Skål!',
    details: (c) => (
      <G>
        <Path d="M24 84 L39 84 L40 125 L24 125 Z M96 84 L81 84 L80 125 L96 125 Z" fill="#8B5E3C" />
        <Path d="M33 92 Q35 96 33 100 M33 106 Q35 110 33 114 M87 92 Q85 96 87 100 M87 106 Q85 110 87 114" stroke="#5E3D24" strokeWidth={1.2} fill="none" strokeLinecap="round" />
        <Belt y={111} color="#4A321E" buckle="#C9CFD9" />
        {folds(c)}
      </G>
    ),
    head: () => <VikingHorns />,
    face: () => <Beard color="#E07A2E" dark="#B85E1C" />,
    hold: { right: (ctx) => <Mug tilt={ctx.a === null ? 0 : -28 * bell(seg(ctx.a, 0.3, 0.72))} /> },
    upright: { right: true },
    move: {
      duration: 1300,
      face: 'excited',
      frame: (a) => ({ right: raise(a, REST_R, [-150, -170], 0.3, 0.72), dy: -5 * bell(seg(a, 0.22, 0.5)) }),
      effect: (a, ctx) => {
        const k = seg(a, 0.32, 0.75);
        if (k <= 0 || k >= 1) return null;
        const top: Point = [ctx.hands.right.at[0] - 2, ctx.hands.right.at[1] - 14];
        return (
          <G opacity={1 - k}>
            {[-1.2, -0.4, 0.5, 1.3].map((v, i) => (
              <Circle key={i} cx={top[0] + v * 14 * k} cy={top[1] - 22 * k + 26 * k * k} r={2.2 - i * 0.2} fill="#FFFDF2" stroke="#D9CFA8" strokeWidth={0.6} />
            ))}
          </G>
        );
      },
    },
  },

  samurai: {
    body: suit(
      { light: '#F27D84', fill: '#C8323C', shade: '#9C2430', deep: '#6B1620' },
      { neck: 'wrap', legs: ['#2E3656', '#1B2138'], boots: '#3A3B46', sleeve: { light: '#F27D84', fill: '#C8323C', cuff: '#F4F1EA' } },
    ),
    visor: V.ember,
    line: 'Hyah!',
    details: (c) => (
      <G>
        <Path d="M44 84 L64 110" stroke="#F4F1EA" strokeWidth={4.5} strokeLinecap="round" />
        <Path d="M76 84 L58 106" stroke="#F4F1EA" strokeWidth={4.5} strokeLinecap="round" />
        <Rect x={24} y={109} width={72} height={8} fill="#1E2238" />
        <Path d="M24 113 L96 113" stroke={GOLD} strokeWidth={1.4} />
        {folds(c)}
      </G>
    ),
    // The katana waits in its scabbard on the left hip until it's drawn.
    front: (ctx) => (
      <G>
        <Path d="M46 113 L17 100" stroke={OUTLINE} strokeWidth={6.5} strokeLinecap="round" />
        <Path d="M46 113 L17 100" stroke="#2A1E2E" strokeWidth={4.2} strokeLinecap="round" />
        <Circle cx={45} cy={112.5} r={2.6} fill={GOLD} {...thin} />
        {ctx.a === null && (
          <G>
            <Path d="M47 113.5 L57 118" stroke={OUTLINE} strokeWidth={5} strokeLinecap="round" />
            <Path d="M47 113.5 L57 118" stroke="#F4F1EA" strokeWidth={3} strokeLinecap="round" />
            <Path d="M50 114 L51 116.5 M53.5 115.5 L54.5 118" stroke={RED} strokeWidth={1} />
          </G>
        )}
      </G>
    ),
    head: (ctx) => <Headband color="#F4F1EA" a={ctx.a} />,
    hold: { right: (ctx) => (ctx.a !== null && ctx.a > 0.05 && ctx.a < 0.95 ? <Katana /> : null) },
    move: {
      duration: 1150,
      face: 'focused',
      frame: (a) => ({
        // Raise overhead, then a fast diagonal cut across the body to the lower left, and back.
        right: keys(a, [
          [0, REST_R],
          [0.12, [-60, -90]],
          [0.3, [-165, -178]],
          [0.38, [-172, -192]],
          [0.5, [-322, -290]],
          [0.78, [-322, -290]],
          [1, [-374, -366]],
        ]),
        rot: 5 * bell(seg(a, 0.38, 0.85)),
        dx: -3 * bell(seg(a, 0.38, 0.85)),
      }),
      effect: (a) => {
        if (a < 0.42) return null;
        const fade = 1 - seg(a, 0.5, 0.78);
        if (fade <= 0) return null;
        return (
          <G opacity={fade}>
            <Path d="M97 18 A72 72 0 0 0 22 108" stroke="#FFFFFF" strokeOpacity={0.25} strokeWidth={10} fill="none" strokeLinecap="round" />
            <Path d="M97 18 A72 72 0 0 0 22 108" stroke="#FFFFFF" strokeWidth={2.6} fill="none" strokeLinecap="round" />
            <Path d="M88 22 A64 64 0 0 0 28 100" stroke="#FFC59A" strokeOpacity={0.6} strokeWidth={1.4} fill="none" strokeLinecap="round" />
          </G>
        );
      },
    },
  },

  knight: {
    body: {
      cloth: { light: '#FFFFFF', fill: '#D3D8E2', shade: '#98A0B0', deep: '#6B7384' },
      sleeve: { light: '#FFFFFF', fill: '#C8CED9', cuff: '#8C94A4' },
      hand: '#A7AEBC',
      legs: ['#D3D8E2', '#8C94A4'],
      boots: '#757D8D',
      neck: 'gorget',
      metal: true,
      elbow: '#B4BBC8',
      pauldrons: true,
    },
    visor: V.ocean,
    line: 'For glory!',
    rest: { left: SHIELD_REST },
    details: (c) => (
      <G>
        <Path d="M60 86 L60 109" stroke={c.light} strokeOpacity={0.9} strokeWidth={1.6} />
        <Path d="M34 99 Q60 109 86 99" stroke={c.deep} strokeOpacity={0.55} strokeWidth={INNER} fill="none" />
        <Belt y={109} color="#5A3E2B" />
        <Path d="M40 116 L40 124 M50 116 L50 125 M60 116 L60 125 M70 116 L70 125 M80 116 L80 124" stroke={c.deep} strokeWidth={INNER} />
      </G>
    ),
    head: () => (
      <G>
        <Rect x={31} y={22} width={6} height={6} rx={1.2} fill={GOLD} {...thin} transform="rotate(-30 34 25)" />
        <Path d="M35 24 C29 16 23 10 19 -1 C28 3 34 9 39 18 Z" fill={RED} {...line} />
        <Path d="M33 18 Q28 12 24 4" stroke="#FF9AA0" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      </G>
    ),
    hold: { left: () => <Shield />, right: () => <Sword /> },
    upright: { left: true },
    move: {
      duration: 1300,
      face: 'excited',
      frame: (a) => ({
        right: raise(a, REST_R, [-168, -180], 0.3, 0.75),
        left: raise(a, SHIELD_REST, [30, -60], 0.3, 0.75),
        dy: -5 * bell(seg(a, 0.2, 0.45)),
      }),
      effect: (a, ctx) => {
        const k = bell(seg(a, 0.32, 0.8));
        if (k <= 0) return null;
        const tip = tipOf(ctx, 'right', 30);
        return (
          <G>
            <Circle cx={tip[0]} cy={tip[1]} r={6 * k} fill={GOLD} fillOpacity={0.3} />
            <Path d={starPath(tip[0], tip[1], 8 * k, 1.6 * k)} fill="#FFFFFF" />
          </G>
        );
      },
    },
  },

  hero: {
    body: {
      cloth: { light: '#7FA6FF', fill: '#2F6BFF', shade: '#1F4FCC', deep: '#173A99' },
      sleeve: { light: '#7FA6FF', fill: '#2F6BFF', cuff: RED },
      hand: RED,
      legs: ['#2F6BFF', '#1F4FCC'],
      boots: RED,
      neck: 'none',
    },
    visor: V.ocean,
    line: 'Up, up and away!',
    details: () => <Belt y={110} color={GOLD} buckle="#FFE28A" />,
    front: () => (
      <G>
        <Path d="M60 88 L71 97.5 L60 107 L49 97.5 Z" fill={GOLD} {...thin} />
        <Path d="M61.5 90.5 L55.5 98.5 L60 98.5 L58 104.5 L65 95.5 L60.5 95.5 Z" fill={RED} />
      </G>
    ),
    back: (ctx) => <Cape color={RED} inner="#B32D33" a={ctx.a} />,
    face: () => (
      <Path
        d="M35 45 Q46 38 57 44 Q60 46 63 44 Q74 38 85 45 Q87 53 81 57 Q72 59 64 53 Q60 51 56 53 Q48 59 39 57 Q33 53 35 45 Z M41 49.5 A5.5 4.5 0 1 0 52 49.5 A5.5 4.5 0 1 0 41 49.5 Z M68 49.5 A5.5 4.5 0 1 0 79 49.5 A5.5 4.5 0 1 0 68 49.5 Z"
        fill={RED}
        fillRule="evenodd"
        stroke={OUTLINE}
        strokeWidth={1.2}
      />
    ),
    move: {
      duration: 1600,
      face: 'excited',
      frame: (a) => {
        const lift = ease(seg(a, 0, 0.3)) - ease(seg(a, 0.72, 1));
        return {
          dy: -24 * lift,
          rot: -7 * lift,
          right: raise(a, REST_R, [-172, -178], 0.25, 0.75),
          left: raise(a, REST_L, [35, 25], 0.25, 0.75),
        };
      },
      effect: (a) => {
        const lift = ease(seg(a, 0, 0.3)) - ease(seg(a, 0.72, 1));
        if (lift < 0.4) return null;
        return (
          <G opacity={lift} stroke="#FFFFFF" strokeOpacity={0.6} strokeWidth={1.6} strokeLinecap="round">
            <Path d="M46 144 L46 152" />
            <Path d="M60 146 L60 156" />
            <Path d="M74 144 L74 152" />
          </G>
        );
      },
    },
  },

  king: {
    body: {
      cloth: { light: '#E04A62', fill: '#B3203A', shade: '#8A1629', deep: '#5E0C1B' },
      sleeve: { light: '#E04A62', fill: '#B3203A', cuff: '#FBFBFF' },
      hand: LIMBS,
      legs: ['#5E5F6A', '#33343C'],
      boots: '#2B2C33',
      neck: 'ermine',
      shape: 'robe',
    },
    visor: V.gold,
    line: 'Long live the gains!',
    details: () => (
      <G>
        <Rect x={53} y={84} width={14} height={56} fill="#FBFBFF" />
        {[92, 102, 112, 122, 132].map((y, i) => (
          <Path key={y} d={`M${i % 2 ? 57 : 63} ${y} l0 3`} stroke={OUTLINE} strokeWidth={1.8} strokeLinecap="round" />
        ))}
        <Path d="M53 84 L53 140 M67 84 L67 140" stroke={OUTLINE} strokeOpacity={0.5} strokeWidth={0.9} />
        <Rect x={24} y={104} width={72} height={5} fill={GOLD} />
        <Circle cx={60} cy={106.5} r={2.6} fill="#8FD3FF" stroke={OUTLINE} strokeWidth={0.9} />
        <Path d="M25 131.5 Q60 137 95 131.5" stroke={GOLD} strokeWidth={3} fill="none" />
      </G>
    ),
    head: () => <Crown big />,
    hold: { right: () => <Scepter /> },
    move: {
      duration: 1400,
      face: 'starry',
      frame: (a) => ({ right: raise(a, REST_R, [-165, -178], 0.3, 0.75), scale: 1 + 0.04 * bell(seg(a, 0.25, 0.8)) }),
      effect: (a, ctx) => <Burst at={tipOf(ctx, 'right', 25)} k={seg(a, 0.3, 0.92)} colors={[GOLD, '#FFF3C4', '#8FD3FF']} count={8} />,
    },
  },

  ghost: {
    body: {
      cloth: { light: '#FFFFFF', fill: '#F4F6FB', shade: '#D6DAE6', deep: '#B9BFD0' },
      sleeve: { light: '#FFFFFF', fill: '#F4F6FB', cuff: '#F4F6FB' },
      hand: '#F4F6FB',
      legs: ['#F4F6FB', '#D6DAE6'],
      boots: '#F4F6FB',
      neck: 'none',
      shape: 'sheet',
    },
    visor: V.ice,
    line: 'Boo!',
    details: (c) => (
      <G>
        <Path d="M42 96 Q46 106 44 118 M78 96 Q74 106 76 118" stroke={c.shade} strokeWidth={1.4} fill="none" strokeLinecap="round" />
        <Ellipse cx={52} cy={108} rx={3} ry={2} fill={PINK} fillOpacity={0.35} />
        <Ellipse cx={68} cy={108} rx={3} ry={2} fill={PINK} fillOpacity={0.35} />
      </G>
    ),
    move: {
      duration: 1400,
      face: 'excited',
      frame: (a) => ({
        dy: -10 * bell(a),
        left: raise(a, REST_L, [110, 160], 0.25, 0.75),
        right: raise(a, REST_R, [-110, -160], 0.25, 0.75),
        scale: 1 + 0.08 * bell(seg(a, 0.35, 0.65)),
      }),
    },
  },

  angel: {
    body: {
      cloth: { light: '#FFFFFF', fill: '#FAFAFF', shade: '#D9DBEA', deep: '#B4B8CC' },
      sleeve: { light: '#FFFFFF', fill: '#FAFAFF', cuff: GOLD },
      hand: '#FFFFFF',
      legs: ['#5E5F6A', '#33343C'],
      boots: '#F2D98A',
      neck: 'robeHood',
      shape: 'robe',
    },
    visor: V.gold,
    line: 'Bless your trades!',
    details: (c) => (
      <G>
        <Path d="M42 92 Q40 112 38 134 M78 92 Q80 112 82 134 M60 100 L60 136" stroke={c.shade} strokeWidth={1.3} fill="none" />
        <Rect x={24} y={106} width={72} height={3.5} fill={GOLD} />
        <Path d="M66 109.5 L64 120 M68 109.5 L69 119" stroke={GOLD} strokeWidth={1.6} strokeLinecap="round" />
      </G>
    ),
    back: (ctx) => <AngelWings a={ctx.a} />,
    head: (ctx) => <Halo glow={ctx.a === null ? 0 : bell(ctx.a)} />,
    move: {
      duration: 1500,
      face: 'happy',
      frame: (a) => ({ dy: -12 * bell(a), left: raise(a, REST_L, [30, 20], 0.2, 0.8), right: raise(a, REST_R, [-30, -20], 0.2, 0.8) }),
      effect: (a) => (
        <G>
          {[0, 1].map((i) => {
            const k = seg(a, 0.2 + i * 0.25, 0.75 + i * 0.25);
            if (k <= 0 || k >= 1) return null;
            const x = (i ? 100 : 14) + 6 * Math.sin(k * 7);
            const y = 90 + 40 * k;
            return (
              <G key={i} opacity={1 - k} transform={`rotate(${30 * Math.sin(k * 6)} ${x} ${y})`}>
                <Path d={`M${x} ${y - 5} Q${x + 3.5} ${y} ${x} ${y + 5} Q${x - 3.5} ${y} ${x} ${y - 5} Z`} fill="#FFFFFF" stroke="#C9CDD9" strokeWidth={0.8} />
              </G>
            );
          })}
        </G>
      ),
    },
  },

  banker: {
    body: suit(
      { light: '#4E61A0', fill: '#2E3D6B', shade: '#22305A', deep: '#161F3C' },
      { neck: 'collar', legs: ['#2A3760', '#1A2342'], boots: '#111114', sleeve: { light: '#4E61A0', fill: '#2E3D6B', cuff: '#F4F5F8' } },
    ),
    visor: V.gold,
    line: 'To the moon!',
    details: (c) => (
      <G>
        <Path d="M49 84 L60 105 L71 84 Z" fill="#F4F5F8" />
        <Path d="M49 84 L58.5 103 L48 98 L43 86 Z" fill={c.deep} />
        <Path d="M71 84 L61.5 103 L72 98 L77 86 Z" fill={c.deep} />
        <Path d="M49 84 L58.5 103 M71 84 L61.5 103" stroke={OUTLINE} strokeOpacity={0.6} strokeWidth={1} />
        <Path d="M73 99 L80 99 L78 94 Z" fill={GREEN} stroke={OUTLINE} strokeWidth={0.8} />
        <Circle cx={60} cy={114} r={1.3} fill="#0E1426" />
        <Circle cx={60} cy={119} r={1.3} fill="#0E1426" />
        <Path d="M30 122 L90 122" stroke={c.deep} strokeWidth={1.2} />
      </G>
    ),
    front: () => (
      <G>
        <Path d="M57.5 87 L62.5 87 L61.5 91 L58.5 91 Z" fill="#B32D33" stroke={OUTLINE} strokeWidth={0.9} />
        <Path d="M58.5 91 L61.5 91 L63.5 107 L60 111 L56.5 107 Z" fill={RED} stroke={OUTLINE} strokeWidth={0.9} strokeLinejoin="round" />
        <Path d="M59 95 L62 98 M58.4 100 L62.6 104" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.9} />
      </G>
    ),
    face: () => (
      <G>
        <Mustache color="#D9B26E" />
        <Circle cx={73.5} cy={49.5} r={8} fill="#FFFFFF" fillOpacity={0.12} stroke={GOLD} strokeWidth={2.2} />
        <Path d="M80.5 53 Q86 60 85 70" stroke={GOLD} strokeWidth={1.1} fill="none" strokeDasharray="1.5 1.5" />
      </G>
    ),
    hold: { right: () => <MoneyBag /> },
    upright: { right: true },
    move: {
      duration: 1500,
      face: 'starry',
      frame: (a) => ({
        right: keys(a, [
          [0, REST_R],
          [0.2, [-60, -120]],
          [0.32, [-150, -175]],
          [0.5, [-120, -150]],
          [1, REST_R],
        ]),
        dy: -4 * bell(seg(a, 0.25, 0.45)),
      }),
      effect: (a) => {
        const t = seg(a, 0.3, 1);
        if (t <= 0 || t >= 1) return null;
        const from = armJoints(SHOULDER_R, [-150, -175]).hand;
        return (
          <G opacity={1 - seg(t, 0.75, 1)}>
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const vx = (i - 2.5) * 16;
              const vy = -60 - (i % 3) * 14;
              const x = from[0] - 10 + vx * t;
              const y = from[1] - 10 + vy * t + 120 * t * t;
              const spin = 360 * t * (i % 2 ? 1 : -1);
              return i % 2 ? (
                <G key={i} transform={`rotate(${spin} ${x} ${y})`}>
                  <Rect x={x - 4.5} y={y - 2.5} width={9} height={5} rx={0.8} fill="#7FD49A" stroke="#1E7A45" strokeWidth={0.8} />
                  <Circle cx={x} cy={y} r={1.2} fill="#1E7A45" />
                </G>
              ) : (
                <G key={i}>
                  <Circle cx={x} cy={y} r={3.8} fill={GOLD} stroke="#B8860B" strokeWidth={1} />
                  <Path d={`M${x} ${y - 2} L${x} ${y + 2}`} stroke="#B8860B" strokeWidth={1} />
                </G>
              );
            })}
          </G>
        );
      },
    },
  },
};
