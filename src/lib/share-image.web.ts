import { toBlob } from 'html-to-image';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';

import type { ShareImageOptions, ShareResult } from './share-image';

/**
 * The web's version of share-image.ts: the view's page elements are drawn into a PNG (with the
 * app's fonts) at 3× for a sharp picture, then shared where the browser can share files (phones),
 * or downloaded where it can't (most desktops).
 */
export async function shareViewAsImage(view: RefObject<ViewInstance | null>, { fileName, title, message }: ShareImageOptions): Promise<ShareResult> {
  // On the web a View's ref is its page element.
  const node = view.current as unknown as HTMLElement | null;
  if (!node) throw new Error('The picture couldn’t be drawn.');
  const blob = await toBlob(node, { pixelRatio: 3 });
  if (!blob) throw new Error('The picture couldn’t be drawn.');

  const file = new File([blob], fileName, { type: 'image/png' });
  const data: ShareData = { files: [file], title, text: message };
  if (typeof navigator.canShare === 'function' && navigator.canShare(data)) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
      // Some browsers refuse a share they said they could do; fall back to a download.
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}
