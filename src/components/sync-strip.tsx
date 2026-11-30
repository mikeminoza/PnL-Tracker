import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTrades } from '@/lib/store';
import { Space, alpha, usePalette } from '@/lib/theme';

import { Txt } from './ui';

/**
 * One line above the tab bar, shown only when something needs saying: changes
 * waiting to upload (and why), or a change the server refused.
 */
export function SyncStrip() {
  const p = usePalette();
  const pending = useTrades((s) => s.outbox.length);
  const syncState = useTrades((s) => s.syncState);
  const syncMessage = useTrades((s) => s.syncMessage);
  const rejected = useTrades((s) => s.rejected);

  if (rejected.length > 0) {
    const last = rejected[rejected.length - 1];
    return (
      <Strip color={p.loss}>
        <Txt variant="small" color={p.ink} style={styles.flex}>
          {rejected.length === 1 ? 'A change' : `${rejected.length} changes`} couldn’t be saved: {last.message}
        </Txt>
        <Action label="Dismiss" onPress={() => useTrades.getState().dismissRejected()} />
      </Strip>
    );
  }

  if (pending === 0) return null;

  const changes = `${pending} ${pending === 1 ? 'change' : 'changes'}`;
  let text: string;
  if (syncState === 'syncing') text = `Saving ${changes}…`;
  else if (syncState === 'offline') text = `Offline. ${changes} saved on this phone will upload when you’re back online.`;
  else text = `${changes} waiting to upload. ${syncMessage ?? ''}`.trim();

  return (
    <Strip color={syncState === 'error' ? p.loss : p.accent}>
      <Txt variant="small" color={p.ink} style={styles.flex} accessibilityLiveRegion="polite">
        {text}
      </Txt>
      {syncState !== 'syncing' && <Action label="Retry" onPress={() => void useTrades.getState().flush()} />}
    </Strip>
  );
}

function Strip({ color, children }: { color: string; children: ReactNode }) {
  return <View style={[styles.strip, { backgroundColor: alpha(color, 0.1), borderTopColor: alpha(color, 0.3) }]}>{children}</View>;
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8}>
      <Txt variant="smallStrong" color={p.accent}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.gutter,
    paddingVertical: Space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  flex: {
    flex: 1,
  },
});
