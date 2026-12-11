import { useAuth } from '@/lib/auth';
import { isFileUrl, receiveFile } from '@/lib/incoming-file';
import { receiveInvite } from '@/lib/incoming-invite';
import { lockedOrLocking, useHeldLink } from '@/lib/lock';

/** The app route in a link: pnltracker://report?x → /report?x, https://site/report → /report. */
function routeIn(path: string): string {
  const web = /^https?:\/\/[^/?#]*(.*)$/i.exec(path);
  if (web) return web[1] || '/';
  const app = /^[a-z][\w+.-]*:\/\/(.*)$/i.exec(path);
  return app ? `/${app[1].replace(/^\/+/, '')}` : path;
}

/**
 * Every link that opens the app passes through here first (native only). A file opened with Lotling
 * from another app is a file:// or content:// link, not a route: it's kept for the import screen and
 * the app stays where it is (or starts on its home screen); the root layout then opens the import
 * screen, after sign-in if needed. Other links pass through unchanged.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  try {
    if (isFileUrl(path)) {
      receiveFile(path);
      return null;
    }
    // Locked: the screen waits until the app is unlocked (sign-in links go through: they show nothing).
    const route = routeIn(path);
    if (lockedOrLocking() && !route.startsWith('/auth-callback')) {
      useHeldLink.setState({ href: route });
      return null;
    }
    // Signed out, a buddy invite is kept: the sign-in screen takes its place (see incoming-invite.ts).
    if (!useAuth.getState().session) receiveInvite(path);
  } catch {
    // Never crash here: the link just goes through as it came.
  }
  return path;
}
