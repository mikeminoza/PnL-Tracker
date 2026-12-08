import { isFileUrl, receiveFile } from '@/lib/incoming-file';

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
  } catch {
    // Never crash here: the link just goes through as it came.
  }
  return path;
}
