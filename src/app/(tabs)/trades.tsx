import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoTrades } from '@/components/empty-state';
import { SearchIcon } from '@/components/icons';
import { useTradeRefresh } from '@/components/refresh';
import { TradeRow } from '@/components/trade-row';
import { Glow, Pnl, Txt } from '@/components/ui';
import { formatDay, todayKey, addDays } from '@/lib/dates';
import { netPnl, sortTrades, type Trade } from '@/lib/pnl';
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
  const [query, setQuery] = useState('');

  const sections = useMemo<Section[]>(() => {
    const q = query.trim().toUpperCase();
    const filtered = q
      ? trades.filter(
          (t) =>
            t.symbol.includes(q) ||
            t.note.toUpperCase().includes(q) ||
            [...t.setups, ...t.mistakes].some((tag) => tag.toUpperCase().includes(q)),
        )
      : trades;
    const out: Section[] = [];
    for (const t of sortTrades(filtered)) {
      const last = out[out.length - 1];
      if (last && last.date === t.date) {
        last.data.push(t);
        last.net += netPnl(t);
      } else {
        out.push({ date: t.date, net: netPnl(t), data: [t] });
      }
    }
    return out;
  }, [trades, query]);

  if (trades.length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + Space.lg }]}>
        <Glow />
        <NoTrades title="Every trade, in one list" body="Trades you log show up here grouped by day, newest first." />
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

      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled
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
            No trades match “{query.trim()}”.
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
