import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatShortMonth, monthOf, todayKey } from '@/lib/dates';
import { formatCompactPnl, formatPnl, signTone } from '@/lib/format';
import { useLock } from '@/lib/lock';
import { netPnl, type Trade } from '@/lib/pnl';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

import { ChevronIcon, CloseIcon } from './icons';
import { Button, IconButton, PressableScale, Txt } from './ui';

/** A calendar month, a whole year (`month` null), or everything (null). */
export type PeriodPick = { year: number; month: number | null } | null;

/**
 * "‹ November 2026 ›": arrows step back and forward, and pressing the label opens a picker
 * so any month or year is one tap away.
 */
export function PeriodStepper({
  label,
  onPrev,
  onNext,
  canPrev = true,
  canNext = true,
  onPressLabel,
  prevLabel = 'Previous',
  nextLabel = 'Next',
  style,
}: {
  label: string;
  onPrev: () => void;
  onNext: () => void;
  canPrev?: boolean;
  canNext?: boolean;
  onPressLabel?: () => void;
  prevLabel?: string;
  nextLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <View style={[styles.stepper, style]}>
      <StepButton direction="left" label={prevLabel} onPress={onPrev} disabled={!canPrev} />
      {onPressLabel ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`${label}. Choose another period`}
          onPress={onPressLabel}
          scaleTo={0.96}
          style={[styles.stepperLabel, { backgroundColor: p.surface, borderColor: p.rule }]}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {label}
          </Txt>
          <ChevronIcon color={p.muted} direction="down" size={16} />
        </PressableScale>
      ) : (
        <Txt variant="bodyStrong" numberOfLines={1} style={styles.stepperText}>
          {label}
        </Txt>
      )}
      <StepButton direction="right" label={nextLabel} onPress={onNext} disabled={!canNext} />
    </View>
  );
}

function StepButton({ direction, label, onPress, disabled }: { direction: 'left' | 'right'; label: string; onPress: () => void; disabled: boolean }) {
  const p = usePalette();
  return (
    <IconButton onPress={onPress} label={label} size={38} disabled={disabled}>
      <ChevronIcon color={p.ink} direction={direction} />
    </IconButton>
  );
}

/** A pill that shows the chosen period ("All dates", "Nov 2026", "2026") and opens the picker. */
export function PeriodPill({ value, onPress, allLabel = 'All dates' }: { value: PeriodPick; onPress: () => void; allLabel?: string }) {
  const p = usePalette();
  const label = periodLabel(value, allLabel, true);
  const active = value !== null;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Dates: ${periodLabel(value, allLabel)}. Change`}
      onPress={onPress}
      scaleTo={0.95}
      style={[styles.pill, { backgroundColor: active ? alpha(p.accent, 0.16) : p.sunken, borderColor: active ? alpha(p.accent, 0.5) : p.rule }]}>
      <Txt variant="smallStrong" color={active ? p.gain : p.ink} numberOfLines={1}>
        {label}
      </Txt>
      <ChevronIcon color={active ? p.gain : p.muted} direction="down" size={14} />
    </PressableScale>
  );
}

/** "November 2026", "2026" or "All dates"; `short` gives "Nov 2026". */
export function periodLabel(value: PeriodPick, allLabel = 'All dates', short = false): string {
  if (!value) return allLabel;
  if (value.month === null) return String(value.year);
  const d = new Date(value.year, value.month, 1);
  return d.toLocaleDateString('en-US', { month: short ? 'short' : 'long', year: 'numeric' });
}

/**
 * Pick a month (or a whole year, or everything) from a year at a glance: twelve month tiles,
 * each tinted and labelled with that month's P&L, under a year stepper with the year's total.
 */
export function PeriodSheet({
  visible,
  onClose,
  value,
  onChange,
  trades,
  title = 'Choose a month',
  allowYear = false,
  allowAll = false,
}: {
  visible: boolean;
  onClose: () => void;
  value: PeriodPick;
  onChange: (value: PeriodPick) => void;
  trades: Trade[];
  title?: string;
  /** Offer "All of 2026". */
  allowYear?: boolean;
  /** Offer "All dates". */
  allowAll?: boolean;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  // Pop-ups draw above the lock screen, so they hide while the app is locked and come back once it's unlocked.
  const locked = useLock((s) => s.locked);
  const { width } = useWindowDimensions();
  const now = monthOf(todayKey());
  const [year, setYear] = useState(value?.year ?? now.year);

  // Open on the year that's selected (or this year) every time, adjusting state during render.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setYear(value?.year ?? now.year);
  }

  const { months, firstYear } = useMemo(() => {
    const totals = new Map<string, { net: number; count: number }>();
    let first = now.year;
    for (const t of trades) {
      const key = t.date.slice(0, 7);
      const m = totals.get(key) ?? { net: 0, count: 0 };
      m.net += netPnl(t);
      m.count += 1;
      totals.set(key, m);
      first = Math.min(first, Number(t.date.slice(0, 4)));
    }
    return { months: totals, firstYear: first };
  }, [trades, now.year]);

  const monthTotal = (m: number) => months.get(`${year}-${String(m + 1).padStart(2, '0')}`);
  let yearNet = 0;
  let yearCount = 0;
  for (let m = 0; m < 12; m++) {
    const t = monthTotal(m);
    if (t) {
      yearNet += t.net;
      yearCount += t.count;
    }
  }
  const maxAbs = Math.max(1, ...Array.from({ length: 12 }, (_, m) => Math.abs(monthTotal(m)?.net ?? 0)));

  const pick = (v: PeriodPick) => {
    onChange(v);
    onClose();
  };
  const wide = width >= 640;

  return (
    <Modal visible={visible && !locked} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.root, wide ? styles.centered : { justifyContent: 'flex-end', paddingBottom: Math.max(insets.bottom, Space.md) + Space.sm }]}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View accessibilityViewIsModal aria-modal style={[styles.sheet, { borderColor: 'rgba(255,255,255,0.08)' }]}>
          <View style={styles.sheetHead}>
            <Txt variant="h3" accessibilityRole="header" style={{ flex: 1 }}>
              {title}
            </Txt>
            <IconButton onPress={onClose} label="Close" size={34}>
              <CloseIcon color={p.ink} size={18} />
            </IconButton>
          </View>

          <PeriodStepper
            label={String(year)}
            onPrev={() => setYear((y) => y - 1)}
            onNext={() => setYear((y) => y + 1)}
            canPrev={year > firstYear}
            canNext={year < now.year}
            prevLabel="Previous year"
            nextLabel="Next year"
          />
          <Txt variant="small" style={styles.yearTotal}>
            {yearCount === 0 ? `No trades in ${year}` : `${formatPnl(yearNet)} from ${yearCount} ${yearCount === 1 ? 'trade' : 'trades'} in ${year}`}
          </Txt>

          <View style={styles.grid}>
            {Array.from({ length: 12 }, (_, m) => {
              const total = monthTotal(m);
              const future = year > now.year || (year === now.year && m > now.month);
              const selected = value?.year === year && value.month === m;
              const tone = total ? signTone(total.net) : 'flat';
              const intensity = total ? Math.sqrt(Math.abs(total.net) / maxAbs) : 0;
              const bg = total && tone !== 'flat' ? alpha(p[tone], 0.1 + 0.3 * intensity) : p.surface;
              return (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: future }}
                  accessibilityLabel={`${formatShortMonth(m)} ${year}${total ? `, ${formatPnl(total.net)}` : ', no trades'}`}
                  disabled={future}
                  onPress={() => pick({ year, month: m })}
                  style={({ pressed }) => [
                    styles.month,
                    {
                      backgroundColor: future ? 'transparent' : bg,
                      borderColor: selected ? p.accent : 'transparent',
                      opacity: future ? 0.35 : pressed ? 0.7 : 1,
                    },
                  ]}>
                  <Txt variant="smallStrong" color={selected ? p.gain : p.ink}>
                    {formatShortMonth(m)}
                  </Txt>
                  <Txt
                    numberOfLines={1}
                    style={[styles.monthPnl, { color: total ? (tone === 'flat' ? p.muted : p[tone]) : p.dim }]}>
                    {total ? formatCompactPnl(total.net) : '—'}
                  </Txt>
                </Pressable>
              );
            })}
          </View>

          {(allowYear || allowAll) && (
            <View style={styles.buttons}>
              {allowYear && (
                <Button
                  label={`All of ${year}`}
                  kind={value?.year === year && value.month === null ? 'primary' : 'secondary'}
                  onPress={() => pick({ year, month: null })}
                  style={styles.flex}
                />
              )}
              {allowAll && (
                <Button label="All dates" kind={value === null ? 'primary' : 'secondary'} onPress={() => pick(null)} style={styles.flex} />
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  stepperLabel: {
    flex: 1,
    minHeight: 38,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: Space.md,
  },
  stepperText: {
    flex: 1,
    textAlign: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Space.md,
    minHeight: 34,
  },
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
  sheet: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: '#18181B',
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Space.lg,
    gap: Space.md,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  yearTotal: {
    textAlign: 'center',
    marginTop: -Space.xs,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  month: {
    flexBasis: '22%',
    flexGrow: 1,
    borderRadius: Radius.md,
    borderWidth: 2,
    paddingVertical: Space.sm + 2,
    alignItems: 'center',
    gap: 2,
  },
  monthPnl: {
    fontFamily: Font.figuresBold,
    fontSize: Size.tiny,
    fontVariant: ['tabular-nums'],
  },
  buttons: {
    flexDirection: 'row',
    gap: Space.sm,
  },
  flex: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: Space.md,
  },
});
