import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ShareIcon } from '@/components/icons';
import { PeriodSheet, PeriodStepper } from '@/components/period-picker';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { ReportShareCard } from '@/components/share-cards';
import { ShareChips, ShareSheet, ShareSwitch } from '@/components/share-sheet';
import { Button, Card, Glow, Pnl, Rule, Segmented, Txt } from '@/components/ui';
import { useAvatar, useGame } from '@/lib/avatar';
import { formatDay, isValidKey, monthOf, todayKey } from '@/lib/dates';
import { formatPercent, formatPnl, formatR } from '@/lib/format';
import { netPnl, type Group, type Trade } from '@/lib/pnl';
import { buildReport, formatReportPeriod, reportPeriod, reportText, shiftReport, type Grade, type Report, type ReportKind } from '@/lib/report';
import {
  MAX_SHARE_HIGHLIGHTS,
  MAX_SHARE_STATS,
  SHARE_HIGHLIGHTS,
  SHARE_STATS,
  highlightShows,
  setReportShare,
  shown,
  statShows,
  toggleShown,
  useSharePrefs,
} from '@/lib/share-prefs';
import { simulateRules } from '@/lib/simulate';
import { useTrades, type Settings } from '@/lib/store';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

const KINDS: { key: ReportKind; label: string }[] = [
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
];


/** A weekly or monthly report card: the numbers, the highlights, and a discipline grade, ready to share. */
export default function ReportScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const params = useLocalSearchParams<{ kind?: string; day?: string }>();
  const trades = useTrades((s) => s.trades);
  const journal = useTrades((s) => s.journal);
  const settings = useTrades((s) => s.settings);
  const today = todayKey();

  const [period, setPeriod] = useState(() =>
    reportPeriod(params.kind === 'month' ? 'month' : 'week', params.day && isValidKey(params.day) ? params.day : today),
  );
  const [picking, setPicking] = useState(false);
  const [sharing, setSharing] = useState(false);
  const look = useAvatar((s) => s.look);
  const level = useGame().level.level;
  const shareOptions = useSharePrefs((s) => s.report);
  const report = useMemo(() => buildReport(trades, period, journal, settings), [trades, period, journal, settings]);
  const firstDate = useMemo(() => trades.reduce((min, t) => (t.date < min ? t.date : min), today), [trades, today]);

  const unit = period.kind;
  const isCurrent = period.start <= today && today <= period.end;
  const setKind = (kind: ReportKind) => setPeriod(reportPeriod(kind, isCurrent ? today : period.start));

  const s = report.summary;

  return (
    <View style={[styles.screen, { backgroundColor: p.paper }]}>
      <Glow />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl }]}>
        <ScreenHeader title="Report card" onClose={close} />

        <Segmented options={KINDS} value={unit} onChange={setKind} />
        <PeriodStepper
          label={formatReportPeriod(period)}
          onPrev={() => setPeriod((pr) => shiftReport(pr, -1))}
          onNext={() => setPeriod((pr) => shiftReport(pr, 1))}
          canPrev={period.start > firstDate}
          canNext={period.end < today}
          onPressLabel={unit === 'month' ? () => setPicking(true) : undefined}
          prevLabel={`Previous ${unit}`}
          nextLabel={`Next ${unit}`}
        />
        {unit === 'month' && (
          <PeriodSheet
            visible={picking}
            onClose={() => setPicking(false)}
            value={monthOf(period.start)}
            onChange={(v) => v && v.month !== null && setPeriod(reportPeriod('month', `${v.year}-${String(v.month + 1).padStart(2, '0')}-01`))}
            trades={trades}
          />
        )}

        <Card glass style={styles.hero}>
          <Txt variant="small">Net P&L for the {unit}</Txt>
          <Pnl value={s.net} size={Size.hero - 6} weight="heavy" animate dimCents />
          <Txt variant="small">
            {s.trades === 0
              ? `No trades closed this ${unit}.`
              : `${s.trades} ${s.trades === 1 ? 'trade' : 'trades'}, ${s.greenDays} green ${s.greenDays === 1 ? 'day' : 'days'}, ${s.redDays} red`}
          </Txt>
          {report.previous.trades > 0 && (
            <View style={styles.previous}>
              <Txt variant="small">Previous {unit}</Txt>
              <Pnl value={report.previous.net} size={Size.body} weight="medium" />
            </View>
          )}
        </Card>

        {s.trades > 0 && (
          <>
            <Discipline report={report} />
            <RulesWorth report={report} settings={settings} />
            <Numbers report={report} />
            <Highlights report={report} />
            {unit === 'week' && <ByDay report={report} />}
          </>
        )}

        {/* An empty report card isn't worth sending. */}
        {s.trades > 0 && (
          <Button label="Share report card" icon={<ShareIcon color={p.onAccent} />} onPress={() => setSharing(true)} style={styles.share} />
        )}
      </ScrollView>

      <ShareSheet
        visible={sharing}
        onClose={() => setSharing(false)}
        title="Share report card"
        fileName={`lotling-${period.kind}-${period.start}.png`}
        text={reportText(report, { amounts: shareOptions.amounts })}
        options={s.trades > 0 ? <ShareChoices report={report} /> : undefined}>
        {(width) => <ReportShareCard report={report} look={look} level={level} options={shareOptions} width={width} />}
      </ShareSheet>
    </View>
  );
}

/** What goes on the shared picture. Remembered on this phone for next time. */
function ShareChoices({ report }: { report: Report }) {
  const options = useSharePrefs((s) => s.report);
  const statOk = statShows(options);
  const stats = shown(options.stats, statOk, MAX_SHARE_STATS);
  const highlightOk = highlightShows(report);
  const highlights = shown(options.highlights, highlightOk, MAX_SHARE_HIGHLIGHTS);
  return (
    <>
      <ShareSwitch
        label="Show dollar amounts"
        detail={options.amounts ? 'Net P&L and amounts on the picture.' : 'Win rate, R and counts only. No dollar figures.'}
        value={options.amounts}
        onChange={(amounts) => setReportShare({ amounts })}
      />
      <ShareChips
        label="Numbers"
        hint={`Up to ${MAX_SHARE_STATS}`}
        options={SHARE_STATS.map((o) => ({ key: o.key, label: o.label, disabled: !statOk(o.key) || stats.length >= MAX_SHARE_STATS }))}
        selected={stats}
        onToggle={(key) => setReportShare({ stats: toggleShown(options.stats, key, statOk, MAX_SHARE_STATS) })}
      />
      <ShareChips
        label="Highlights"
        hint={`Up to ${MAX_SHARE_HIGHLIGHTS}`}
        options={SHARE_HIGHLIGHTS.map((o) => ({ key: o.key, label: o.label, disabled: !highlightOk(o.key) || highlights.length >= MAX_SHARE_HIGHLIGHTS }))}
        selected={highlights}
        onToggle={(key) => setReportShare({ highlights: toggleShown(options.highlights, key, highlightOk, MAX_SHARE_HIGHLIGHTS) })}
      />
      <ShareSwitch label="Day-by-day chart" value={options.chart} onChange={(chart) => setReportShare({ chart })} />
      {report.grade && <ShareSwitch label="Discipline grade" value={options.grade} onChange={(grade) => setReportShare({ grade })} />}
    </>
  );
}

function gradeColor(grade: Grade, p: ReturnType<typeof usePalette>) {
  return grade === 'A' || grade === 'B' ? p.gain : grade === 'C' ? p.warn : p.loss;
}

function Discipline({ report }: { report: Report }) {
  const p = usePalette();
  if (!report.grade || report.score === null) return null;
  const color = gradeColor(report.grade, p);
  return (
    <View style={styles.section}>
      <Txt variant="h3">Discipline</Txt>
      <Card style={styles.panel}>
        <View style={styles.gradeRow}>
          <View style={[styles.grade, { backgroundColor: alpha(color, 0.14), borderColor: alpha(color, 0.5) }]}>
            <Txt style={[styles.gradeLetter, { color }]} accessibilityLabel={`Grade ${report.grade}`}>
              {report.grade}
            </Txt>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="bodyStrong">{formatPercent(report.score)} of the checks met</Txt>
            <Txt variant="small">Graded on how you traded, not on how much you made.</Txt>
          </View>
        </View>
        {report.checks.map((c) => (
          <CheckRow key={c.label} label={c.label} hit={c.hit} of={c.of} />
        ))}
      </Card>
    </View>
  );
}

function CheckRow({ label, hit, of }: { label: string; hit: number; of: number }) {
  const p = usePalette();
  const share = of ? hit / of : 0;
  const color = !of ? p.dim : share >= 0.8 ? p.gain : share >= 0.6 ? p.warn : p.loss;
  return (
    <View style={styles.check}>
      <View style={styles.checkHead}>
        <Txt variant="small" color={p.ink} style={{ flex: 1 }}>
          {label}
        </Txt>
        <Txt variant="smallStrong" color={of ? p.ink : p.muted}>
          {of ? `${hit} of ${of}` : 'n/a'}
        </Txt>
      </View>
      <View style={[styles.checkTrack, { backgroundColor: p.sunken }]}>
        <View style={[styles.checkFill, { width: `${share * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const tradesWord = (n: number) => `${n} ${n === 1 ? 'trade' : 'trades'}`;

/** The same trades replayed with each of your rules followed: what breaking them cost, or saved. */
function RulesWorth({ report, settings }: { report: Report; settings: Settings }) {
  const p = usePalette();
  const sim = useMemo(() => simulateRules(report.trades, settings), [report.trades, settings]);
  if (sim.rules.length === 0) return null;
  const all = sim.all;
  return (
    <View style={styles.section}>
      <Txt variant="h3">If you’d followed your rules</Txt>
      <Card>
        {all && (
          <>
            <View style={styles.rulesHero}>
              <Txt variant="small">With every rule followed</Txt>
              <Pnl value={all.net} size={Size.h2} weight="heavy" />
              <Txt variant="small">
                {all.skipped === 0
                  ? 'You followed all of them. Nothing to leave out.'
                  : `Instead of ${formatPnl(sim.actual)}, leaving out ${tradesWord(all.skipped)}.`}
              </Txt>
            </View>
            <Rule style={{ marginHorizontal: Space.lg }} />
          </>
        )}
        {sim.rules.map((r, i) => (
          <View key={r.key}>
            {i > 0 && <Rule style={{ marginHorizontal: Space.lg }} />}
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="bodyStrong">{r.title}</Txt>
                <Txt variant="small">{r.rule}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {r.skipped === 0 ? (
                  <Txt variant="smallStrong" color={p.gain}>
                    Kept it
                  </Txt>
                ) : (
                  <>
                    <Pnl value={r.diff} size={Size.h3} />
                    <Txt variant="tiny">{tradesWord(r.skipped)} out</Txt>
                  </>
                )}
              </View>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

function Numbers({ report }: { report: Report }) {
  const s = report.summary;
  const tiles: { label: string; value?: string; pnl?: number; r?: number; sub?: string }[] = [
    { label: 'Win rate', value: s.winRate === null ? '—' : formatPercent(s.winRate), sub: `${s.wins} won, ${s.losses} lost` },
    { label: 'Profit factor', value: s.profitFactor === null ? '—' : s.profitFactor === Infinity ? 'No losses' : s.profitFactor.toFixed(2) },
    s.avgR !== null ? { label: 'Average R', r: s.avgR, sub: `${s.withStop} of ${s.trades} with a stop` } : { label: 'Average R', value: '—', sub: 'No stops set' },
    s.maxDrawdown > 0 ? { label: 'Max drawdown', pnl: -s.maxDrawdown } : { label: 'Max drawdown', value: 'None' },
    report.bestTrade ? { label: 'Best trade', pnl: netPnl(report.bestTrade), sub: tradeSub(report.bestTrade) } : { label: 'Best trade', value: '—' },
    report.worstTrade ? { label: 'Worst trade', pnl: netPnl(report.worstTrade), sub: tradeSub(report.worstTrade) } : { label: 'Worst trade', value: '—' },
  ];
  return (
    <View style={styles.section}>
      <Txt variant="h3">Numbers</Txt>
      <View style={styles.tiles}>
        {tiles.map((t) => (
          <Card key={t.label} style={styles.tile}>
            <Txt variant="small">{t.label}</Txt>
            {t.r !== undefined ? (
              <Pnl value={t.r} size={Size.h3 + 1} format={formatR} />
            ) : t.pnl !== undefined ? (
              <Pnl value={t.pnl} size={Size.h3 + 1} />
            ) : (
              <Txt style={styles.tileValue}>{t.value}</Txt>
            )}
            {t.sub ? (
              <Txt variant="tiny" numberOfLines={1}>
                {t.sub}
              </Txt>
            ) : null}
          </Card>
        ))}
      </View>
    </View>
  );
}

const tradeSub = (t: Trade) => `${t.symbol}, ${formatDay(t.date)}`;

function Highlights({ report }: { report: Report }) {
  const rows: { label: string; group: Group }[] = [];
  if (report.bestSetup) rows.push({ label: 'Best setup', group: report.bestSetup });
  if (report.costliestMistake) rows.push({ label: 'Costliest mistake', group: report.costliestMistake });
  if (report.bestSymbol) rows.push({ label: 'Best symbol', group: report.bestSymbol });
  if (report.worstSymbol) rows.push({ label: 'Worst symbol', group: report.worstSymbol });
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      <Txt variant="h3">Highlights</Txt>
      <Card>
        {rows.map((row, i) => (
          <View key={row.label}>
            {i > 0 && <Rule style={{ marginHorizontal: Space.lg }} />}
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Txt variant="small">{row.label}</Txt>
                <Txt variant="bodyStrong" numberOfLines={1}>
                  {row.group.label}
                </Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Pnl value={row.group.net} size={Size.h3} />
                <Txt variant="tiny">
                  {row.group.trades} {row.group.trades === 1 ? 'trade' : 'trades'}
                </Txt>
              </View>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}

function ByDay({ report }: { report: Report }) {
  if (report.days.length === 0) return null;
  return (
    <View style={styles.section}>
      <Txt variant="h3">By day</Txt>
      <Card>
        {report.days.map((d, i) => (
          <View key={d.date}>
            {i > 0 && <Rule style={{ marginHorizontal: Space.lg }} />}
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{formatDay(d.date)}</Txt>
                <Txt variant="small">
                  {d.count} {d.count === 1 ? 'trade' : 'trades'}
                </Txt>
              </View>
              <Pnl value={d.net} size={Size.h3} />
            </View>
          </View>
        ))}
      </Card>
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
  hero: {
    padding: Space.lg,
    gap: 2,
    marginTop: Space.sm,
  },
  previous: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
    marginTop: Space.sm,
  },
  section: {
    gap: Space.sm,
    marginTop: Space.lg,
  },
  panel: {
    padding: Space.lg,
    gap: Space.md,
  },
  gradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    marginBottom: Space.xs,
  },
  grade: {
    width: 60,
    height: 60,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeLetter: {
    fontFamily: Font.bodyBold,
    fontSize: 30,
    lineHeight: 34,
  },
  check: {
    gap: 6,
  },
  checkHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
  },
  checkTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  checkFill: {
    height: '100%',
    borderRadius: 3,
  },
  rulesHero: {
    padding: Space.lg,
    gap: 2,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: Space.md + 2,
    gap: 4,
  },
  tileValue: {
    fontFamily: Font.figures,
    fontSize: Size.h3 + 1,
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
  },
  share: {
    marginTop: Space.xl,
  },
});
