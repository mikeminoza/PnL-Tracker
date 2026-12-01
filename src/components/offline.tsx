import * as Network from 'expo-network';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { useAvatar, useGame } from '@/lib/avatar';
import { useTrades } from '@/lib/store';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

import { WifiIcon, WifiOffIcon } from './icons';
import { MascotAvatar } from './mascot';
import { Button, Txt } from './ui';

/** How long "Back online" stays up before it closes itself. */
const BACK_MS = 1800;

/** No connection, or a connection without internet. Not knowing yet counts as online. */
function isOffline(state: Network.NetworkState) {
  return state.isConnected === false || state.isInternetReachable === false;
}

/**
 * Pops up when the device loses its internet connection: what still works and
 * what waits. Shows again on the next drop after being dismissed, and turns
 * into a short "Back online" when the connection returns while it's open.
 * `hold` keeps it back (but remembers it) while the lock screen or the
 * opening animation is up. Mount once, near the root.
 */
export function OfflineHost({ hold }: { hold: boolean }) {
  const offline = isOffline(Network.useNetworkState());
  const [seenOffline, setSeenOffline] = useState(false);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'offline' | 'back'>('offline');
  const [checking, setChecking] = useState(false);
  const [still, setStill] = useState(false);

  // React to the connection changing (during render, so the popup never shows a stale state).
  if (offline !== seenOffline) {
    setSeenOffline(offline);
    setStill(false);
    if (offline) {
      setKind('offline');
      setOpen(true);
    } else if (open && kind === 'offline') {
      setKind('back');
    }
  }

  useEffect(() => {
    if (!open || kind !== 'back') return;
    const t = setTimeout(() => setOpen(false), BACK_MS);
    return () => clearTimeout(t);
  }, [open, kind]);

  const close = () => setOpen(false);

  const retry = async () => {
    setChecking(true);
    try {
      const state = await Network.getNetworkStateAsync();
      if (isOffline(state)) setStill(true);
      else setKind('back');
    } catch {
      setStill(true);
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal visible={open && !hold} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      <OfflineCard kind={kind} still={still} checking={checking} onClose={close} onRetry={() => void retry()} />
    </Modal>
  );
}

function OfflineCard({
  kind,
  still,
  checking,
  onClose,
  onRetry,
}: {
  kind: 'offline' | 'back';
  still: boolean;
  checking: boolean;
  onClose: () => void;
  onRetry: () => void;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const signedIn = useAuth((s) => !!s.session);
  const waiting = useTrades((s) => s.outbox.length);
  const look = useAvatar((s) => s.look);
  const { level } = useGame();
  const back = kind === 'back';
  const wide = width >= 640;
  const tone = back ? p.gain : '#F5B54A';

  let title: string;
  let message: string;
  if (back) {
    title = 'Back online';
    message = signedIn ? (waiting > 0 ? 'Uploading what you saved while you were away.' : 'You’re all synced up.') : 'You can sign in now.';
  } else if (signedIn) {
    title = 'You’re offline';
    message = 'You can keep logging trades and journal notes. They’re saved on this phone and upload as soon as you’re back.';
  } else {
    title = 'You’re offline';
    message = 'Signing in needs the internet. Check your Wi-Fi or mobile data, then try again.';
  }
  const pending =
    !back && signedIn && waiting > 0 ? `${waiting} ${waiting === 1 ? 'change is' : 'changes are'} waiting to upload.` : null;

  return (
    <View style={[styles.root, wide ? styles.centered : { justifyContent: 'flex-end', paddingBottom: Math.max(insets.bottom, Space.md) + Space.sm }]}>
      <Pressable
        style={[StyleSheet.absoluteFill, styles.backdrop]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close"
      />
      <View
        accessibilityViewIsModal
        accessibilityRole="alert"
        aria-modal
        aria-live="polite"
        style={[styles.card, { borderColor: alpha(tone, 0.3) }]}>
        <View style={styles.hero}>
          <MascotAvatar look={look} level={level.level} mood={back ? 'excited' : 'worried'} size={72} showLevel={false} animate />
          <View style={[styles.badge, { backgroundColor: tone, borderColor: '#18181B' }]}>
            {back ? <WifiIcon color="#0B0B0C" size={15} strokeWidth={2.6} /> : <WifiOffIcon color="#0B0B0C" size={15} strokeWidth={2.6} />}
          </View>
        </View>
        <Txt variant="h3" style={styles.title} accessibilityRole="header">
          {title}
        </Txt>
        <Txt variant="body" color={p.muted} style={styles.message}>
          {message}
        </Txt>
        {pending && (
          <Txt variant="small" color={tone} style={styles.message}>
            {pending}
          </Txt>
        )}
        {!back && (
          <>
            <View style={styles.buttons}>
              <Button label={checking ? 'Checking…' : 'Try again'} kind="secondary" onPress={onRetry} disabled={checking} style={styles.flex} />
              <Button label="Got it" kind="primary" onPress={onClose} style={styles.flex} />
            </View>
            {still && !checking && (
              <Txt variant="small" color={p.muted} style={styles.still}>
                Still no connection.
              </Txt>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    borderRadius: 28,
    borderWidth: 1,
    backgroundColor: '#18181B',
    paddingHorizontal: Space.xl,
    paddingTop: Space.xl,
    paddingBottom: Space.lg,
    alignItems: 'center',
  },
  hero: {
    marginBottom: Space.md,
  },
  badge: {
    position: 'absolute',
    right: -4,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: Radius.pill,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    textAlign: 'center',
    fontFamily: Font.bodySemi,
    fontSize: Size.h3 + 1,
  },
  message: {
    textAlign: 'center',
    marginTop: Space.xs,
    maxWidth: 340,
  },
  buttons: {
    flexDirection: 'row',
    gap: Space.sm,
    alignSelf: 'stretch',
    marginTop: Space.xl,
  },
  flex: {
    flex: 1,
    paddingHorizontal: Space.md,
  },
  still: {
    textAlign: 'center',
    marginTop: Space.sm,
  },
});
