import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { RefObject } from 'react';
import { Platform, Share, type ViewInstance } from 'react-native';

/**
 * Shares a view as a picture: what's on screen is drawn into a PNG at the screen's full density
 * and handed to the share sheet. The web has its own version (share-image.web.ts).
 */

export type ShareResult = 'shared' | 'saved' | 'cancelled';

export interface ShareImageOptions {
  /** The file's name, e.g. "lotling-week-2026-12-07.png". */
  fileName: string;
  /** The share sheet's title. */
  title: string;
  /** Text to send with the picture, where the share sheet takes both (iOS and the web). */
  message?: string;
}

export async function shareViewAsImage(view: RefObject<ViewInstance | null>, { fileName, title, message }: ShareImageOptions): Promise<ShareResult> {
  // Skia loads when it's first needed, not with the app (see loadRecorder in mascot-canvas).
  const { ImageFormat, makeImageFromView } = await import('@shopify/react-native-skia');
  // Skia's typing predates React Native's element refs; it only needs something findNodeHandle takes.
  const image = await makeImageFromView(view as unknown as RefObject<number>);
  if (!image) throw new Error('The picture couldn’t be drawn.');
  const png = image.encodeToBytes(ImageFormat.PNG, 100);
  image.dispose();

  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(png);

  // iOS's share sheet takes the picture and a message together; Android's takes the file alone.
  if (Platform.OS === 'ios') {
    const result = await Share.share({ url: file.uri, message, title });
    return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
  }
  await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: title });
  return 'shared';
}
