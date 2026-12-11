import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, StyleSheet, View, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Field, Input, Notice, confirmAction } from '@/components/form';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { Button, PressableScale, Rule, Txt } from '@/components/ui';
import { isValidCode, normalizeCode } from '@/lib/buddy';
import { friendlyError } from '@/lib/errors';
import { EA_BINARY_NAME, EA_FILE_NAME, buildEaSource } from '@/lib/mt5-ea';
import { claimPairingCode, eaDownloadUrl, mt5Error } from '@/lib/mt5-pairing';
import { createSyncKey, listSyncKeys, revokeSyncKey, saveEaFile, type SyncKey } from '@/lib/sync-keys';
import { supabasePublishableKey, supabaseUrl } from '@/lib/supabase';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/account');
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** After a code is accepted, the EA collects its key within seconds: look for the new terminal a few times. */
const RELOAD_AFTER_CLAIM_MS = [3000, 8000, 15000];

/** Starts a normal browser download of the prebuilt EA (web only). */
function downloadFromSite(url: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = EA_BINARY_NAME;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Connect MetaTrader 5: download the EA, put it on a chart, and type in the code it shows. */
export default function Mt5Screen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const downloadUrl = eaDownloadUrl();
  const [keys, setKeys] = useState<SyncKey[] | null>(null);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [entry, setEntry] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const [paired, setPaired] = useState<string | null>(null);
  const [showKeySetup, setShowKeySetup] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<'create' | 'download' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Each message shows next to the button that caused it, not at the top of a long page.
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const reloads = useRef<ReturnType<typeof setTimeout>[]>([]);

  // State only changes once the server answers, so the first load can start straight from an effect.
  const loadKeys = useCallback(() => {
    listSyncKeys()
      .then((list) => {
        setKeys(list);
        setKeysError(null);
      })
      .catch((e) => setKeysError(`Couldn’t load your connected terminals. ${friendlyError(e)}`));
  }, []);
  const retryKeys = () => {
    setKeysError(null);
    loadKeys();
  };

  useEffect(() => {
    loadKeys();
    // Read when leaving, not now: connecting replaces the list with new timers.
    return () => reloads.current.forEach(clearTimeout);
  }, [loadKeys]);

  const code = normalizeCode(entry);
  const canConnect = isValidCode(code) && !connecting;

  const connect = async () => {
    if (!canConnect) return;
    setConnecting(true);
    setPairError(null);
    setPaired(null);
    try {
      const { login, server } = await claimPairingCode(code);
      setEntry('');
      setPaired(`Code accepted for account ${login} (${server}). The chart says it’s connected within a few seconds.`);
      reloads.current.forEach(clearTimeout);
      reloads.current = RELOAD_AFTER_CLAIM_MS.map((ms) => setTimeout(loadKeys, ms));
    } catch (e) {
      setPairError(mt5Error(e));
    } finally {
      setConnecting(false);
    }
  };

  // The share sheet where there is one (phones, and browsers with Web Share); elsewhere the link is copied.
  const shareLink = async (url: string) => {
    setLinkNotice(null);
    try {
      await Share.share({ message: url, title: 'Lotling EA for MetaTrader 5' });
    } catch {
      await Clipboard.setStringAsync(url);
      setLinkNotice('Link copied.');
    }
  };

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

  const downloadSource = async () => {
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

  const disconnect = (key: SyncKey) =>
    confirmAction({
      title: 'Disconnect this terminal?',
      message: 'Its EA stops sending trades and shows a new code within 5 minutes. Trades already sent stay in your account.',
      confirmLabel: 'Disconnect',
      busyLabel: 'Disconnecting…',
      onConfirm: async () => {
        try {
          await revokeSyncKey(key.id);
          loadKeys();
        } catch (e) {
          setKeysError(`Couldn’t disconnect it. ${friendlyError(e)}`);
        }
      },
    });

  return (
    <ScrollView
      style={{ backgroundColor: p.paper }}
      keyboardShouldPersistTaps="handled"
      // On iOS the content makes room for the keyboard, so the field being typed in stays in view.
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.content, { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl }]}>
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

      <Step n={1} title="Download the EA">
        {downloadUrl ? (
          <>
            {Platform.OS === 'web' ? (
              <>
                <Txt variant="small">{EA_BINARY_NAME} is ready to use, with nothing to compile.</Txt>
                <Button label={`Download ${EA_BINARY_NAME}`} onPress={() => downloadFromSite(downloadUrl)} />
                <Txt variant="small">Not on the computer that runs MT5? Copy the link or send it there, then open it on that computer:</Txt>
              </>
            ) : (
              <Txt variant="small">
                Copy the link or send it to the computer that runs MT5 (by email or chat, for example), then open it there to download{' '}
                {EA_BINARY_NAME}:
              </Txt>
            )}
            <CopyBox value={downloadUrl} label="download link" />
            <Button label="Send the link" kind="secondary" onPress={() => void shareLink(downloadUrl)} />
            <Notice message={linkNotice} tone="info" />
          </>
        ) : (
          <Txt variant="small">
            Open Lotling in a browser on the computer that runs MT5, and download {EA_BINARY_NAME} from this screen.
          </Txt>
        )}
      </Step>

      <Step n={2} title="Add it to MT5 desktop">
        <Bullet>In MT5, open File › Open Data Folder, then MQL5 › Experts, and put {EA_BINARY_NAME} there.</Bullet>
        <Bullet>In the Navigator, right-click Expert Advisors › Refresh. There’s nothing to compile.</Bullet>
      </Step>

      <Step n={3} title="Allow it to reach your journal">
        <Bullet>Open Tools › Options › Expert Advisors and tick “Allow WebRequest for listed URL”.</Bullet>
        <Bullet>Add this address to the list:</Bullet>
        <CopyBox value={supabaseUrl} label="address" />
      </Step>

      <Step n={4} title="Drag it onto a chart">
        <Bullet>Drag “LotlingSync” from the Navigator onto any chart and press OK.</Bullet>
        <Bullet>The chart shows a code like K7P2-QX9M. Codes last 15 minutes; when one runs out, a new one appears.</Bullet>
      </Step>

      <Step n={5} title="Type in the code">
        <Field label="Code from the MT5 chart" hint="8 letters and numbers">
          <Input
            value={entry}
            onChangeText={(v) => {
              setEntry(v);
              setPairError(null);
              setPaired(null);
            }}
            onSubmitEditing={() => void connect()}
            placeholder="K7P2-QX9M"
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            maxLength={16}
            returnKeyType="go"
            accessibilityLabel="Code from the MT5 chart"
            style={styles.codeInput}
          />
        </Field>
        <Notice message={pairError} />
        <Notice message={paired} tone="info" />
        <Button label={connecting ? 'Connecting…' : 'Connect'} onPress={() => void connect()} disabled={!canConnect} />
        <Txt variant="small">
          Keep MT5 running (or use a MetaQuotes VPS) for trades to keep arriving; when it starts again, it catches up. Each MT5
          account connects on its own.
        </Txt>
      </Step>

      <Rule />

      <Txt variant="h3">Connected terminals</Txt>
      {keys !== null && <Notice message={keysError} />}
      {keys === null ? (
        keysError ? (
          <>
            <Notice message={keysError} />
            <Button label="Try again" kind="secondary" onPress={retryKeys} />
          </>
        ) : (
          <View style={styles.loading} accessible accessibilityLabel="Loading your connected terminals">
            <ActivityIndicator color={p.accent} />
            <Txt variant="small">Loading your terminals…</Txt>
          </View>
        )
      ) : keys.length === 0 ? (
        <Txt variant="small">None yet.</Txt>
      ) : (
        <View style={[styles.keys, { backgroundColor: p.surface }]}>
          {keys.map((k, i) => (
            <View key={k.id}>
              {i > 0 && <Rule style={{ marginLeft: Space.md }} />}
              <View style={styles.keyRow}>
                <View style={styles.flex}>
                  <Txt variant="bodyStrong">{k.label}</Txt>
                  <Txt variant="tiny">
                    Connected {when(k.createdAt)}, {k.lastUsedAt ? `last seen ${when(k.lastUsedAt)}` : 'not seen yet'}
                  </Txt>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Disconnect ${k.label}, connected ${when(k.createdAt)}`}
                  onPress={() => disconnect(k)}
                  hitSlop={8}>
                  <Txt variant="smallStrong" color={p.loss}>
                    Disconnect
                  </Txt>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      <Rule />

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showKeySetup }}
        onPress={() => setShowKeySetup((v) => !v)}
        style={styles.disclosure}>
        <Txt variant="h3" style={styles.flex}>
          Using a MetaQuotes VPS, or prefer a sync key?
        </Txt>
        <Txt variant="smallStrong" color={p.accent}>
          {showKeySetup ? 'Hide' : 'Show'}
        </Txt>
      </Pressable>
      {showKeySetup ? (
        <View style={styles.keySetup}>
          <Txt variant="small">
            On a MetaQuotes VPS you can’t see the chart, and the key the EA saves on your computer doesn’t move with it. Put a sync
            key in the EA’s inputs instead: inputs move to the VPS when you migrate.
          </Txt>
          <Bullet>Create a sync key below. It’s shown once, so paste it straight away.</Bullet>
          <Bullet>When you drag LotlingSync onto a chart, open the Inputs tab and paste the key into SyncKey.</Bullet>
          <Bullet>Then migrate to the VPS as usual.</Bullet>
          {newKey ? <CopyBox value={newKey} label="sync key" /> : null}
          <Button
            label={busy === 'create' ? 'Creating…' : newKey ? 'Create another key' : 'Create sync key'}
            kind={newKey ? 'secondary' : 'primary'}
            onPress={create}
            disabled={busy !== null}
          />
          <Txt variant="small">
            {newKey
              ? `Rather read the code? ${EA_FILE_NAME} is the EA’s source, with your new key filled in. Compile it in MetaEditor (F4, then F7).`
              : `Rather read the code? ${EA_FILE_NAME} is the EA’s source. Compile it in MetaEditor (F4, then F7).`}
          </Txt>
          <Button label={busy === 'download' ? 'Preparing…' : 'Download the source'} kind="secondary" onPress={downloadSource} disabled={busy !== null} />
          <Notice message={error} />
          <Notice message={notice} tone="info" />
        </View>
      ) : null}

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
  codeInput: {
    fontFamily: Font.figures,
    letterSpacing: 2,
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
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.sm,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    padding: Space.md,
  },
  disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  keySetup: {
    gap: Space.sm,
    marginTop: -Space.sm,
  },
});
