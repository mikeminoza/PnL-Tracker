import { Pressable, StyleSheet, View } from 'react-native';

import { CHALLENGES_PER_WEEK, updatedAgo, type BuddyCard } from '@/lib/buddy';
import { formatSpan, type DateKey } from '@/lib/dates';
import { LEVELS } from '@/lib/game';
import type { Grade } from '@/lib/report';
import { Font, Radius, Size, Space, usePalette, type Palette } from '@/lib/theme';

import { MascotAvatar, tierFor } from './mascot';
import { Card, Txt } from './ui';

export function gradeColor(grade: Grade, p: Palette) {
  return grade === 'A' || grade === 'B' ? p.gain : grade === 'C' ? p.warn : p.loss;
}

/**
 * One person's buddy card: mascot (always calm, since its mood follows the day's P&L), name, level
 * and rank, then the week's grade, challenges and disciplined-days streak. No money anywhere.
 */
export function BuddyCardView({
  card,
  name,
  thisWeek,
  now,
  onRemove,
}: {
  card: (BuddyCard & { updatedAt?: number }) | null;
  /** Shown when there's no card yet. */
  name?: string;
  /** The Monday of the current week here, to tell this week's numbers from an older week's. */
  thisWeek: DateKey;
  now: number;
  onRemove?: () => void;
}) {
  const p = usePalette();

  if (!card) {
    const who = name ?? 'New buddy';
    return (
      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={styles.who}>
            <View style={styles.waiting}>
              <MascotAvatar look={{ outfit: 'hoodie', name: who }} level={1} mood="calm" size={56} showLevel={false} />
            </View>
            <View style={styles.flex}>
              <Txt variant="h3" numberOfLines={1}>
                {who}
              </Txt>
              <Txt variant="small">Waiting for their first update. It shows up once they open Lotling.</Txt>
            </View>
          </View>
          {onRemove && <RemoveLink label={name ?? 'this buddy'} onPress={onRemove} />}
        </View>
      </Card>
    );
  }

  const tier = tierFor(card.level);
  const title = LEVELS[card.level - 1]?.title;
  const week = card.weekStart >= thisWeek ? 'This week' : `Week of ${formatSpan(card.weekStart, card.weekStart)}`;
  const updated = card.updatedAt !== undefined ? `Updated ${updatedAgo(card.updatedAt, now)}` : null;
  const days = card.streak === 1 ? 'disciplined day' : 'disciplined days';
  const summary = [
    `${card.look.name}, level ${card.level}${title ? `, ${title}` : ''}, ${tier.name} rank.`,
    `${week}: ${card.grade ? `grade ${card.grade}` : 'no grade yet'}, ${card.challengesDone} of ${CHALLENGES_PER_WEEK} challenges done.`,
    `${card.streak} ${days} in a row.`,
    updated ? `${updated}.` : '',
  ].join(' ');

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        {/* Read out as one sentence; the tiles below repeat it for the eye. */}
        <View style={styles.who} accessible accessibilityLabel={summary}>
          <MascotAvatar look={card.look} level={card.level} mood="calm" size={56} />
          <View style={styles.flex}>
            <Txt variant="h3" numberOfLines={1}>
              {card.look.name}
            </Txt>
            <Txt variant="smallStrong" color={tier.chip} numberOfLines={1}>
              Level {card.level}
              {title ? ` · ${title}` : ''} · {tier.name}
            </Txt>
          </View>
        </View>
        {onRemove && <RemoveLink label={card.look.name} onPress={onRemove} />}
      </View>

      <View style={styles.stats} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Stat
          value={card.grade ?? '–'}
          color={card.grade ? gradeColor(card.grade, p) : p.muted}
          label={card.grade ? 'Discipline grade' : 'No grade yet'}
        />
        <Stat
          value={`${card.challengesDone}/${CHALLENGES_PER_WEEK}`}
          color={card.challengesDone === CHALLENGES_PER_WEEK ? p.gain : p.ink}
          label="Challenges"
        />
        <Stat value={String(card.streak)} color={card.streak > 0 ? p.gain : p.ink} label={card.streak === 1 ? 'Disciplined day' : 'Disciplined days'} />
      </View>

      <Txt variant="tiny" importantForAccessibility="no" accessibilityElementsHidden>
        {updated ? `${week} · ${updated}` : week}
      </Txt>
    </Card>
  );
}

function Stat({ value, color, label }: { value: string; color: string; label: string }) {
  const p = usePalette();
  return (
    <View style={[styles.stat, { backgroundColor: p.sunken }]}>
      <Txt style={[styles.statValue, { color }]}>{value}</Txt>
      <Txt variant="tiny" numberOfLines={1} style={styles.center}>
        {label}
      </Txt>
    </View>
  );
}

function RemoveLink({ label, onPress }: { label: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label} as a buddy`} onPress={onPress} hitSlop={10}>
      <Txt variant="smallStrong" color={p.muted}>
        Remove
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: Space.lg,
    gap: Space.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  who: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  waiting: {
    opacity: 0.45,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  stats: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    borderRadius: Radius.md,
    paddingVertical: Space.md,
    paddingHorizontal: Space.xs,
    gap: 2,
  },
  statValue: {
    fontFamily: Font.figures,
    fontSize: Size.h2,
    lineHeight: Size.h2 * 1.2,
    fontVariant: ['tabular-nums'],
  },
  center: {
    textAlign: 'center',
  },
});
