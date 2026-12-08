import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { MIN_TRADES, recentInsights, topInsight, type Insight } from '@/lib/insights';
import { useTrades } from '@/lib/store';
import { todayKey } from '@/lib/dates';
import { Radius, Space, alpha, usePalette } from '@/lib/theme';

import { BulbIcon } from './icons';
import { Card, PressableScale, Txt } from './ui';

const openInsights = () => router.push('/insights');

/** One finding: a coloured edge for leak or edge, the sentence, its numbers, and what to try. */
export function InsightRow({ insight }: { insight: Insight }) {
  const p = usePalette();
  const color = insight.tone === 'bad' ? p.loss : p.gain;
  return (
    <Card style={styles.row}>
      <View style={[styles.edge, { backgroundColor: color }]} />
      <View style={styles.body}>
        <Txt variant="bodyStrong">{insight.title}</Txt>
        <Txt variant="small">{insight.detail}</Txt>
        {insight.action && (
          <Txt variant="small" color={p.ink} style={styles.action}>
            {insight.action}
          </Txt>
        )}
      </View>
    </Card>
  );
}

/**
 * The Overview's peek at Insights: the costliest leak (or biggest edge) of the last 90 days, and
 * how many more findings there are. Before there are enough trades it says how many it needs.
 */
export function InsightCard() {
  const p = usePalette();
  const trades = useTrades((s) => s.trades);
  const report = recentInsights(trades, todayKey());
  if (trades.length === 0) return null;
  const top = topInsight(report);
  const more = report.bad.length + report.good.length - (top ? 1 : 0);
  const color = !top ? p.accent : top.tone === 'bad' ? p.loss : p.gain;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={top ? `Insight: ${top.title}. Open all insights` : 'Insights. Open insights'}
      onPress={openInsights}
      scaleTo={0.98}>
      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={[styles.icon, { backgroundColor: alpha(color, 0.14) }]}>
            <BulbIcon color={color} size={16} />
          </View>
          <Txt variant="small" style={styles.flex}>
            Insights, last 90 days
          </Txt>
          <Txt variant="smallStrong">{more > 0 ? `${more} more ›` : 'Open ›'}</Txt>
        </View>
        {top ? (
          <>
            <Txt variant="bodyStrong">{top.title}</Txt>
            <Txt variant="small" numberOfLines={2}>
              {top.detail}
            </Txt>
          </>
        ) : (
          <Txt variant="small">
            {report.enough
              ? 'Nothing stands out yet: no setup, day or habit is clearly making or losing money.'
              : `Findings start at ${MIN_TRADES} trades in the last 90 days. You have ${report.trades}.`}
          </Txt>
        )}
      </Card>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    overflow: 'hidden',
  },
  edge: {
    width: 4,
  },
  body: {
    flex: 1,
    padding: Space.lg,
    gap: Space.xs,
  },
  action: {
    marginTop: Space.xs,
  },
  card: {
    padding: Space.lg,
    gap: Space.xs + 2,
    marginTop: Space.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginBottom: 2,
  },
  icon: {
    width: 28,
    height: 28,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
});
