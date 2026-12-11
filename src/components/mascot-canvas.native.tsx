import type { SkPicture } from '@shopify/react-native-skia';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import type { Box } from './mascot-kit';
import { newPictureCache, recordPicture, type PictureCache } from './svg-picture';

/**
 * Phones play the mascot's moves from frames drawn ahead of time: each frame is recorded once as
 * a Skia picture, and while the move plays the UI thread picks the frame for its progress and
 * the GPU draws it. Nothing runs on the JS thread, React doesn't re-render, and nothing is
 * painted on the CPU. (The web draws vectors on the GPU anyway, and redraws its SVG instead:
 * mascot-canvas.tsx.)
 */

export const RECORDS = true;

export type Frame = SkPicture;

type SkiaModule = typeof import('@shopify/react-native-skia');

/** Skia, once loaded (see loadRecorder). */
let skia: SkiaModule | null = null;
let loading: Promise<boolean> | null = null;

/**
 * Loads Skia for recording, the first time a figure is about to move, rather than when the app
 * starts: importing it loads a large native library on the JS thread. A phone that never shows a
 * moving figure (animations off, or only still avatars on screen) never loads it. False if it
 * couldn't load, and the moves are drawn live instead.
 */
export function loadRecorder(): Promise<boolean> {
  loading ??= import('@shopify/react-native-skia').then(
    (module) => {
      skia = module;
      return true;
    },
    (error: unknown) => {
      if (__DEV__) console.warn('Couldn’t load Skia; drawing moves live instead.', error);
      return false;
    },
  );
  return loading;
}

/** Parsed paths and colours, shared by the frames of one recording. */
export const newFrameCache = (): PictureCache => newPictureCache();

/** One frame of `box` of the drawing. Throws if the drawing uses something the recorder can't draw, or before loadRecorder. */
export function recordFrame(node: ReactNode, box: Box, cache: PictureCache): Frame {
  if (!skia) throw new Error('Skia isn’t loaded yet');
  return recordPicture(skia.Skia, node, box, cache);
}

/** Shows the frame for `progress` (0 → 1, the first frame to the last), drawn `scale` points to a unit of the drawing. */
export function FrameLayer({ frames, progress, width, height, scale }: { frames: Frame[]; progress: SharedValue<number>; width: number; height: number; scale: number }) {
  const picture = useDerivedValue(() => {
    const last = frames.length - 1;
    return frames[Math.min(last, Math.max(0, Math.round(progress.get() * last)))];
  }, [frames]);
  // Frames exist only once Skia has loaded.
  if (!skia) return null;
  const { Canvas, Group, Picture } = skia;
  return (
    <Canvas style={[StyleSheet.absoluteFill, { width, height }]} pointerEvents="none">
      <Group transform={[{ scale }]}>
        <Picture picture={picture} />
      </Group>
    </Canvas>
  );
}
