import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InsightRow } from '@/components/insight-card';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { Button, Card, Glow, Segmented, Txt } from '@/components/ui';
import { monthOf, todayKey } from '@/lib/dates';
import { MIN_GROUP, MIN_TRADES, findInsights, type Insight } from '@/lib/insights';
import { filterByRange, type RangeKey } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { Space, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

type Span = Extract<RangeKey, '30D' | '90D' | 'ALL'>;
const SPANS: { key: Span; label: string }[] = [
  { key: '30D', label: '30 days' },
  { key: '90D', label: '90 days' },
  { key: 'ALL', label: 'All time' },
];
const SPAN_WORDS: Record<Span, string> = { '30D': 'the last 30 days', '90D': 'the last 90 days', ALL: 'all your history' };

/**
 * What your own trades say: the setups, days, symbols and habits that cost you money, and the ones
 * that make it, as plain sentences with the numbers behind them.
 */
export default function InsightsScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const trades = useTrades((s) => s.trades);
  const [span, setSpan] = useState<Span>('90D');
  const today = todayKey();
  const report = useMemo(() => findInsights(filterByRange(trades, span, monthOf(today), today)), [trades, span, today]);
  const none = report.enough && report.bad.length === 0 && report.good.length === 0;

  return (
    <View style={[styles.screen, { backgroundColor: p.paper }]}>
      <Glow />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl }]}>
        <ScreenHeader title="Insights" onClose={close} />
        <Segmented options={SPANS} value={span} onChange={setSpan} />

        {!report.enough ? (
          <Card style={styles.panel}>
            <Txt variant="bodyStrong">Not enough trades yet</Txt>
            <Txt variant="small">
              Insights start at {MIN_TRADES} trades. There {report.trades === 1 ? 'is' : 'are'} {report.trades} in {SPAN_WORDS[span]}.
              {span !== 'ALL' ? ' Try a longer span, or keep logging.' : ' Keep logging and they’ll show up here.'}
            </Txt>
            <Button label="Log a trade" kind="secondary" onPress={() => router.push('/trade')} />
          </Card>
        ) : none ? (
          <Card style={styles.panel}>
            <Txt variant="bodyStrong">Nothing stands out</Txt>
            <Txt variant="small">
              Across {report.trades} trades in {SPAN_WORDS[span]}, no setup, day, symbol or habit is clearly making or losing money.
            </Txt>
          </Card>
        ) : (
          <>
            <Section title="Costing you" empty="No leaks stand out. Nice." items={report.bad} />
            <Section title="Working for you" empty="No clear edge yet. Tag your setups so one can show up." items={report.good} />
          </>
        )}

        {report.enough && (
          <Txt variant="tiny" style={styles.footnote}>
            From {report.trades} trades in {SPAN_WORDS[span]}. A setup, day, symbol or side needs {MIN_GROUP} trades before it counts.
            {report.untagged > 0
              ? report.untagged === 1
                ? ' One of them has no setup, so setup findings can’t see it: tag it in the Calendar.'
                : ` ${report.untagged} of them have no setup, so setup findings can’t see them: tag them in the Calendar.`
              : ''}
          </Txt>
        )}
      </ScrollView>
    </View>
  );
}

function Section({ title, empty, items }: { title: string; empty: string; items: Insight[] }) {
  return (
    <View style={styles.section}>
      <Txt variant="h3" accessibilityRole="header">
        {title}
      </Txt>
      {items.length === 0 ? <Txt variant="small">{empty}</Txt> : items.map((i) => <InsightRow key={i.id} insight={i} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Space.gutter,
    gap: Space.md,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  panel: {
    padding: Space.lg,
    gap: Space.sm,
  },
  section: {
    gap: Space.sm,
    marginTop: Space.md,
  },
  footnote: {
    marginTop: Space.md,
  },
});
