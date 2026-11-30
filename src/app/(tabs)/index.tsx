import { router, type Href } from 'expo-router';
import { useMemo, useState, type ComponentType } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Breakdown } from '@/components/breakdown';
import { NoTrades } from '@/components/empty-state';
import { EquityChart } from '@/components/equity-chart';
import { ImportIcon, JournalIcon, LinkIcon, PlusIcon } from '@/components/icons';
import { useTradeRefresh } from '@/components/refresh';
import { TodayCard } from '@/components/today-card';
import { TradeRow } from '@/components/trade-row';
import { Card, Glow, Pnl, PressableScale, Segmented, Txt } from '@/components/ui';
import { formatDay } from '@/lib/dates';
import { formatMoney, formatPercent, formatPnl, formatR } from '@/lib/format';
import { RANGES, equityCurve, filterByRange, sortTrades, summarize, type RangeKey } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { Font, Size, Space, usePalette } from '@/lib/theme';

const ACTIONS: { label: string; href: Href; Icon: ComponentType<{ color: string; size?: number }> }[] = [
  { label: 'Log', href: '/trade', Icon: PlusIcon },
  { label: 'Import', href: '/import', Icon: ImportIcon },
  { label: 'Journal', href: '/calendar', Icon: JournalIcon },
  { label: 'MT5', href: '/mt5', Icon: LinkIcon },
];

export default function OverviewScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const trades = useTrades((s) => s.trades);
  const refresh = useTradeRefresh();
  const [range, setRange] = useState<RangeKey>('30D');

  const inRange = useMemo(() => filterByRange(trades, range), [trades, range]);
  const summary = useMemo(() => summarize(inRange), [inRange]);
  const curve = useMemo(() => equityCurve(inRange), [inRange]);
  const recent = useMemo(() => sortTrades(trades).slice(0, 5), [trades]);
  const rangeInfo = RANGES.find((r) => r.key === range)!;

  if (trades.length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + Space.lg }]}>
        <Glow />
        <NoTrades
          title="No trades logged yet"
          body="Log a closed trade and this screen fills in with your net P&L, win rate and equity curve."
        />
      </View>
    );
  }

  // Keep the headline figure on one line: Inter's figures run about 0.6em wide.
  const heroText = formatPnl(summary.net);
  const heroRoom = Math.min(width, 560) - Space.gutter * 2 - Space.lg * 2;
  const heroSize = Math.min(Size.hero, Math.floor(heroRoom / (heroText.length * 0.6)));

  const tiles: { label: string; value?: string; pnl?: number | null; r?: number | null; sub?: string }[] = [
    {
      label: 'Win rate',
      value: summary.winRate === null ? '—' : formatPercent(summary.winRate),
      sub: `${summary.wins} ${plural(summary.wins, 'win')}, ${summary.losses} ${plural(summary.losses, 'loss', 'losses')}`,
    },
    {
      label: 'Profit factor',
      value: summary.profitFactor === null ? '—' : summary.profitFactor === Infinity ? 'No losses' : summary.profitFactor.toFixed(2),
      sub: 'Gross profit ÷ gross loss',
    },
    { label: 'Average R', r: summary.avgR, sub: summary.trades ? `${summary.withStop} of ${summary.trades} with a stop` : undefined },
    { label: 'Expectancy', pnl: summary.expectancy, sub: 'Average net per trade' },
    { label: 'Average win', pnl: summary.avgWin },
    { label: 'Average loss', pnl: summary.avgLoss },
    { label: 'Best day', pnl: summary.bestDay?.net ?? null, sub: summary.bestDay ? formatDay(summary.bestDay.date) : undefined },
    { label: 'Worst day', pnl: summary.worstDay?.net ?? null, sub: summary.worstDay ? formatDay(summary.worstDay.date) : undefined },
  ];

  return (
    <ScrollView style={styles.screen} refreshControl={refresh} contentContainerStyle={{ paddingTop: insets.top + Space.md, paddingBottom: Space.xxl }}>
      <Glow />
      <View style={styles.gutter}>
        <Card glass style={styles.hero}>
          <Txt variant="small">Net P&L, {rangeInfo.description}</Txt>
          <Pnl value={summary.net} size={heroSize} weight="heavy" animate dimCents style={styles.heroFigure} />
          <Txt variant="small">
            {summary.trades === 0
              ? 'No trades closed in this period.'
              : `${summary.trades} ${plural(summary.trades, 'trade')}, ${summary.greenDays} green ${plural(summary.greenDays, 'day')}, ${summary.redDays} red, ${formatMoney(summary.fees)} in fees`}
          </Txt>
          <View style={styles.actions}>
            {ACTIONS.map(({ label, href, Icon }) => (
              <PressableScale key={label} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(href)} scaleTo={0.92} style={styles.action}>
                <View style={[styles.actionCircle, { backgroundColor: p.raised }]}>
                  <Icon color={p.ink} size={20} />
                </View>
                <Text style={[styles.actionLabel, { color: p.ink }]}>{label}</Text>
              </PressableScale>
            ))}
          </View>
        </Card>

        <Segmented options={RANGES} value={range} onChange={setRange} style={styles.range} />

        <View style={styles.chart}>
          <EquityChart points={curve} />
        </View>

        <TodayCard />

        <View style={styles.tiles}>
          {tiles.map((t) => (
            <Card key={t.label} style={styles.tile}>
              <Txt variant="small">{t.label}</Txt>
              {t.r !== undefined ? (
                t.r === null ? <Txt style={styles.tileValue}>—</Txt> : <Pnl value={t.r} size={Size.h3 + 1} format={formatR} />
              ) : t.pnl !== undefined ? (
                t.pnl === null ? <Txt style={styles.tileValue}>—</Txt> : <Pnl value={t.pnl} size={Size.h3 + 1} />
              ) : (
                <Txt style={styles.tileValue}>{t.value}</Txt>
              )}
              {t.sub ? (
                <Txt variant="tiny" numberOfLines={1}>
                  {t.sub}
                </Txt>
              ) : null}
            </Card>
          ))}
        </View>
      </View>

      {inRange.length > 0 && (
        <>
          <Txt variant="h3" style={[styles.gutter, styles.sectionTitle]}>
            Breakdown, {rangeInfo.description}
          </Txt>
          <Breakdown trades={inRange} />
        </>
      )}

      <View style={[styles.gutter, styles.sectionHead]}>
        <Txt variant="h3">Recent trades</Txt>
        <Pressable accessibilityRole="link" onPress={() => router.navigate('/trades')} hitSlop={8}>
          <Txt variant="smallStrong">View all ›</Txt>
        </Pressable>
      </View>
      {recent.map((t) => (
        <TradeRow key={t.id} trade={t} />
      ))}
    </ScrollView>
  );
}

function plural(n: number, one: string, many = `${one}s`) {
  return n === 1 ? one : many;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  gutter: {
    paddingHorizontal: Space.gutter,
  },
  hero: {
    padding: Space.lg,
    gap: 2,
  },
  heroFigure: {
    marginTop: Space.xs,
    marginBottom: Space.xs,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Space.xl,
  },
  action: {
    alignItems: 'center',
    gap: 6,
    width: 64,
  },
  actionCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontFamily: Font.bodyMedium,
    fontSize: Size.small,
  },
  range: {
    marginTop: Space.xl,
  },
  chart: {
    marginTop: Space.lg,
    marginBottom: Space.xl,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: Space.md,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: Space.md + 2,
    gap: 4,
  },
  tileValue: {
    fontFamily: Font.figures,
    fontSize: Size.h3 + 1,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    marginTop: Space.xxl,
    marginBottom: Space.md,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: Space.xxl,
    marginBottom: Space.xs,
  },
});
