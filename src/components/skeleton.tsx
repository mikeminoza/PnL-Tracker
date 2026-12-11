import { useIsFocused } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useReduceMotion } from '@/lib/motion';
import { Radius, Space, usePalette } from '@/lib/theme';

/**
 * Grey placeholders shaped like a screen's content, shown while its data loads for the first
 * time, so the screen has its shape straight away and nothing jumps when the data lands.
 *
 * The whole screen pulses as one view, an opacity change on the UI thread, so it costs nothing
 * on the JS thread while the download runs. It holds still under Reduce Motion and while its tab
 * is hidden.
 */
export type SkeletonKind = 'overview' | 'list' | 'calendar';

export function Skeleton({ kind, label }: { kind: SkeletonKind; label: string }) {
  const reduce = useReduceMotion();
  const focused = useIsFocused();
  const pulse = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(pulse);
    pulse.set(1);
    if (!reduce && focused) pulse.set(withRepeat(withTiming(0.45, { duration: 750, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [reduce, focused, pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.get() }));

  return (
    <Animated.View style={[styles.wrap, style]} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}>
      {kind === 'overview' ? <Overview /> : kind === 'calendar' ? <Calendar /> : <List />}
    </Animated.View>
  );
}

function Bone({ w = '100%', h, r = Radius.sm, style }: { w?: DimensionValue; h?: number; r?: number; style?: object }) {
  const p = usePalette();
  return <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: p.raised }, style]} />;
}

function Panel({ children, style }: { children: ReactNode; style?: object }) {
  const p = usePalette();
  return <View style={[styles.panel, { backgroundColor: p.surface }, style]}>{children}</View>;
}

/** The overview: level row, the net P&L card with its actions, range switch, chart, figures. */
function Overview() {
  return (
    <>
      <View style={styles.row}>
        <Bone w={64} h={64} r={32} />
        <View style={styles.lines}>
          <Bone w="45%" h={16} />
          <Bone w="70%" h={10} r={5} />
        </View>
      </View>
      <Panel style={styles.gap}>
        <Bone w="45%" h={12} />
        <Bone w="62%" h={44} />
        <Bone w="78%" h={12} />
        <View style={styles.actions}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.action}>
              <Bone w={48} h={48} r={24} />
              <Bone w={36} h={10} r={5} />
            </View>
          ))}
        </View>
      </Panel>
      <Bone h={36} r={Radius.pill} />
      <Bone h={180} r={Radius.md} />
      <View style={styles.tiles}>
        {[0, 1, 2, 3].map((i) => (
          <Panel key={i} style={styles.tile}>
            <Bone w="60%" h={12} />
            <Bone w="45%" h={18} />
          </Panel>
        ))}
      </View>
    </>
  );
}

/** The trades list: search, then days with their trades. */
function List() {
  return (
    <>
      <Bone h={44} r={Radius.md} />
      {[3, 2].map((rows, day) => (
        <View key={day} style={styles.gap}>
          <Bone w="30%" h={12} style={styles.dayLabel} />
          <Panel style={styles.flush}>
            {Array.from({ length: rows }, (_, i) => (
              <View key={i} style={styles.tradeRow}>
                <Bone w={36} h={36} r={18} />
                <View style={styles.lines}>
                  <Bone w="40%" h={14} />
                  <Bone w="65%" h={10} r={5} />
                </View>
                <Bone w={64} h={14} />
              </View>
            ))}
          </Panel>
        </View>
      ))}
    </>
  );
}

/** The calendar: month title, weekday letters, five weeks of days, the day's card. */
function Calendar() {
  return (
    <>
      <View style={styles.row}>
        <Bone w="40%" h={22} />
        <View style={styles.flex} />
        <Bone w={36} h={36} r={18} />
        <Bone w={36} h={36} r={18} />
      </View>
      <View style={styles.week}>
        {Array.from({ length: 7 }, (_, i) => (
          <View key={i} style={styles.day}>
            <Bone w="40%" h={10} r={5} />
          </View>
        ))}
      </View>
      {Array.from({ length: 5 }, (_, w) => (
        <View key={w} style={styles.week}>
          {Array.from({ length: 7 }, (_, d) => (
            <View key={d} style={styles.day}>
              <Bone style={styles.dayCell} />
            </View>
          ))}
        </View>
      ))}
      <Panel style={styles.gap}>
        <Bone w="35%" h={14} />
        <Bone w="80%" h={10} r={5} />
        <Bone w="60%" h={10} r={5} />
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: Space.gutter,
    gap: Space.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  lines: {
    flex: 1,
    gap: Space.sm,
  },
  flex: {
    flex: 1,
  },
  panel: {
    borderRadius: Radius.lg,
    padding: Space.lg,
  },
  gap: {
    gap: Space.sm,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Space.md,
  },
  action: {
    alignItems: 'center',
    gap: Space.xs,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.md,
  },
  tile: {
    flexBasis: '45%',
    flexGrow: 1,
    gap: Space.sm,
  },
  dayLabel: {
    marginLeft: Space.xs,
  },
  flush: {
    paddingVertical: Space.xs,
  },
  tradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingVertical: Space.sm,
  },
  week: {
    flexDirection: 'row',
    gap: Space.xs,
  },
  day: {
    flex: 1,
    alignItems: 'center',
  },
  dayCell: {
    aspectRatio: 1,
  },
});
