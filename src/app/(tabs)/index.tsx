import { router, useScrollToTop, type Href } from 'expo-router';
import { useMemo, useRef, useState, type ComponentType } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Breakdown } from '@/components/breakdown';
import { CooldownCard } from '@/components/cooldown-card';
import { NoTrades } from '@/components/empty-state';
import { EquityChart } from '@/components/equity-chart';
import { LevelHeader, WeekChallengesCard } from '@/components/game-cards';
import { InsightCard } from '@/components/insight-card';
import { ImportIcon, JournalIcon, PlusIcon, ReportIcon } from '@/components/icons';
import { PeriodSheet, PeriodStepper, type PeriodPick } from '@/components/period-picker';
import { useTradeRefresh } from '@/components/refresh';
import { TodayCard } from '@/components/today-card';
import { TradeRow } from '@/components/trade-row';
import { Card, Glow, Pnl, PressableScale, Segmented, Txt } from '@/components/ui';
import { formatDay, formatSpan, monthFirst, monthOf, shiftMonth, todayKey, type MonthCursor } from '@/lib/dates';
import { formatMoney, formatPercent, formatPnl, formatR } from '@/lib/format';
import { RANGES, describeRange, equityCurve, filterByRange, sortTrades, summarize, type RangeKey } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { useToday } from '@/lib/today';
import { Font, Size, Space, usePalette } from '@/lib/theme';

const ACTIONS: { label: string; href: Href; Icon: ComponentType<{ color: string; size?: number }> }[] = [
  { label: 'Log', href: '/trade', Icon: PlusIcon },
  { label: 'Import', href: '/import', Icon: ImportIcon },
  { label: 'Journal', href: '/calendar', Icon: JournalIcon },
  { label: 'Report', href: '/report', Icon: ReportIcon },
];

/** Never past the current month: there's nothing to show in the future. */
function clampMonth(c: MonthCursor): MonthCursor {
  const now = monthOf(todayKey());
  return c.year > now.year || (c.year === now.year && c.month > now.month) ? now : c;
}

export default function OverviewScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const trades = useTrades((s) => s.trades);
  const refresh = useTradeRefresh();
  // Tapping this tab again while it's open scrolls back to the top.
  const scroller = useRef<ScrollViewInstance>(null);
  useScrollToTop(scroller);
  const [range, setRange] = useState<RangeKey>('30D');
  // The month (or that month's year) that the Month and Year ranges show.
  const [at, setAt] = useState<MonthCursor>(() => monthOf(todayKey()));
  const [picking, setPicking] = useState(false);

  // Moves on at midnight, so the 7- and 30-day windows don't stay a day behind when the app is left open.
  const today = useToday();
  const inRange = useMemo(() => filterByRange(trades, range, at, today), [trades, range, at, today]);
  const summary = useMemo(() => summarize(inRange), [inRange]);
  const curve = useMemo(() => equityCurve(inRange), [inRange]);
  const recent = useMemo(() => sortTrades(trades).slice(0, 5), [trades]);
  const firstDate = useMemo(() => trades.reduce((min, t) => (t.date < min ? t.date : min), todayKey()), [trades]);
  const description = describeRange(range, at);

  if (trades.length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + Space.lg }]}>
        <Glow />
        <NoTrades
          loading="overview"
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
    summary.maxDrawdown > 0
      ? {
          label: 'Max drawdown',
          pnl: -summary.maxDrawdown,
          sub:
            summary.currentDrawdown > 0
              ? `${formatMoney(summary.currentDrawdown)} below the high now`
              : `${formatSpan(summary.drawdownPeak!, summary.drawdownTrough!)}, recovered`,
        }
      : { label: 'Max drawdown', value: summary.trades ? 'None' : '—', sub: summary.trades ? 'Never below a high' : undefined },
    {
      label: 'Longest streaks',
      value: summary.trades ? `${summary.longestWinStreak}W · ${summary.longestLossStreak}L` : '—',
      sub:
        summary.currentStreak > 0
          ? `Now ${summary.currentStreak} ${plural(summary.currentStreak, 'win')} in a row`
          : summary.currentStreak < 0
            ? `Now ${-summary.currentStreak} ${plural(-summary.currentStreak, 'loss', 'losses')} in a row`
            : 'Wins and losses in a row',
    },
  ];

  const now = monthOf(todayKey());
  const calendarRange = range === 'MONTH' || range === 'YEAR';
  const step = (delta: number) => setAt((c) => clampMonth(range === 'YEAR' ? { year: c.year + delta, month: c.month } : shiftMonth(c, delta)));
  const canNext = range === 'YEAR' ? at.year < now.year : at.year < now.year || at.month < now.month;
  const canPrev = range === 'YEAR' ? at.year > Number(firstDate.slice(0, 4)) : monthFirst(at) > firstDate;
  const picked: PeriodPick = range === 'YEAR' ? { year: at.year, month: null } : { year: at.year, month: at.month };
  const onPick = (v: PeriodPick) => {
    if (!v) return;
    if (v.month === null) {
      setRange('YEAR');
      setAt((c) => clampMonth({ year: v.year, month: c.month }));
    } else {
      setRange('MONTH');
      setAt({ year: v.year, month: v.month });
    }
  };

  return (
    <ScrollView ref={scroller} style={styles.screen} refreshControl={refresh} contentContainerStyle={{ paddingTop: insets.top + Space.md, paddingBottom: Space.xxl }}>
      <Glow />
      <View style={styles.gutter}>
        <LevelHeader />
        <CooldownCard />
        <Card glass style={styles.hero}>
          <Txt variant="small">Net P&L, {description}</Txt>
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
        {calendarRange && (
          <PeriodStepper
            label={range === 'YEAR' ? String(at.year) : describeRange('MONTH', at)}
            onPrev={() => step(-1)}
            onNext={() => step(1)}
            canPrev={canPrev}
            canNext={canNext}
            onPressLabel={() => setPicking(true)}
            prevLabel={range === 'YEAR' ? 'Previous year' : 'Previous month'}
            nextLabel={range === 'YEAR' ? 'Next year' : 'Next month'}
            style={styles.stepper}
          />
        )}
        <PeriodSheet
          visible={picking}
          onClose={() => setPicking(false)}
          value={picked}
          onChange={onPick}
          trades={trades}
          title="Show a month or year"
          allowYear
        />

        <View style={styles.chart}>
          <EquityChart points={curve} />
        </View>

        <TodayCard />
        <WeekChallengesCard />
        <InsightCard />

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
            Breakdown, {description}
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
  stepper: {
    marginTop: Space.md,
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
