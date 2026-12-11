import { router, useIsFocused, useScrollToTop } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, View, type ScrollViewInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Credit } from '@/components/credit';
import { Field, Input, Notice, confirmAction } from '@/components/form';
import { LevelHeader } from '@/components/game-cards';
import { ProfilePicture, useProfile } from '@/components/profile-picture';
import { Button, Card, Glow, Rule, Segmented, Txt } from '@/components/ui';
import { deleteAccount, signOut, useAuth } from '@/lib/auth';
import { useAvatar } from '@/lib/avatar';
import { friendlyError } from '@/lib/errors';
import { parseNumber } from '@/lib/format';
import { biometricSupport, setLockEnabled, useLock, type BiometricSupport } from '@/lib/lock';
import { LITE_MOTION, useMotionChoice, type MotionChoice } from '@/lib/motion';
import { askNotificationPermission } from '@/lib/notify';
import { useTrades } from '@/lib/store';
import { Space, usePalette } from '@/lib/theme';

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  // Tapping this tab again while it's open scrolls back to the top.
  const scroller = useRef<ScrollViewInstance>(null);
  useScrollToTop(scroller);
  const user = useAuth((s) => s.session?.user);
  const profile = useProfile();
  const focused = useIsFocused();
  const tradeCount = useTrades((s) => s.trades.length);
  const pending = useTrades((s) => s.outbox.length);
  const deleteAll = useTrades((s) => s.deleteAll);
  const [busy, setBusy] = useState<'sign-out' | 'account' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const provider = user?.app_metadata?.provider === 'google' ? 'Google' : 'email and password';
  // Google-only accounts have no password to change.
  const hasPassword = (user?.app_metadata?.providers as string[] | undefined)?.includes('email') ?? user?.app_metadata?.provider === 'email';

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>, failure: string) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(`${failure} ${friendlyError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const doSignOut = () => run('sign-out', signOut, 'Couldn’t sign out.');
  const askSignOut = () => {
    if (pending === 0) return void doSignOut();
    // Signing out clears this phone's copy, including changes that never reached the server.
    confirmAction({
      title: `${pending} ${pending === 1 ? 'change hasn’t' : 'changes haven’t'} uploaded yet`,
      message: 'Signing out now removes them from this phone for good. Get online first to keep them.',
      confirmLabel: 'Sign out anyway',
      busyLabel: 'Signing out…',
      icon: 'warning',
      onConfirm: doSignOut,
    });
  };

  return (
    <ScrollView
      ref={scroller}
      style={styles.screen}
      keyboardShouldPersistTaps="handled"
      // On iOS the content makes room for the keyboard, so the field being typed in stays in view.
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + Space.md, paddingBottom: Space.lg }}>
      <Glow />
      <Txt variant="h1" accessibilityRole="header" style={styles.gutter}>
        Account
      </Txt>

      <Card style={styles.block}>
        <View style={styles.profile}>
          <ProfilePicture size={60} animate={focused} />
          <View style={styles.flex}>
            <Txt variant="bodyStrong" numberOfLines={1}>
              {profile.name}
            </Txt>
            <Txt variant="small" numberOfLines={1}>
              {user?.email ?? 'Unknown'}
            </Txt>
          </View>
        </View>
        <Button label="Edit profile" kind="secondary" onPress={() => router.push('/profile')} style={styles.editProfile} />
        <Rule style={styles.rule} />
        <Row label="Signs in with" value={provider} />
        <Rule style={styles.rule} />
        <Row label="Trades in your account" value={tradeCount.toLocaleString('en-US')} />
      </Card>

      <Txt variant="h3" style={[styles.gutter, styles.sectionHead]}>
        Avatar
      </Txt>
      <View style={[styles.gutter, styles.actions, { marginTop: 0 }]}>
        <LevelHeader />
        <Button label="Change outfit, see challenges and badges" kind="secondary" onPress={() => router.push('/progress')} />
      </View>

      <Txt variant="h3" style={[styles.gutter, styles.sectionHead]}>
        Accountability buddies
      </Txt>
      <View style={[styles.gutter, styles.actions, { marginTop: 0 }]}>
        <Txt variant="small">
          Pair up with a friend to keep each other disciplined, and race on a weekly leaderboard. You see each other’s level,
          grade and streak, never P&L.
        </Txt>
        <Button label="Buddies and leaderboard" kind="secondary" onPress={() => router.push('/buddy')} />
      </View>

      <Txt variant="h3" style={[styles.gutter, styles.sectionHead]}>
        MetaTrader 5
      </Txt>
      <View style={[styles.gutter, styles.actions, { marginTop: 0 }]}>
        <Txt variant="small">
          Send closed MT5 positions to your journal automatically with an EA (MT5 desktop only), or import an MT5 history report.
        </Txt>
        <Button label="Connect MetaTrader 5" kind="secondary" onPress={() => router.push('/mt5')} />
      </View>

      <Txt variant="h3" style={[styles.gutter, styles.sectionHead]}>
        Daily limits
      </Txt>
      <DailyLimits />

      <Txt variant="h3" style={[styles.gutter, styles.sectionHead]}>
        Privacy
      </Txt>
      <LockSetting />

      <Txt variant="h3" style={[styles.gutter, styles.sectionHead]}>
        Animations
      </Txt>
      <MotionSetting />

      <View style={[styles.gutter, styles.actions, { marginTop: Space.xxl }]}>
        <Notice message={error} />
        {hasPassword && (
          <Button label="Change password" kind="secondary" disabled={busy !== null} onPress={() => router.push('/reset-password')} />
        )}
        <Button label={busy === 'sign-out' ? 'Signing out…' : 'Sign out'} kind="secondary" disabled={busy !== null} onPress={askSignOut} />
      </View>

      <Txt variant="h3" style={[styles.gutter, styles.sectionHead]}>
        Delete data
      </Txt>
      <View style={[styles.gutter, styles.actions]}>
        <Txt variant="small">Deleting trades or your account removes them from every device. You can’t undo either.</Txt>
        <Button
          label="Delete all trades"
          kind="danger"
          disabled={busy !== null || tradeCount === 0}
          onPress={() =>
            confirmAction({
              title: `Delete all ${tradeCount} trades?`,
              message: 'Your account, journal and limits stay, but every trade is removed for good.',
              confirmLabel: 'Delete all trades',
              onConfirm: () => {
                deleteAll();
                // Level-ups count again from here, so levels earned back (or past the sample's) are celebrated.
                useAvatar.setState({ seenLevel: null, seenBadges: null });
              },
            })
          }
        />
        <Button
          label={busy === 'account' ? 'Deleting account…' : 'Delete account'}
          kind="danger"
          disabled={busy !== null}
          onPress={() =>
            confirmAction({
              title: 'Delete your account?',
              message: 'Your login, trades, journal and settings are removed for good.',
              confirmLabel: 'Delete account',
              busyLabel: 'Deleting…',
              onConfirm: () => run('account', deleteAccount, 'Couldn’t delete your account.'),
            })
          }
        />
      </View>

      <Credit version />
    </ScrollView>
  );
}

const amountText = (n: number | null) => (n === null ? '' : String(n));

/** Daily goal and loss limit. Saved to the account, so they follow you to other devices. */
function DailyLimits() {
  const p = usePalette();
  const settings = useTrades((s) => s.settings);
  const saveSettings = useTrades((s) => s.saveSettings);
  const [goal, setGoal] = useState(amountText(settings.dailyGoal));
  const [limit, setLimit] = useState(amountText(settings.dailyLossLimit));
  const [saved, setSaved] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  // Limits can arrive from the server after this screen opens; show them unless the person is mid-edit.
  const [shown, setShown] = useState(settings);
  if (shown !== settings) {
    setShown(settings);
    if (!dirty) {
      setGoal(amountText(settings.dailyGoal));
      setLimit(amountText(settings.dailyLossLimit));
    }
  }

  const parseAmount = (s: string) => (s.trim() === '' ? null : parseNumber(s.replace(/^\$/, '')));
  const goalValue = parseAmount(goal);
  const limitValue = parseAmount(limit);
  const goalError = goalValue !== null && !(goalValue > 0) ? 'Enter an amount above 0, or leave it empty.' : undefined;
  const limitError = limitValue !== null && !(limitValue > 0) ? 'Enter an amount above 0, or leave it empty.' : undefined;
  const changed = goalValue !== settings.dailyGoal || limitValue !== settings.dailyLossLimit;

  const save = async () => {
    if (goalError || limitError) return;
    setDirty(false);
    saveSettings({ dailyGoal: goalValue, dailyLossLimit: limitValue });
    if (Platform.OS === 'web') {
      setSaved('Saved. Today’s progress shows on the Overview.');
      return;
    }
    const allowed = goalValue !== null || limitValue !== null ? await askNotificationPermission() : true;
    setSaved(
      allowed
        ? 'Saved. You’ll get a notification when today crosses either line.'
        : 'Saved. Notifications are off for Lotling, so you’ll only see this on the Overview. Turn them on in your phone’s settings.',
    );
  };

  return (
    <View style={[styles.gutter, styles.actions, { marginTop: 0 }]}>
      <Txt variant="small">
        Get a heads-up when today’s net P&L reaches your goal or hits your loss limit.
      </Txt>
      <View style={styles.pair}>
        <Field label="Daily goal" error={goalError} style={styles.flex}>
          <Input
            value={goal}
            onChangeText={(v) => {
              setGoal(v);
              setDirty(true);
              setSaved(null);
            }}
            accessibilityLabel="Daily goal in dollars"
            placeholder="e.g. 500"
            keyboardType="decimal-pad"
          />
        </Field>
        <Field label="Daily loss limit" error={limitError} style={styles.flex}>
          <Input
            value={limit}
            onChangeText={(v) => {
              setLimit(v);
              setDirty(true);
              setSaved(null);
            }}
            accessibilityLabel="Daily loss limit in dollars"
            placeholder="e.g. 300"
            keyboardType="decimal-pad"
          />
        </Field>
      </View>
      <Notice message={saved} tone="info" />
      <Button label="Save limits" kind="secondary" onPress={save} disabled={!changed || !!goalError || !!limitError} />
      <Txt variant="tiny" color={p.muted}>
        Leave a field empty to turn that alert off.
      </Txt>
    </View>
  );
}

/** Face ID / fingerprint lock for this device. */
function LockSetting() {
  const p = usePalette();
  const enabled = useLock((s) => s.enabled);
  const [support, setSupport] = useState<BiometricSupport | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    biometricSupport().then((s) => !cancelled && setSupport(s));
    return () => {
      cancelled = true;
    };
  }, []);

  const label = support?.label ?? 'Face ID';
  const toggle = async (next: boolean) => {
    setMessage(null);
    const ok = await setLockEnabled(next, label);
    if (!ok) setMessage(`${label} didn’t confirm, so the lock is still off.`);
  };

  return (
    <Card style={[styles.block, { marginTop: 0 }]}>
      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Txt variant="bodyStrong">Lock with {label}</Txt>
          <Txt variant="small">
            {support && !support.available
              ? support.reason
              : 'Asks for it when the app opens or comes back after 30 seconds away. Only on this phone.'}
          </Txt>
          {message ? (
            <Txt variant="small" color={p.loss}>
              {message}
            </Txt>
          ) : null}
        </View>
        <Switch
          value={enabled}
          onValueChange={toggle}
          disabled={!support?.available}
          accessibilityLabel={`Lock with ${label}`}
          trackColor={{ true: p.accent, false: p.rule }}
        />
      </View>
    </Card>
  );
}

const MOTION_CHOICES: { key: MotionChoice; label: string }[] = [
  { key: 'auto', label: 'Auto' },
  { key: 'lighter', label: 'Lighter' },
  { key: 'off', label: 'Off' },
];

/** How much the app moves on this phone: for a phone that struggles, or anyone who'd rather it kept still. */
function MotionSetting() {
  const p = usePalette();
  const choice = useMotionChoice((s) => s.choice);
  const system = useReducedMotion();
  const detail = {
    auto: LITE_MOTION
      ? 'Lighter on this phone, as it has little memory: the mascot keeps still between its moves.'
      : 'Full motion. Pick Lighter if the app feels slow on this phone.',
    lighter: 'The mascot keeps still between its moves, which play at 30 frames a second. Numbers and charts still animate.',
    off: 'Nothing moves: numbers and charts appear at once, and the mascot stands still.',
  }[choice];
  return (
    <Card style={[styles.block, { marginTop: 0, gap: Space.sm }]}>
      <Segmented options={MOTION_CHOICES} value={choice} onChange={(next) => useMotionChoice.setState({ choice: next })} />
      <Txt variant="small">{detail} Only on this phone.</Txt>
      {system && choice !== 'off' ? (
        <Txt variant="small" color={p.warn}>
          Your phone’s Reduce Motion setting is on, so animations stay off whatever you pick here.
        </Txt>
      ) : null}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Txt variant="small">{label}</Txt>
      <Txt variant="bodyStrong" numberOfLines={1}>
        {value}
      </Txt>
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
  block: {
    marginTop: Space.xl,
    marginHorizontal: Space.gutter,
  },
  row: {
    paddingHorizontal: Space.gutter,
    paddingVertical: Space.md,
    gap: 2,
  },
  rule: {
    marginLeft: Space.gutter,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.gutter,
    paddingTop: Space.lg,
  },
  editProfile: {
    marginHorizontal: Space.gutter,
    marginTop: Space.md,
    marginBottom: Space.lg,
  },
  actions: {
    gap: Space.md,
    marginTop: Space.lg,
  },
  sectionHead: {
    marginTop: Space.xxl,
    marginBottom: Space.md,
  },
  pair: {
    flexDirection: 'row',
    gap: Space.md,
  },
  flex: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.gutter,
    paddingVertical: Space.md,
  },
});
