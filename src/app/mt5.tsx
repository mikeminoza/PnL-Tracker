import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Notice, confirmAction } from '@/components/form';
import { ScreenHeader } from '@/components/screen-header';
import { Button, PressableScale, Rule, Txt } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { EA_FILE_NAME, buildEaSource } from '@/lib/mt5-ea';
import { createSyncKey, listSyncKeys, revokeSyncKey, saveEaFile, type SyncKey } from '@/lib/sync-keys';
import { supabasePublishableKey, supabaseUrl } from '@/lib/supabase';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/account');
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Connect MetaTrader 5: create a sync key, download the EA, and set it up in MT5 desktop. */
export default function Mt5Screen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [keys, setKeys] = useState<SyncKey[] | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<'create' | 'download' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadKeys = useCallback(() => {
    listSyncKeys()
      .then(setKeys)
      .catch((e) => setError(`Couldn’t load your sync keys. ${friendlyError(e)}`));
  }, []);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const create = async () => {
    setBusy('create');
    setError(null);
    setNotice(null);
    try {
      setNewKey(await createSyncKey());
      loadKeys();
    } catch (e) {
      setError(`Couldn’t create a sync key. ${friendlyError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    setBusy('download');
    setError(null);
    try {
      const how = await saveEaFile(buildEaSource({ projectUrl: supabaseUrl, publishableKey: supabasePublishableKey, syncKey: newKey ?? undefined }));
      setNotice(
        how === 'downloaded'
          ? `${EA_FILE_NAME} is in your downloads.`
          : `Send ${EA_FILE_NAME} to the computer that runs MT5 (for example by email or AirDrop).`,
      );
    } catch (e) {
      setError(`Couldn’t save the EA file. ${friendlyError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const revoke = (key: SyncKey) =>
    confirmAction({
      title: 'Revoke this sync key?',
      message: 'Any EA using it stops sending trades. Trades it already sent stay in your account.',
      confirmLabel: 'Revoke key',
      busyLabel: 'Revoking…',
      onConfirm: async () => {
        try {
          await revokeSyncKey(key.id);
          loadKeys();
        } catch (e) {
          setError(`Couldn’t revoke the key. ${friendlyError(e)}`);
        }
      },
    });

  return (
    <ScrollView
      style={{ backgroundColor: p.paper }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + Space.lg, paddingBottom: insets.bottom + Space.xxl }]}>
      <ScreenHeader title="Connect MetaTrader 5" onClose={close} />
      <Txt variant="body" color={p.muted}>
        A small Expert Advisor (EA) in MT5 sends every position you close to your journal, with MT5’s own profit, commission and
        swap. It also sends your past history the first time it runs. It never places, changes or closes trades.
      </Txt>

      <View style={[styles.desktop, { backgroundColor: alpha(p.accent, 0.08), borderColor: alpha(p.accent, 0.35) }]}>
        <Txt variant="bodyStrong">Desktop only</Txt>
        <Txt variant="small" color={p.ink}>
          The EA runs in MetaTrader 5 for desktop (Windows, or Mac with MetaQuotes’ installer) or on a MetaQuotes VPS. The MT5 phone
          apps can’t run EAs. Trades you place from your phone still come through, as long as MT5 with the EA is running on a computer
          or VPS logged in to the same account.
        </Txt>
      </View>

      <Notice message={error} />
      <Notice message={notice} tone="info" />

      <Step n={1} title="Create a sync key">
        <Txt variant="small">
          The key lets the EA add trades to your account without your password. It’s shown once, so keep the EA file private.
        </Txt>
        {newKey ? (
          <CopyBox value={newKey} label="sync key" />
        ) : null}
        <Button
          label={busy === 'create' ? 'Creating…' : newKey ? 'Create another key' : 'Create sync key'}
          kind={newKey ? 'secondary' : 'primary'}
          onPress={create}
          disabled={busy !== null}
        />
      </Step>

      <Step n={2} title="Download the EA">
        <Txt variant="small">
          {newKey
            ? `${EA_FILE_NAME} comes with your new key already filled in.`
            : `Create a key first and the file comes with it filled in. Without one, you’ll paste a key into the EA’s inputs in MT5.`}
        </Txt>
        <Button
          label={busy === 'download' ? 'Preparing…' : 'Download the EA'}
          kind={newKey ? 'primary' : 'secondary'}
          onPress={download}
          disabled={busy !== null}
        />
      </Step>

      <Step n={3} title="Add it to MT5 desktop">
        <Bullet>In MT5, open File › Open Data Folder, then MQL5 › Experts, and put {EA_FILE_NAME} there.</Bullet>
        <Bullet>Back in MT5, press F4 to open MetaEditor, open the file and press F7 (Compile).</Bullet>
      </Step>

      <Step n={4} title="Allow it to reach your journal">
        <Bullet>Open Tools › Options › Expert Advisors and tick “Allow WebRequest for listed URL”.</Bullet>
        <Bullet>Add this address to the list:</Bullet>
        <CopyBox value={supabaseUrl} label="address" />
      </Step>

      <Step n={5} title="Start it">
        <Bullet>In the Navigator, right-click Expert Advisors › Refresh, then drag “PnLTrackerSync” onto any chart and press OK.</Bullet>
        <Bullet>
          The Experts tab at the bottom of MT5 says “PnL Tracker: added N closed position(s)”. Pull down on Trades in this app to see
          them.
        </Bullet>
        <Bullet>Keep MT5 running (or use a MetaQuotes VPS) for trades to keep arriving. When it starts again, it catches up.</Bullet>
      </Step>

      <Rule />

      <Txt variant="h3">Your sync keys</Txt>
      {keys === null ? (
        <Txt variant="small">Loading…</Txt>
      ) : keys.length === 0 ? (
        <Txt variant="small">No keys yet.</Txt>
      ) : (
        <View style={[styles.keys, { backgroundColor: p.surface }]}>
          {keys.map((k, i) => (
            <View key={k.id}>
              {i > 0 && <Rule style={{ marginLeft: Space.md }} />}
              <View style={styles.keyRow}>
                <View style={styles.flex}>
                  <Txt variant="bodyStrong">{k.label}</Txt>
                  <Txt variant="tiny">
                    Created {when(k.createdAt)}, {k.lastUsedAt ? `last sync ${when(k.lastUsedAt)}` : 'not used yet'}
                  </Txt>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Revoke key created ${when(k.createdAt)}`} onPress={() => revoke(k)} hitSlop={8}>
                  <Txt variant="smallStrong" color={p.loss}>
                    Revoke
                  </Txt>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      <Rule />
      <Txt variant="h3">Rather not run an EA?</Txt>
      <Txt variant="small">
        Import MT5’s history report instead. Positions already in your account are skipped, so it never creates duplicates, even
        alongside the EA.
      </Txt>
      <Button label="Import an MT5 report" kind="secondary" onPress={() => router.push('/import')} />
    </ScrollView>
  );
}

/**
 * A value to paste somewhere else (the sync key, the project address). Long values wrap inside the box
 * instead of running past it, and the Copy button always stays in view.
 */
function CopyBox({ value, label }: { value: string; label: string }) {
  const p = usePalette();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <View style={[styles.copyBox, { backgroundColor: p.surface, borderColor: p.rule }]}>
      {/* A key has no spaces to wrap at, so on the web let it break anywhere; phones already do. */}
      <Txt selectable style={[styles.copyText, Platform.OS === 'web' && ({ wordBreak: 'break-all' } as TextStyle)]}>
        {value}
      </Txt>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={copied ? `${label} copied` : `Copy ${label}`}
        onPress={copy}
        scaleTo={0.94}
        style={[styles.copyButton, { backgroundColor: copied ? alpha(p.gain, 0.16) : p.raised }]}>
        <Txt variant="smallStrong" color={copied ? p.gain : p.ink}>
          {copied ? 'Copied' : 'Copy'}
        </Txt>
      </PressableScale>
    </View>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={styles.step}>
      {/* These are a real sequence, so they're numbered. */}
      <Txt style={[styles.stepNumber, { color: p.accent }]}>{n}</Txt>
      <View style={styles.stepBody}>
        <Txt variant="h3">{title}</Txt>
        {children}
      </View>
    </View>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={styles.bullet}>
      <View style={[styles.dot, { backgroundColor: p.muted }]} />
      <Txt variant="small" color={p.ink} style={styles.flex}>
        {children}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Space.gutter,
    gap: Space.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  flex: {
    flex: 1,
  },
  desktop: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Space.md,
    gap: 4,
  },
  step: {
    flexDirection: 'row',
    gap: Space.md,
  },
  stepNumber: {
    fontFamily: Font.figures,
    fontSize: Size.h1,
    lineHeight: Size.h1,
    width: 24,
  },
  stepBody: {
    flex: 1,
    gap: Space.sm,
  },
  bullet: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.sm,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: 8,
  },
  copyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingLeft: Space.md,
    paddingRight: 6,
    paddingVertical: 6,
  },
  copyText: {
    flex: 1,
    minWidth: 0,
    fontFamily: Font.bodyMedium,
    fontSize: Size.small,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  copyButton: {
    flexShrink: 0,
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  keys: {
    borderRadius: 12,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
  },
});
