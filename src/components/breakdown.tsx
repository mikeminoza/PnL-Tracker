import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { formatPercent, formatR } from '@/lib/format';
import { useReduceMotion } from '@/lib/motion';
import { BREAKDOWNS, breakdown, type BreakdownKey, type Group, type Trade } from '@/lib/pnl';
import { Size, Space, usePalette } from '@/lib/theme';

import { Card, Pnl, Rule, Segmented, Txt } from './ui';

const EMPTY_HINT: Partial<Record<BreakdownKey, string>> = {
  setup: 'Tag trades with a setup when you log them to see which setups pay.',
  mistake: 'Tag trades with mistakes to see what they cost you.',
};

/** P&L split by symbol, setup tag, mistake tag, weekday or side, for the trades in the chosen period. */
export function Breakdown({ trades }: { trades: Trade[] }) {
  const [by, setBy] = useState<BreakdownKey>('symbol');
  const groups = useMemo(() => breakdown(trades, by), [trades, by]);
  const maxAbs = Math.max(1, ...groups.map((g) => Math.abs(g.net)));
  const onlyUntagged = groups.length === 1 && groups[0].untagged;

  return (
    <View>
      <View style={styles.gutter}>
        <Segmented options={BREAKDOWNS} value={by} onChange={setBy} />
      </View>
      {by === 'setup' || by === 'mistake' ? (
        <Txt variant="tiny" style={[styles.gutter, styles.note]}>
          A trade with two tags counts under both.
        </Txt>
      ) : null}

      {onlyUntagged && EMPTY_HINT[by] ? (
        <Txt variant="small" style={[styles.gutter, styles.note]}>
          {EMPTY_HINT[by]}
        </Txt>
      ) : (
        <Card style={styles.list}>
          {groups.map((g, i) => (
            <View key={`${by}-${g.key}`}>
              {i > 0 && <Rule style={{ marginHorizontal: Space.lg }} />}
              <GroupRow group={g} share={Math.abs(g.net) / maxAbs} index={i} />
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

function GroupRow({ group: g, share, index }: { group: Group; share: number; index: number }) {
  const p = usePalette();
  const reduce = useReduceMotion();
  const grow = useSharedValue(0);
  // Bars grow from the left in a short cascade when the list appears or the grouping changes.
  useEffect(() => {
    grow.set(reduce ? share : withDelay(index * 35, withTiming(share, { duration: 550, easing: Easing.out(Easing.cubic) })));
  }, [share, index, reduce, grow]);
  // Scaled rather than resized, so the bars grow without re-running layout on every frame.
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: grow.get() }] }));

  const decided = g.wins + g.losses;
  const details = [
    `${g.trades} ${g.trades === 1 ? 'trade' : 'trades'}`,
    decided ? `${formatPercent(g.wins / decided)} win` : null,
    g.avgR !== null ? `${formatR(g.avgR)} avg` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.flex}>
          <Txt variant="bodyStrong" numberOfLines={1} color={g.untagged ? p.muted : undefined}>
            {g.label}
          </Txt>
          <Txt variant="tiny">{details}</Txt>
        </View>
        <Pnl value={g.net} size={Size.h3} />
      </View>
      <View style={[styles.bar, { backgroundColor: p.sunken }]}>
        <Animated.View
          style={[styles.fill, { backgroundColor: g.net >= 0 ? p.gain : p.loss, opacity: g.untagged ? 0.5 : 1 }, bar]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gutter: {
    paddingHorizontal: Space.gutter,
  },
  note: {
    marginTop: Space.sm,
  },
  list: {
    marginTop: Space.md,
    marginHorizontal: Space.gutter,
  },
  row: {
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    gap: Space.sm,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  flex: {
    flex: 1,
  },
  bar: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
    transformOrigin: 'left',
  },
});
