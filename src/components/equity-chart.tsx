import { useEffect, useId, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { formatDay } from '@/lib/dates';
import { formatPnl } from '@/lib/format';
import { useReduceMotion } from '@/lib/motion';
import type { EquityPoint } from '@/lib/pnl';
import { Font, Radius, Size, alpha, usePalette } from '@/lib/theme';

import { Txt } from './ui';

const PAD_TOP = 16;
const PAD_BOTTOM = 8;
const DOT_ROOM = 8;

/**
 * Cumulative P&L as a glowing line over a fading fill, green above zero and
 * red below. It draws itself in from the left whenever the data changes, and
 * pressing and dragging across it shows the running total on each day.
 */
export function EquityChart({ points, height = 200 }: { points: EquityPoint[]; height?: number }) {
  const p = usePalette();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));

  // The curve is drawn once, whole; a window sliding open from the left reveals it. Both are
  // transforms on the UI thread, so the draw-in doesn't rebuild the paths on every frame.
  const reduce = useReduceMotion();
  const reveal = useSharedValue(reduce ? 1 : 0);
  const key = points.map((pt) => `${pt.date}:${pt.value}`).join('|');
  useEffect(() => {
    if (reduce) {
      reveal.set(1);
      return;
    }
    reveal.set(0);
    reveal.set(withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [key, reduce, reveal]);
  const windowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -width * (1 - reveal.get()) }] }), [width]);
  const curveStyle = useAnimatedStyle(() => ({ transform: [{ translateX: width * (1 - reveal.get()) }] }), [width]);

  if (points.length < 2) {
    return (
      <View style={{ height, justifyContent: 'center' }} onLayout={onLayout}>
        <Txt variant="small">Your equity curve appears once you have trades in this period.</Txt>
      </View>
    );
  }

  const values = points.map((pt) => pt.value);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const innerH = height - PAD_TOP - PAD_BOTTOM;
  const innerW = Math.max(0, width - DOT_ROOM);
  const x = (i: number) => (i / (points.length - 1)) * innerW;
  const y = (v: number) => PAD_TOP + ((max - v) / span) * innerH;
  const zeroY = y(0);

  // A long history has several days to a pixel: draw only each 2px column's first, lowest,
  // highest and last day, which looks the same and keeps every peak and dip.
  const line = thinned(values, Math.max(2, Math.floor(innerW / 2)))
    .map((i, k) => `${k === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(values[i]).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${zeroY.toFixed(1)} L0,${zeroY.toFixed(1)} Z`;

  const last = points[points.length - 1];
  const lastColor = last.value >= 0 ? p.gain : p.loss;

  const pick = (e: GestureResponderEvent) => {
    if (!innerW) return;
    const i = Math.round((Math.max(0, Math.min(innerW, e.nativeEvent.locationX)) / innerW) * (points.length - 1));
    setActive(i);
  };

  const shown = active !== null ? points[active] : null;
  const tipLeft = active !== null ? Math.max(0, Math.min(width - 132, x(active) - 66)) : 0;

  // Three dates along the bottom; the first point is the zero day before trading started, so skip it.
  const labelIdx = [1, Math.round((points.length - 1) / 2), points.length - 1].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <View>
      <View
        style={{ height }}
        onLayout={onLayout}
        accessibilityLabel={`Equity curve: ${formatPnl(last.value)} over ${points.length - 1} trading days`}
        accessibilityHint="Press and drag across the chart to see the total on each day"
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setActive(null)}
        onResponderTerminate={() => setActive(null)}>
        {width > 0 && (
          <Animated.View style={[styles.window, windowStyle]}>
          <Animated.View style={curveStyle}>
          <Svg width={width} height={height}>
            <Defs>
              <ClipPath id={`${id}above`}>
                <Rect x={0} y={0} width={width} height={zeroY} />
              </ClipPath>
              <ClipPath id={`${id}below`}>
                <Rect x={0} y={zeroY} width={width} height={height - zeroY} />
              </ClipPath>
              <LinearGradient id={`${id}gain`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={p.gain} stopOpacity={0.3} />
                <Stop offset="1" stopColor={p.gain} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id={`${id}loss`} x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor={p.loss} stopOpacity={0.3} />
                <Stop offset="1" stopColor={p.loss} stopOpacity={0} />
              </LinearGradient>
            </Defs>

            <Path d={area} fill={`url(#${id}gain)`} clipPath={`url(#${id}above)`} />
            <Path d={area} fill={`url(#${id}loss)`} clipPath={`url(#${id}below)`} />

            <Line x1={0} x2={width} y1={zeroY} y2={zeroY} stroke={p.dim} strokeOpacity={0.6} strokeWidth={1} strokeDasharray="2 5" />

            {/* A wide, faint stroke under the line gives it the soft glow. */}
            <Path d={line} fill="none" stroke={p.gain} strokeOpacity={0.18} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id}above)`} />
            <Path d={line} fill="none" stroke={p.loss} strokeOpacity={0.18} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id}below)`} />
            <Path d={line} fill="none" stroke={p.gain} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id}above)`} />
            <Path d={line} fill="none" stroke={p.loss} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id}below)`} />

            {shown && active !== null ? (
              <>
                <Line x1={x(active)} x2={x(active)} y1={0} y2={height} stroke={p.gain} strokeOpacity={0.55} strokeWidth={1} />
                <Circle cx={x(active)} cy={y(shown.value)} r={9} fill={shown.value >= 0 ? p.gain : p.loss} fillOpacity={0.25} />
                <Circle cx={x(active)} cy={y(shown.value)} r={4.5} fill={p.ink} />
              </>
            ) : (
              <>
                <Circle cx={x(points.length - 1)} cy={y(last.value)} r={9} fill={lastColor} fillOpacity={0.22} />
                <Circle cx={x(points.length - 1)} cy={y(last.value)} r={4} fill={lastColor} stroke={p.paper} strokeWidth={1.5} />
              </>
            )}
          </Svg>
          </Animated.View>
          </Animated.View>
        )}

        {shown && (
          <View pointerEvents="none" style={[styles.tip, { left: tipLeft, backgroundColor: p.raised, borderColor: alpha(p.ink, 0.08) }]}>
            <Txt style={[styles.tipValue, { color: shown.value >= 0 ? p.gain : p.loss }]}>{formatPnl(shown.value)}</Txt>
            <Txt variant="tiny">{active === 0 ? 'Start' : formatDay(shown.date)}</Txt>
          </View>
        )}
      </View>

      <View style={styles.axis}>
        {labelIdx.map((i) => (
          <Txt key={i} variant="tiny" color={p.dim}>
            {formatDay(points[i].date).replace(/^\w+, /, '')}
          </Txt>
        ))}
      </View>
    </View>
  );
}

/**
 * Which of `values` to draw when there are more than about two per column: in each of `columns`
 * runs, its first, lowest, highest and last, in order. All of them when they fit.
 */
function thinned(values: number[], columns: number): number[] {
  const n = values.length;
  if (n <= columns * 2) return values.map((_, i) => i);
  const out: number[] = [];
  for (let c = 0; c < columns; c++) {
    const from = Math.floor((c * n) / columns);
    const to = Math.floor(((c + 1) * n) / columns) - 1;
    let lo = from;
    let hi = from;
    for (let i = from + 1; i <= to; i++) {
      if (values[i] < values[lo]) lo = i;
      if (values[i] > values[hi]) hi = i;
    }
    for (const i of [from, Math.min(lo, hi), Math.max(lo, hi), to]) if (out[out.length - 1] !== i) out.push(i);
  }
  return out;
}

const styles = StyleSheet.create({
  window: {
    overflow: 'hidden',
  },
  tip: {
    position: 'absolute',
    top: 0,
    width: 132,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  tipValue: {
    fontFamily: Font.figures,
    fontSize: Size.body,
    fontVariant: ['tabular-nums'],
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
});
