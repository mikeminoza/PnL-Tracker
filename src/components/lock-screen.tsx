import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { authenticate, biometricSupport, useLock } from '@/lib/lock';
import { Font, Space, usePalette } from '@/lib/theme';

import { HelmetMark } from './brand-mark';
import { Button, Txt } from './ui';

/** Covers the whole app until the person unlocks with Face ID, fingerprint or the phone's passcode. */
export function LockScreen() {
  const p = usePalette();
  const [label, setLabel] = useState('Face ID');
  const [failed, setFailed] = useState(false);

  const unlock = async () => {
    setFailed(false);
    const ok = await authenticate('Unlock Lotling');
    if (ok) useLock.setState({ locked: false });
    else setFailed(true);
  };

  // Ask straight away when the lock screen appears.
  useEffect(() => {
    let cancelled = false;
    biometricSupport().then((s) => {
      if (cancelled) return;
      setLabel(s.label);
      // If the sensor was removed or reset, don't trap the person outside their own app.
      if (!s.available) {
        useLock.setState({ locked: false, enabled: false });
        return;
      }
      authenticate('Unlock Lotling').then((ok) => {
        if (cancelled) return;
        if (ok) useLock.setState({ locked: false });
        else setFailed(true);
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap, { backgroundColor: p.paper }]} accessibilityViewIsModal>
      {/* Decorative: hidden from screen readers on every platform. */}
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.mark}>
        <HelmetMark height={80} />
      </View>
      <Txt style={[styles.wordmark, { color: p.ink }]}>Lotling</Txt>
      <Txt variant="body" color={p.muted} style={styles.center}>
        Locked to keep your trades private.
      </Txt>
      {failed && (
        <Txt variant="small" color={p.loss} style={styles.center}>
          Didn’t unlock. Try again.
        </Txt>
      )}
      <Button label={`Unlock with ${label}`} onPress={unlock} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Space.gutter,
    gap: Space.md,
  },
  mark: {
    marginBottom: Space.xs,
  },
  wordmark: {
    fontFamily: Font.figures,
    fontSize: 44,
    lineHeight: 46,
  },
  center: {
    textAlign: 'center',
  },
  button: {
    alignSelf: 'stretch',
    marginTop: Space.lg,
  },
});
