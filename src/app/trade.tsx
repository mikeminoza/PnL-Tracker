import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { InputAccessoryView, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clockTime, cooldownReason, useNow } from '@/components/cooldown-card';
import { Field, Input, Notice, confirmAction } from '@/components/form';
import { ChevronIcon, CloseIcon, WarningIcon } from '@/components/icons';
import { TagInput } from '@/components/tags';
import { Button, Pnl, Segmented, Txt } from '@/components/ui';
import { useCooldown } from '@/lib/avatar';
import { sameItems } from '@/lib/chunks';
import { COOLDOWN_TAG, timeLeft } from '@/lib/cooldown';
import { addDays, formatDay, isValidKey, todayKey, type DateKey } from '@/lib/dates';
import { formatMoney, formatPnl, formatR, parseNumber, plainNumber } from '@/lib/format';
import { offerNotifications } from '@/lib/notify';
import {
  TILT_LOSSES,
  addTag,
  dayNet,
  grossPnl,
  lossStreakOn,
  netPnl,
  rMultiple,
  riskAmount,
  tagSuggestions,
  type Side,
  type Trade,
  type TradeInput,
} from '@/lib/pnl';
import { useTrades, type Settings } from '@/lib/store';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

/**
 * An edit saves only the fields changed in the form. The rest take the trade as it is now, which a sync
 * may have changed while the form was open (tags added on another device, say), rather than the copy
 * the form opened with.
 */
/** Whether the form differs from how it opened. */
function formChanged(form: FormState, initial: FormState): boolean {
  return (Object.keys(initial) as (keyof FormState)[]).some((key) => {
    const before = initial[key];
    const now = form[key];
    return Array.isArray(before) && Array.isArray(now) ? !sameItems(before, now) : before !== now;
  });
}

function keepNewer(input: TradeInput, form: FormState, initial: FormState, latest: Trade): TradeInput {
  const merged: TradeInput = { ...input };
  for (const key of Object.keys(initial) as (keyof FormState)[]) {
    const before = initial[key];
    const now = form[key];
    const changed = Array.isArray(before) && Array.isArray(now) ? !sameItems(before, now) : before !== now;
    if (!changed) Object.assign(merged, { [key]: latest[key] });
  }
  return merged;
}

type FormState = {
  symbol: string;
  side: Side;
  quantity: string;
  multiplier: string;
  entryPrice: string;
  exitPrice: string;
  stopPrice: string;
  fees: string;
  date: DateKey;
  note: string;
  setups: string[];
  mistakes: string[];
};

type Errors = Partial<Record<keyof FormState, string>>;

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** The bar above the iOS number pad, which has no return key to move to the next field. */
const NUMBER_BAR = 'trade-number-bar';

const numText = (n: number | null) => (n === null || n === 0 ? '' : plainNumber(n));

/** The sizing fields a new trade copies from the last trade in its symbol, until the person types in one. */
type Sizing = 'quantity' | 'multiplier' | 'fees';
const SIZING: Sizing[] = ['quantity', 'multiplier', 'fees'];
const BLANK_SIZING: Record<Sizing, string> = { quantity: '', multiplier: '1', fees: '' };
const SIZING_NAMES: Record<Sizing, string> = { quantity: 'size', multiplier: 'multiplier', fees: 'fees' };

const sizingText = (t: Trade, key: Sizing) => (key === 'fees' ? numText(t.fees) : plainNumber(t[key]));

/**
 * The latest trade in this symbol whose size can be reused. Broker-reported trades are skipped: their
 * P&L doesn't come from quantity × multiplier, so their numbers wouldn't price a typed-in trade.
 */
function lastTradeIn(trades: Trade[], symbol: string): Trade | null {
  if (!symbol) return null;
  let last: Trade | null = null;
  for (const t of trades) {
    if (t.reportedPnl !== null || t.symbol.toUpperCase() !== symbol) continue;
    if (!last || t.date > last.date || (t.date === last.date && t.createdAt > last.createdAt)) last = t;
  }
  return last;
}

/** "Size and fees from your last ES trade." */
function sizedFromText(symbol: string, fields: Sizing[]): string {
  const names = fields.map((k) => SIZING_NAMES[k]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} from your last ${symbol} trade.`;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What the closed "More details" section holds, or null when it's all still empty. */
function detailSummary(form: FormState, locked: boolean): string | null {
  const parts: string[] = [];
  const multiplier = form.multiplier.trim();
  if (!locked && multiplier !== '' && multiplier !== '1') parts.push(`×${multiplier}`);
  const fees = parseNumber(form.fees);
  if (form.fees.trim() !== '' && fees > 0) parts.push(`${formatMoney(fees)} fees`);
  if (form.setups.length > 0) parts.push(form.setups.join(', '));
  if (form.mistakes.length > 0) parts.push(count(form.mistakes.length, 'mistake'));
  if (form.note.trim()) parts.push('a note');
  return parts.length > 0 ? parts.join(' · ') : null;
}

type Origin = Pick<TradeInput, 'source' | 'externalId' | 'reportedPnl'>;
const MANUAL: Origin = { source: 'manual', externalId: null, reportedPnl: null };

function parse(form: FormState, origin: Origin): { input: TradeInput | null; errors: Errors } {
  const errors: Errors = {};
  const symbol = form.symbol.trim().toUpperCase();
  const quantity = parseNumber(form.quantity);
  const multiplier = form.multiplier.trim() === '' ? 1 : parseNumber(form.multiplier);
  const entryPrice = parseNumber(form.entryPrice);
  const exitPrice = parseNumber(form.exitPrice);
  const stopPrice = form.stopPrice.trim() === '' ? null : parseNumber(form.stopPrice);
  const fees = form.fees.trim() === '' ? 0 : parseNumber(form.fees);

  if (!symbol) errors.symbol = 'Enter a symbol, like AAPL or ES.';
  if (!(quantity > 0)) errors.quantity = 'Enter a quantity above 0.';
  if (!(multiplier > 0)) errors.multiplier = 'Use 1 for shares, 100 for options.';
  if (!(entryPrice >= 0) || Number.isNaN(entryPrice)) errors.entryPrice = 'Enter the price you got in at.';
  if (!(exitPrice >= 0) || Number.isNaN(exitPrice)) errors.exitPrice = 'Enter the price you got out at.';
  if (!(fees >= 0)) errors.fees = 'Fees can’t be negative.';
  if (stopPrice !== null) {
    if (Number.isNaN(stopPrice) || stopPrice < 0) errors.stopPrice = 'Enter a price, or leave it empty.';
    else if (entryPrice >= 0 && stopPrice === entryPrice) errors.stopPrice = 'The stop can’t be the entry price.';
    else if (entryPrice >= 0 && form.side === 'long' && stopPrice > entryPrice) errors.stopPrice = 'For a long, the stop goes below the entry.';
    else if (entryPrice >= 0 && form.side === 'short' && stopPrice < entryPrice) errors.stopPrice = 'For a short, the stop goes above the entry.';
  }

  if (Object.keys(errors).length > 0) return { input: null, errors };
  return {
    input: {
      symbol,
      side: form.side,
      quantity,
      multiplier,
      entryPrice,
      exitPrice,
      stopPrice,
      fees,
      date: form.date,
      note: form.note.trim(),
      setups: form.setups,
      mistakes: form.mistakes,
      // An edited trade keeps where it came from (and an MT5 trade its broker P&L); a new one is 'manual'.
      ...origin,
    },
    errors,
  };
}

export default function TradeScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string; date?: string; details?: string }>();
  const trades = useTrades((s) => s.trades);
  // Closing with changes asks first (the X, swiping the sheet down, Android's back). Saving and
  // deleting turn it off on the way out.
  const [leaving, setLeaving] = useState(false);
  const found = params.id ? trades.find((t) => t.id === params.id) : undefined;
  const [kept, setKept] = useState(found);
  if (found && found !== kept) setKept(found);
  // Deleted here, the trade stays on screen while the sheet closes rather than flashing "Trade not found".
  const existing = found ?? (leaving ? kept : undefined);
  const addTrade = useTrades((s) => s.addTrade);
  const updateTrade = useTrades((s) => s.updateTrade);
  const deleteTrade = useTrades((s) => s.deleteTrade);
  const setupSuggestions = useMemo(() => tagSuggestions(trades, 'setups'), [trades]);
  const mistakeSuggestions = useMemo(() => tagSuggestions(trades, 'mistakes'), [trades]);
  const today = todayKey();
  const cooldown = useCooldown();
  const startDate = params.date && isValidKey(params.date) ? params.date : today;
  // A trade logged for today during a cooldown starts with the cooldown tag; the person can take it off.
  const [prefilled] = useState(() => !existing && !!cooldown && startDate === today);

  // The form as it opened, to tell what was changed here (see save).
  const [initialForm] = useState<FormState>(() =>
    existing
      ? {
          symbol: existing.symbol,
          side: existing.side,
          quantity: plainNumber(existing.quantity),
          multiplier: plainNumber(existing.multiplier),
          entryPrice: plainNumber(existing.entryPrice),
          exitPrice: plainNumber(existing.exitPrice),
          stopPrice: numText(existing.stopPrice),
          fees: numText(existing.fees),
          date: existing.date,
          note: existing.note,
          setups: existing.setups,
          mistakes: existing.mistakes,
        }
      : {
          symbol: '',
          side: 'long',
          quantity: '',
          multiplier: '1',
          entryPrice: '',
          exitPrice: '',
          stopPrice: '',
          fees: '',
          date: startDate,
          note: '',
          setups: [],
          mistakes: prefilled ? [COOLDOWN_TAG] : [],
        },
  );
  const [form, setForm] = useState<FormState>(initialForm);
  // Tag text typed but not yet added (no return or comma): saving keeps it rather than dropping it.
  const typedTags = useRef({ setups: '', mistakes: '' });
  const dirty = !leaving && formChanged(form, initialForm);
  const allowLeaving = usePreventRemove(dirty, ({ repeat }) =>
    confirmAction({
      title: 'Discard changes?',
      message: params.id ? 'Your changes to this trade won’t be saved.' : 'This trade won’t be saved.',
      confirmLabel: 'Discard',
      onConfirm: () => {
        setLeaving(true);
        repeat();
      },
    }),
  );
  const leave = () => {
    setLeaving(true);
    allowLeaving();
    close();
  };
  const [showErrors, setShowErrors] = useState(false);
  // The quick log shows what's typed every time. The rest stays folded away unless the trade already uses it;
  // an MT5 trade opens with it out, since tags and a note are most of what can change there. The review's
  // "Other…" tag asks for it out too (details=1).
  const [open, setOpen] = useState(
    () =>
      params.details === '1' ||
      (!!existing &&
        ((existing.source === 'mt5' && existing.reportedPnl !== null) ||
          existing.setups.length > 0 ||
          existing.mistakes.length > 0 ||
          existing.note !== '' ||
          existing.fees > 0 ||
          existing.multiplier !== 1)),
  );
  // Sizing fields the person typed in themselves, which a symbol change must not overwrite.
  const [typed, setTyped] = useState<Sizing[]>([]);
  const [sizedFrom, setSizedFrom] = useState<{ symbol: string; fields: Sizing[] } | null>(null);
  const entryRef = useRef<TextInputInstance>(null);
  const exitRef = useRef<TextInputInstance>(null);
  const quantityRef = useRef<TextInputInstance>(null);
  const stopRef = useRef<TextInputInstance>(null);
  // The number field being typed in, for the iOS number pad's Next button.
  const [numberField, setNumberField] = useState<'entry' | 'exit' | 'quantity' | 'stop' | null>(null);
  const nextField = () => {
    const next = { entry: exitRef, exit: quantityRef, quantity: stopRef, stop: null }[numberField ?? 'stop'];
    if (next) next.current?.focus();
    else Keyboard.dismiss();
  };
  const numberBar = Platform.OS === 'ios' ? NUMBER_BAR : undefined;
  const settings = useTrades((s) => s.settings);
  const [tiltDismissed, setTiltDismissed] = useState(false);
  // Worked out from the trades already saved, so it describes the day before this one is added.
  const showBreak = !params.id && !tiltDismissed && form.date === today;
  const tilt = showBreak && !cooldown ? tiltReason(trades, today, settings) : null;
  const now = useNow(showBreak && !!cooldown);
  const tagged = form.mistakes.includes(COOLDOWN_TAG);

  const set =<K extends keyof FormState>(key: K) => (value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  // The cooldown tag was only suggested for today, so it goes if the trade moves to another day.
  const setDate = (date: DateKey) =>
    setForm((f) => ({ ...f, date, mistakes: prefilled && date !== today ? f.mistakes.filter((m) => m !== COOLDOWN_TAG) : f.mistakes }));
  const untag = () => setForm((f) => ({ ...f, mistakes: f.mistakes.filter((m) => m !== COOLDOWN_TAG) }));
  const setSizing = (key: Sizing) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (!typed.includes(key)) setTyped([...typed, key]);
  };
  // A new trade in a symbol traded before starts with that trade's size, multiplier and fees.
  const setSymbol = (value: string) => {
    const symbol = value.toUpperCase();
    if (params.id) return set('symbol')(symbol);
    const last = lastTradeIn(trades, symbol.trim());
    const free = SIZING.filter((k) => !typed.includes(k));
    setForm((f) => {
      const next = { ...f, symbol };
      for (const k of free) next[k] = last ? sizingText(last, k) : BLANK_SIZING[k];
      return next;
    });
    const filled = last ? free.filter((k) => sizingText(last, k) !== BLANK_SIZING[k]) : [];
    setSizedFrom(last && filled.length > 0 ? { symbol: last.symbol, fields: filled } : null);
  };
  const sizedFields = sizedFrom ? sizedFrom.fields.filter((k) => !typed.includes(k)) : [];
  const origin: Origin = existing
    ? { source: existing.source, externalId: existing.externalId, reportedPnl: existing.reportedPnl }
    : MANUAL;
  const { input, errors } = parse(form, origin);
  // MT5 trades carry the broker's own numbers, so only the stop, tags and note are editable.
  const locked = !!existing && existing.source === 'mt5' && existing.reportedPnl !== null;
  const visibleErrors = showErrors ? errors : {};
  const isEdit = !!params.id;
  const topPad = Platform.OS === 'ios' ? Space.md : insets.top + Space.sm;

  if (isEdit && !existing) {
    return (
      <View style={[styles.screen, { paddingTop: topPad, backgroundColor: p.paper }]}>
        <Header title="Trade not found" />
        <Txt style={styles.gutter}>This trade may have been deleted.</Txt>
      </View>
    );
  }

  // Saving is instant: the trade is stored on this device and uploads in the background (or when back online).
  const save = () => {
    if (!input) {
      setShowErrors(true);
      // A mistake in a folded-away field has to be visible to be fixed.
      if (errors.multiplier || errors.fees) setOpen(true);
      return;
    }
    const typed = typedTags.current;
    const final = { ...form, setups: addTag(form.setups, typed.setups), mistakes: addTag(form.mistakes, typed.mistakes) };
    const withTags = { ...input, setups: final.setups, mistakes: final.mistakes };
    if (isEdit && existing) updateTrade(existing.id, keepNewer(withTags, final, initialForm, existing));
    else addTrade(withTags);
    leave();
    if (!isEdit) void offerNotifications();
  };

  const remove = () =>
    confirmAction({
      title: 'Delete this trade?',
      message: 'This removes the trade from your history on every device. You can’t undo this.',
      confirmLabel: 'Delete trade',
      onConfirm: () => {
        if (!existing) return;
        leave();
        deleteTrade(existing.id);
      },
    });

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: p.paper }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: topPad }}>
        <Header title={isEdit ? 'Edit trade' : 'Log a trade'} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.gutter, { paddingBottom: insets.bottom + Space.xxl, gap: Space.lg }]}>
        {showBreak && cooldown && (
          <TiltBanner
            title={cooldown.kind === 'limit' ? 'Done for today' : `Cooldown: ${timeLeft(cooldown, now)}`}
            body={
              cooldownReason(cooldown, settings.dailyLossLimit) +
              (tagged
                ? ` This trade is tagged “${COOLDOWN_TAG}”. Took it before ${clockTime(cooldown.start)}? Take the tag off.`
                : ' Record this trade, then step away.')
            }
            action={tagged ? { label: 'Remove tag', onPress: untag } : undefined}
            onDismiss={() => setTiltDismissed(true)}
          />
        )}
        {tilt && (
          <TiltBanner
            title="Time for a break?"
            body={`${tilt} Record this trade, then step away before you take another one. Runs like this are when revenge trades happen.`}
            onDismiss={() => setTiltDismissed(true)}
          />
        )}
        {locked && (
          <Notice
            tone="info"
            message="Synced from MetaTrader 5. Prices, volume and P&L come from your broker. You can add a stop, tags and a note."
          />
        )}
        <Field label="Symbol" error={visibleErrors.symbol}>
          <Input
            value={form.symbol}
            onChangeText={setSymbol}
            placeholder="AAPL"
            accessibilityLabel="Symbol"
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus={!isEdit}
            maxLength={16}
            editable={!locked}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => entryRef.current?.focus()}
            style={[styles.symbolInput, locked && styles.locked]}
          />
          {sizedFrom && sizedFields.length > 0 && <Txt variant="tiny">{sizedFromText(sizedFrom.symbol, sizedFields)}</Txt>}
        </Field>

        <Field label="Direction">
          {locked ? (
            <Txt variant="bodyStrong" color={form.side === 'long' ? p.gain : p.loss}>
              {form.side === 'long' ? 'Long (buy)' : 'Short (sell)'}
            </Txt>
          ) : (
            <Segmented
              options={[
                { key: 'long', label: 'Long' },
                { key: 'short', label: 'Short' },
              ]}
              value={form.side}
              onChange={(v: Side) => set('side')(v)}
              tone={{ long: p.gain, short: p.loss }}
            />
          )}
        </Field>

        <View style={styles.pair}>
          <Field label="Entry price" error={visibleErrors.entryPrice} style={styles.flex}>
            <Input
              ref={entryRef}
              inputAccessoryViewID={numberBar}
              onFocus={() => setNumberField('entry')}
              value={form.entryPrice}
              onChangeText={set('entryPrice')}
              accessibilityLabel="Entry price"
              placeholder="0.00"
              keyboardType="decimal-pad"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => exitRef.current?.focus()}
              editable={!locked}
              style={locked && styles.locked}
            />
          </Field>
          <Field label="Exit price" error={visibleErrors.exitPrice} style={styles.flex}>
            <Input
              ref={exitRef}
              inputAccessoryViewID={numberBar}
              onFocus={() => setNumberField('exit')}
              value={form.exitPrice}
              onChangeText={set('exitPrice')}
              accessibilityLabel="Exit price"
              placeholder="0.00"
              keyboardType="decimal-pad"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => quantityRef.current?.focus()}
              editable={!locked}
              style={locked && styles.locked}
            />
          </Field>
        </View>

        <View style={styles.pair}>
          <Field label={locked ? 'Volume (lots)' : 'Quantity'} error={visibleErrors.quantity} style={styles.flex}>
            <Input
              ref={quantityRef}
              inputAccessoryViewID={numberBar}
              onFocus={() => setNumberField('quantity')}
              value={form.quantity}
              onChangeText={setSizing('quantity')}
              accessibilityLabel="Quantity"
              placeholder="100"
              keyboardType="decimal-pad"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => stopRef.current?.focus()}
              editable={!locked}
              style={locked && styles.locked}
            />
          </Field>
          <Field label="Stop loss" hint="For R" error={visibleErrors.stopPrice ?? (form.stopPrice ? errors.stopPrice : undefined)} style={styles.flex}>
            <Input
              ref={stopRef}
              inputAccessoryViewID={numberBar}
              onFocus={() => setNumberField('stop')}
              value={form.stopPrice}
              onChangeText={set('stopPrice')}
              accessibilityLabel="Stop loss price"
              placeholder="Optional"
              keyboardType="decimal-pad"
              returnKeyType="done"
            />
          </Field>
        </View>

        <Field label="Closed on">
          {locked ? (
            <Txt variant="bodyStrong">{formatDay(form.date)}</Txt>
          ) : (
            <DateStepper value={form.date} max={today} onChange={setDate} />
          )}
        </Field>

        <MoreDetails open={open} onToggle={() => setOpen((o) => !o)} summary={detailSummary(form, locked)} />

        {open && (
          <>
            <View style={styles.pair}>
              {!locked && (
                <Field label="Multiplier" hint="100 for options" error={visibleErrors.multiplier} style={styles.flex}>
                  <Input value={form.multiplier} onChangeText={setSizing('multiplier')} accessibilityLabel="Multiplier" placeholder="1" keyboardType="decimal-pad" />
                </Field>
              )}
              <Field label="Fees" error={visibleErrors.fees} style={styles.flex}>
                <Input
                  value={form.fees}
                  onChangeText={setSizing('fees')}
                  accessibilityLabel="Fees and commissions"
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  editable={!locked}
                  style={locked && styles.locked}
                />
              </Field>
            </View>

            <Field label="Setup" hint="What kind of trade">
              <TagInput
                kind="setup"
                value={form.setups}
                onChange={set('setups')}
                onTyping={(t) => (typedTags.current.setups = t)}
                suggestions={setupSuggestions}
                placeholder="e.g. Breakout, VWAP reclaim"
                accessibilityLabel="Add a setup tag"
              />
            </Field>

            <Field label="Mistakes" hint="What went wrong, if anything">
              <TagInput
                kind="mistake"
                value={form.mistakes}
                onChange={set('mistakes')}
                onTyping={(t) => (typedTags.current.mistakes = t)}
                suggestions={mistakeSuggestions}
                placeholder="e.g. Chased, Moved stop"
                accessibilityLabel="Add a mistake tag"
              />
            </Field>

            <Field label="Note" hint="Optional">
              <Input
                value={form.note}
                onChangeText={set('note')}
                accessibilityLabel="Note"
                placeholder="What you saw, what you’d repeat"
                multiline
                style={styles.noteInput}
              />
            </Field>
          </>
        )}

        <ResultPanel input={input} />

        <Button label={isEdit ? 'Save changes' : 'Save trade'} onPress={save} />
        {isEdit && existing && <Button label="Delete trade" kind="danger" onPress={remove} />}
      </ScrollView>
      {Platform.OS === 'ios' && (
        <InputAccessoryView nativeID={NUMBER_BAR}>
          <View style={[styles.keyboardBar, { backgroundColor: p.surface, borderTopColor: p.rule }]}>
            <Pressable accessibilityRole="button" onPress={nextField} hitSlop={8} style={styles.keyboardBarButton}>
              <Txt variant="bodyStrong" style={{ color: p.accent }}>
                {numberField === 'stop' ? 'Done' : 'Next'}
              </Txt>
            </Pressable>
          </View>
        </InputAccessoryView>
      )}
    </KeyboardAvoidingView>
  );
}

function Header({ title }: { title: string }) {
  const p = usePalette();
  return (
    <View style={styles.header}>
      <Txt variant="h2" accessibilityRole="header">
        {title}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close without saving"
        onPress={close}
        hitSlop={8}
        style={({ pressed }) => [styles.closeButton, { backgroundColor: pressed ? p.rule : p.sunken }]}>
        <CloseIcon color={p.ink} size={20} />
      </Pressable>
    </View>
  );
}

/** Why to pause before trading again today, or null when there's no reason to. */
function tiltReason(trades: Trade[], today: DateKey, settings: Settings): string | null {
  const net = dayNet(trades, today);
  const limit = settings.dailyLossLimit;
  if (limit !== null && net <= -limit) return `You’re at ${formatPnl(net)} today, past your ${formatMoney(limit)} loss limit.`;
  const run = lossStreakOn(trades, today);
  if (run >= TILT_LOSSES) return `That’s ${run} losses in a row today.`;
  return null;
}

/** A pause before logging more trades after the loss limit or a losing streak. Logging still works. */
function TiltBanner({ title, body, action, onDismiss }: { title: string; body: string; action?: { label: string; onPress: () => void }; onDismiss: () => void }) {
  const p = usePalette();
  return (
    <View accessibilityRole="alert" style={[styles.tilt, { backgroundColor: alpha(p.warn, 0.1), borderColor: alpha(p.warn, 0.4) }]}>
      <View style={styles.tiltHead}>
        <WarningIcon color={p.warn} size={20} />
        <Txt variant="bodyStrong" style={styles.flex}>
          {title}
        </Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onDismiss} hitSlop={10}>
          <Txt variant="smallStrong" color={p.muted}>
            Got it
          </Txt>
        </Pressable>
      </View>
      <Txt variant="small" color={p.ink}>
        {body}
      </Txt>
      {action && (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={8} style={styles.tiltAction}>
          <Txt variant="smallStrong" color={p.accent}>
            {action.label}
          </Txt>
        </Pressable>
      )}
    </View>
  );
}

/** The fold between the quick log and everything that can wait: multiplier, fees, tags and the note. */
function MoreDetails({ open, onToggle, summary }: { open: boolean; onToggle: () => void; summary: string | null }) {
  const p = usePalette();
  const line = summary ?? 'Multiplier, fees, setup, mistakes, note. Tags can wait for your end-of-day review in the Calendar.';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`More details. ${line}`}
      accessibilityState={{ expanded: open }}
      onPress={onToggle}
      style={({ pressed }) => [styles.more, { backgroundColor: pressed ? p.sunken : p.surface, borderColor: p.rule }]}>
      <View style={styles.flex}>
        <Txt variant="bodyStrong">More details</Txt>
        {(!open || summary) && (
          <Txt variant="tiny" numberOfLines={2}>
            {line}
          </Txt>
        )}
      </View>
      <ChevronIcon color={p.muted} direction={open ? 'up' : 'down'} size={18} />
    </Pressable>
  );
}

function ResultPanel({ input }: { input: TradeInput | null }) {
  const p = usePalette();
  const r = input ? rMultiple(input) : null;
  const risk = input ? riskAmount(input) : null;
  return (
    <View style={[styles.result, { backgroundColor: p.surface }]}>
      <Txt variant="small">Net P&L</Txt>
      {input ? (
        <>
          <View style={styles.resultLine}>
            <Pnl value={netPnl(input)} size={Size.h1 + 8} weight="heavy" />
            {r !== null && <Pnl value={r} size={Size.h2} format={formatR} />}
          </View>
          <Txt variant="tiny">
            {formatPnl(grossPnl(input))} gross, {formatMoney(input.fees)} fees
            {risk !== null ? `, ${formatMoney(risk)} risked` : ''}
          </Txt>
        </>
      ) : (
        <Txt variant="body" color={p.muted} style={{ marginTop: 2 }}>
          Fill in quantity and prices to see the result.
        </Txt>
      )}
    </View>
  );
}

function DateStepper({ value, max, onChange }: { value: DateKey; max: DateKey; onChange: (d: DateKey) => void }) {
  const p = usePalette();
  const atMax = value >= max;
  return (
    <View style={[styles.stepper, { backgroundColor: p.surface, borderColor: p.rule }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => onChange(addDays(value, -1))} hitSlop={6} style={styles.stepperBtn}>
        <ChevronIcon color={p.ink} direction="left" size={18} />
      </Pressable>
      <Txt variant="bodyStrong" numberOfLines={1} style={styles.stepperLabel}>
        {value === max ? 'Today' : formatDay(value)}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next day"
        accessibilityState={{ disabled: atMax }}
        disabled={atMax}
        onPress={() => onChange(addDays(value, 1))}
        hitSlop={6}
        style={[styles.stepperBtn, atMax && { opacity: 0.3 }]}>
        <ChevronIcon color={p.ink} direction="right" size={18} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  gutter: {
    paddingHorizontal: Space.gutter,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.gutter,
    paddingBottom: Space.lg,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pair: {
    flexDirection: 'row',
    gap: Space.md,
  },
  keyboardBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Space.lg,
  },
  keyboardBarButton: {
    minHeight: 44,
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  locked: {
    opacity: 0.6,
  },
  symbolInput: {
    fontFamily: Font.figuresBold,
    fontSize: 24,
    letterSpacing: 0.5,
  },
  noteInput: {
    minHeight: 84,
    paddingTop: Space.md,
    textAlignVertical: 'top',
    fontFamily: Font.body,
    fontSize: Size.body,
  },
  more: {
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  stepper: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepperBtn: {
    width: 44,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperLabel: {
    flex: 1,
    textAlign: 'center',
  },
  tilt: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Space.md,
    gap: Space.xs + 2,
  },
  tiltHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  tiltAction: {
    alignSelf: 'flex-start',
  },
  result: {
    borderRadius: 14,
    padding: Space.lg,
    gap: 2,
    marginTop: Space.xs,
  },
  resultLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Space.md,
  },
});
