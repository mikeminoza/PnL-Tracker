import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { CHALLENGES_PER_WEEK, type BuddyCard } from '@/lib/buddy';
import { addDays, formatSpan, type DateKey } from '@/lib/dates';
import { buddyBoard, standing, type BoardRow } from '@/lib/leaderboard';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

import { gradeColor } from './buddy-card';
import { MascotAvatar } from './mascot';
import { Card, Rule, Txt } from './ui';

/** Gold, silver and bronze for the top three places. */
const MEDALS = ['#F5C542', '#C3CAD4', '#D68C52'];

/** The buddies screen's leaderboard section, with its heading; nothing until a buddy has a card. */
export function BuddyLeaderboard({
  own,
  buddies,
  thisWeek,
  style,
}: {
  own: BuddyCard;
  buddies: readonly { id: string; card: BuddyCard | null }[];
  thisWeek: DateKey;
  style?: StyleProp<ViewStyle>;
}) {
  const rows = buddyBoard(own, buddies, thisWeek);
  if (!rows) return null;
  return (
    <View style={style}>
      <Txt variant="h3">This week’s leaderboard</Txt>
      <Leaderboard rows={rows} thisWeek={thisWeek} />
    </View>
  );
}

/**
 * This week's leaderboard of you and your buddies (see weekBoard): place, mascot and name, then
 * challenges done, grade and streak. Discipline only, never money.
 */
export function Leaderboard({ rows, thisWeek }: { rows: BoardRow[]; thisWeek: DateKey }) {
  const p = usePalette();
  const line = standing(rows);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Txt variant="smallStrong">Week of {formatSpan(thisWeek, addDays(thisWeek, 6))}</Txt>
        <Txt variant="tiny">Starts over on Monday</Txt>
      </View>
      {line ? (
        <Txt variant="small" color={p.ink}>
          {line}
        </Txt>
      ) : null}
      <View>
        {rows.map((row, i) => (
          <View key={row.id}>
            {i > 0 ? <Rule /> : null}
            <Row row={row} />
          </View>
        ))}
      </View>
      <Txt variant="tiny">Ranked by challenges done, then discipline grade, then disciplined days in a row.</Txt>
    </Card>
  );
}

function Row({ row }: { row: BoardRow }) {
  const p = usePalette();
  const medal = MEDALS[row.place - 1];
  const name = row.card.look.name;
  const days = row.streak === 1 ? 'day' : 'days';
  const label = [
    `${ordinalWord(row.place)} place: ${row.you ? `you, ${name}` : name}.`,
    `${row.challengesDone} of ${CHALLENGES_PER_WEEK} challenges done,`,
    row.grade ? `grade ${row.grade},` : 'no grade yet,',
    `${row.streak} disciplined ${days} in a row.`,
  ].join(' ');

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.row, row.you && { backgroundColor: alpha(p.accent, 0.1), borderRadius: Radius.md }]}>
      <View style={[styles.place, { backgroundColor: medal ?? p.sunken }]}>
        <Txt style={[styles.placeText, { color: medal ? '#1A1A1A' : p.muted }]}>{row.place}</Txt>
      </View>
      <MascotAvatar look={row.card.look} level={row.card.level} mood="calm" size={40} showLevel={false} />
      <View style={styles.who}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {row.you ? `${name} (you)` : name}
        </Txt>
        <Txt variant="tiny" numberOfLines={1}>
          Level {row.card.level} · {row.streak}-day streak
        </Txt>
      </View>
      <Txt style={[styles.grade, { color: row.grade ? gradeColor(row.grade, p) : p.muted }]}>{row.grade ?? '–'}</Txt>
      <View style={styles.score}>
        <Txt style={[styles.scoreValue, { color: row.challengesDone === CHALLENGES_PER_WEEK ? p.gain : p.ink }]}>
          {row.challengesDone}/{CHALLENGES_PER_WEEK}
        </Txt>
        <Txt variant="tiny">done</Txt>
      </View>
    </View>
  );
}

function ordinalWord(n: number): string {
  return ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh'][n - 1] ?? `Number ${n}`;
}

const styles = StyleSheet.create({
  card: {
    padding: Space.lg,
    gap: Space.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingVertical: Space.sm,
    paddingHorizontal: Space.xs,
  },
  place: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeText: {
    fontFamily: Font.bodyBold,
    fontSize: Size.small,
    fontVariant: ['tabular-nums'],
  },
  who: {
    flex: 1,
    gap: 2,
  },
  grade: {
    fontFamily: Font.figures,
    fontSize: Size.h3,
    width: 22,
    textAlign: 'center',
  },
  score: {
    alignItems: 'flex-end',
    minWidth: 40,
  },
  scoreValue: {
    fontFamily: Font.figures,
    fontSize: Size.h3,
    fontVariant: ['tabular-nums'],
  },
});
