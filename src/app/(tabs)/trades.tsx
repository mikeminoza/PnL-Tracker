import { router, useScrollToTop } from 'expo-router';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Pressable, SectionList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoTrades } from '@/components/empty-state';
import { SearchIcon } from '@/components/icons';
import { PeriodPill, PeriodSheet, periodLabel, type PeriodPick } from '@/components/period-picker';
import { useTradeRefresh } from '@/components/refresh';
import { TradeRow } from '@/components/trade-row';
import { Glow, Pnl, Txt } from '@/components/ui';
import { formatDay, todayKey, addDays } from '@/lib/dates';
import { filterByPeriod, netPnl, sortTrades, type Trade } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { Font, Size, Space, usePalette } from '@/lib/theme';

interface Section {
  date: string;
  net: number;
  data: Trade[];
}

export default function TradesScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const trades = useTrades((s) => s.trades);
  const refresh = useTradeRefresh();
  // Tapping this tab again while it's open scrolls back to the top.
  const list = useRef<SectionList<Trade, Section>>(null);
  const toTop = useRef({ scrollTo: (to: { y?: number; animated?: boolean }) => list.current?.getScrollResponder()?.scrollTo(to) });
  useScrollToTop(toTop);
  const [query, setQuery] = useState('');
  // The box shows each key at once; the list follows when it can, so typing never waits on filtering.
  const shownQuery = useDeferredValue(query);
  const [period, setPeriod] = useState<PeriodPick>(null);
  const [picking, setPicking] = useState(false);

  const { sections, count, net } = useMemo(() => {
    const q = shownQuery.trim().toUpperCase();
    const inPeriod = period ? filterByPeriod(trades, period) : trades;
    const filtered = q
      ? inPeriod.filter(
          (t) =>
            t.symbol.includes(q) ||
            t.note.toUpperCase().includes(q) ||
            [...t.setups, ...t.mistakes].some((tag) => tag.toUpperCase().includes(q)),
        )
      : inPeriod;
    const out: Section[] = [];
    let total = 0;
    for (const t of sortTrades(filtered)) {
      const pnl = netPnl(t);
      total += pnl;
      const last = out[out.length - 1];
      if (last && last.date === t.date) {
        last.data.push(t);
        last.net += pnl;
      } else {
        out.push({ date: t.date, net: pnl, data: [t] });
      }
    }
    return { sections: out, count: filtered.length, net: total };
  }, [trades, shownQuery, period]);

  if (trades.length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + Space.lg }]}>
        <Glow />
        <NoTrades loading="list" title="Every trade, in one list" body="Trades you log show up here grouped by day, newest first." />
      </View>
    );
  }

  const today = todayKey();
  const yesterday = addDays(today, -1);
  const dayLabel = (d: string) => (d === today ? 'Today' : d === yesterday ? 'Yesterday' : formatDay(d));

  return (
    <View style={[styles.screen, { paddingTop: insets.top + Space.md }]}>
      <Glow />
      <View style={styles.header}>
        <Txt variant="h1" accessibilityRole="header">
          Trades
        </Txt>
        <View style={styles.headerRight}>
          <Txt variant="small">{trades.length} logged</Txt>
          <Pressable accessibilityRole="button" onPress={() => router.push('/import')} hitSlop={8}>
            <Txt variant="smallStrong" color={p.accent}>
              Import
            </Txt>
          </Pressable>
        </View>
      </View>
      <View style={[styles.search, { backgroundColor: p.sunken }]}>
        <SearchIcon color={p.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Filter by symbol, tag or note"
          placeholderTextColor={p.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel="Filter trades"
          style={[styles.searchInput, { color: p.ink }]}
        />
      </View>
      <View style={styles.filterRow}>
        <PeriodPill value={period} onPress={() => setPicking(true)} />
        <View style={styles.filterTotal}>
          <Txt variant="small">
            {count} {count === 1 ? 'trade' : 'trades'}
          </Txt>
          {count > 0 && <Pnl value={net} size={Size.body} weight="medium" />}
        </View>
      </View>
      <PeriodSheet
        visible={picking}
        onClose={() => setPicking(false)}
        value={period}
        onChange={setPeriod}
        trades={trades}
        title="Show trades from"
        allowYear
        allowAll
      />

      <SectionList
        ref={list}
        sections={sections}
        // The first tap on a trade opens it, even with the search keyboard up.
        keyboardShouldPersistTaps="handled"
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled
        // Render about a screenful up front and keep a few screens around, rather than the default ten either way.
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        refreshControl={refresh}
        contentContainerStyle={{ paddingBottom: Space.xxl }}
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: p.paper }]}>
            <Txt variant="smallStrong">{dayLabel(section.date)}</Txt>
            <Pnl value={section.net} size={Size.body + 1} weight="medium" />
          </View>
        )}
        renderItem={({ item }) => <TradeRow trade={item} />}
        ListEmptyComponent={
          <Txt variant="body" style={[styles.noMatch, { color: p.muted }]}>
            {shownQuery.trim()
              ? `No trades match “${shownQuery.trim()}”${period ? ` in ${periodLabel(period)}` : ''}.`
              : `No trades in ${periodLabel(period)}.`}
          </Txt>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: Space.gutter,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.md,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginHorizontal: Space.gutter,
    marginTop: Space.md,
    marginBottom: Space.sm,
    paddingHorizontal: Space.md,
    borderRadius: 999,
    minHeight: 42,
  },
  searchInput: {
    flex: 1,
    fontFamily: Font.body,
    fontSize: Size.body,
    paddingVertical: Space.sm,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
    marginHorizontal: Space.gutter,
    marginBottom: Space.xs,
  },
  filterTotal: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.gutter,
    paddingTop: Space.lg,
    paddingBottom: Space.sm,
  },
  noMatch: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.xl,
  },
});
