import { router, useIsFocused } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { BadgeIcon, badgeColor } from '@/components/badge-icons';
import { MascotAvatar, tierFor, type Tier } from '@/components/mascot';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { Card, Glow, Rule, Txt } from '@/components/ui';
import { useAvatar, useGame, useMood } from '@/lib/avatar';
import { useAfterTransition, useStagger } from '@/lib/defer';
import { formatMoney } from '@/lib/format';
import { LEVELS, MAX_LEVEL, OUTFITS, sproutStage, type LevelInfo, type Look } from '@/lib/game';
import { Radius, Space, alpha, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/progress');
}

const SPROUTS = ['a tiny shoot', 'two leaves', 'four leaves', 'a pink bud', 'a pink flower', 'a golden flower'];

/** What each rank's badge looks like. */
const RANK_LOOKS: Record<string, string> = {
  Iron: 'A steel-blue ring. Where everyone starts.',
  Bronze: 'A bronze ring and a warm glow.',
  Silver: 'A silver ring and a cool glow.',
  Gold: 'A gold ring with sparkles.',
  Diamond: 'An icy diamond ring with sparkles.',
  Legend: 'A rainbow ring that slowly turns.',
};

/** Levels grouped by the rank they belong to, in order. */
function ranks(): { tier: Tier; levels: number[] }[] {
  const out: { tier: Tier; levels: number[] }[] = [];
  for (let n = 1; n <= MAX_LEVEL; n++) {
    const tier = tierFor(n);
    const last = out[out.length - 1];
    if (last && last.tier.name === tier.name) last.levels.push(n);
    else out.push({ tier, levels: [n] });
  }
  return out;
}

const RANKS = ranks();

const fmt = (n: number) => n.toLocaleString('en-US');

/** Every rank and level: what each needs, what it brings, and where you are. */
export default function LevelsScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const game = useGame();
  const mood = useMood();
  const look = useAvatar((s) => s.look);
  const { level } = game;
  const tier = tierFor(level.level);
  const top = LEVELS[MAX_LEVEL - 1].xp;
  // The summary shows at once; the ranks, each with a row of avatars, come in one per frame after the screen slides in.
  const shown = useStagger(RANKS.length, useAfterTransition());
  const focused = useIsFocused();

  return (
    <View style={[styles.screen, { backgroundColor: p.paper }]}>
      <Glow />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl }]}>
        <ScreenHeader title="Levels & ranks" onClose={close} />

        <Card glass style={styles.summary}>
          <MascotAvatar look={look} level={level.level} mood={mood} size={76} animate={focused} />
          <View style={{ flex: 1, gap: 4 }}>
            <Txt variant="small">You’re at</Txt>
            <Txt variant="h2">
              Level {level.level} · {level.title}
            </Txt>
            <Txt variant="smallStrong" color={tier.chip}>
              {tier.name} rank
            </Txt>
            <Bar progress={Math.min(1, level.xp / top)} color={tier.chip} />
            <Txt variant="tiny">
              {level.next === null ? `${fmt(level.xp)} XP. You’re a Legend.` : `${fmt(level.xp)} of ${fmt(top)} XP to Legend`}
            </Txt>
          </View>
        </Card>

        {RANKS.slice(0, shown).map(({ tier: t, levels }) => {
          const first = levels[0];
          const lastLevel = levels[levels.length - 1];
          const reached = level.level >= first;
          const isCurrent = reached && level.level <= lastLevel;
          return (
            <View key={t.name} style={styles.rank}>
              <View style={styles.rankHead}>
                <View style={{ opacity: reached ? 1 : 0.5 }}>
                  <MascotAvatar look={look} level={first} size={54} showLevel={false} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.rankTitle}>
                    <Txt variant="h3" color={reached ? t.chip : p.muted}>
                      {t.name}
                    </Txt>
                    <Txt variant="tiny">{first === lastLevel ? `Level ${first}` : `Levels ${first}–${lastLevel}`}</Txt>
                  </View>
                  <Txt variant="small">{RANK_LOOKS[t.name]}</Txt>
                </View>
                {isCurrent ? (
                  <View style={[styles.chip, { backgroundColor: alpha(t.chip, 0.16), borderColor: alpha(t.chip, 0.5) }]}>
                    <Txt variant="tiny" color={t.chip}>
                      Your rank
                    </Txt>
                  </View>
                ) : reached ? (
                  <Check color={t.chip} />
                ) : null}
              </View>

              <Card style={[styles.levels, isCurrent && { borderColor: alpha(t.chip, 0.45) }]}>
                {levels.map((n, i) => (
                  <View key={n}>
                    {i > 0 && <Rule style={{ marginHorizontal: Space.lg }} />}
                    <LevelRow n={n} level={level} look={look} />
                  </View>
                ))}
              </Card>
            </View>
          );
        })}

        {shown === RANKS.length && <BadgeCostumes />}
      </ScrollView>
    </View>
  );
}

/** The costumes that come from badges instead of levels. */
function BadgeCostumes() {
  const p = usePalette();
  const game = useGame();
  const badgeCostumes = OUTFITS.filter((o) => 'badge' in o.unlock);
  return (
    <>
        <Txt variant="h3" style={styles.sectionTitle}>
          Costumes from badges
        </Txt>
        <Txt variant="small">These three don’t come with a level. Earn the badge and the costume is yours.</Txt>
        <Card>
          {badgeCostumes.map((o, i) => {
            const id = 'badge' in o.unlock ? o.unlock.badge : null;
            const badge = id ? game.badges.find((b) => b.id === id) : undefined;
            if (!id || !badge) return null;
            const color = badgeColor(id);
            const amount = (n: number) => (badge.money ? formatMoney(n) : fmt(n));
            return (
              <View key={o.id}>
                {i > 0 && <Rule style={{ marginHorizontal: Space.lg }} />}
                <View style={styles.badgeRow}>
                  <BadgeIcon id={id} earned={badge.earned} size={34} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={styles.levelTitle}>
                      <Txt variant="bodyStrong">{o.label}</Txt>
                      <Txt variant="tiny">{o.move}</Txt>
                    </View>
                    {badge.earned ? (
                      <Txt variant="small" color={color}>
                        Unlocked with your “{badge.title}” badge
                      </Txt>
                    ) : (
                      <>
                        {/* What to do first, then how far along, then the badge it comes from. */}
                        <Txt variant="small" color={p.ink}>
                          {badge.detail}
                        </Txt>
                        {badge.target > 1 && <Bar progress={badge.count / badge.target} color={color} />}
                        <Txt variant="tiny">
                          {badge.target > 1 ? `${amount(badge.count)} of ${amount(badge.target)} · ` : 'Not yet · '}
                          “{badge.title}” badge
                        </Txt>
                      </>
                    )}
                  </View>
                  <View style={[styles.chip, badge.earned ? { backgroundColor: alpha(p.gain, 0.14), borderColor: alpha(p.gain, 0.45) } : { borderColor: p.rule }]}>
                    <Txt variant="tiny" color={badge.earned ? p.gain : p.muted}>
                      {badge.earned ? 'Unlocked' : 'Locked'}
                    </Txt>
                  </View>
                </View>
              </View>
            );
          })}
        </Card>
        <Txt variant="tiny">Ranks change your avatar’s badge ring and glow; your sprout grows as you level up. XP comes mostly from how you trade.</Txt>
    </>
  );
}


/** One level: its title and XP, what's new there, and whether you're past it, on it, or not there yet. */
function LevelRow({ n, level, look }: { n: number; level: LevelInfo; look: Look }) {
  const p = usePalette();
  const info = LEVELS[n - 1];
  const t = tierFor(n);
  const reached = level.level >= n;
  const current = level.level === n;

  const news: string[] = [];
  if (n > 1 && tierFor(n - 1).name !== t.name) news.push(`${t.name} rank`);
  if (n === 1 || sproutStage(n) !== sproutStage(n - 1)) news.push(`Sprout: ${SPROUTS[sproutStage(n)]}`);
  const costumes = OUTFITS.filter((o) => 'level' in o.unlock && o.unlock.level === n && n > 1).map((o) => o.label);
  if (costumes.length) news.push(`Unlocks ${costumes.join(' and ')}`);

  return (
    <View style={[styles.levelRow, current && { backgroundColor: alpha(t.chip, 0.06) }]}>
      <View style={{ opacity: reached ? 1 : 0.45 }}>
        <MascotAvatar look={look} level={n} size={44} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.levelTitle}>
          <Txt variant="bodyStrong" color={reached ? p.ink : p.muted}>
            {info.title}
          </Txt>
          <Txt variant="tiny">
            Level {n} · {fmt(info.xp)} XP
          </Txt>
        </View>
        {news.map((line) => (
          <Txt key={line} variant="tiny" color={reached ? p.ink : p.muted}>
            {line}
          </Txt>
        ))}
        {current && level.next !== null && (
          <View style={{ gap: 3, marginTop: 2 }}>
            <Bar progress={level.progress} color={t.chip} />
            <Txt variant="tiny" color={t.chip}>
              {fmt(level.xp)} of {fmt(level.next)} XP · {fmt(level.next - level.xp)} to go
            </Txt>
          </View>
        )}
      </View>
      {current ? (
        <View style={[styles.chip, { backgroundColor: alpha(t.chip, 0.16), borderColor: alpha(t.chip, 0.5) }]}>
          <Txt variant="tiny" color={t.chip}>
            You’re here
          </Txt>
        </View>
      ) : reached ? (
        <Check color={t.chip} />
      ) : (
        <Txt variant="tiny" color={p.muted}>
          +{fmt(info.xp - level.xp)} XP
        </Txt>
      )}
    </View>
  );
}

function Bar({ progress, color }: { progress: number; color: string }) {
  const p = usePalette();
  return (
    <View style={[styles.track, { backgroundColor: p.sunken }]}>
      <View style={[styles.fill, { width: `${Math.max(3, progress * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

function Check({ color }: { color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" accessibilityLabel="Reached">
      <Circle cx={12} cy={12} r={10.5} fill={color} />
      <Path d="M7.5 12.5 L10.5 15.5 L16.5 9" stroke="#0B0B0C" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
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
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.lg,
    padding: Space.lg,
  },
  rank: {
    gap: Space.sm,
    marginTop: Space.md,
  },
  rankHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  rankTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
  },
  chip: {
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: Space.sm,
    paddingVertical: 3,
  },
  levels: {
    overflow: 'hidden',
  },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  levelTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
    flexWrap: 'wrap',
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
  sectionTitle: {
    marginTop: Space.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
});
