import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Field, Input, Notice } from '@/components/form';
import { GoogleIcon } from '@/components/icons';
import { Button, Glow, Rule, Segmented, Txt } from '@/components/ui';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { Font, Space, usePalette } from '@/lib/theme';

type Mode = 'sign-in' | 'sign-up';

export default function SignInScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  // A link from an email that didn't work (expired, already used) lands here with an explanation.
  const params = useLocalSearchParams<{ notice?: string }>();
  const [error, setError] = useState<string | null>(params.notice ?? null);
  const [info, setInfo] = useState<string | null>(null);

  const emailError = email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim()) ? 'Enter a valid email address.' : undefined;
  const passwordError = mode === 'sign-up' && password && password.length < 6 ? 'Use at least 6 characters.' : undefined;
  const canSubmit = !!email.trim() && !!password && !emailError && !passwordError && busy === null;

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const submit = async () => {
    if (!canSubmit) return;
    setBusy('email');
    setError(null);
    setInfo(null);
    try {
      if (mode === 'sign-in') {
        await signInWithEmail(email, password);
        // The root layout switches to the app as soon as the session arrives.
      } else {
        const { needsConfirmation } = await signUpWithEmail(email, password);
        if (needsConfirmation) {
          setMode('sign-in');
          setPassword('');
          setInfo(`We sent a confirmation link to ${email.trim()}. Open it, then sign in here.`);
        }
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  const google = async () => {
    setBusy('google');
    setError(null);
    setInfo(null);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: p.paper }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + Space.xxl * 1.5, paddingBottom: insets.bottom + Space.xxl }]}>
        <Glow height={420} />
        <View style={styles.brand}>
          {/* Decorative: hidden from screen readers on every platform. */}
          <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Svg width={120} height={36} viewBox="0 0 120 36">
              <Path d="M2 30 L20 24 L34 27 L52 15 L66 19 L84 8 L98 12 L118 3" stroke={p.gain} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
          <Txt style={[styles.wordmark, { color: p.ink }]} accessibilityRole="header">
            PnL Tracker
          </Txt>
          <Txt variant="body" color={p.muted}>
            Log every trade. See what you really made.
          </Txt>
        </View>

        <Segmented
          options={[
            { key: 'sign-in', label: 'Sign in' },
            { key: 'sign-up', label: 'Create account' },
          ]}
          value={mode}
          onChange={switchMode}
        />

        <Field label="Email" error={emailError}>
          <Input
            value={email}
            onChangeText={setEmail}
            accessibilityLabel="Email"
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
          />
        </Field>
        <Field label="Password" hint={mode === 'sign-up' ? 'At least 6 characters' : undefined} error={passwordError}>
          <Input
            value={password}
            onChangeText={setPassword}
            accessibilityLabel="Password"
            placeholder={mode === 'sign-up' ? 'Choose a password' : 'Your password'}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
            textContentType={mode === 'sign-up' ? 'newPassword' : 'password'}
            returnKeyType="go"
            onSubmitEditing={submit}
          />
        </Field>
        {mode === 'sign-in' && (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} })}
            hitSlop={8}
            style={styles.forgot}>
            <Txt variant="smallStrong" color={p.accent}>
              Forgot password?
            </Txt>
          </Pressable>
        )}

        <Notice message={error} />
        <Notice message={info} tone="info" />

        <Button
          label={busy === 'email' ? (mode === 'sign-in' ? 'Signing in…' : 'Creating account…') : mode === 'sign-in' ? 'Sign in' : 'Create account'}
          onPress={submit}
          disabled={!canSubmit}
        />

        <View style={styles.divider}>
          <Rule style={styles.flex} />
          <Txt variant="small">or</Txt>
          <Rule style={styles.flex} />
        </View>

        <Button
          label={busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
          kind="secondary"
          icon={<GoogleIcon size={20} />}
          onPress={google}
          disabled={busy !== null}
        />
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
  brand: {
    gap: Space.xs,
    marginBottom: Space.lg,
  },
  wordmark: {
    fontFamily: Font.bodyBold,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -1.2,
    marginTop: Space.sm,
  },
  forgot: {
    alignSelf: 'flex-end',
    marginTop: -Space.sm,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
  },
  flex: {
    flex: 1,
  },
});
