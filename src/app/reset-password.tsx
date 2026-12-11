import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Field, Input, Notice } from '@/components/form';
import { ScreenHeader } from '@/components/screen-header';
import { Button, Txt } from '@/components/ui';
import { parseAuthParams, updatePassword, useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { Space, usePalette } from '@/lib/theme';

/**
 * Two jobs: finishing a password reset (the user arrives signed in from the
 * email link) and changing the password from the Account tab. Signed out,
 * it explains why the link didn't work and offers a new one.
 */
export default function ResetPasswordScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const session = useAuth((s) => s.session);
  const linkProblem = useAuth((s) => s.linkProblem);
  // Fixed when the screen opens: saving the password clears the store's flag, but the wording shouldn't change.
  const [recovery] = useState(() => useAuth.getState().recovery);
  const params = useLocalSearchParams<{ error?: string }>();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const padding = { paddingTop: insets.top + Space.lg, paddingBottom: insets.bottom + Space.xxl };

  if (!session) {
    // An expired or reused link brings the user here without a session. On the web the reason is in the URL.
    // A link opened in another browser carries a code this one can't use.
    const reason =
      params.error ??
      (Platform.OS === 'web' && typeof window !== 'undefined' ? parseAuthParams(window.location.href).get('error_description') : null) ??
      (linkProblem === 'elsewhere' ? 'Open the reset link on the phone or in the browser where you asked for it, or request a new one.' : null);
    return (
      <ScrollView style={{ backgroundColor: p.paper }} contentContainerStyle={[styles.content, padding]}>
        <ScreenHeader title="This link didn’t work" />
        <Txt variant="body" color={p.muted}>
          {friendlyError(reason ?? 'Email link is invalid or has expired')}
        </Txt>
        <Button label="Request a new link" onPress={() => router.replace('/forgot-password')} />
        <Button label="Back to sign in" kind="ghost" onPress={() => router.replace('/sign-in')} />
      </ScrollView>
    );
  }

  const leave = () => {
    useAuth.setState({ recovery: false });
    if (!recovery && router.canGoBack()) router.back();
    else router.replace('/');
  };

  const tooShort = password.length > 0 && password.length < 6;
  const mismatch = confirm.length > 0 && confirm !== password;
  const canSave = password.length >= 6 && confirm === password && !saving && !done;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await updatePassword(password);
      setDone(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: p.paper }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, padding]}>
        <ScreenHeader
          title={recovery ? 'Choose a new password' : 'Change password'}
          onClose={done ? undefined : leave}
          closeLabel={recovery ? 'Skip for now' : 'Close without changing'}
        />
        <Txt variant="body" color={p.muted}>
          {recovery
            ? `You’re signed in from your reset link. Set a new password for ${session.user.email} to finish.`
            : `Set a new password for ${session.user.email}. You’ll use it the next time you sign in.`}
        </Txt>

        {!done && (
          <>
            <Field label="New password" hint="At least 6 characters" error={tooShort ? 'Use at least 6 characters.' : undefined}>
              <Input
                value={password}
                onChangeText={setPassword}
                accessibilityLabel="New password"
                placeholder="New password"
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                autoFocus
                returnKeyType="next"
              />
            </Field>
            <Field label="Confirm new password" error={mismatch ? 'The passwords don’t match.' : undefined}>
              <Input
                value={confirm}
                onChangeText={setConfirm}
                accessibilityLabel="Confirm new password"
                placeholder="Type it again"
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={save}
              />
            </Field>
          </>
        )}

        <Notice message={error} />
        <Notice tone="info" message={done ? 'Your password is updated.' : null} />

        {done ? (
          <Button label={recovery ? 'Go to my trades' : 'Done'} onPress={leave} />
        ) : (
          <Button label={saving ? 'Saving…' : 'Save new password'} onPress={save} disabled={!canSave} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Space.gutter,
    gap: Space.lg,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
});
