import { useState, type ReactNode, type Ref } from 'react';
import { Platform, StyleSheet, TextInput, View, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle } from 'react-native';

import { Font, Space, alpha, usePalette } from '@/lib/theme';

import { openConfirm, type ConfirmRequest } from './confirm';
import { Txt } from './ui';

export function Field({
  label,
  hint,
  error,
  children,
  style,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  return (
    <View style={[styles.field, style]}>
      <View style={styles.labelRow}>
        <Txt variant="smallStrong">{label}</Txt>
        {hint ? <Txt variant="tiny">{hint}</Txt> : null}
      </View>
      {children}
      {error ? (
        <Txt variant="tiny" color={p.loss}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

export function Input({ style, ...props }: TextInputProps & { ref?: Ref<TextInputInstance> }) {
  const p = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={alpha(p.muted, 0.6)}
      {...props}
      onFocus={(e) => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      style={[
        styles.input,
        { backgroundColor: p.surface, color: p.ink, borderColor: focused ? p.accent : p.rule },
        // The accent border is the focus indicator, so drop the browser's default outline.
        Platform.OS === 'web' && { outlineWidth: 0 },
        style,
      ]}
    />
  );
}

/** A message box for errors (or neutral notices) that sit above a form's main button. */
export function Notice({ message, tone = 'error' }: { message: string | null; tone?: 'error' | 'info' }) {
  const p = usePalette();
  if (!message) return null;
  const color = tone === 'error' ? p.loss : p.gain;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: alpha(color, 0.1), borderColor: alpha(color, 0.35) }]}>
      <Txt variant="small" color={tone === 'error' ? p.loss : p.ink}>
        {message}
      </Txt>
    </View>
  );
}

/** Asks before something that can't be undone, in the app's own dialog (see ConfirmHost). */
export function confirmAction(request: ConfirmRequest) {
  openConfirm(request);
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Space.md,
    fontFamily: Font.bodyMedium,
    fontSize: 17,
  },
  notice: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Space.md,
    paddingVertical: Space.sm + 2,
  },
});
