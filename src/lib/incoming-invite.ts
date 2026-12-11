import { Platform } from 'react-native';
import { create } from 'zustand';

/**
 * A buddy invite link opened while signed out. The buddy screen is behind sign-in, so the link
 * lands on the sign-in screen; the code is kept here and the root layout opens the buddy screen
 * with it once someone is signed in. That's usually the invited friend who just installed the app.
 */
export const useIncomingInvite = create<{ code: string | null }>(() => ({ code: null }));

/** The code in a buddy link (pnltracker://buddy?code=…, /buddy?code=…, https://…/buddy?code=…), or null. */
export function inviteCodeIn(url: string): string | null {
  const match = /(?:^|[/:])buddy\/?\?(?:[^#]*?&)?code=([^&#]+)/i.exec(url);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return null;
  }
}

export function receiveInvite(url: string) {
  const code = inviteCodeIn(url);
  if (code) useIncomingInvite.setState({ code });
}

/** The waiting code, once. */
export function takeIncomingInvite(): string | null {
  const { code } = useIncomingInvite.getState();
  if (code) useIncomingInvite.setState({ code: null });
  return code;
}

// On the web the link is the page's own address, which the sign-in redirect replaces.
if (Platform.OS === 'web' && typeof window !== 'undefined') receiveInvite(window.location.pathname + window.location.search);
