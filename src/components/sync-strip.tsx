import { useUpdates } from 'expo-updates';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useTrades } from '@/lib/store';
import { Space, alpha, usePalette } from '@/lib/theme';
import { restartIntoUpdate, updatesActive } from '@/lib/updates';

import { Txt } from './ui';

/**
 * One line above the tab bar, shown only when something needs saying: a change
 * the server refused, changes waiting to upload (and why), a refresh that
 * failed, or a new version of the app that has downloaded and needs a restart.
 * Sync comes first.
 */
export function SyncStrip() {
  const p = usePalette();
  const pending = useTrades((s) => s.outbox.length);
  const syncState = useTrades((s) => s.syncState);
  const syncMessage = useTrades((s) => s.syncMessage);
  const rejected = useTrades((s) => s.rejected);
  const userId = useAuth((s) => s.session?.user.id);
  // With nothing on screen yet, the tab itself says the first load failed.
  const shown = useTrades((s) => s.status === 'ready');
  const { isUpdatePending, isRestarting } = useUpdates();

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

  if (pending === 0) {
    // A download that failed while trades were already on screen (a pull-to-refresh, coming back
    // to the app). Offline is left to the offline popup.
    if (syncState === 'error' && shown && userId) {
      return (
        <Strip color={p.loss}>
          <Txt variant="small" color={p.ink} style={styles.flex} accessibilityLiveRegion="polite">
            {`Couldn’t refresh your trades. ${syncMessage ?? ''}`.trim()}
          </Txt>
          <Action label="Retry" onPress={() => void useTrades.getState().syncFor(userId, { full: true })} />
        </Strip>
      );
    }
    if (!updatesActive || !isUpdatePending || isRestarting) return null;
    return (
      <Strip color={p.accent}>
        <Txt variant="small" color={p.ink} style={styles.flex} accessibilityLiveRegion="polite">
          A new version of Lotling is ready.
        </Txt>
        <Action label="Restart" onPress={() => restartIntoUpdate(p.paper)} />
      </Strip>
    );
  }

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
