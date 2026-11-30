import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoTrades } from '@/components/empty-state';
import { ChevronIcon } from '@/components/icons';
import { JournalEditor } from '@/components/journal-editor';
import { useTradeRefresh } from '@/components/refresh';
import { TradeRow } from '@/components/trade-row';
import { Button, Card, Glow, IconButton, Pnl, Rule, Txt } from '@/components/ui';
import { daysInMonth, formatDay, formatLongDay, formatMonth, fromKey, mondayIndex, toKey, todayKey, type DateKey } from '@/lib/dates';
import { formatCompactPnl, signTone } from '@/lib/format';
import { dailyTotals, netPnl, sortTrades, type DayTotal } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { Font, Size, Space, alpha, useIsDark, usePalette } from '@/lib/theme';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GAP = 4;

export default function CalendarScreen() {
  const p = usePalette();
  const isDark = useIsDark();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const trades = useTrades((s) => s.trades);
  const journal = useTrades((s) => s.journal);
  const refresh = useTradeRefresh();

  const today = todayKey();
  const [cursor, setCursor] = useState(() => {
    const d = fromKey(today);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selected, setSelected] = useState<DateKey>(today);

  const totals = useMemo(() => dailyTotals(trades), [trades]);

  const { year, month } = cursor;
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const monthDays = useMemo(
    () => [...totals.values()].filter((d) => d.date.startsWith(monthPrefix)),
    [totals, monthPrefix],
  );
  const monthNet = monthDays.reduce((sum, d) => sum + d.net, 0);
  const greenDays = monthDays.filter((d) => d.net > 0).length;
  const maxAbs = Math.max(1, ...monthDays.map((d) => Math.abs(d.net)));

  const selectedTrades = useMemo(() => sortTrades(trades.filter((t) => t.date === selected)), [trades, selected]);
  const selectedNet = selectedTrades.reduce((sum, t) => sum + netPnl(t), 0);

  // Monday-first grid with leading blanks.
  const first = new Date(year, month, 1);
  const lead = mondayIndex(first);
  const count = daysInMonth(year, month);
  const cells: (DateKey | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => toKey(new Date(year, month, i + 1))),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  const gridWidth = Math.min(width, 520) - Space.gutter * 2;
  const cell = Math.floor((gridWidth - GAP * 6) / 7);

  const shiftMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
    setSelected(toKey(d) <= today && toKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)) >= today ? today : toKey(d));
  };

  if (trades.length === 0 && Object.keys(journal).length === 0) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + Space.lg }]}>
        <Glow />
        <NoTrades title="Your month at a glance" body="Each day you trade turns green or red here, shaded by how big the day was." />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} refreshControl={refresh} contentContainerStyle={{ paddingTop: insets.top + Space.md, paddingBottom: Space.xxl }}>
      <Glow />
      <View style={styles.gutter}>
        <View style={styles.monthHead}>
          <Txt variant="h1" accessibilityRole="header">
            {formatMonth(year, month)}
          </Txt>
          <View style={styles.monthNav}>
            <NavButton direction="left" label="Previous month" onPress={() => shiftMonth(-1)} />
            <NavButton direction="right" label="Next month" onPress={() => shiftMonth(1)} />
          </View>
        </View>
        <View style={styles.monthSummary}>
          <Pnl value={monthNet} size={Size.h2} />
          <Txt variant="small">
            {monthDays.length === 0
              ? 'No trades this month'
              : `${monthDays.length} trading ${monthDays.length === 1 ? 'day' : 'days'}, ${greenDays} green`}
          </Txt>
        </View>

        <View style={[styles.weekRow, { gap: GAP }]}>
          {WEEKDAYS.map((d) => (
            <Text key={d} style={[styles.weekday, { width: cell, color: p.muted }]}>
              {d}
            </Text>
          ))}
        </View>

        <View style={{ gap: GAP }}>
          {weeks.map((week, wi) => (
            <View key={wi} style={[styles.weekRow, { gap: GAP }]}>
              {week.map((key, di) =>
                key ? (
                  <DayCell
                    key={key}
                    dateKey={key}
                    total={totals.get(key)}
                    size={cell}
                    maxAbs={maxAbs}
                    isToday={key === today}
                    isFuture={key > today}
                    isSelected={key === selected}
                    hasNote={!!journal[key]}
                    isDark={isDark}
                    onPress={() => setSelected(key)}
                  />
                ) : (
                  <View key={`blank-${wi}-${di}`} style={{ width: cell, height: cell }} />
                ),
              )}
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.gutter, styles.dayHead]}>
        <View style={{ flex: 1 }}>
          <Txt variant="h3">{formatLongDay(selected)}</Txt>
          <Txt variant="small">
            {selectedTrades.length === 0
              ? 'No trades on this day'
              : `${selectedTrades.length} ${selectedTrades.length === 1 ? 'trade' : 'trades'}`}
          </Txt>
        </View>
        {selectedTrades.length > 0 && <Pnl value={selectedNet} size={Size.h2} />}
      </View>
      {selectedTrades.length > 0 && (
        <View>
          {selectedTrades.map((t) => (
            <View key={t.id}>
              <TradeRow trade={t} />
            </View>
          ))}
        </View>
      )}
      {selected <= today && (
        <View style={[styles.gutter, { marginTop: Space.md }]}>
          <Button
            label={`Log a trade on ${formatDay(selected)}`}
            kind="secondary"
            onPress={() => router.push({ pathname: '/trade', params: { date: selected } })}
          />
        </View>
      )}

      <View style={[styles.gutter, styles.journal]}>
        <JournalEditor key={selected} day={selected} />
      </View>

      <WeekTotals weeks={weeks} totals={totals} />
    </ScrollView>
  );
}

function DayCell({
  dateKey,
  total,
  size,
  maxAbs,
  isToday,
  isFuture,
  isSelected,
  hasNote,
  isDark,
  onPress,
}: {
  dateKey: DateKey;
  total: DayTotal | undefined;
  size: number;
  maxAbs: number;
  isToday: boolean;
  isFuture: boolean;
  isSelected: boolean;
  /** The day has journal notes. */
  hasNote: boolean;
  isDark: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  const day = fromKey(dateKey).getDate();
  const tone = total ? signTone(total.net) : 'flat';
  // Square root keeps small days visible next to one huge day.
  const intensity = total ? Math.sqrt(Math.abs(total.net) / maxAbs) : 0;
  const strong = intensity > 0.6;
  const bg = total ? (tone === 'flat' ? p.sunken : alpha(p[tone], 0.16 + 0.7 * intensity)) : p.surface;
  const onStrong = isDark ? p.paper : '#FFFFFF';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={`${formatLongDay(dateKey)}${total ? `, ${total.count} ${total.count === 1 ? 'trade' : 'trades'}, ${formatCompactPnl(total.net)}` : ''}${hasNote ? ', has journal notes' : ''}`}
      onPress={onPress}
      style={[
        styles.cell,
        {
          width: size,
          height: size,
          backgroundColor: isFuture ? 'transparent' : bg,
          borderColor: isSelected ? p.accent : isToday ? p.ink : 'transparent',
          borderWidth: isSelected ? 2 : isToday ? 1 : 0,
        },
      ]}>
      <Text
        style={[
          styles.cellDay,
          { color: isFuture ? alpha(p.muted, 0.6) : strong ? onStrong : p.ink },
          isToday && { fontFamily: Font.bodyBold },
        ]}>
        {day}
      </Text>
      {hasNote && <View style={[styles.noteDot, { backgroundColor: strong ? onStrong : p.accent }]} />}
      {total && (
        <Text
          numberOfLines={1}
          style={[styles.cellPnl, { color: strong ? onStrong : tone === 'flat' ? p.muted : p[tone] }]}>
          {formatCompactPnl(total.net)}
        </Text>
      )}
    </Pressable>
  );
}

function WeekTotals({ weeks, totals }: { weeks: (DateKey | null)[][]; totals: Map<DateKey, DayTotal> }) {
  // Only days inside the visible month count, so the weeks add up to the month total.
  const rows = weeks
    .map((week) => {
      const days = week.filter((k): k is DateKey => !!k);
      let net = 0;
      let trades = 0;
      for (const d of days) {
        const t = totals.get(d);
        if (t) {
          net += t.net;
          trades += t.count;
        }
      }
      return { start: days[0], end: days[days.length - 1], net, trades };
    })
    .filter((w) => w.trades > 0);

  if (rows.length === 0) return null;

  return (
    <View style={{ marginTop: Space.xxl }}>
      <Txt variant="h3" style={[styles.gutter, { marginBottom: Space.sm }]}>
        By week
      </Txt>
      <Card style={{ marginHorizontal: Space.gutter }}>
        {rows.map((w, i) => (
          <View key={w.start}>
            {i > 0 && <Rule style={{ marginHorizontal: Space.lg }} />}
            <View style={styles.weekTotal}>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{formatSpan(w.start, w.end)}</Txt>
                <Txt variant="small">
                  {w.trades} {w.trades === 1 ? 'trade' : 'trades'}
                </Txt>
              </View>
              <Pnl value={w.net} size={Size.h3 + 1} />
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

/** "Nov 2 – 8", or "Nov 30" for a one-day week at the end of the month. */
function formatSpan(start: DateKey, end: DateKey) {
  const s = fromKey(start);
  const month = s.toLocaleDateString('en-US', { month: 'short' });
  return start === end ? `${month} ${s.getDate()}` : `${month} ${s.getDate()} – ${fromKey(end).getDate()}`;
}

function NavButton({ direction, label, onPress }: { direction: 'left' | 'right'; label: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <IconButton onPress={onPress} label={label} size={38}>
      <ChevronIcon color={p.ink} direction={direction} />
    </IconButton>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  gutter: {
    paddingHorizontal: Space.gutter,
  },
  monthHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthNav: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  navButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthSummary: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.md,
    marginTop: Space.xs,
    marginBottom: Space.xl,
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekday: {
    textAlign: 'center',
    fontFamily: Font.bodyMedium,
    fontSize: Size.tiny,
    marginBottom: Space.sm,
  },
  cell: {
    borderRadius: 9,
    padding: 5,
    justifyContent: 'space-between',
  },
  cellDay: {
    fontFamily: Font.bodyMedium,
    fontSize: 11,
    lineHeight: 13,
  },
  noteDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  journal: {
    marginTop: Space.xxl,
  },
  cellPnl: {
    fontFamily: Font.figuresBold,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: -0.3,
    textAlign: 'right',
  },
  dayHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginTop: Space.xxl,
    marginBottom: Space.sm,
  },
  weekTotal: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
});
