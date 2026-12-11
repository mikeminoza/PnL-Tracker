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
 * in with the one-time code in the URL, then sends the user where the link meant:
 * a reset link opens "Choose a new password", anything else opens the app.
 */
export default function AuthCallback() {
  const p = usePalette();
  const url = Linking.useLinkingURL();
  const params = url ? parseAuthParams(url) : null;
  const linkError = params?.get('error_description') ?? params?.get('error') ?? null;
  const hasCode = !!params?.get('code');
  const [target, setTarget] = useState<Href | null>(null);

  useEffect(() => {
    if (!url || !hasCode || linkError) return;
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
  }, [url, hasCode, linkError]);

  // Expired or reused links. Supabase leaves out the link type here, so explain on the sign-in screen,
  // which also has "Forgot password?" for requesting a fresh reset link.
  if (linkError) return <Redirect href={{ pathname: '/sign-in', params: { notice: friendlyError(linkError) } }} />;
  // A link sent before sign-in links switched to one-time codes carries the session itself, which
  // is refused now: say so rather than opening the app as if nothing happened.
  if (params?.get('access_token')) {
    return <Redirect href={{ pathname: '/sign-in', params: { notice: friendlyError('Email link is invalid or has expired') } }} />;
  }
  if (!url || !hasCode) return <Redirect href="/" />;
  if (target) return <Redirect href={target} />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.paper }}>
      <ActivityIndicator color={p.accent} />
    </View>
  );
}
