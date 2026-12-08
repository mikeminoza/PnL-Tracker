import { create } from 'zustand';

/**
 * A trade history file another app asked Lotling to open: "Open in" or the share sheet's app row on
 * iOS, "Open with" on Android. It arrives as a link (file:// on iOS, content:// on Android) rather
 * than a route, so src/app/+native-intent.tsx keeps it here, the root layout opens the import screen
 * once someone is signed in, and the import screen takes it.
 */
export const useIncomingFile = create<{ uri: string | null }>(() => ({ uri: null }));

export const isFileUrl = (url: string) => /^(file|content):\/\//i.test(url);

export function receiveFile(uri: string) {
  useIncomingFile.setState({ uri });
}

/** The waiting file, once: later calls get null until another one arrives. */
export function takeIncomingFile(): string | null {
  const { uri } = useIncomingFile.getState();
  if (uri) useIncomingFile.setState({ uri: null });
  return uri;
}
