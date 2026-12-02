import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableProps,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { formatPnl, signTone } from '@/lib/format';
import { useCountUp } from '@/lib/motion';
import { Font, Radius, Size, Space, usePalette, type Palette } from '@/lib/theme';

type Variant = 'h1' | 'h2' | 'h3' | 'body' | 'bodyStrong' | 'small' | 'smallStrong' | 'tiny';

const makeVariantStyle = (p: Palette): Record<Variant, TextStyle> => ({
  h1: { fontFamily: Font.figures, fontSize: Size.h1, lineHeight: Size.h1 * 1.15, letterSpacing: -0.6, color: p.ink },
  h2: { fontFamily: Font.figures, fontSize: Size.h2, lineHeight: Size.h2 * 1.2, letterSpacing: -0.4, color: p.ink },
  h3: { fontFamily: Font.bodySemi, fontSize: Size.h3, lineHeight: Size.h3 * 1.3, letterSpacing: -0.2, color: p.ink },
  body: { fontFamily: Font.body, fontSize: Size.body, lineHeight: Size.body * 1.45, color: p.ink },
  bodyStrong: { fontFamily: Font.bodyMedium, fontSize: Size.body, lineHeight: Size.body * 1.45, color: p.ink },
  small: { fontFamily: Font.body, fontSize: Size.small, lineHeight: Size.small * 1.45, color: p.muted },
  smallStrong: { fontFamily: Font.bodyMedium, fontSize: Size.small, lineHeight: Size.small * 1.45, color: p.ink },
  tiny: { fontFamily: Font.body, fontSize: Size.tiny, lineHeight: Size.tiny * 1.4, color: p.muted },
});

// Built once per palette rather than for every piece of text on every render.
const variantStyles = new WeakMap<Palette, Record<Variant, TextStyle>>();
function variantStyle(p: Palette): Record<Variant, TextStyle> {
  let styles = variantStyles.get(p);
  if (!styles) variantStyles.set(p, (styles = makeVariantStyle(p)));
  return styles;
}

export function Txt({ variant = 'body', color, style, ...rest }: TextProps & { variant?: Variant; color?: string }) {
  const p = usePalette();
  return <Text {...rest} style={[variantStyle(p)[variant], color ? { color } : null, style]} />;
}

/**
 * A P&L figure in tabular Inter, coloured by sign. Large figures dim their
 * cents like a price board, and can count up to their value.
 */
export function Pnl({
  value,
  size = Size.body,
  weight = 'bold',
  style,
  format = formatPnl,
  dimCents = false,
  animate = false,
}: {
  value: number;
  size?: number;
  weight?: 'heavy' | 'bold' | 'medium';
  style?: StyleProp<TextStyle>;
  format?: (n: number) => string;
  dimCents?: boolean;
  animate?: boolean;
}) {
  const p = usePalette();
  // Only figures that ask to count up run the per-frame count; the rest just show their value.
  const shown = useCountUp(value, { fromZero: true, enabled: animate });
  // The colour follows the real value, so a count-up never flashes the wrong sign.
  const color = p[signTone(value)];
  const fontFamily = weight === 'medium' ? Font.figuresMedium : Font.figures;
  const text = format(shown);
  const dot = dimCents ? text.lastIndexOf('.') : -1;
  const base: TextStyle = {
    fontFamily,
    fontSize: size,
    lineHeight: size * 1.15,
    letterSpacing: size >= 30 ? -1.2 : size >= 20 ? -0.4 : 0,
    color,
    fontVariant: ['tabular-nums'],
  };
  return (
    <Text style={[base, style]} accessibilityLabel={format(value)}>
      {dot > 0 ? (
        <>
          {text.slice(0, dot)}
          <Text style={{ color: p.dim }}>{text.slice(dot)}</Text>
        </>
      ) : (
        text
      )}
    </Text>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A Pressable that settles in slightly while pressed: quiet, physical feedback. */
export function PressableScale({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        if (!reduce) scale.set(withTiming(scaleTo, { duration: 90 }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withTiming(1, { duration: 180 }));
        onPressOut?.(e);
      }}
      style={[style, animated]}>
      {children}
    </AnimatedPressable>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
  icon,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
}) {
  const p = usePalette();
  const bg = kind === 'primary' ? p.accent : kind === 'secondary' ? p.raised : kind === 'danger' ? p.surface : 'transparent';
  const fg = kind === 'primary' ? p.onAccent : kind === 'danger' ? p.loss : kind === 'ghost' ? p.gain : p.ink;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : 1 },
        kind === 'danger' && { borderWidth: 1, borderColor: p.rule },
        style,
      ]}>
      {icon}
      <Text style={[styles.buttonLabel, { color: fg }]}>{label}</Text>
    </PressableScale>
  );
}

/** Round dark icon button, as used for back, close and actions in the header. */
export function IconButton({
  onPress,
  label,
  children,
  size = 40,
  disabled = false,
}: {
  onPress: () => void;
  label: string;
  children: ReactNode;
  size?: number;
  disabled?: boolean;
}) {
  const p = usePalette();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      scaleTo={0.92}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.raised, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      {children}
    </PressableScale>
  );
}

/** Pill segmented control with a thumb that slides to the chosen option. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tone,
  style,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  /** Optional colour per option for the selected state, e.g. long = gain. */
  tone?: Partial<Record<T, string>>;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const segment = options.length ? (width - PAD * 2) / options.length : 0;
  const x = useSharedValue(0);
  const placed = useRef(false);
  const target = PAD + index * segment;
  useEffect(() => {
    if (width === 0) return;
    // Jump into place the first time; slide after that.
    x.set(reduce || !placed.current ? target : withTiming(target, { duration: 220 }));
    placed.current = true;
  }, [target, width, reduce, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segmented, { backgroundColor: p.surface, borderColor: p.rule }, style]}>
      {width > 0 && <Animated.View style={[styles.thumb, { width: segment, backgroundColor: p.raised }, thumb]} />}
      {options.map((o) => {
        const selected = o.key === value;
        const selectedColor = tone?.[o.key] ?? p.ink;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(o.key)}
            style={styles.segment}>
            <Text
              numberOfLines={1}
              style={[styles.segmentLabel, { color: selected ? selectedColor : p.muted, fontFamily: selected ? Font.bodySemi : Font.bodyMedium }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PAD = 4;

export function Rule({ style }: { style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: p.rule }, style]} />;
}

/** Rounded panel on the dark background, with a faint edge so it lifts off the page. */
export function Card({ children, style, glass = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; glass?: boolean }) {
  const p = usePalette();
  if (glass) {
    // The headline card in the reference: a lighter top fading into the panel colour.
    return (
      <LinearGradient
        colors={['#26262B', p.surface]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.4, y: 1 }}
        style={[styles.card, { borderColor: 'rgba(255,255,255,0.07)' }, style]}>
        {children}
      </LinearGradient>
    );
  }
  return <View style={[styles.card, { backgroundColor: p.surface, borderColor: 'rgba(255,255,255,0.05)' }, style]}>{children}</View>;
}

/** Soft grey haze across the top of a screen, like light falling on the page. */
export function Glow({ height = 360 }: { height?: number }) {
  const p = usePalette();
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[p.glow, 'rgba(11,11,12,0)']}
      style={[StyleSheet.absoluteFill, { height, bottom: undefined }]}
    />
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: Radius.pill,
    paddingHorizontal: Space.xl,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Space.sm,
  },
  buttonLabel: {
    fontFamily: Font.bodySemi,
    fontSize: 16,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: Radius.pill,
    padding: PAD,
    borderWidth: StyleSheet.hairlineWidth,
  },
  thumb: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: 0,
    borderRadius: Radius.pill,
  },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Space.xs,
  },
  segmentLabel: {
    fontSize: Size.small,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
});
