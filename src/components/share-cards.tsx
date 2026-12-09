import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { CHALLENGES_PER_WEEK, type BuddyCard } from '@/lib/buddy';
import { addDays, formatDay, formatSpan, fromKey, mondayIndex, type DateKey } from '@/lib/dates';
import { formatMoney, formatPercent, formatPnl, formatR, signTone } from '@/lib/format';
import { LEVELS, type Look } from '@/lib/game';
import { netPnl, type Group } from '@/lib/pnl';
import { formatReportPeriod, type Grade, type Report } from '@/lib/report';
import {
  MAX_SHARE_HIGHLIGHTS,
  MAX_SHARE_STATS,
  SHARE_STATS,
  highlightGroup,
  highlightShows,
  shown,
  statShows,
  type ReportShareOptions,
  type ShareStat,
} from '@/lib/share-prefs';
import { Font, Radius, Space, alpha, usePalette, type Palette } from '@/lib/theme';

import { HelmetMark } from './brand-mark';
import { Mascot, poseFor, tierFor, type Face } from './mascot';
import { Pnl } from './ui';

/**
 * The pictures the app shares: a report card and a buddy invite, each with the mascot as it looks
 * on this phone. Drawn with plain views, still drawings and fixed sizes (no animation, nothing
 * that depends on the screen), so the picture comes out the same as the preview on every phone
 * and on the web.
 */

const PAD = 20;
const BORDER = 1;

const gradeColor = (grade: Grade, p: Palette) => (grade === 'A' || grade === 'B' ? p.gain : grade === 'C' ? p.warn : p.loss);
const levelTitle = (level: number) => LEVELS[Math.min(LEVELS.length, Math.max(1, level)) - 1].title;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------------------------
// The frame every card shares

function CardShell({ width, kicker, sub, glow, footer, children }: { width: number; kicker: string; sub: string; glow: string; footer: string; children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={[styles.card, { width }]}>
      <LinearGradient colors={['#212127', '#0E0E10']} start={{ x: 0, y: 0 }} end={{ x: 0.35, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* A coloured light in the top corner: the result's colour on a report, the rank's on an invite. */}
      <Svg width={GLOW} height={GLOW} style={styles.glow} pointerEvents="none">
        <Defs>
          <RadialGradient id="share-card-glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={glow} stopOpacity={0.28} />
            <Stop offset="1" stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#share-card-glow)" />
      </Svg>

      <View style={styles.head}>
        <HelmetMark height={24} />
        <Text style={[styles.brand, { color: p.ink }]}>Lotling</Text>
        <View style={styles.headRight}>
          <Text style={[styles.kicker, { color: p.muted }]}>{kicker}</Text>
          <Text style={[styles.headSub, { color: p.ink }]} numberOfLines={1}>
            {sub}
          </Text>
        </View>
      </View>

      {children}

      <View style={[styles.foot, { borderTopColor: 'rgba(255,255,255,0.07)' }]}>
        <Text style={[styles.footText, { color: p.dim }]}>{footer}</Text>
      </View>
    </View>
  );
}

const GLOW = 380;

function Kicker({ children }: { children: string }) {
  const p = usePalette();
  return <Text style={[styles.kicker, { color: p.muted }]}>{children}</Text>;
}

function RankChip({ level, long = false }: { level: number; long?: boolean }) {
  const tier = tierFor(level);
  return (
    <View style={[styles.rank, { backgroundColor: alpha(tier.chip, 0.14), borderColor: alpha(tier.chip, 0.45) }]}>
      <Text style={[styles.rankText, { color: tier.chip }]} numberOfLines={1}>
        {long ? `${tier.name} rank · Level ${level} · ${levelTitle(level)}` : `${tier.name} · Lv ${level}`}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// The report card

/** The mascot's face on a report: cheering at a green period graded A, waving at a green one, focused on a red one. */
function reportFace(r: Report): Face {
  const net = r.summary.net;
  if (r.summary.trades === 0 || net === 0) return 'calm';
  if (net < 0) return 'focused';
  return r.grade === 'A' ? 'excited' : 'happy';
}

export function ReportShareCard({
  report,
  look,
  level,
  options,
  width,
}: {
  report: Report;
  look: Look;
  level: number;
  options: ReportShareOptions;
  width: number;
}) {
  const p = usePalette();
  const s = report.summary;
  const unit = report.period.kind;
  const traded = s.trades > 0;
  const tone = traded ? signTone(s.net) : 'flat';
  const face = reportFace(report);
  const tier = tierFor(level);
  // With amounts hidden the win rate is the headline, so it doesn't show again below.
  const stats = traded ? shown(options.stats, statShows(options), MAX_SHARE_STATS).filter((k) => options.amounts || k !== 'winRate') : [];
  const tileWidth = Math.floor((width - (PAD + BORDER) * 2 - Space.sm) / 2);
  const highlights = traded
    ? shown(options.highlights, highlightShows(report), MAX_SHARE_HIGHLIGHTS).flatMap((key) => {
        const group = highlightGroup(report, key);
        return group ? [{ key, group }] : [];
      })
    : [];
  const grade = traded && options.grade && report.grade && report.score !== null ? { letter: report.grade, score: report.score } : null;
  const mascot = 104;

  return (
    <CardShell
      width={width}
      kicker={unit === 'week' ? 'WEEKLY REPORT' : 'MONTHLY REPORT'}
      sub={formatReportPeriod(report.period)}
      glow={traded ? p[tone] : tier.glow}
      footer={grade ? 'Graded on how I traded, not on how much I made.' : 'Tracked with Lotling'}>
      <View style={styles.hero}>
        <View style={styles.heroText}>
          <View style={styles.who}>
            <Text style={[styles.name, { color: p.ink }]} numberOfLines={1}>
              {look.name}
            </Text>
            <RankChip level={level} />
          </View>
          {!traded ? (
            <>
              <Text style={[styles.label, { color: p.muted }]}>Net P&L</Text>
              <Text style={[styles.bigText, { color: p.ink }]}>No trades</Text>
              <Text style={[styles.meta, { color: p.muted }]}>A {unit} off from the markets.</Text>
            </>
          ) : options.amounts ? (
            <>
              <Text style={[styles.label, { color: p.muted }]}>Net P&L</Text>
              <Pnl value={s.net} size={bigSize(formatPnl(s.net))} weight="heavy" dimCents />
              <Text style={[styles.meta, { color: p.muted }]}>
                {plural(s.trades, 'trade')}
                {s.winRate !== null ? ` · ${formatPercent(s.winRate)} won` : ''}
              </Text>
              {report.previous.trades > 0 && (
                <Text style={[styles.meta, { color: p.muted }]}>
                  Previous {unit} <Text style={{ color: p[signTone(report.previous.net)], fontFamily: Font.figuresMedium }}>{formatPnl(report.previous.net)}</Text>
                </Text>
              )}
            </>
          ) : (
            <>
              <Text style={[styles.label, { color: p.muted }]}>{s.net > 0 ? `A green ${unit}` : s.net < 0 ? `A red ${unit}` : `A flat ${unit}`}</Text>
              <Text style={[styles.bigText, { color: p[tone] }]}>{s.winRate === null ? '—' : formatPercent(s.winRate)}</Text>
              <Text style={[styles.meta, { color: p.muted }]}>
                win rate over {plural(s.trades, 'trade')}
              </Text>
            </>
          )}
        </View>
        <Mascot look={look} level={level} mood={face} pose={poseFor(face)} size={mascot} glow={tier.glow} style={{ marginTop: -mascot * 0.3 }} />
      </View>

      {traded && options.chart && <DayBars report={report} />}

      {stats.length > 0 && (
        <View style={styles.tiles}>
          {stats.map((key) => (
            <StatTile key={key} width={tileWidth} {...statValue(key, report, p)} />
          ))}
        </View>
      )}

      {(grade || highlights.length > 0) && (
        <View style={styles.panel}>
          {grade && (
            <View style={styles.gradeRow}>
              <View style={[styles.grade, { backgroundColor: alpha(gradeColor(grade.letter, p), 0.14), borderColor: alpha(gradeColor(grade.letter, p), 0.5) }]}>
                <Text style={[styles.gradeLetter, { color: gradeColor(grade.letter, p) }]}>{grade.letter}</Text>
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Kicker>DISCIPLINE</Kicker>
                <Text style={[styles.rowValue, { color: p.ink }]}>{formatPercent(grade.score)} of my rules kept</Text>
              </View>
            </View>
          )}
          {highlights.map(({ key, group }, i) => (
            <View key={key}>
              {(grade || i > 0) && <View style={[styles.rule, { backgroundColor: 'rgba(255,255,255,0.07)' }]} />}
              <HighlightRow label={key === 'setup' ? 'BEST SETUP' : key === 'mistake' ? 'COSTLIEST MISTAKE' : 'BEST SYMBOL'} group={group} amounts={options.amounts} />
            </View>
          ))}
        </View>
      )}
    </CardShell>
  );
}

/** The headline figure's size, so long amounts still fit beside the mascot. */
const bigSize = (text: string) => (text.length <= 8 ? 40 : text.length <= 10 ? 34 : text.length <= 12 ? 30 : 25);

function statValue(key: ShareStat, r: Report, p: Palette): { label: string; value: string; color: string; sub?: string } {
  const s = r.summary;
  const label = SHARE_STATS.find((o) => o.key === key)?.label ?? key;
  switch (key) {
    case 'winRate':
      return { label, value: s.winRate === null ? '—' : formatPercent(s.winRate), color: p.ink, sub: `${s.wins} won, ${s.losses} lost` };
    case 'profitFactor': {
      const pf = s.profitFactor;
      return { label, value: pf === null ? '—' : pf === Infinity ? 'No losses' : pf.toFixed(2), color: pf === null ? p.ink : pf >= 1 ? p.gain : p.loss };
    }
    case 'avgR':
      return s.avgR === null
        ? { label, value: '—', color: p.ink, sub: 'No stops set' }
        : { label, value: formatR(s.avgR), color: p[signTone(s.avgR)], sub: `${s.withStop} of ${s.trades} with a stop` };
    case 'days':
      return { label, value: String(s.greenDays), color: s.greenDays > 0 ? p.gain : p.ink, sub: `of ${plural(s.greenDays + s.redDays, 'trading day')}` };
    case 'drawdown':
      return { label, value: s.maxDrawdown > 0 ? formatMoney(-s.maxDrawdown) : 'None', color: s.maxDrawdown > 0 ? p.loss : p.ink };
    case 'best':
    case 'worst': {
      const t = key === 'best' ? r.bestTrade : r.worstTrade;
      if (!t) return { label, value: '—', color: p.ink };
      const net = netPnl(t);
      return { label, value: formatPnl(net), color: p[signTone(net)], sub: `${t.symbol}, ${formatDay(t.date)}` };
    }
  }
}

function StatTile({ width, label, value, color, sub }: { width: number; label: string; value: string; color: string; sub?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.tile, { width, backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.06)' }]}>
      <Text style={[styles.tileLabel, { color: p.muted }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.tileValue, { color }]} numberOfLines={1}>
        {value}
      </Text>
      {sub ? (
        <Text style={[styles.tileSub, { color: p.dim }]} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

function HighlightRow({ label, group, amounts }: { label: string; group: Group; amounts: boolean }) {
  const p = usePalette();
  const decided = group.wins + group.losses;
  return (
    <View style={styles.highlight}>
      <View style={{ flex: 1, gap: 1 }}>
        <Kicker>{label}</Kicker>
        <Text style={[styles.rowValue, { color: p.ink }]} numberOfLines={1}>
          {group.label}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 1 }}>
        {amounts ? (
          <Text style={[styles.rowFigure, { color: p[signTone(group.net)] }]}>{formatPnl(group.net)}</Text>
        ) : (
          <Text style={[styles.rowFigure, { color: p.ink }]}>{decided ? `${formatPercent(group.wins / decided)} won` : '—'}</Text>
        )}
        <Text style={[styles.tileSub, { color: p.dim }]}>{plural(group.trades, 'trade')}</Text>
      </View>
    </View>
  );
}

const WEEKDAYS = 'MTWTFSS';
const BARS_HEIGHT = 56;

/** Each day of the period as a bar up (green) or down (red) from a baseline; quiet days are a dash. */
function DayBars({ report }: { report: Report }) {
  const p = usePalette();
  const nets = new Map(report.days.map((d) => [d.date, d.net]));
  const days: { date: DateKey; net: number | null }[] = [];
  for (let d = report.period.start; d <= report.period.end; d = addDays(d, 1)) days.push({ date: d, net: nets.get(d) ?? null });
  const up = Math.max(0, ...days.map((d) => d.net ?? 0));
  const down = Math.max(0, ...days.map((d) => -(d.net ?? 0)));
  const range = up + down || 1;
  // Where the baseline sits: low when there were only gains, high when there were only losses.
  const base = up + down === 0 ? BARS_HEIGHT / 2 : (BARS_HEIGHT * up) / range;
  const week = report.period.kind === 'week';

  return (
    <View style={styles.bars}>
      <Kicker>DAY BY DAY</Kicker>
      <View style={[styles.barsRow, { gap: week ? 10 : 2 }]}>
        <View style={[styles.baseline, { top: base, backgroundColor: 'rgba(255,255,255,0.10)' }]} />
        {days.map((d) => {
          const h = d.net === null || d.net === 0 ? 0 : Math.max(3, (Math.abs(d.net) / range) * BARS_HEIGHT);
          return (
            <View key={d.date} style={{ flex: 1 }}>
              {d.net === null || d.net === 0 ? (
                <View style={[styles.quiet, { top: base - 1.5, backgroundColor: d.net === 0 ? p.muted : 'rgba(255,255,255,0.12)' }]} />
              ) : (
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: d.net > 0 ? base - h : base,
                    height: h,
                    borderRadius: week ? 5 : 2,
                    backgroundColor: d.net > 0 ? p.gain : p.loss,
                  }}
                />
              )}
            </View>
          );
        })}
      </View>
      {week ? (
        <View style={[styles.barsLabels, { gap: 10 }]}>
          {days.map((d) => (
            <Text key={d.date} style={[styles.barLabel, { color: nets.has(d.date) ? p.muted : p.dim }]}>
              {WEEKDAYS[mondayIndex(fromKey(d.date))]}
            </Text>
          ))}
        </View>
      ) : (
        <View style={styles.barsLabels}>
          {/* formatSpan of a single day is its short date, "Dec 1". */}
          <Text style={[styles.barEnd, { color: p.dim }]}>{formatSpan(report.period.start, report.period.start)}</Text>
          <View style={{ flex: 1 }} />
          <Text style={[styles.barEnd, { color: p.dim }]}>{formatSpan(report.period.end, report.period.end)}</Text>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// The buddy invite

export function InviteShareCard({
  look,
  level,
  card,
  code,
  validDays,
  showStats,
  width,
}: {
  look: Look;
  level: number;
  card: BuddyCard;
  /** Formatted, e.g. "K7QM-3XRT". */
  code: string;
  validDays: number;
  showStats: boolean;
  width: number;
}) {
  const p = usePalette();
  const tier = tierFor(level);
  const mascot = 150;
  return (
    <CardShell
      width={width}
      kicker="BUDDY INVITE"
      sub={`Works for ${plural(validDays, 'day')}`}
      glow={tier.glow}
      footer="Buddies see each other’s level, grade and streak. Never P&L.">
      <View style={styles.inviteHero}>
        <Mascot look={look} level={level} mood="happy" pose="wave" size={mascot} glow={tier.glow} style={{ marginTop: -mascot * 0.32 }} />
        <Text style={[styles.inviteName, { color: p.ink }]} numberOfLines={1}>
          {look.name}
        </Text>
        <RankChip level={level} long />
        <Text style={[styles.inviteAsk, { color: p.muted }]}>wants you as their trading accountability buddy</Text>
      </View>

      {showStats && (
        <View style={styles.tiles}>
          <InviteStat
            value={card.grade ?? '–'}
            color={card.grade ? gradeColor(card.grade, p) : p.muted}
            label={card.grade ? 'Grade this week' : 'No grade yet'}
          />
          <InviteStat value={String(card.streak)} color={card.streak > 0 ? p.gain : p.ink} label={card.streak === 1 ? 'Disciplined day' : 'Disciplined days'} />
          <InviteStat value={`${card.challengesDone}/${CHALLENGES_PER_WEEK}`} color={p.ink} label="Challenges" />
        </View>
      )}

      <View style={[styles.codeBox, { borderColor: alpha(p.gain, 0.35), backgroundColor: alpha(p.gain, 0.07) }]}>
        <Kicker>MY INVITE CODE</Kicker>
        <Text style={[styles.code, { color: p.ink }]}>{code}</Text>
        <Text style={[styles.codeHint, { color: p.muted }]}>In Lotling, open Account › Buddies and type it in.</Text>
      </View>
    </CardShell>
  );
}

function InviteStat({ value, color, label }: { value: string; color: string; label: string }) {
  const p = usePalette();
  return (
    <View style={[styles.inviteStat, { backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.06)' }]}>
      <Text style={[styles.inviteStatValue, { color }]}>{value}</Text>
      <Text style={[styles.tileSub, { color: p.muted, textAlign: 'center' }]} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 26,
    borderWidth: BORDER,
    borderColor: 'rgba(255,255,255,0.09)',
    overflow: 'hidden',
    padding: PAD,
    gap: Space.lg,
    backgroundColor: '#141416',
  },
  glow: {
    position: 'absolute',
    top: -GLOW * 0.45,
    right: -GLOW * 0.4,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  brand: {
    fontFamily: Font.bodyBold,
    fontSize: 17,
    letterSpacing: -0.3,
  },
  headRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  kicker: {
    fontFamily: Font.bodySemi,
    fontSize: 10,
    letterSpacing: 1.2,
  },
  headSub: {
    fontFamily: Font.bodyMedium,
    fontSize: 13,
  },
  foot: {
    borderTopWidth: 1,
    paddingTop: Space.md,
    marginTop: -Space.xs,
  },
  footText: {
    fontFamily: Font.bodyMedium,
    fontSize: 11,
    textAlign: 'center',
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Space.sm,
  },
  heroText: {
    flex: 1,
    gap: 3,
  },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: Space.sm,
  },
  name: {
    fontFamily: Font.bodySemi,
    fontSize: 16,
    flexShrink: 1,
  },
  rank: {
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rankText: {
    fontFamily: Font.bodySemi,
    fontSize: 11,
  },
  label: {
    fontFamily: Font.bodyMedium,
    fontSize: 13,
  },
  bigText: {
    fontFamily: Font.figures,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  meta: {
    fontFamily: Font.body,
    fontSize: 13,
  },
  bars: {
    gap: Space.sm,
  },
  barsRow: {
    flexDirection: 'row',
    height: BARS_HEIGHT,
  },
  baseline: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
  },
  quiet: {
    position: 'absolute',
    left: '25%',
    right: '25%',
    height: 3,
    borderRadius: 2,
  },
  barsLabels: {
    flexDirection: 'row',
  },
  barLabel: {
    flex: 1,
    fontFamily: Font.bodyMedium,
    fontSize: 10,
    textAlign: 'center',
  },
  barEnd: {
    fontFamily: Font.bodyMedium,
    fontSize: 10,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  tile: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Space.md,
    paddingVertical: 10,
    gap: 1,
  },
  tileLabel: {
    fontFamily: Font.bodyMedium,
    fontSize: 11,
  },
  tileValue: {
    fontFamily: Font.figures,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  tileSub: {
    fontFamily: Font.body,
    fontSize: 10,
  },
  panel: {
    borderRadius: Radius.md,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm,
  },
  gradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingVertical: Space.xs,
  },
  grade: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeLetter: {
    fontFamily: Font.bodyBold,
    fontSize: 21,
    lineHeight: 26,
  },
  rule: {
    height: 1,
  },
  highlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingVertical: Space.sm,
  },
  rowValue: {
    fontFamily: Font.bodySemi,
    fontSize: 14,
  },
  rowFigure: {
    fontFamily: Font.figures,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  inviteHero: {
    alignItems: 'center',
    gap: 6,
  },
  inviteName: {
    fontFamily: Font.figures,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    marginTop: Space.xs,
  },
  inviteAsk: {
    fontFamily: Font.body,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 2,
  },
  inviteStat: {
    flex: 1,
    alignItems: 'center',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 2,
  },
  inviteStatValue: {
    fontFamily: Font.figures,
    fontSize: 22,
    lineHeight: 27,
    fontVariant: ['tabular-nums'],
  },
  codeBox: {
    alignItems: 'center',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: Space.md,
    paddingHorizontal: Space.md,
    gap: 4,
  },
  code: {
    fontFamily: Font.figures,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  codeHint: {
    fontFamily: Font.body,
    fontSize: 12,
    textAlign: 'center',
  },
});
