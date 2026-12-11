import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { formatPrice, formatQty, formatR } from '@/lib/format';
import { netPnl, rMultiple, type Trade } from '@/lib/pnl';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

import { TagChips } from './tags';
import { PressableScale, Pnl, Txt } from './ui';

/** One trade as a watchlist-style row: symbol badge, what happened, and the result on the right. */
export function TradeRow({ trade }: { trade: Trade }) {
  const p = usePalette();
  const pnl = netPnl(trade);
  const r = rMultiple(trade);
  const sideColor = trade.side === 'long' ? p.gain : p.loss;
  // Options and futures are counted in contracts; MT5 in lots; shares and crypto as a plain number.
  const unit = trade.source === 'mt5' ? ' lots' : trade.multiplier !== 1 ? (trade.quantity === 1 ? ' contract' : ' contracts') : '';

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityHint="Opens the trade to edit or delete it"
      onPress={() => router.push({ pathname: '/trade', params: { id: trade.id } })}
      scaleTo={0.985}
      style={styles.row}>
      <View style={[styles.badge, { backgroundColor: p.raised }]}>
        <Text style={[styles.badgeText, { color: p.ink }]} numberOfLines={1}>
          {trade.symbol.slice(0, 3)}
        </Text>
      </View>
      <View style={styles.main}>
        <View style={styles.titleLine}>
          <Txt variant="bodyStrong" style={styles.symbol} numberOfLines={1}>
            {trade.symbol}
          </Txt>
          <Text style={[styles.pill, { color: sideColor, backgroundColor: alpha(sideColor, 0.14) }]}>
            {trade.side === 'long' ? 'Long' : 'Short'}
          </Text>
          {trade.source === 'mt5' && (
            <Text style={[styles.pill, { color: p.muted, backgroundColor: p.raised }]} accessibilityLabel="Synced from MetaTrader 5">
              MT5
            </Text>
          )}
        </View>
        <Txt variant="small" numberOfLines={1}>
          {formatQty(trade.quantity)}
          {unit} at {formatPrice(trade.entryPrice)}, out {formatPrice(trade.exitPrice)}
        </Txt>
        <TagChips setups={trade.setups} mistakes={trade.mistakes} />
        {trade.note ? (
          <Txt variant="tiny" numberOfLines={1}>
            {trade.note}
          </Txt>
        ) : null}
      </View>
      <View style={styles.figures}>
        <Pnl value={pnl} size={Size.body + 1} />
        {r !== null && <Pnl value={r} size={Size.tiny + 1} weight="medium" format={formatR} />}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingVertical: Space.md,
    paddingHorizontal: Space.gutter,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: Font.bodySemi,
    fontSize: 11,
    letterSpacing: 0.3,
  },
  main: {
    flex: 1,
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  symbol: {
    fontFamily: Font.bodySemi,
    letterSpacing: 0.2,
    // A long symbol is cut short rather than pushing the side and the P&L over.
    flexShrink: 1,
  },
  pill: {
    fontFamily: Font.bodyMedium,
    fontSize: 10.5,
    borderRadius: Radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  figures: {
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 0,
  },
});
