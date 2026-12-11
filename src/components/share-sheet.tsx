import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLock } from '@/lib/lock';
import { shareViewAsImage } from '@/lib/share-image';
import { Font, Radius, Size, Space, alpha, usePalette } from '@/lib/theme';

import { Notice } from './form';
import { CloseIcon, ShareIcon } from './icons';
import { Button, IconButton, Txt } from './ui';

/** The widest a share card is drawn; it shrinks to fit narrower screens. */
export const SHARE_CARD_MAX = 380;

/**
 * Shares something as a picture instead of plain text: a preview of the card (`children`, given
 * the width to draw it at) exactly as it will be sent, the choices of what goes on it (`options`),
 * and a button that draws the card into an image and opens the share sheet. `text` keeps a
 * plain-text copy one tap away.
 */
export function ShareSheet({
  visible,
  onClose,
  title,
  fileName,
  message,
  text,
  options,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  fileName: string;
  /** Sent with the picture where the share sheet allows it (iOS and the web). */
  message?: string;
  /** Plain text for "Copy as text". */
  text?: string;
  options?: ReactNode;
  children: (width: number) => ReactNode;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  // Pop-ups draw above the lock screen, so they hide while the app is locked and come back once it's unlocked.
  const locked = useLock((s) => s.locked);
  const { width } = useWindowDimensions();
  const card = useRef<ViewInstance>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tone: 'error' | 'info' } | null>(null);
  const cardWidth = Math.min(SHARE_CARD_MAX, width - Space.gutter * 2);

  // A fresh start each time it opens.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setNotice(null);
  }

  useEffect(() => {
    if (!notice || notice.tone === 'error') return;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const share = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await shareViewAsImage(card, { fileName, title, message });
      if (result === 'saved') setNotice({ message: 'Saved the picture to your downloads.', tone: 'info' });
      else if (result === 'shared') onClose();
    } catch {
      setNotice({ message: 'Couldn’t make the picture. Try again, or copy it as text.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!text) return;
    await Clipboard.setStringAsync(text);
    setNotice({ message: 'Copied as text.', tone: 'info' });
  };

  return (
    <Modal visible={visible && !locked} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View accessibilityViewIsModal aria-modal style={[styles.sheet, { backgroundColor: p.paper, marginTop: insets.top + Space.md, borderColor: 'rgba(255,255,255,0.08)' }]}>
          <View style={styles.head}>
            <Txt variant="h3" accessibilityRole="header" style={{ flex: 1 }}>
              {title}
            </Txt>
            <IconButton onPress={onClose} label="Close" size={34}>
              <CloseIcon color={p.ink} size={18} />
            </IconButton>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {/* Exactly what gets sent: the card on the page colour, so its round corners come out clean. */}
            <View ref={card} collapsable={false} style={[styles.frame, { width: cardWidth + Space.md * 2, backgroundColor: p.paper }]}>
              {children(cardWidth)}
            </View>
            {options ? <View style={styles.options}>{options}</View> : null}
          </ScrollView>

          <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, Space.md) + Space.sm, borderTopColor: p.rule }]}>
            <Notice message={notice?.message ?? null} tone={notice?.tone} />
            <Button label={busy ? 'Making the picture…' : 'Share image'} icon={<ShareIcon color={p.onAccent} />} onPress={() => void share()} disabled={busy} />
            {text ? (
              <Pressable onPress={() => void copy()} accessibilityRole="button" hitSlop={8} style={styles.copy}>
                <Txt variant="smallStrong" color={p.gain}>
                  Copy as text instead
                </Txt>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** One choice of what goes on a share card, as a labelled switch. */
export function ShareSwitch({ label, detail, value, onChange }: { label: string; detail?: string; value: boolean; onChange: (value: boolean) => void }) {
  const p = usePalette();
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">{label}</Txt>
        {detail ? <Txt variant="small">{detail}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: p.accent, false: p.rule }} />
    </View>
  );
}

/** A set of things to show on a share card, as chips: tap to add or take one off. */
export function ShareChips<K extends string>({
  label,
  hint,
  options,
  selected,
  onToggle,
}: {
  label: string;
  hint?: string;
  options: { key: K; label: string; disabled?: boolean }[];
  selected: readonly K[];
  onToggle: (key: K) => void;
}) {
  const p = usePalette();
  return (
    <View style={{ gap: Space.sm }}>
      <View style={styles.chipsHead}>
        <Txt variant="bodyStrong" style={{ flex: 1 }}>
          {label}
        </Txt>
        {hint ? <Txt variant="small">{hint}</Txt> : null}
      </View>
      <View style={styles.chips}>
        {options.map((o) => {
          const on = selected.includes(o.key);
          const off = !!o.disabled && !on;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: off }}
              accessibilityLabel={o.label}
              disabled={off}
              onPress={() => onToggle(o.key)}
              hitSlop={4}
              style={({ pressed }) => [
                styles.chip,
                {
                  borderColor: on ? p.gain : p.rule,
                  backgroundColor: on ? alpha(p.gain, 0.16) : pressed ? p.raised : 'transparent',
                  opacity: off ? 0.4 : 1,
                },
              ]}>
              <Text style={[styles.chipText, { color: on ? p.gain : p.ink }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheet: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.gutter,
    paddingTop: Space.lg,
    paddingBottom: Space.sm,
  },
  body: {
    paddingHorizontal: Space.gutter - Space.md,
    paddingBottom: Space.xl,
    alignItems: 'center',
  },
  frame: {
    padding: Space.md,
  },
  options: {
    alignSelf: 'stretch',
    paddingHorizontal: Space.md,
    paddingTop: Space.md,
    gap: Space.lg,
  },
  foot: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.md,
    gap: Space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  copy: {
    alignSelf: 'center',
    paddingVertical: Space.xs,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  chipsHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  chip: {
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Space.md,
    paddingVertical: 7,
  },
  chipText: {
    fontFamily: Font.bodyMedium,
    fontSize: Size.small,
  },
});
