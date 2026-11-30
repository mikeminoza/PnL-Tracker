/**
 * Dark trading-terminal look: near-black layers, a soft grey haze at the top of
 * screens, mint green for gains and actions, coral for losses, and Inter with
 * tabular figures for every number.
 *
 * The app is dark only, whatever the system setting, so screens read the same
 * as the reference design in any light.
 */
const palette = {
  /** Screen background. */
  paper: '#0B0B0C',
  /** Cards and inputs. */
  surface: '#151517',
  /** Pills, icon buttons, the selected segment. */
  raised: '#232326',
  /** Tracks behind bars and segmented controls. */
  sunken: '#111113',
  /** Top-of-screen haze. */
  glow: '#2A2A2F',
  ink: '#F4F4F5',
  muted: '#8D8D94',
  /** Dimmed cents and secondary figures. */
  dim: '#5E5E66',
  /** Hairlines and card borders. */
  rule: '#242428',
  gain: '#2FD27F',
  loss: '#F2566B',
  flat: '#8D8D94',
  /** Cautions that aren't losses: a losing streak, a middling grade. */
  warn: '#F5B54A',
  /** Buttons and links. */
  accent: '#1FB26F',
  onAccent: '#FFFFFF',
  /** Setup tags: neutral, so they never read as a gain. */
  tag: '#C9C9D1',
};

export type Palette = typeof palette;

export function usePalette(): Palette {
  return palette;
}

export function useIsDark(): boolean {
  return true;
}

export function toneColor(p: Palette, tone: 'gain' | 'loss' | 'flat'): string {
  return p[tone];
}

/** Font family names registered with expo-font in the root layout. */
export const Font = {
  /** Big figures and headings. */
  figures: 'Inter_600SemiBold',
  figuresBold: 'Inter_600SemiBold',
  figuresMedium: 'Inter_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

export const Space = {
  gutter: 18,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Type scale: a 15pt base with a large display size for the headline figure. */
export const Size = {
  hero: 46,
  h1: 28,
  h2: 22,
  h3: 17,
  body: 15,
  small: 13,
  tiny: 11,
} as const;

export const Radius = {
  sm: 10,
  md: 14,
  lg: 20,
  pill: 999,
} as const;

/** Mix a hex colour with alpha, e.g. alpha('#2FD27F', 0.2). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
