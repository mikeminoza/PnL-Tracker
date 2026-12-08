import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { TAGGED_DAY_XP, TAGGED_FROM } from '@/lib/game';
import { addTag, netPnl, sortTrades, tagSuggestions, type Trade } from '@/lib/pnl';
import { useTrades } from '@/lib/store';
import { Font, Size, Space, alpha, usePalette } from '@/lib/theme';
import type { DateKey } from '@/lib/dates';

import { TagToggle } from './tags';
import { Card, Pnl, Txt } from './ui';

/** Offered until the person has tags of their own, so the first review isn't a blank slate. */
const STARTER_SETUPS = ['Breakout', 'Pullback', 'Reversal', 'Trend', 'Range'];
const STARTER_MISTAKES = ['Chased', 'Moved stop', 'Oversized', 'No plan', 'Revenge trade', 'Early exit'];
const SETUP_CHOICES = 5;
const MISTAKE_CHOICES = 4;

/** The person's own tags first, most used first, then starters they haven't used, up to n. */
function choices(own: string[], starters: string[], n: number): string[] {
  const seen = new Set(own.map((t) => t.toLowerCase()));
  return [...own, ...starters.filter((t) => !seen.has(t.toLowerCase()))].slice(0, n);
}

/** The offered tags plus any the trade already has that aren't among them, so every tag on it shows. */
function withOwn(offered: string[], has: string[]): string[] {
  const seen = new Set(offered.map((t) => t.toLowerCase()));
  return [...offered, ...has.filter((t) => !seen.has(t.toLowerCase()))];
}

const hasTag = (tags: string[], tag: string) => tags.some((t) => t.toLowerCase() === tag.toLowerCase());

/**
 * Tagging, moved out of the log form into the end-of-day review: a day's trades with no setup yet,
 * each with one-tap setup and mistake tags. A trade tagged here stays in the list for this visit so
 * a wrong tap can be undone; the card goes once the day is tagged and the person moves on.
 * Mount it with `key={day}` so the visit resets with the day.
 */
export function TagReview({ day, today, style }: { day: DateKey; today: DateKey; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  const trades = useTrades((s) => s.trades);
  const updateTrade = useTrades((s) => s.updateTrade);
  // Trades tagged during this visit, kept in view even though they now have a setup.
  const [kept, setKept] = useState<string[]>([]);
  // Picked once per visit: ranked live, a tap would make the tag more used and shuffle the chips under the finger.
  const [setups] = useState(() => choices(tagSuggestions(trades, 'setups'), STARTER_SETUPS, SETUP_CHOICES));
  const [mistakes] = useState(() => choices(tagSuggestions(trades, 'mistakes'), STARTER_MISTAKES, MISTAKE_CHOICES));
  const dayTrades = useMemo(() => sortTrades(trades.filter((t) => t.date === day)), [trades, day]);

  if (day > today) return null;
  const shown = dayTrades.filter((t) => t.setups.length === 0 || kept.includes(t.id));
  if (shown.length === 0) return null;
  const untagged = dayTrades.filter((t) => t.setups.length === 0).length;
  const earns = day >= TAGGED_FROM;

  const toggle = (t: Trade, kind: 'setups' | 'mistakes', tag: string) => {
    const next = hasTag(t[kind], tag) ? t[kind].filter((x) => x.toLowerCase() !== tag.toLowerCase()) : addTag(t[kind], tag);
    if (next === t[kind]) return;
    // Every other field goes back as it was; the store keeps an MT5 trade's broker numbers.
    updateTrade(t.id, { ...t, [kind]: next });
    if (!kept.includes(t.id)) setKept([...kept, t.id]);
  };

  const which = day === today ? 'today’s' : 'this day’s';
  const status =
    untagged === 0
      ? earns
        ? `Every trade has a setup. +${TAGGED_DAY_XP} XP.`
        : 'Every trade has a setup.'
      : `${untagged} of ${which} ${dayTrades.length} ${dayTrades.length === 1 ? 'trade has' : 'trades have'} no setup yet.` +
        (earns ? ` Tag them all for +${TAGGED_DAY_XP} XP.` : '');

  return (
    <View style={style}>
      <Card style={styles.card}>
        <View style={styles.head}>
          <Txt variant="h3" accessibilityRole="header">
            {untagged === 0 ? 'All tagged' : 'Tag your trades'}
          </Txt>
          <Txt variant="small" color={untagged === 0 ? p.gain : p.muted} accessibilityLiveRegion="polite">
            {status}
          </Txt>
        </View>

        {shown.map((t) => (
          <View key={t.id} style={[styles.trade, { borderTopColor: p.rule }]}>
            <View style={styles.tradeHead}>
              <Text style={[styles.symbol, { color: p.ink }]} numberOfLines={1}>
                {t.symbol}
              </Text>
              <Txt variant="tiny" color={t.side === 'long' ? p.gain : p.loss}>
                {t.side === 'long' ? 'Long' : 'Short'}
              </Txt>
              <View style={styles.flex} />
              <Pnl value={netPnl(t)} size={Size.body} />
            </View>

            <Txt variant="tiny">Setup</Txt>
            <View style={styles.chips}>
              {withOwn(setups, t.setups).map((tag) => (
                <TagToggle key={tag} kind="setup" tag={tag} on={hasTag(t.setups, tag)} onPress={() => toggle(t, 'setups', tag)} />
              ))}
            </View>

            <Txt variant="tiny">Mistakes, if any</Txt>
            <View style={styles.chips}>
              {withOwn(mistakes, t.mistakes).map((tag) => (
                <TagToggle key={tag} kind="mistake" tag={tag} on={hasTag(t.mistakes, tag)} onPress={() => toggle(t, 'mistakes', tag)} />
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open the ${t.symbol} trade to type a tag or a note`}
                onPress={() => router.push({ pathname: '/trade', params: { id: t.id, details: '1' } })}
                hitSlop={4}
                style={({ pressed }) => [styles.more, { borderColor: p.rule, backgroundColor: pressed ? alpha(p.ink, 0.06) : 'transparent' }]}>
                <Text style={[styles.moreText, { color: p.muted }]}>Other…</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: Space.lg,
    gap: Space.md,
  },
  head: {
    gap: 2,
  },
  trade: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Space.md,
    gap: Space.xs + 2,
  },
  tradeHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
    marginBottom: 2,
  },
  symbol: {
    fontFamily: Font.figuresBold,
    fontSize: Size.body + 1,
    letterSpacing: 0.3,
  },
  flex: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  more: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  moreText: {
    fontFamily: Font.bodySemi,
    fontSize: Size.small,
  },
});
