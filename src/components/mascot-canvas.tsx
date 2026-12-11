import type { ReactNode } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { Box } from './mascot-kit';
import type { PictureCache } from './svg-picture';

/**
 * On the web the mascot's moves redraw their SVG each frame: the browser draws vectors on the
 * GPU, so there's nothing to gain from recording frames, and Skia would need CanvasKit loaded.
 * Phones record them (mascot-canvas.native.tsx); both files export the same names.
 */

export const RECORDS: boolean = false;

/** A recorded frame. Never made on the web. */
export type Frame = { readonly recorded: never };

export const newFrameCache = (): PictureCache => ({ paths: new Map(), colors: new Map() });

/** Nothing to load: the web never records. */
export const loadRecorder = (): Promise<boolean> => Promise.resolve(false);

export function recordFrame(_node: ReactNode, _box: Box, _cache: PictureCache): Frame {
  throw new Error('Moves are not recorded on the web');
}

export function FrameLayer(_props: { frames: Frame[]; progress: SharedValue<number>; width: number; height: number; scale: number }): ReactNode {
  return null;
}
