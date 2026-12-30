/**
 * Sizing and truncation helpers for captured share-schedule images.
 *
 * react-native-view-shot@4.0.3 has two platform quirks that require care:
 * 1. Both `width` and `height` must be provided to `captureRef`, otherwise
 *    Android skips scaling (`ViewShot.java`) and iOS falls back to the view's
 *    bounds (`RNViewShot.mm`).
 * 2. Android interprets `width`/`height` as physical pixels (and allocates a
 *    full backing bitmap at the view's native pixel size before scaling),
 *    whereas iOS interprets `width`/`height` as points and multiplies them by
 *    the screen scale (`UIGraphicsBeginImageContextWithOptions(..., 0)`).
 *
 * Laying out `ShareableSchedule` at `1080 / pixelRatio` dp ensures the native
 * view itself is ~1080 physical pixels wide on any density (avoiding massive
 * 3x backing bitmaps on Android), and passing both platform-appropriate
 * dimensions to `captureRef` guarantees an exact 1080px physical width even on
 * fractional densities (e.g. 2.625x or 3.5x).
 */

export const SHARE_IMAGE_WIDTH_PX = 1080;

/**
 * Hard ceiling on captured image height in physical pixels.
 * At 1080px wide, 8192px tall is ~33.8 MiB as an uncompressed RGBA bitmap and
 * stays within standard mobile GPU max texture dimensions.
 */
export const MAX_SHARE_IMAGE_HEIGHT_PX = 8192;

/**
 * Maximum number of shows rendered in a single share image so very long
 * schedules stay readable and bounded in memory.
 */
export const MAX_SHARE_SHOWS = 40;

export interface ShareCaptureDimensions {
  /** Value to pass as `options.width` to `captureRef`. */
  width: number;
  /** Value to pass as `options.height` to `captureRef`. */
  height: number;
  /** Resulting image width in physical pixels. */
  physicalWidth: number;
  /** Resulting image height in physical pixels. */
  physicalHeight: number;
}

export interface ShareSection<T> {
  title: string;
  data: T[];
}

export interface LimitedShareSections<T> {
  sections: ShareSection<T>[];
  includedCount: number;
  omittedCount: number;
  totalCount: number;
}

export function normalizePixelRatio(pixelRatio: number): number {
  return Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
}

/** Scales a 1080px-canvas measurement into density-independent units (dp/pt). */
export function scaleShareDimension(px: number, pixelRatio: number): number {
  return px / normalizePixelRatio(pixelRatio);
}

/** Logical dp/pt width that renders as `targetWidthPx` physical pixels. */
export function getShareLayoutWidth(
  pixelRatio: number,
  targetWidthPx: number = SHARE_IMAGE_WIDTH_PX
): number {
  return scaleShareDimension(targetWidthPx, pixelRatio);
}

/** Logical dp/pt maxHeight that bounds the native view to `maxHeightPx` physical pixels. */
export function getShareMaxLayoutHeight(
  pixelRatio: number,
  maxHeightPx: number = MAX_SHARE_IMAGE_HEIGHT_PX
): number {
  return scaleShareDimension(maxHeightPx, pixelRatio);
}

/**
 * Computes `captureRef` width and height options from a view's measured layout
 * dimensions (in dp/pt) so the captured PNG is `targetWidthPx` physical pixels
 * wide and bounded to `maxHeightPx` physical pixels tall on every density.
 */
export function computeCaptureDimensions(params: {
  layoutWidth: number;
  layoutHeight: number;
  pixelRatio: number;
  platform: string;
  targetWidthPx?: number;
  maxHeightPx?: number;
}): ShareCaptureDimensions {
  const {
    layoutWidth,
    layoutHeight,
    pixelRatio,
    platform,
    targetWidthPx = SHARE_IMAGE_WIDTH_PX,
    maxHeightPx = MAX_SHARE_IMAGE_HEIGHT_PX,
  } = params;

  if (
    !Number.isFinite(layoutWidth) ||
    layoutWidth <= 0 ||
    !Number.isFinite(layoutHeight) ||
    layoutHeight <= 0
  ) {
    throw new Error(
      `Invalid share view layout dimensions: ${layoutWidth}x${layoutHeight}`
    );
  }

  const dpr = normalizePixelRatio(pixelRatio);
  const physicalWidth = Math.max(1, Math.round(targetWidthPx));
  const rawPhysicalHeight = Math.round(
    physicalWidth * (layoutHeight / layoutWidth)
  );
  const physicalHeight = Math.max(1, Math.min(rawPhysicalHeight, maxHeightPx));

  // iOS UIGraphicsBeginImageContextWithOptions(..., 0) multiplies point sizes
  // by the screen scale; Android Bitmap.createScaledBitmap uses raw pixels.
  if (platform === 'ios') {
    return {
      width: physicalWidth / dpr,
      height: physicalHeight / dpr,
      physicalWidth,
      physicalHeight,
    };
  }

  return {
    width: physicalWidth,
    height: physicalHeight,
    physicalWidth,
    physicalHeight,
  };
}

/**
 * Caps grouped schedule sections to at most `maxShows` entries, preserving
 * section order and omitting any trailing sections that would be empty.
 */
export function limitShareSections<T>(
  sections: ShareSection<T>[],
  maxShows: number = MAX_SHARE_SHOWS
): LimitedShareSections<T> {
  const limit = Math.max(0, Math.floor(maxShows));
  const totalCount = sections.reduce((sum, s) => sum + s.data.length, 0);

  const limited: ShareSection<T>[] = [];
  let includedCount = 0;

  for (const section of sections) {
    if (includedCount >= limit) break;
    const remaining = limit - includedCount;
    if (section.data.length === 0) continue;

    const slice = section.data.slice(0, remaining);
    limited.push({ title: section.title, data: slice });
    includedCount += slice.length;
  }

  return {
    sections: limited,
    includedCount,
    omittedCount: totalCount - includedCount,
    totalCount,
  };
}
