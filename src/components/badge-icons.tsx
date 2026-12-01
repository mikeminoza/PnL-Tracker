import type { ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import type { BadgeId } from '@/lib/game';

import { OUTLINE, star5Path } from './mascot-kit';

/**
 * A medal per badge: its own colour and a symbol for what it's for (a notebook for the journal,
 * a shield for stops, a flame for a habit, a diamond for six figures). Unearned badges are grey.
 * Drawn in a 40 × 46 box: the disc is centred at (20, 18) with radius 16, ribbons hang below.
 */

interface BadgeArt {
  color: string;
  /** Symbol colour on the disc: white, or dark on light discs. */
  ink: string;
  icon: (ink: string, accent: string) => ReactNode;
}

const DARK = '#2A1E08';
const s = (ink: string, width = 2.2) => ({ stroke: ink, strokeWidth: width, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' });

const ART: Record<BadgeId, BadgeArt> = {
  'first-trade': {
    color: '#38BDF8',
    ink: '#FFFFFF',
    icon: (ink) => (
      <G>
        <Path d="M14 9 L14 27" {...s(ink, 2.4)} />
        <Path d="M14.5 9.5 L27 13 L14.5 17.5 Z" fill={ink} />
      </G>
    ),
  },
  'journal-10': {
    color: '#6C7BFF',
    ink: '#FFFFFF',
    icon: (ink) => (
      <G>
        <Rect x={12.5} y={9} width={15} height={18} rx={2.2} {...s(ink)} />
        <Path d="M16.5 14 L24 14 M16.5 18 L24 18 M16.5 22 L21 22" {...s(ink, 1.8)} />
        <Path d="M12.5 12 L10.5 12 M12.5 18 L10.5 18 M12.5 24 L10.5 24" {...s(ink, 1.6)} />
      </G>
    ),
  },
  'plan-streak-5': {
    color: '#14B8A6',
    ink: '#FFFFFF',
    icon: (ink) => (
      <G>
        <Rect x={12.5} y={10} width={15} height={17.5} rx={2} {...s(ink)} />
        <Rect x={16.5} y={7.5} width={7} height={4} rx={1.2} fill={ink} />
        <Path d="M15.5 16 L17 17.5 L19.5 15 M15.5 22 L17 23.5 L19.5 21" {...s(ink, 1.7)} />
        <Path d="M21.5 16.5 L25 16.5 M21.5 22.5 L25 22.5" {...s(ink, 1.7)} />
      </G>
    ),
  },
  'perfect-week': {
    color: '#F5C84A',
    ink: DARK,
    icon: (ink) => (
      <G>
        <Rect x={11} y={11} width={18} height={15.5} rx={2.2} {...s(ink)} />
        <Path d="M11 15.5 L29 15.5 M15.5 9 L15.5 12.5 M24.5 9 L24.5 12.5" {...s(ink, 2)} />
        <Path d={star5Path(20, 21, 4.2)} fill={ink} />
      </G>
    ),
  },
  'challenges-10': {
    color: '#CD7F32',
    ink: '#FFFFFF',
    icon: (ink) => (
      <G>
        <Path d="M14 9.5 L26 9.5 L26 14 Q26 20 20 20 Q14 20 14 14 Z" fill={ink} />
        <Path d="M14 11 L11 11 Q11 16 14.5 16.5 M26 11 L29 11 Q29 16 25.5 16.5" {...s(ink, 1.8)} />
        <Path d="M20 20 L20 24 M15.5 26.5 L24.5 26.5" {...s(ink, 2.6)} />
      </G>
    ),
  },
  'grade-a': {
    color: '#A78BFA',
    ink: '#FFFFFF',
    icon: (ink) => (
      <G>
        <Path d="M13.5 27 L20 9 L26.5 27 M16 20.5 L24 20.5" {...s(ink, 2.8)} />
        <Path d="M27 9.5 L27 13.5 M25 11.5 L29 11.5" {...s(ink, 1.6)} />
      </G>
    ),
  },
  'stops-50': {
    color: '#3B82F6',
    ink: '#FFFFFF',
    icon: (ink) => (
      <G>
        <Path d="M20 8.5 L27.5 11.5 L27.5 18 Q27.5 24.5 20 28 Q12.5 24.5 12.5 18 L12.5 11.5 Z" {...s(ink)} />
        <Path d="M16.5 18 L19 20.5 L23.8 15.5" {...s(ink, 2.4)} />
      </G>
    ),
  },
  'limit-20': {
    color: '#94A3B8',
    ink: '#FFFFFF',
    icon: (ink, accent) => (
      <G>
        <Path d="M15.5 17 L15.5 14 A4.5 4.5 0 0 1 24.5 14 L24.5 17" {...s(ink, 2.4)} />
        <Rect x={12.5} y={16.5} width={15} height={11} rx={2.2} fill={ink} />
        <Circle cx={20} cy={21} r={1.6} fill={accent} />
        <Path d="M20 21.5 L20 24" stroke={accent} strokeWidth={1.4} strokeLinecap="round" />
      </G>
    ),
  },
  'trades-100': {
    color: '#E5484D',
    ink: '#FFFFFF',
    icon: (ink, accent) => (
      // A Roman centurion's helmet with its crest.
      <G>
        <Path d="M12.5 13 Q20 2.5 27.5 13" stroke={ink} strokeWidth={4.2} strokeLinecap="round" fill="none" />
        <Path d="M12.5 13 Q20 2.5 27.5 13" stroke={accent} strokeWidth={1.4} strokeLinecap="round" fill="none" strokeDasharray="1.5 1.6" />
        <Path d="M13 24 L13 18 Q13 11.5 20 11.5 Q27 11.5 27 18 L27 24 L23.5 24 L23.5 19 L16.5 19 L16.5 24 Z" fill={ink} />
        <Path d="M18 19 L18 25 M22 19 L22 25" stroke={accent} strokeWidth={1.2} />
      </G>
    ),
  },
  'journal-50': {
    color: '#FF6B3D',
    ink: '#FFFFFF',
    icon: (ink, accent) => (
      <G>
        <Path d="M20 7.5 C24.5 12.5 27.5 16 26.5 21 C25.8 25 23 27.5 20 27.5 C16.6 27.5 13.5 25 13.5 21 C13.5 17 16.5 15 18 11.5 C19 15 21 16 21.2 18.5 C22 15 21 11 20 7.5 Z" fill={ink} />
        <Path d="M20 27 C18 27 16.8 25.4 17.2 23.4 C17.6 21.6 19.2 21 19.8 19 C21.4 21 22.8 22.6 22.6 24.4 C22.4 26 21.4 27 20 27 Z" fill={accent} />
      </G>
    ),
  },
  'profit-1k': {
    color: '#4ADE80',
    ink: DARK,
    icon: (ink) => (
      <G>
        <Path d="M11.5 25.5 L17 19.5 L21 22.5 L28 13" {...s(ink, 2.6)} />
        <Path d="M23.5 12.5 L28.5 12.5 L28.5 17.5" {...s(ink, 2.6)} />
      </G>
    ),
  },
  'profit-10k': {
    color: '#16A34A',
    ink: '#FFFFFF',
    icon: (ink, accent) => (
      // A little stack of coins.
      <G>
        {[25, 21, 17].map((y) => (
          <G key={y}>
            <Rect x={13} y={y - 2.6} width={14} height={4} fill={ink} />
            <Ellipse cx={20} cy={y + 1.4} rx={7} ry={2.4} fill={ink} />
            <Ellipse cx={20} cy={y - 2.6} rx={7} ry={2.4} fill={ink} stroke={accent} strokeWidth={0.9} />
          </G>
        ))}
        <Path d="M20 10.5 L20 13.5" stroke={accent} strokeWidth={1.2} strokeLinecap="round" />
      </G>
    ),
  },
  'profit-100k': {
    color: '#22D3EE',
    ink: '#FFFFFF',
    icon: (ink, accent) => (
      <G>
        <Path d="M13 14.5 L16.5 9.5 L23.5 9.5 L27 14.5 L20 27.5 Z" fill={ink} />
        <Path d="M13 14.5 L27 14.5 M16.5 9.5 L18.5 14.5 L20 27.5 M23.5 9.5 L21.5 14.5 L20 27.5" stroke={accent} strokeWidth={1.1} strokeLinejoin="round" fill="none" />
      </G>
    ),
  },
};

export function badgeColor(id: BadgeId): string {
  return ART[id].color;
}

export function BadgeIcon({ id, earned = true, size = 34 }: { id: BadgeId; earned?: boolean; size?: number }) {
  const art = ART[id];
  const disc = earned ? art.color : '#2A2A2F';
  const ink = earned ? art.ink : '#5E5E66';
  const ribbon = earned ? art.color : '#232326';
  return (
    <Svg width={size} height={(size * 46) / 40} viewBox="0 0 40 46">
      <Path d="M12 28 L7.5 44 L13.5 40 L17.5 45 L19 31 Z M28 28 L32.5 44 L26.5 40 L22.5 45 L21 31 Z" fill={ribbon} fillOpacity={earned ? 0.75 : 1} />
      <Circle cx={20} cy={18} r={16.5} fill={disc} stroke={OUTLINE} strokeWidth={1.4} />
      {earned && <Circle cx={20} cy={18} r={13.5} stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={1.2} fill="none" />}
      {earned && <Path d="M9 13 Q11.5 6.5 18 4.6" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={1.6} fill="none" strokeLinecap="round" />}
      {art.icon(ink, disc)}
    </Svg>
  );
}
