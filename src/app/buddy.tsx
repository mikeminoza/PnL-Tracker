import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BuddyCardView } from '@/components/buddy-card';
import { Field, Input, Notice, confirmAction } from '@/components/form';
import { ShareIcon } from '@/components/icons';
import { BuddyLeaderboard } from '@/components/leaderboard';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { InviteShareCard } from '@/components/share-cards';
import { ShareSheet, ShareSwitch } from '@/components/share-sheet';
import { Button, Card, Glow, PressableScale, Txt } from '@/components/ui';
import {
  MAX_BUDDIES,
  acceptInvite,
  buddyError,
  createInvite,
  fetchBuddies,
  formatCode,
  inviteMessage,
  isValidCode,
  normalizeCode,
  publishCardSoon,
  removeBuddy,
  useOwnCard,
  type Buddy,
  type Invite,
} from '@/lib/buddy';
import { toKey, weekStart } from '@/lib/dates';
import { TILT_LOSSES } from '@/lib/pnl';
import { setInviteShare, useSharePrefs } from '@/lib/share-prefs';
import { Font, Radius, Space, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/account');
}

/** A code from a link, tidied for the input: "k7qm3xrt" → "K7QM-3XRT". */
const fromLink = (code: string | undefined) => (code ? formatCode(normalizeCode(code)) : '');

function expiresIn(at: number, now: number): string {
  const hours = Math.floor((at - now) / 3_600_000);
  if (hours < 1) return 'Expires within the hour';
  if (hours < 24) return `Expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.floor(hours / 24);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** The clock, ticking once a minute, for "updated 5 min ago" and the code's expiry. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * Accountability buddies: your invite code to share, a field for a friend's code (filled in when
 * opened from pnltracker://buddy?code=…), and your buddies' cards. Buddies never see money.
 */
export default function BuddyScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  // A link can repeat the parameter (…?code=A&code=B): the first one counts.
  const linkParam = Array.isArray(params.code) ? params.code[0] : params.code;
  const now = useNow();
  const thisWeek = weekStart(toKey(new Date(now)));
  const ownCard = useOwnCard();

  const [invite, setInvite] = useState<Invite | null>(null);
  const [inviteBusy, setInviteBusy] = useState<'load' | 'new' | null>('load');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const showStats = useSharePrefs((s) => s.invite.stats);

  const [buddies, setBuddies] = useState<Buddy[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [entry, setEntry] = useState(() => fromLink(linkParam));
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  // Opening another invite link while this screen is up fills in its code.
  const [linkCode, setLinkCode] = useState(linkParam);
  if (linkParam !== linkCode) {
    setLinkCode(linkParam);
    if (linkParam) {
      setEntry(fromLink(linkParam));
      setAddError(null);
      setAdded(null);
    }
  }

  // State only changes once the server answers, so the first load can start straight from an effect.
  const loadInvite = useCallback(
    (replace: boolean) =>
      createInvite(replace)
        .then((next) => {
          setInvite(next);
          setInviteError(null);
          // Pairing starts here, so make sure the card buddies will see is on the server.
          publishCardSoon();
        })
        .catch((e: unknown) => setInviteError(`Couldn’t get your invite code. ${buddyError(e)}`))
        .finally(() => setInviteBusy(null)),
    [],
  );

  const loadBuddies = useCallback(
    () =>
      fetchBuddies()
        .then((list) => {
          setBuddies(list);
          setListError(null);
        })
        .catch((e: unknown) => setListError(`Couldn’t load your buddies. ${buddyError(e)}`))
        .finally(() => setRefreshing(false)),
    [],
  );

  useEffect(() => {
    void loadInvite(false);
    void loadBuddies();
  }, [loadInvite, loadBuddies]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const refresh = () => {
    setRefreshing(true);
    if (!invite) {
      setInviteBusy('load');
      void loadInvite(false);
    }
    void loadBuddies();
  };

  const retryInvite = () => {
    setInviteBusy('load');
    setInviteError(null);
    void loadInvite(false);
  };

  const newCode = () => {
    setInviteBusy('new');
    setInviteError(null);
    void loadInvite(true);
  };

  const copyCode = async () => {
    if (!invite) return;
    await Clipboard.setStringAsync(formatCode(invite.code));
    setCopied(true);
  };

  const code = normalizeCode(entry);
  const canAdd = isValidCode(code) && !adding;

  const add = async () => {
    if (!canAdd) return;
    setAdding(true);
    setAddError(null);
    setAdded(null);
    try {
      const { name } = await acceptInvite(code);
      setEntry('');
      setAdded(name ? `You and ${name} are buddies now.` : 'You’re buddies now. Their card shows up once they open Lotling.');
      publishCardSoon();
      await loadBuddies();
    } catch (e) {
      setAddError(buddyError(e));
    } finally {
      setAdding(false);
    }
  };

  const remove = (buddy: Buddy) => {
    const name = buddy.card?.look.name ?? 'this buddy';
    confirmAction({
      title: `Remove ${name}?`,
      message: 'You’ll both stop seeing each other’s cards. To pair up again, one of you shares an invite code.',
      confirmLabel: 'Remove buddy',
      busyLabel: 'Removing…',
      onConfirm: async () => {
        try {
          await removeBuddy(buddy.id);
          setBuddies((list) => list?.filter((b) => b.id !== buddy.id) ?? null);
          setListError(null);
        } catch (e) {
          setListError(`Couldn’t remove ${name}. ${buddyError(e)}`);
        }
      },
    });
  };

  const full = (buddies?.length ?? 0) >= MAX_BUDDIES;


  const addSection = (
    <View style={styles.section}>
      <Txt variant="h3">Add a buddy</Txt>
      <Field label="Your friend’s invite code" hint="8 letters and numbers">
        <Input
          value={entry}
          onChangeText={(v) => {
            setEntry(v);
            setAddError(null);
            setAdded(null);
          }}
          onSubmitEditing={() => void add()}
          placeholder="K7QM-3XRT"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          maxLength={16}
          returnKeyType="go"
          accessibilityLabel="Your friend’s invite code"
          style={styles.codeInput}
        />
      </Field>
      <Notice message={addError} />
      <Notice message={added} tone="info" />
      {full ? (
        <Txt variant="small">You have {MAX_BUDDIES} buddies, the most there can be. Remove one to add another.</Txt>
      ) : (
        <Button label={adding ? 'Adding…' : 'Add buddy'} onPress={() => void add()} disabled={!canAdd} />
      )}
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: p.paper }]}>
      <Glow />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} colors={[p.accent]} />}
        contentContainerStyle={[styles.content, { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl }]}>
        <ScreenHeader title="Buddies" onClose={close} />
        <Txt variant="body" color={p.muted}>
          Pair up with a friend and keep each other disciplined. Buddies see your mascot, level, this week’s discipline grade,
          challenges done and your streak of disciplined days. Never your P&L, your trades or your journal.
        </Txt>

        {/* Opened from a friend's invite link: the code is waiting, so put it first. */}
        {linkParam ? addSection : null}

        {buddies ? <BuddyLeaderboard own={ownCard} buddies={buddies} thisWeek={thisWeek} style={styles.section} /> : null}

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Txt variant="h3">Your buddies</Txt>
            {buddies && buddies.length > 0 ? (
              <Txt variant="small">
                {buddies.length} of {MAX_BUDDIES}
              </Txt>
            ) : null}
          </View>
          {buddies === null ? (
            listError ? (
              <>
                <Notice message={listError} />
                <Button
                  label="Try again"
                  kind="secondary"
                  onPress={() => {
                    setListError(null);
                    void loadBuddies();
                  }}
                />
              </>
            ) : (
              <View style={styles.loading}>
                <ActivityIndicator color={p.accent} />
                <Txt variant="small">Loading your buddies…</Txt>
              </View>
            )
          ) : (
            <>
              <Notice message={listError} />
              {buddies.length === 0 ? (
                <Card style={styles.empty}>
                  <Txt variant="bodyStrong">No buddies yet</Txt>
                  <Txt variant="small">
                    Share your invite code with a friend who trades, or type theirs {linkParam ? 'above' : 'below'}. You’ll each see
                    the other’s card here.
                  </Txt>
                </Card>
              ) : (
                buddies.map((b) => (
                  <BuddyCardView key={b.id} card={b.card} thisWeek={thisWeek} now={now} onRemove={() => remove(b)} />
                ))
              )}
            </>
          )}
        </View>

        {linkParam ? null : addSection}

        <View style={styles.section}>
          <Txt variant="h3">Your invite code</Txt>
          <Card style={styles.invite}>
            {invite ? (
              <>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={copied ? 'Invite code copied' : `Your invite code, ${invite.code.split('').join(' ')}. Copy`}
                  onPress={() => void copyCode()}
                  scaleTo={0.97}
                  style={[styles.codeBox, { backgroundColor: p.sunken, borderColor: p.rule }]}>
                  <Txt style={[styles.code, { color: p.ink }]}>
                    {formatCode(invite.code)}
                  </Txt>
                </PressableScale>
                <Txt variant="tiny" style={styles.center}>
                  {copied ? 'Copied' : `Tap to copy · ${expiresIn(invite.expiresAt, now)}`}
                </Txt>
                <Button label="Share invite" icon={<ShareIcon color={p.onAccent} />} onPress={() => setSharing(true)} disabled={inviteBusy !== null} />
                <Button label={inviteBusy === 'new' ? 'Making a new code…' : 'Make a new code'} kind="ghost" onPress={newCode} disabled={inviteBusy !== null} />
              </>
            ) : inviteError ? (
              <>
                <Notice message={inviteError} />
                <Button label="Try again" kind="secondary" onPress={retryInvite} />
              </>
            ) : (
              <View style={styles.loading}>
                <ActivityIndicator color={p.accent} />
                <Txt variant="small">Getting your code…</Txt>
              </View>
            )}
            {invite && inviteError ? <Notice message={inviteError} /> : null}
          </Card>
          <Txt variant="tiny">
            Anyone with your code can pair up with you until it expires, up to {MAX_BUDDIES} buddies. Making a new code stops the old one
            working. Buddies you already have stay.
          </Txt>
        </View>

        <View style={styles.section}>
          <Txt variant="h3">What your buddies see</Txt>
          <BuddyCardView card={ownCard} thisWeek={thisWeek} now={now} />
          <Txt variant="tiny">
            Sent from this phone shortly after anything on it changes. Disciplined days are trading days in a row inside your daily loss
            limit (if you’ve set one) without {TILT_LOSSES} losses in a row. Days you don’t trade don’t break the streak.
          </Txt>
        </View>
      </ScrollView>

      {invite && (
        <ShareSheet
          visible={sharing}
          onClose={() => setSharing(false)}
          title="Share invite"
          fileName={`lotling-invite-${invite.code}.png`}
          message={inviteMessage(invite.code)}
          text={inviteMessage(invite.code)}
          options={
            <ShareSwitch
              label="Show my grade and streak"
              detail="This week’s discipline grade, disciplined days and challenges. Never any money."
              value={showStats}
              onChange={(stats) => setInviteShare({ stats })}
            />
          }>
          {(width) => (
            <InviteShareCard
              look={ownCard.look}
              level={ownCard.level}
              card={ownCard}
              code={formatCode(invite.code)}
              validDays={Math.max(1, Math.ceil((invite.expiresAt - now) / DAY_MS))}
              showStats={showStats}
              width={width}
            />
          )}
        </ShareSheet>
      )}
    </View>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Space.gutter,
    gap: Space.lg,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  section: {
    gap: Space.md,
    marginTop: Space.sm,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.md,
  },
  empty: {
    padding: Space.lg,
    gap: Space.xs,
  },
  invite: {
    padding: Space.lg,
    gap: Space.md,
  },
  codeBox: {
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingVertical: Space.lg,
  },
  code: {
    fontFamily: Font.figures,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  codeInput: {
    fontFamily: Font.figures,
    letterSpacing: 2,
  },
  center: {
    textAlign: 'center',
    marginTop: -Space.xs,
  },
});
