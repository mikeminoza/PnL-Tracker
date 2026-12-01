import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { lockWeekPicks, useAvatar, useGame } from '@/lib/avatar';
import { BADGES, OUTFITS, isUnlocked, type BadgeId, type Look } from '@/lib/game';
import { useTrades } from '@/lib/store';
import { Radius, Space, alpha, usePalette } from '@/lib/theme';

import { BadgeIcon, badgeColor } from './badge-icons';
import { useIntro } from './intro';
import { Mascot, tierFor } from './mascot';
import { Button, Txt } from './ui';

/**
 * Celebrates a new level or badge once, on whichever screen the person is on when it happens.
 * The first check on a device just records where they are, so history isn't celebrated again.
 */
export function LevelUpHost() {
  const game = useGame();
  const look = useAvatar((s) => s.look);
  const hydrated = useAvatar((s) => s.hydrated);
  const ownerId = useAvatar((s) => s.ownerId);
  const seenLevel = useAvatar((s) => s.seenLevel);
  const seenBadges = useAvatar((s) => s.seenBadges);
  const playing = useIntro((s) => s.playing);
  // Wait for the account's data, so a new device doesn't celebrate everything as it downloads.
  const loaded = useTrades((s) => s.status === 'ready');

  const level = game.level.level;
  const earned = useMemo(() => [...game.earned], [game.earned]);
  const ready = hydrated && !!ownerId && loaded;
  const firstCheck = ready && (seenLevel === null || seenBadges === null);

  useEffect(() => {
    if (firstCheck) useAvatar.setState({ seenLevel: level, seenBadges: earned });
  }, [firstCheck, level, earned]);

  // Once the account's data is in, keep this week's challenges as they are for the rest of the week.
  useEffect(() => {
    if (ready) lockWeekPicks(game);
  }, [ready, game]);

  if (!ready || firstCheck || playing || seenLevel === null || seenBadges === null) return null;

  const newBadges = earned.filter((b) => !seenBadges.includes(b));
  const leveledUp = level > seenLevel;
  if (!leveledUp && newBadges.length === 0) return null;

  const before = new Set<BadgeId>(seenBadges);
  const unlocks = OUTFITS.map((o) => ({ ...o, suffix: ' costume' })).filter(
    (u) => isUnlocked(u.unlock, level, game.earned) && !isUnlocked(u.unlock, seenLevel, before),
  );

  const dismiss = () => useAvatar.setState({ seenLevel: Math.max(level, seenLevel), seenBadges: [...new Set([...seenBadges, ...earned])] });

  return (
    <Celebration
      title={leveledUp ? `Level ${level}` : newBadges.length === 1 ? 'New badge' : `${newBadges.length} new badges`}
      subtitle={leveledUp ? `You’re now ${article(game.level.title)} ${game.level.title}.` : 'Nice work. Keep it going.'}
      look={look}
      level={level}
      badges={newBadges.map((id) => BADGES.find((b) => b.id === id)!)}
      unlocks={unlocks.map((u) => `${u.label}${u.suffix}`)}
      onClose={dismiss}
      onTryOn={() => {
        dismiss();
        router.push('/progress');
      }}
    />
  );
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

function Celebration({
  title,
  subtitle,
  look,
  level,
  badges,
  unlocks,
  onClose,
  onTryOn,
}: {
  title: string;
  subtitle: string;
  look: Look;
  level: number;
  badges: { id: BadgeId; title: string; detail: string }[];
  unlocks: string[];
  onClose: () => void;
  onTryOn: () => void;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 640;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.root, wide ? styles.centered : { justifyContent: 'flex-end', paddingBottom: Math.max(insets.bottom, Space.md) + Space.sm }]}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View accessibilityViewIsModal aria-modal accessibilityRole="alert" style={[styles.card, { borderColor: alpha(p.gain, 0.35) }]}>
          <Mascot look={look} level={level} mood="starry" pose="cheer" size={140} animate glow={tierFor(level).glow} />
          <Txt variant="h1" style={styles.center}>
            {title}
          </Txt>
          <Txt variant="body" color={p.muted} style={styles.center}>
            {subtitle}
          </Txt>

          {badges.map((b) => (
            <View key={b.id} style={[styles.line, styles.badgeLine, { backgroundColor: alpha(badgeColor(b.id), 0.12) }]}>
              <BadgeIcon id={b.id} size={34} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="smallStrong" color={badgeColor(b.id)}>
                  Badge: {b.title}
                </Txt>
                <Txt variant="small">{b.detail}</Txt>
              </View>
            </View>
          ))}
          {unlocks.length > 0 && (
            <View style={[styles.line, { backgroundColor: alpha(p.gain, 0.1) }]}>
              <Txt variant="smallStrong" color={p.gain}>
                Unlocked
              </Txt>
              <Txt variant="body">{unlocks.join(', ')}</Txt>
            </View>
          )}

          <View style={styles.buttons}>
            {unlocks.length > 0 && <Button label="Try it on" kind="secondary" onPress={onTryOn} style={styles.flex} />}
            <Button label="Nice!" onPress={onClose} style={styles.flex} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: Space.md,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: '#18181B',
    borderRadius: 28,
    borderWidth: 1,
    padding: Space.xl,
    gap: Space.sm,
  },
  center: {
    textAlign: 'center',
  },
  line: {
    alignSelf: 'stretch',
    borderRadius: Radius.md,
    padding: Space.md,
    gap: 2,
  },
  badgeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  buttons: {
    flexDirection: 'row',
    gap: Space.sm,
    alignSelf: 'stretch',
    marginTop: Space.md,
  },
  flex: {
    flex: 1,
    paddingHorizontal: Space.md,
  },
});
