import * as Linking from 'expo-linking';
import { Redirect, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { createSessionFromUrl, parseAuthParams, useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { usePalette } from '@/lib/theme';

/**
 * Landing route for links that come back from Supabase on native: Google
 * sign-in on Android, email confirmation and password reset links. It signs
 * in with the tokens in the URL, then sends the user where the link meant:
 * a reset link opens "Choose a new password", anything else opens the app.
 */
export default function AuthCallback() {
  const p = usePalette();
  const url = Linking.useLinkingURL();
  const params = url ? parseAuthParams(url) : null;
  const linkError = params?.get('error_description') ?? params?.get('error') ?? null;
  const hasTokens = !!params?.get('access_token');
  const [target, setTarget] = useState<Href | null>(null);

  useEffect(() => {
    if (!url || !hasTokens || linkError) return;
    let cancelled = false;
    createSessionFromUrl(url)
      .then(({ type }) => {
        if (cancelled) return;
        if (type === 'recovery') {
          useAuth.setState({ recovery: true });
          setTarget('/reset-password');
        } else {
          setTarget('/');
        }
      })
      .catch((e) => {
        if (!cancelled) setTarget({ pathname: '/sign-in', params: { notice: friendlyError(e) } });
      });
    return () => {
      cancelled = true;
    };
  }, [url, hasTokens, linkError]);

  // Expired or reused links. Supabase leaves out the link type here, so explain on the sign-in screen,
  // which also has "Forgot password?" for requesting a fresh reset link.
  if (linkError) return <Redirect href={{ pathname: '/sign-in', params: { notice: friendlyError(linkError) } }} />;
  if (!url || !hasTokens) return <Redirect href="/" />;
  if (target) return <Redirect href={target} />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.paper }}>
      <ActivityIndicator color={p.accent} />
    </View>
  );
}
