import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HelmetMark } from '@/components/brand-mark';
import { Credit } from '@/components/credit';
import { Field, Input, Notice } from '@/components/form';
import { GoogleIcon } from '@/components/icons';
import { Button, Glow, Rule, Segmented, Txt } from '@/components/ui';
import { pageLinkError, signInWithEmail, signInWithGoogle, signUpWithEmail, useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { Font, Space, usePalette } from '@/lib/theme';

type Mode = 'sign-in' | 'sign-up';

const LINK_ELSEWHERE =
  'That link only signs in on the phone or in the browser where you asked for it. If it was to confirm your email, that’s done: sign in below.';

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
  // On the web: why the link that opened the page didn't sign in. A confirmation link opened in another
  // browser confirms the email but can't sign in here. Hidden once the person does something else.
  const linkProblem = useAuth((s) => s.linkProblem);
  const [linkDismissed, setLinkDismissed] = useState(!!params.notice);
  const linkInfo = !linkDismissed && linkProblem === 'elsewhere' ? LINK_ELSEWHERE : null;
  const linkError = !linkDismissed && linkProblem === 'failed' ? friendlyError(pageLinkError ?? 'Email link is invalid or has expired') : null;

  const emailError = email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim()) ? 'Enter a valid email address.' : undefined;
  const passwordError = mode === 'sign-up' && password && password.length < 6 ? 'Use at least 6 characters.' : undefined;
  const canSubmit = !!email.trim() && !!password && !emailError && !passwordError && busy === null;

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setInfo(null);
    setLinkDismissed(true);
  };

  const submit = async () => {
    if (!canSubmit) return;
    setBusy('email');
    setError(null);
    setInfo(null);
    setLinkDismissed(true);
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
    setLinkDismissed(true);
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
        contentContainerStyle={[styles.content, { paddingTop: insets.top + Space.xxl * 1.5, paddingBottom: insets.bottom + Space.lg }]}>
        <Glow height={420} />
        <View style={styles.brand}>
          {/* Decorative: hidden from screen readers on every platform. */}
          <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <HelmetMark height={64} />
          </View>
          <Txt style={[styles.wordmark, { color: p.ink }]} accessibilityRole="header">
            Lotling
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

        <Notice message={error ?? linkError} />
        <Notice message={info ?? linkInfo} tone="info" />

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

        <Credit />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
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
