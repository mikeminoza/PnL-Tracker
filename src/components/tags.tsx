import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { addTag } from '@/lib/pnl';
import { Font, Size, Space, alpha, usePalette } from '@/lib/theme';

import { Input } from './form';
import { CloseIcon } from './icons';

export type TagKind = 'setup' | 'mistake';

/** Setups read in the accent colour, mistakes in the loss colour, so they're told apart at a glance. */
function useTagColor(kind: TagKind) {
  const p = usePalette();
  return kind === 'setup' ? p.tag : p.loss;
}

/** Small read-only tags for list rows. */
export function TagChips({ setups, mistakes }: { setups: string[]; mistakes: string[] }) {
  const setupColor = useTagColor('setup');
  const mistakeColor = useTagColor('mistake');
  if (setups.length === 0 && mistakes.length === 0) return null;
  return (
    <View style={styles.chipRow}>
      {setups.map((t) => (
        <Text key={`s-${t}`} numberOfLines={1} style={[styles.smallChip, { color: setupColor, backgroundColor: alpha(setupColor, 0.1) }]}>
          {t}
        </Text>
      ))}
      {mistakes.map((t) => (
        <Text key={`m-${t}`} numberOfLines={1} style={[styles.smallChip, { color: mistakeColor, backgroundColor: alpha(mistakeColor, 0.1) }]}>
          {t}
        </Text>
      ))}
    </View>
  );
}

/** A tag that's on or off with one tap, for tagging trades in the end-of-day review. */
export function TagToggle({ kind, tag, on, onPress }: { kind: TagKind; tag: string; on: boolean; onPress: () => void }) {
  const color = useTagColor(kind);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${kind === 'setup' ? 'Setup' : 'Mistake'}: ${tag}`}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          borderWidth: 1,
          borderColor: on ? color : alpha(color, 0.35),
          backgroundColor: on ? alpha(color, 0.2) : pressed ? alpha(color, 0.1) : 'transparent',
        },
      ]}>
      <Text style={[styles.chipText, { color }]}>{tag}</Text>
    </Pressable>
  );
}

/**
 * Pick or type tags. Tags already used on other trades show as suggestions,
 * most used first, so the same setup isn't spelled three different ways.
 */
export function TagInput({
  kind,
  value,
  onChange,
  suggestions,
  placeholder,
  accessibilityLabel,
  onTyping,
}: {
  kind: TagKind;
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions: string[];
  placeholder: string;
  accessibilityLabel: string;
  /** What's typed but not yet a tag, so a form can keep it when saved straight away. */
  onTyping?: (text: string) => void;
}) {
  const color = useTagColor(kind);
  const [text, setTextState] = useState('');
  const setText = (v: string) => {
    setTextState(v);
    onTyping?.(v);
  };

  const commit = (raw: string) => {
    const next = addTag(value, raw);
    if (next !== value) onChange(next);
    setText('');
  };

  const chosen = new Set(value.map((v) => v.toLowerCase()));
  const query = text.trim().toLowerCase();
  const offered = suggestions
    .filter((s) => !chosen.has(s.toLowerCase()) && (!query || s.toLowerCase().includes(query)))
    .slice(0, 8);

  return (
    <View style={styles.wrap}>
      {value.length > 0 && (
        <View style={styles.chipRow}>
          {value.map((tag) => (
            <Pressable
              key={tag}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${tag}`}
              onPress={() => onChange(value.filter((t) => t !== tag))}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={[styles.chip, { backgroundColor: alpha(color, 0.16), borderWidth: 1, borderColor: alpha(color, 0.35) }]}>
              <Text style={[styles.chipText, { color }]}>{tag}</Text>
              <CloseIcon color={color} size={14} strokeWidth={2.5} />
            </Pressable>
          ))}
        </View>
      )}
      {value.length < 10 && (
        <Input
          value={text}
          onChangeText={(v) => {
            // A comma finishes a tag, like most tag fields.
            if (v.endsWith(',')) commit(v.slice(0, -1));
            else setText(v);
          }}
          onSubmitEditing={() => commit(text)}
          onBlur={() => text.trim() && commit(text)}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder={placeholder}
          accessibilityLabel={accessibilityLabel}
          autoCapitalize="sentences"
          maxLength={30}
        />
      )}
      {offered.length > 0 && (
        <View style={styles.chipRow}>
          {offered.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              accessibilityLabel={`Add ${s}`}
              onPress={() => commit(s)}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              style={({ pressed }) => [
                styles.chip,
                { borderWidth: 1, borderColor: alpha(color, 0.4), backgroundColor: pressed ? alpha(color, 0.15) : 'transparent' },
              ]}>
              <Text style={[styles.chipText, { color }]}>+ {s}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Space.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 6,
    // Room between rows for each chip's taller touch area.
    rowGap: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: {
    fontFamily: Font.bodySemi,
    fontSize: Size.small,
  },
  smallChip: {
    fontFamily: Font.bodySemi,
    fontSize: Size.tiny,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1,
    overflow: 'hidden',
    maxWidth: 160,
  },
});
