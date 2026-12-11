import { router, useIsFocused } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useAvatar, useGame } from '@/lib/avatar';
import { useTrades } from '@/lib/store';
import { Space } from '@/lib/theme';

import { Mascot, tierFor } from './mascot';
import { Skeleton, type SkeletonKind } from './skeleton';
import { Button, Txt } from './ui';

/**
 * What a tab shows when it has no trades to draw: placeholders shaped like the
 * tab (`loading`) during the first load, an error with a retry if that load
 * failed, otherwise an invitation to log the first trade.
 */
export function NoTrades({ title, body, loading }: { title: string; body: string; loading: SkeletonKind }) {
  const status = useTrades((s) => s.status);
  const error = useTrades((s) => s.error);
  const userId = useAuth((s) => s.session?.user.id);

  if (status === 'idle' || status === 'loading') {
    return <Skeleton kind={loading} label="Loading your trades" />;
  }

  if (status === 'error') {
    // Offline on a fresh device: say so, but still let them log trades; they upload once the connection is back.
    return (
      <View style={styles.wrap}>
        <Txt variant="h2">Couldn’t load your trades</Txt>
        <Txt variant="body" style={styles.body}>
          {error} Anything you log now is saved on this phone and uploads later.
        </Txt>
        <Button label="Try again" onPress={() => userId && useTrades.getState().syncFor(userId, { full: true })} style={styles.cta} />
        <Button label="Log a trade" kind="secondary" onPress={() => router.push('/trade')} style={styles.cta} />
      </View>
    );
  }

  return <EmptyState title={title} body={body} />;
}

function EmptyState({ title, body }: { title: string; body: string }) {
  const loadSample = useTrades((s) => s.loadSample);
  const look = useAvatar((s) => s.look);
  const { level } = useGame();
  // Tabs stay mounted, so the mascot rests while its tab is hidden.
  const focused = useIsFocused();

  return (
    <View style={styles.wrap}>
      <Mascot look={look} level={level.level} mood="happy" pose="wave" size={104} animate={focused} interactive glow={tierFor(level.level).glow} style={styles.mascot} />
      <Txt variant="h2">{title}</Txt>
      <Txt variant="body" style={styles.body}>
        {body}
      </Txt>
      <Button label="Log a trade" onPress={() => router.push('/trade')} style={styles.cta} />
      <Button label="Import from a CSV file" kind="secondary" onPress={() => router.push('/import')} style={styles.cta} />
      <Button
        label="Try it with sample trades"
        kind="ghost"
        onPress={() => {
          loadSample();
          // Level-ups count from the sample's level, so its levels and badges aren't celebrated.
          useAvatar.setState({ seenLevel: null, seenBadges: null });
        }}
      />
      <Txt variant="tiny" style={styles.hint}>
        Sample trades are saved to your account. You can delete them all from the Account tab.
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.xxl,
    gap: Space.sm,
  },
  mascot: {
    marginBottom: Space.md,
  },
  body: {
    maxWidth: 340,
    marginBottom: Space.lg,
  },
  cta: {
    alignSelf: 'stretch',
  },
  hint: {
    textAlign: 'center',
    marginBottom: Space.sm,
  },
});
