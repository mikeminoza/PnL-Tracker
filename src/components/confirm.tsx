import { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { useLock } from '@/lib/lock';
import { useReduceMotion } from '@/lib/motion';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

import { TrashIcon, WarningIcon } from './icons';
import { Button, Txt } from './ui';

export interface ConfirmRequest {
  title: string;
  /** What will happen, in plain words. */
  message: string;
  confirmLabel: string;
  /** Shown on the confirm button while an async onConfirm runs, e.g. "Deleting…". */
  busyLabel?: string;
  cancelLabel?: string;
  icon?: 'trash' | 'warning';
  /** May return a promise; the dialog stays open, showing busyLabel, until it settles. */
  onConfirm: () => void | Promise<unknown>;
}

interface ConfirmState {
  request: ConfirmRequest | null;
  /** False while the dialog animates out; the request is cleared once it's gone. */
  visible: boolean;
  busy: boolean;
}

const EXIT_MS = 170;
const useConfirm = create<ConfirmState>(() => ({ request: null, visible: false, busy: false }));

/** Opens the app's confirmation dialog. */
export function openConfirm(request: ConfirmRequest) {
  useConfirm.setState({ request, visible: true, busy: false });
}

function closeConfirm() {
  if (useConfirm.getState().busy) return;
  useConfirm.setState({ visible: false });
  setTimeout(() => {
    // Only clear if nothing new opened in the meantime.
    if (!useConfirm.getState().visible) useConfirm.setState({ request: null });
  }, EXIT_MS);
}

async function runConfirm() {
  const { request, busy } = useConfirm.getState();
  if (!request || busy) return;
  const result = request.onConfirm();
  if (result && typeof (result as Promise<unknown>).then === 'function') {
    useConfirm.setState({ busy: true });
    try {
      await result;
    } finally {
      useConfirm.setState({ busy: false });
    }
  }
  closeConfirm();
}

/**
 * Renders the confirmation dialog: a card that rises over a dimmed backdrop,
 * at the bottom on phones and centred on wide screens. Tapping outside,
 * Escape or Android's back button cancel. Mount once, near the root.
 */
export function ConfirmHost() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const request = useConfirm((s) => s.request);
  const visible = useConfirm((s) => s.visible);
  const busy = useConfirm((s) => s.busy);
  // Pop-ups draw above the lock screen, so they hide while the app is locked and come back once it's unlocked.
  const locked = useLock((s) => s.locked);

  const shown = useSharedValue(0);
  useEffect(() => {
    const target = visible && request ? 1 : 0;
    shown.set(
      reduce
        ? target
        : withTiming(target, { duration: target ? 240 : EXIT_MS, easing: target ? Easing.out(Easing.cubic) : Easing.in(Easing.quad) }),
    );
  }, [visible, request, reduce, shown]);
  const backdrop = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const card = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: (1 - shown.get()) * 28 }, { scale: 0.96 + 0.04 * shown.get() }],
  }));

  if (!request) return null;
  const wide = width >= 640;
  const Icon = request.icon === 'warning' ? WarningIcon : TrashIcon;
  const iconColor = request.icon === 'warning' ? '#F5B54A' : p.loss;

  return (
    <Modal visible={!locked} transparent animationType="none" statusBarTranslucent onRequestClose={closeConfirm}>
      <View
        style={[
          styles.root,
          wide ? styles.centered : { justifyContent: 'flex-end', paddingBottom: Math.max(insets.bottom, Space.md) + Space.sm },
        ]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeConfirm} accessibilityRole="button" accessibilityLabel="Cancel" />
        </Animated.View>

        <Animated.View
          accessibilityViewIsModal
          accessibilityRole="alert"
          aria-modal
          style={[styles.card, { backgroundColor: '#18181B', borderColor: 'rgba(255,255,255,0.08)' }, card]}>
          <View style={[styles.iconCircle, { backgroundColor: alpha(iconColor, 0.14) }]}>
            <Icon color={iconColor} size={24} />
          </View>
          <Txt variant="h3" style={styles.title} accessibilityRole="header">
            {request.title}
          </Txt>
          <Txt variant="body" color={p.muted} style={styles.message}>
            {request.message}
          </Txt>
          <View style={styles.buttons}>
            <Button label={request.cancelLabel ?? 'Cancel'} kind="secondary" onPress={closeConfirm} disabled={busy} style={styles.flex} />
            <Button
              label={busy ? (request.busyLabel ?? 'Working…') : request.confirmLabel}
              kind="primary"
              onPress={() => void runConfirm()}
              disabled={busy}
              style={[styles.flex, { backgroundColor: p.loss }]}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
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
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Space.xl,
    paddingTop: Space.xl,
    paddingBottom: Space.lg,
    alignItems: 'center',
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Space.md,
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
});
