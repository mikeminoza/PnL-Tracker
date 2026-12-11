import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Space, usePalette } from '@/lib/theme';

import { ChevronIcon, CloseIcon } from './icons';
import { IconButton, Txt } from './ui';

/**
 * Top padding for a screen shown as a modal. On iOS the sheet already starts below the status bar,
 * so adding the safe area's top would leave a gap; elsewhere the screen covers the status bar.
 */
export function useSheetTop(space: number = Space.lg): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'ios' ? space : insets.top + space;
}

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
