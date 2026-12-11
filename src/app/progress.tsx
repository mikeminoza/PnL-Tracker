import { router, useIsFocused } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { BadgeIcon, badgeColor } from '@/components/badge-icons';
import { Input } from '@/components/form';
import { Mascot, MascotAvatar, poseFor, tierFor } from '@/components/mascot';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { Card, Glow, Txt } from '@/components/ui';
import { setLook, useAvatar, useGame, useMood } from '@/lib/avatar';
import { formatSpan } from '@/lib/dates';
import { useAfterTransition, useStagger } from '@/lib/defer';
import { formatMoney } from '@/lib/format';
import {
  BADGES,
  BADGE_XP,
  CHALLENGE_XP,
  GOAL_DAY_XP,
  GREEN_WEEK_XP,
  LEVELS,
  LIMIT_DAY_XP,
  MAX_LEVEL,
  NAME_MAX,
  OUTFITS,
  PERFECT_WEEK_XP,
  PLAN_XP,
  REVIEW_XP,
  SLEEPY_AFTER_DAYS,
  cleanName,
  isUnlocked,
  unlockLabel,
  type Badge,
  type BadgeId,
  type Challenge,
  type Mood,
  type Unlock,
} from '@/lib/game';
import { Radius, Space, alpha, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

const openLevels = () => router.push('/levels');

const MOODS: { mood: Mood; label: string }[] = [
  { mood: 'calm', label: 'No trades yet today' },
  { mood: 'happy', label: 'Green day' },
  { mood: 'excited', label: 'Daily goal hit' },
  { mood: 'focused', label: 'Red day' },
  { mood: 'worried', label: 'Loss limit or 3 losses in a row' },
  { mood: 'sleepy', label: `Away for ${SLEEPY_AFTER_DAYS}+ days` },
];

/** The avatar, level and XP, this week's challenges, the outfit picker and every badge. */
export default function ProgressScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const game = useGame();
  const mood = useMood();
  const look = useAvatar((s) => s.look);
  const { level } = game;
  const tier = tierFor(level.level);
  const costume = OUTFITS.find((o) => o.id === look.outfit) ?? OUTFITS[0];
  const nextTitle = level.level < MAX_LEVEL ? LEVELS[level.level].title : null;
  const doneThisWeek = game.week.challenges.filter((c) => c.done).length;
  // The hero card shows at once. After the screen slides in, the costume previews come in a few
  // per frame, then the avatars and badges further down.
  const previews = useStagger(OUTFITS.length, useAfterTransition(), 4);
  const rest = previews === OUTFITS.length;
  // The mascot rests while Levels & ranks is open on top.
  const focused = useIsFocused();

  return (
    <View style={[styles.screen, { backgroundColor: p.paper }]}>
      <Glow />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl }]}>
        <ScreenHeader title="Your progress" onClose={close} />

        <Card glass style={styles.hero}>
          {/* Picking a costume plays its move here. */}
          <Mascot look={look} level={level.level} mood={mood} pose={poseFor(mood)} size={170} animate={focused} interactive playKey={look.outfit} glow={tier.glow} />
          <NameEditor name={look.name} onSave={(name) => setLook({ ...look, name: cleanName(name) })} />
          <Txt variant="small" color={p.ink} style={styles.center}>
            {costume.label}
          </Txt>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${tier.name} rank, level ${level.level}, ${level.title}. See all levels and ranks`}
            onPress={openLevels}
            hitSlop={6}
            style={[styles.levelChip, { backgroundColor: alpha(tier.chip, 0.14), borderColor: alpha(tier.chip, 0.5) }]}>
            <Txt variant="smallStrong" color={tier.chip}>
              {tier.name} rank · Level {level.level} · {level.title}
            </Txt>
          </Pressable>
          <XpBar progress={level.progress} color={tier.chip} />
          <Txt variant="small" style={styles.center}>
            {level.next === null
              ? `${level.xp.toLocaleString('en-US')} XP. Top level reached.`
              : `${level.xp.toLocaleString('en-US')} of ${level.next.toLocaleString('en-US')} XP. ${(level.next - level.xp).toLocaleString('en-US')} more for ${nextTitle}.`}
          </Txt>
          <Pressable accessibilityRole="link" onPress={openLevels} hitSlop={8}>
            <Txt variant="smallStrong" color={tier.chip}>
              See all levels & ranks ›
            </Txt>
          </Pressable>
          <Txt variant="tiny" style={styles.center}>
            Tap {look.name} to see the move.
          </Txt>
        </Card>

        <Txt variant="h3" style={styles.sectionTitle}>
          Costumes
        </Txt>
        <Card style={styles.panel}>
          <OptionGrid
            title="Pick a costume"
            options={OUTFITS}
            selected={look.outfit}
            level={level.level}
            earned={game.earned}
            onPick={(outfit) => setLook({ ...look, outfit })}
            preview={(id) => <Mascot look={{ ...look, outfit: id }} level={level.level} mood="happy" size={44} />}
            previews={previews}
            columns={4}
          />
        </Card>

        <View style={styles.sectionHead}>
          <Txt variant="h3">This week</Txt>
          <Txt variant="small">
            {formatSpan(game.week.start, game.week.end)} · {doneThisWeek} of 3 done
          </Txt>
        </View>
        <Card>
          {game.week.challenges.map((c, i) => (
            <ChallengeRow key={c.id} challenge={c} first={i === 0} />
          ))}
        </Card>
        <Txt variant="tiny">
          New challenges every Monday, picked from your own trading: where last week was weakest, and what cost you most over the last month. Finish all three for a {PERFECT_WEEK_XP} XP bonus.
        </Txt>

        <View style={styles.sectionHead}>
          <Txt variant="h3">Badges</Txt>
          <Txt variant="small">
            {game.earned.size} of {game.badges.length}
          </Txt>
        </View>
        <View style={styles.badges}>
          {rest && game.badges.map((b) => <BadgeCard key={b.id} badge={b} />)}
        </View>

        <Txt variant="h3" style={styles.sectionTitle}>
          How it reacts to your day
        </Txt>
        <Card style={styles.moods}>
          {MOODS.map((m) => (
            <View key={m.mood} style={styles.moodCell}>
              {rest ? (
                <MascotAvatar look={look} level={level.level} mood={m.mood} size={46} showLevel={false} ring={m.mood === mood ? p.gain : undefined} />
              ) : (
                <View style={styles.moodSlot} />
              )}
              <Txt variant="tiny" numberOfLines={2} color={m.mood === mood ? p.gain : undefined} style={styles.center}>
                {m.label}
              </Txt>
            </View>
          ))}
        </Card>

        <Txt variant="h3" style={styles.sectionTitle}>
          Where your XP comes from
        </Txt>
        <Card>
          {game.sources.map((s, i) => (
            <View key={s.label} style={[styles.sourceRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.rule }]}>
              <Txt variant="body" style={{ flex: 1 }}>
                {s.label}
              </Txt>
              <Txt variant="bodyStrong" color={s.xp > 0 ? p.gain : p.muted}>
                {s.xp.toLocaleString('en-US')} XP
              </Txt>
            </View>
          ))}
        </Card>
        <Txt variant="tiny">
          Each challenge is worth {CHALLENGE_XP} XP, each journal plan {PLAN_XP} and review {REVIEW_XP}, each day inside your loss limit{' '}
          {LIMIT_DAY_XP}, each green week {GREEN_WEEK_XP}, each day at your daily goal {GOAL_DAY_XP}, and each badge {BADGE_XP}. Most XP comes from
          how you trade. Losses never take XP away, and trading more doesn’t earn any.
        </Txt>
      </ScrollView>
    </View>
  );
}

function XpBar({ progress, color }: { progress: number; color: string }) {
  const p = usePalette();
  return (
    <View style={[styles.xpTrack, { backgroundColor: p.sunken }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
      <View style={[styles.xpFill, { width: `${Math.max(3, progress * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

/** The mascot's name, with a pencil to rename it in place. */
function NameEditor({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const p = usePalette();
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null) {
    const save = () => {
      onSave(draft);
      setDraft(null);
    };
    return (
      <Input
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={save}
        onBlur={save}
        autoFocus
        maxLength={NAME_MAX}
        returnKeyType="done"
        accessibilityLabel="Avatar name"
        style={styles.nameInput}
      />
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}. Rename`} onPress={() => setDraft(name)} hitSlop={8} style={styles.nameRow}>
      <Txt variant="h1">{name}</Txt>
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" stroke={p.muted} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
      </Svg>
    </Pressable>
  );
}

/** A labelled grid of outfit options, each with a preview, a lock and what unlocks it. */
function OptionGrid<T extends string>({
  title,
  options,
  selected,
  level,
  earned,
  onPick,
  preview,
  previews = options.length,
  columns,
}: {
  title: string;
  options: { id: T; label: string; unlock: Unlock }[];
  selected: T;
  level: number;
  earned: ReadonlySet<BadgeId>;
  onPick: (id: T) => void;
  preview: (id: T, open: boolean) => ReactNode;
  /** How many tiles draw their preview yet; the rest keep their space empty. */
  previews?: number;
  columns: number;
}) {
  const p = usePalette();
  const unlocked = options.filter((o) => isUnlocked(o.unlock, level, earned)).length;
  return (
    <View style={styles.optionGroup}>
      <View style={styles.optionHead}>
        <Txt variant="smallStrong">{title}</Txt>
        <Txt variant="tiny">
          {unlocked} of {options.length} unlocked
        </Txt>
      </View>
      <View style={styles.optionGrid}>
        {options.map((o, i) => {
          const open = isUnlocked(o.unlock, level, earned);
          const isSelected = o.id === selected;
          return (
            <View key={o.id} style={[styles.optionCell, { width: `${100 / columns}%` }]}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected, disabled: !open }}
                accessibilityLabel={open ? `${title}: ${o.label}` : `${title}: ${o.label}, unlocks with ${unlockLabel(o.unlock)}`}
                disabled={!open}
                onPress={() => onPick(o.id)}
                style={[styles.option, { backgroundColor: isSelected ? alpha(p.gain, 0.12) : p.sunken, borderColor: isSelected ? p.gain : p.rule }]}>
                <View style={[styles.optionPreview, { opacity: open ? 1 : 0.28 }]}>{i < previews && preview(o.id, open)}</View>
                {!open && <LockGlyph color={p.ink} />}
                {/* One line for every tile, so the grid stays even: a badge unlock shows its badge icon and name. */}
                <View style={styles.optionLabel}>
                  {!open && 'badge' in o.unlock && <BadgeIcon id={o.unlock.badge} earned={false} size={13} />}
                  <Txt variant="tiny" color={isSelected ? p.gain : open ? p.ink : p.muted} numberOfLines={1} style={styles.optionText}>
                    {open ? o.label : 'badge' in o.unlock ? badgeTitle(o.unlock.badge) : `Level ${o.unlock.level}`}
                  </Txt>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ChallengeRow({ challenge: c, first }: { challenge: Challenge; first: boolean }) {
  const p = usePalette();
  const color = c.done ? p.gain : c.available ? p.ink : p.dim;
  return (
    <View style={[styles.challenge, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.rule }]}>
      <CheckGlyph done={c.done} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.challengeHead}>
          <Txt variant="bodyStrong" color={color} style={{ flex: 1 }}>
            {c.title}
          </Txt>
          <Txt variant="smallStrong" color={c.done ? p.gain : p.muted}>
            +{CHALLENGE_XP} XP
          </Txt>
        </View>
        <Txt variant="small">{c.detail}</Txt>
        {c.why && (
          <Txt variant="tiny" color={p.warn}>
            Picked for you: {c.why}
          </Txt>
        )}
        {c.available && (
          <View style={[styles.challengeTrack, { backgroundColor: p.sunken }]}>
            <View style={[styles.challengeFill, { width: `${c.progress * 100}%`, backgroundColor: c.done ? p.gain : p.accent }]} />
          </View>
        )}
        <Txt variant="tiny" color={c.done ? p.gain : undefined}>
          {c.done ? 'Done' : c.label}
        </Txt>
      </View>
    </View>
  );
}

function BadgeCard({ badge: b }: { badge: Badge }) {
  const p = usePalette();
  const color = badgeColor(b.id);
  return (
    <Card style={[styles.badge, b.earned && { borderColor: alpha(color, 0.45) }]}>
      <BadgeIcon id={b.id} earned={b.earned} size={40} />
      <Txt variant="bodyStrong" color={b.earned ? p.ink : p.muted} numberOfLines={1}>
        {b.title}
      </Txt>
      <Txt variant="tiny" numberOfLines={3}>
        {b.detail}
      </Txt>
      {b.earned ? (
        <Txt variant="tiny" color={color}>
          Earned · +{BADGE_XP} XP
        </Txt>
      ) : b.target > 1 ? (
        <View style={styles.badgeProgress}>
          <View style={[styles.badgeTrack, { backgroundColor: p.sunken }]}>
            <View style={[styles.badgeFill, { width: `${(b.count / b.target) * 100}%`, backgroundColor: color }]} />
          </View>
          <Txt variant="tiny" color={p.ink}>
            {b.money ? `${formatMoney(b.count)} of ${formatMoney(b.target)}` : `${b.count} of ${b.target}`}
          </Txt>
        </View>
      ) : null}
    </Card>
  );
}

const badgeTitle = (id: BadgeId) => BADGES.find((b) => b.id === id)?.title ?? id;

function CheckGlyph({ done }: { done: boolean }) {
  const p = usePalette();
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" style={{ marginTop: 1 }}>
      <Circle cx={12} cy={12} r={10.5} fill={done ? p.gain : 'none'} stroke={done ? p.gain : p.dim} strokeWidth={1.8} />
      {done && <Path d="M7.5 12.5 L10.5 15.5 L16.5 9" stroke={p.paper} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
    </Svg>
  );
}

function LockGlyph({ color }: { color: string }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.lock]} pointerEvents="none">
      <Svg width={16} height={16} viewBox="0 0 24 24">
        <Path d="M7.5 11V8a4.5 4.5 0 019 0v3" stroke={color} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        <Rect x={5} y={11} width={14} height={10} rx={2.5} fill={color} />
      </Svg>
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
  center: {
    textAlign: 'center',
  },
  hero: {
    alignItems: 'center',
    padding: Space.lg,
    gap: Space.sm,
  },
  levelChip: {
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: Space.md,
    paddingVertical: 3,
    marginTop: Space.xs,
  },
  xpTrack: {
    alignSelf: 'stretch',
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    marginTop: Space.xs,
  },
  xpFill: {
    height: '100%',
    borderRadius: 5,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: Space.lg,
  },
  sectionTitle: {
    marginTop: Space.lg,
  },
  panel: {
    padding: Space.lg,
    gap: Space.sm,
  },
  challenge: {
    flexDirection: 'row',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  challengeHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
  },
  challengeTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 4,
  },
  challengeFill: {
    height: '100%',
    borderRadius: 3,
  },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
  },
  lock: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginTop: Space.xs,
  },
  nameInput: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontSize: 22,
  },
  optionGroup: {
    gap: Space.sm,
    marginBottom: Space.sm,
  },
  optionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -3,
    rowGap: Space.sm,
  },
  optionCell: {
    paddingHorizontal: 3,
  },
  option: {
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: Space.sm,
    paddingHorizontal: 2,
  },
  optionPreview: {
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 16,
    alignSelf: 'stretch',
    paddingHorizontal: 2,
  },
  optionText: {
    flexShrink: 1,
    textAlign: 'center',
  },
  badgeProgress: {
    gap: 4,
    marginTop: 2,
  },
  badgeTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  badgeFill: {
    height: '100%',
    borderRadius: 2,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  badge: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: Space.md,
    gap: 4,
  },
  moods: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: Space.md,
    rowGap: Space.md,
  },
  moodCell: {
    width: '33.33%',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Space.xs,
  },
  moodSlot: {
    width: 46,
    height: 46,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
});
