import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Field, Input, Notice } from '@/components/form';
import { ScreenHeader } from '@/components/screen-header';
import { Button, Txt } from '@/components/ui';
import { requestPasswordReset } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { Space, usePalette } from '@/lib/theme';

function backToSignIn() {
  if (router.canGoBack()) router.back();
  else router.replace('/sign-in');
}

export default function ForgotPasswordScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emailError = email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim()) ? 'Enter a valid email address.' : undefined;
  const canSend = !!email.trim() && !emailError && !sending;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      await requestPasswordReset(email);
      setSentTo(email.trim());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: p.paper }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + Space.lg, paddingBottom: insets.bottom + Space.xxl }]}>
        <ScreenHeader title="Reset your password" onBack={backToSignIn} />
        <Txt variant="body" color={p.muted}>
          Enter the email you sign in with and we’ll send you a link to choose a new password.
        </Txt>

        <Field label="Email" error={emailError}>
          <Input
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              setSentTo(null);
            }}
            accessibilityLabel="Email"
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            autoFocus={!params.email}
            returnKeyType="send"
            onSubmitEditing={send}
          />
        </Field>

        <Notice message={error} />
        <Notice
          tone="info"
          message={
            sentTo
              ? `If ${sentTo} has an account, a reset link is on its way. Open it on this device. It can take a minute, so check spam too.`
              : null
          }
        />

        <Button
          label={sending ? 'Sending…' : sentTo ? 'Send the link again' : 'Send reset link'}
          kind={sentTo ? 'secondary' : 'primary'}
          onPress={send}
          disabled={!canSend}
        />
        <Button label="Back to sign in" kind="ghost" onPress={backToSignIn} />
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
