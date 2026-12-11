import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';


import { formatMoney } from '@/lib/format';
import { useReduceMotion } from '@/lib/motion';
import { TILT_LOSSES, dayNet, lossStreakOn } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { useToday } from '@/lib/today';
import { Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

import { WarningIcon } from './icons';
import { Card, Pnl, Txt } from './ui';

/**
 * Today's P&L on a track that runs from the daily loss limit (left) through
 * zero to the daily goal (right), so it's obvious how much room is left.
 * The fill slides from zero to where today stands.
 */
export function TodayCard() {
  const p = usePalette();
  const reduce = useReduceMotion();
  const trades = useTrades((s) => s.trades);
  const { dailyGoal, dailyLossLimit } = useTrades((s) => s.settings);
  const [width, setWidth] = useState(0);

  const today = useToday();
  const net = dayNet(trades, today);
  const count = trades.filter((t) => t.date === today).length;
  const hasLimits = dailyGoal !== null || dailyLossLimit !== null;

  // With only one of the two set, mirror it so zero sits in the middle.
  const left = dailyLossLimit ?? dailyGoal ?? 1;
  const right = dailyGoal ?? dailyLossLimit ?? 1;
  const span = left + right;
  const zeroX = (left / span) * width;
  const valueX = ((Math.max(-left, Math.min(right, net)) + left) / span) * width;

  const fillLeft = useSharedValue(0);
  const fillWidth = useSharedValue(0);
  useEffect(() => {
    if (!width) return;
    const to = { duration: reduce ? 0 : 650, easing: Easing.out(Easing.cubic) };
    fillLeft.set(withTiming(Math.min(zeroX, valueX), to));
    fillWidth.set(withTiming(Math.abs(valueX - zeroX), to));
  }, [width, zeroX, valueX, reduce, fillLeft, fillWidth]);
  const fill = useAnimatedStyle(() => ({ left: fillLeft.get(), width: fillWidth.get() }));

  const limitHit = dailyLossLimit !== null && net <= -dailyLossLimit;
  const goalHit = dailyGoal !== null && net >= dailyGoal;
  const lossRun = lossStreakOn(trades, today);
  // The loss limit message already says to stop, so the streak warning only shows before it.
  const tilted = lossRun >= TILT_LOSSES && !limitHit;
  let status: string;
  if (limitHit) status = 'Loss limit hit. Time to stop trading for the day.';
  else if (goalHit) status = 'Daily goal reached.';
  else if (net < 0 && dailyLossLimit !== null) status = `${formatMoney(dailyLossLimit + net)} left before your loss limit`;
  else if (dailyGoal !== null) status = `${formatMoney(dailyGoal - net)} to go to your goal`;
  else status = `${formatMoney((dailyLossLimit ?? 0) + net)} left before your loss limit`;

  return (
    <Card style={[styles.card, limitHit ? { borderColor: alpha(p.loss, 0.6) } : tilted && { borderColor: alpha(p.warn, 0.55) }]}>
      <View style={styles.head}>
        <View>
          <Txt variant="small">Today</Txt>
          <Pnl value={net} size={Size.h2 + 2} animate dimCents />
        </View>
        <View style={[styles.count, { backgroundColor: p.raised }]}>
          <Txt variant="tiny" color={p.ink}>
            {count === 0 ? 'No trades yet' : `${count} ${count === 1 ? 'trade' : 'trades'}`}
          </Txt>
        </View>
      </View>

      {hasLimits ? (
        <>
          <View
            style={[styles.track, { backgroundColor: p.sunken }]}
            onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
            accessibilityLabel={status}>
            {width > 0 && (
              <>
                <Animated.View style={[styles.fill, { backgroundColor: net >= 0 ? p.gain : p.loss }, fill]} />
                <View style={[styles.zero, { left: zeroX - 1, backgroundColor: p.muted }]} />
              </>
            )}
          </View>
          <View style={styles.ends}>
            <Txt variant="tiny">{dailyLossLimit !== null ? `−${formatMoney(dailyLossLimit)} limit` : ''}</Txt>
            <Txt variant="tiny">{dailyGoal !== null ? `+${formatMoney(dailyGoal)} goal` : ''}</Txt>
          </View>
          <Txt variant={limitHit ? 'smallStrong' : 'small'} color={limitHit ? p.loss : goalHit ? p.gain : undefined}>
            {status}
          </Txt>
        </>
      ) : (
        <Pressable accessibilityRole="link" onPress={() => router.navigate('/account')} hitSlop={6}>
          <Txt variant="smallStrong" color={p.gain}>
            Set a daily goal and loss limit
          </Txt>
        </Pressable>
      )}

      {tilted && (
        <View style={[styles.tilt, { backgroundColor: alpha(p.warn, 0.1) }]} accessibilityRole="alert">
          <WarningIcon color={p.warn} size={18} />
          <Txt variant="small" color={p.ink} style={{ flex: 1 }}>
            {lossRun} losses in a row today. Take a break before your next trade.
          </Txt>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: Space.lg,
    gap: Space.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  count: {
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: Space.sm,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 3,
  },
  zero: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
  },
  ends: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tilt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    borderRadius: Radius.md,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    marginTop: Space.xs,
  },
});
