import { router, useIsFocused } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useAvatar, useGame, useMood, useQuip } from '@/lib/avatar';
import { CHALLENGE_XP } from '@/lib/game';
import { Font, Radius, Space, alpha, usePalette } from '@/lib/theme';

import { ChevronIcon } from './icons';
import { MascotAvatar, tierFor } from './mascot';
import { Card, PressableScale, Txt } from './ui';

const openProgress = () => router.push('/progress');

/**
 * The avatar as a rank badge with today's mood, saying something about the day in a speech
 * bubble, over the level and XP bar. Opens the progress screen. The avatar rests while its tab is
 * hidden (tabs stay mounted) or another screen is on top.
 */
export function LevelHeader() {
  const p = usePalette();
  const focused = useIsFocused();
  const game = useGame();
  const mood = useMood();
  const quip = useQuip();
  const look = useAvatar((s) => s.look);
  const { level } = game;
  const tier = tierFor(level.level);

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${look.name} says: ${quip}. Level ${level.level}, ${level.title}, ${level.xp} XP. Open your progress`}
      onPress={openProgress}
      scaleTo={0.98}
      style={styles.header}>
      <MascotAvatar look={look} level={level.level} mood={mood} size={64} animate={focused} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={[styles.bubble, { backgroundColor: p.raised }]}>
          <View style={[styles.tail, { backgroundColor: p.raised }]} />
          <Txt variant="smallStrong" numberOfLines={3}>
            {quip}
          </Txt>
        </View>
        <View style={styles.headerLine}>
          <Txt variant="tiny" color={tier.chip} style={styles.tierText}>
            {level.title.toUpperCase()}
          </Txt>
          <View style={[styles.track, { backgroundColor: p.sunken, flex: 1 }]}>
            <View style={[styles.fill, { width: `${Math.max(3, level.progress * 100)}%`, backgroundColor: tier.chip }]} />
          </View>
          <Txt variant="tiny">{level.next === null ? `${level.xp.toLocaleString('en-US')} XP` : `${level.xp.toLocaleString('en-US')}/${level.next.toLocaleString('en-US')}`}</Txt>
        </View>
      </View>
      <ChevronIcon color={p.dim} size={18} />
    </PressableScale>
  );
}

/** This week's three challenges with their progress. */
export function WeekChallengesCard() {
  const p = usePalette();
  const { week } = useGame();
  const done = week.challenges.filter((c) => c.done).length;

  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={`This week's challenges, ${done} of 3 done. Open your progress`} onPress={openProgress} scaleTo={0.98}>
      <Card style={styles.card}>
        <View style={styles.cardHead}>
          <Txt variant="small">This week’s challenges</Txt>
          <View style={[styles.count, { backgroundColor: done === 3 ? alpha(p.gain, 0.16) : p.raised }]}>
            <Txt variant="tiny" color={done === 3 ? p.gain : p.ink}>
              {done} of 3 done
            </Txt>
          </View>
        </View>
        {week.challenges.map((c) => (
          <View key={c.id} style={styles.row}>
            <Check done={c.done} />
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.rowHead}>
                <Txt variant="smallStrong" color={c.done ? p.gain : c.available ? p.ink : p.muted} style={{ flex: 1 }} numberOfLines={1}>
                  {c.title}
                </Txt>
                <Txt variant="tiny" color={c.done ? p.gain : p.dim}>
                  +{CHALLENGE_XP} XP
                </Txt>
              </View>
              {c.available ? (
                <View style={[styles.track, { backgroundColor: p.sunken, height: 5 }]}>
                  <View style={[styles.fill, { width: `${c.progress * 100}%`, backgroundColor: c.done ? p.gain : p.accent }]} />
                </View>
              ) : null}
              <Txt variant="tiny" numberOfLines={1}>
                {c.done ? 'Done' : c.label}
              </Txt>
            </View>
          </View>
        ))}
      </Card>
    </PressableScale>
  );
}

function Check({ done }: { done: boolean }) {
  const p = usePalette();
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={10.5} fill={done ? p.gain : 'none'} stroke={done ? p.gain : p.dim} strokeWidth={1.8} />
      {done && <Path d="M7.5 12.5 L10.5 15.5 L16.5 9" stroke={p.paper} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
    </Svg>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginBottom: Space.md,
  },
  bubble: {
    borderRadius: 14,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
    marginLeft: 4,
  },
  tail: {
    position: 'absolute',
    left: -5,
    top: 14,
    width: 12,
    height: 12,
    borderRadius: 2,
    transform: [{ rotate: '45deg' }],
  },
  headerLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginLeft: 4,
  },
  tierText: {
    fontFamily: Font.bodyBold,
    letterSpacing: 0.6,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
  card: {
    padding: Space.lg,
    gap: Space.md,
    marginTop: Space.md,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  count: {
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    gap: Space.sm + 2,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
  },
});
