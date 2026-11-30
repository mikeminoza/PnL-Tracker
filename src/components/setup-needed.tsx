import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Font, Size, Space, usePalette } from '@/lib/theme';

import { Txt } from './ui';

const STEPS = [
  'Create a free project at supabase.com.',
  'Open its SQL editor and run the file in the supabase/migrations folder.',
  'Copy .env.example to .env.local and paste in the project URL and publishable key from Dashboard > Connect.',
  'Restart the dev server (npx expo start) so it picks up the new values.',
];

/** Developer-facing screen shown when the app has no Supabase project to talk to yet. */
export function SetupNeeded() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.paper }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + Space.xxl }]}>
      <Txt variant="h1">Connect Supabase</Txt>
      <Txt variant="body" color={p.muted}>
        Accounts and trades are stored in Supabase, and this build doesn’t have a project set up yet. These steps are in the README
        too.
      </Txt>
      {/* These steps really are a sequence, so they're numbered. */}
      {STEPS.map((step, i) => (
        <View key={i} style={styles.step}>
          <Txt style={[styles.num, { color: p.accent }]}>{i + 1}</Txt>
          <Txt variant="body" style={styles.flex}>
            {step}
          </Txt>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Space.gutter,
    gap: Space.lg,
    maxWidth: 520,
  },
  step: {
    flexDirection: 'row',
    gap: Space.md,
  },
  num: {
    fontFamily: Font.figures,
    fontSize: Size.h2,
    lineHeight: Size.h2,
    width: 20,
  },
  flex: {
    flex: 1,
  },
});
