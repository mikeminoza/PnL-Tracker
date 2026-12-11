/** Turns Supabase and network errors into a sentence that tells the user what to do next. */
export function friendlyError(error: unknown): string {
  const message =
    typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error);
  const m = message.toLowerCase();

  if (m.includes('invalid login credentials')) return 'That email and password don’t match an account.';
  if (m.includes('user already registered')) return 'An account with this email already exists. Sign in instead.';
  if (m.includes('email not confirmed')) return 'Confirm your email first. The link is in your inbox.';
  if (m.includes('password should be at least')) return 'Use a password with at least 6 characters.';
  if (m.includes('unable to validate email') || m.includes('invalid email')) return 'Enter a valid email address.';
  if (m.includes('provider is not enabled')) return 'Google sign-in isn’t switched on for this Supabase project yet.';
  if (m.includes('email rate limit')) return 'Too many emails sent recently. Wait a while, then try again.';
  if (m.includes('rate limit') || m.includes('for security purposes, you can only request'))
    return 'Too many attempts. Wait a minute and try again.';
  if (m.includes('should be different from the old password')) return 'Choose a password you haven’t used for this account.';
  if (m.includes('reauthentication')) return 'For security, sign out, sign in again, then change your password.';
  if (m.includes('invalid or has expired') || m.includes('otp_expired'))
    return 'This link has expired or was already used. Request a new one.';
  if (m.includes('code verifier') || m.includes('didn’t include a sign-in code'))
    return 'Open the link on the phone or in the browser where you asked for it. If it was to confirm your email, that’s done: sign in.';
  if (m.includes('auth session missing')) return 'Your session has ended. Sign in again, or request a new reset link.';
  if (
    m.includes('does not exist') ||
    m.includes('could not find the') ||
    m.includes('schema cache')
  )
    return 'The database is missing the latest update. Run the newest file in supabase/migrations in the Supabase SQL editor.';
  if (m.includes('trades_user_external_id_key') || (m.includes('duplicate key') && m.includes('external')))
    return 'That MT5 trade is already in your account, so the copy wasn’t added.';
  if (m.includes('unknown sync key')) return 'That sync key isn’t valid any more. Create a new one in Account > Connect MetaTrader 5.';
  if (m.includes('violates check constraint') || m.includes('violates not-null constraint'))
    return 'The server didn’t accept one of the values, for example a note that’s too long or a negative price.';
  if (m.includes('failed to fetch') || m.includes('network request failed') || m.includes('network error'))
    return 'Can’t reach the server. Check your connection and try again.';
  if (m.includes('jwt') || m.includes('not signed in')) return 'Your session has expired. Sign in again.';
  return message || 'Something went wrong. Try again.';
}
