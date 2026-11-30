import { StyleSheet, View } from 'react-native';

import { Space, usePalette } from '@/lib/theme';

import { ChevronIcon, CloseIcon } from './icons';
import { IconButton, Txt } from './ui';

/** Title row for full-screen forms, with a round back or close button like the reference header. */
export function ScreenHeader({
  title,
  onBack,
  onClose,
  closeLabel = 'Close',
}: {
  title: string;
  onBack?: () => void;
  onClose?: () => void;
  closeLabel?: string;
}) {
  const p = usePalette();
  return (
    <View style={styles.row}>
      {onBack && (
        <IconButton onPress={onBack} label="Back">
          <ChevronIcon color={p.ink} direction="left" />
        </IconButton>
      )}
      <Txt variant="h2" accessibilityRole="header" style={styles.title}>
        {title}
      </Txt>
      {onClose && (
        <IconButton onPress={onClose} label={closeLabel}>
          <CloseIcon color={p.ink} size={20} />
        </IconButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingBottom: Space.sm,
  },
  title: {
    flex: 1,
  },
});
