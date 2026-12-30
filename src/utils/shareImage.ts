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

/**
 * Shared 1080px-canvas layout metrics used by both `ShareableSchedule` and the
 * height-bounded truncation logic in `limitShareSections`, guaranteeing the
 * rendered view never silently clips rows, the omission banner, or the footer.
 */
export const SHARE_LAYOUT = {
  containerPadding: 48,
  headerMarginBottom: 40,
  headerTitleFontSize: 56,
  headerTitleLineHeight: 68,
  headerTitleLetterSpacing: 4,
  headerTitleMaxLines: 2,
  headerSubtitleFontSize: 28,
  headerSubtitleLineHeight: 36,
  headerSubtitleMarginTop: 8,
  headerSubtitleMaxLines: 2,
  headerDayFontSize: 32,
  headerDayLineHeight: 40,
  headerDayMarginTop: 16,
  headerDayMaxLines: 1,
  headerDividerHeight: 4,
  headerDividerMarginTop: 24,
  headerLabelFontSize: 24,
  headerLabelLineHeight: 32,
  headerLabelLetterSpacing: 2,
  headerLabelMarginTop: 20,
  headerLabelMaxLines: 1,
  sectionMarginBottom: 32,
  sectionTitleFontSize: 28,
  sectionTitleLineHeight: 36,
  sectionTitleMarginBottom: 16,
  sectionTitlePaddingBottom: 8,
  sectionTitleBorderBottomWidth: 2,
  sectionTitleMaxLines: 2,
  showRowPadding: 20,
  showRowBorderWidth: 1,
  showRowMarginBottom: 12,
  timeColumnWidth: 120,
  timeColumnMarginRight: 20,
  timeTextFontSize: 22,
  timeTextLineHeight: 28,
  timeDividerFontSize: 16,
  timeDividerLineHeight: 20,
  timeDividerMarginVertical: 2,
  artistFontSize: 26,
  artistLineHeight: 34,
  artistMarginBottom: 4,
  artistMaxLines: 3,
  stageFontSize: 20,
  stageLineHeight: 26,
  stageMaxLines: 2,
  truncationPaddingVertical: 20,
  truncationPaddingHorizontal: 24,
  truncationMarginBottom: 16,
  truncationBorderWidth: 1,
  truncationTextFontSize: 24,
  truncationTextLineHeight: 32,
  truncationTextMaxLines: 1,
  truncationSubtextFontSize: 20,
  truncationSubtextLineHeight: 28,
  truncationSubtextMarginTop: 6,
  truncationSubtextMaxLines: 2,
  footerMarginTop: 32,
  footerPaddingTop: 24,
  footerDividerHeight: 3,
  footerDividerMarginBottom: 16,
  footerTextFontSize: 18,
  footerTextLineHeight: 24,
  footerTextMaxLines: 1,
  // Conservative safety buffers to absorb sub-pixel Yoga rounding across densities
  heightSafetyBufferPx: 64,
  sectionRoundingBufferPx: 4,
  rowRoundingBufferPx: 4,
} as const;

const CONTENT_WIDTH_PX =
  SHARE_IMAGE_WIDTH_PX - SHARE_LAYOUT.containerPadding * 2;
const SHOW_DETAILS_WIDTH_PX =
  CONTENT_WIDTH_PX -
  SHARE_LAYOUT.showRowPadding * 2 -
  SHARE_LAYOUT.showRowBorderWidth * 2 -
  SHARE_LAYOUT.timeColumnWidth -
  SHARE_LAYOUT.timeColumnMarginRight;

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

export interface ShareShowText {
  artist: string;
  stageName?: string | null;
  startTime?: string | null;
}

export interface LimitShareSectionsOptions<T> {
  maxShows?: number;
  maxHeightPx?: number;
  headerTitle?: string;
  headerSubtitle?: string;
  dayLabel?: string | null;
  canFilterByDay?: boolean;
  getShowText?: (item: T) => ShareShowText;
}

export interface LimitedShareSections<T> {
  sections: ShareSection<T>[];
  includedCount: number;
  omittedCount: number;
  totalCount: number;
  /** Conservative upper-bound rendered height in 1080px-canvas physical pixels. */
  estimatedHeightPx: number;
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
 * Conservatively estimates how many lines a string can occupy inside a box of
 * `containerWidthPx` at `fontSizePx`, capped at `maxLines`. Uses a generous
 * per-character advance (`1.1 * fontSizePx + letterSpacingPx`) so greedy word
 * wrapping never underestimates actual wrapped lines on Android or iOS.
 */
export function estimateWrappedLineCount(
  text: string,
  containerWidthPx: number,
  fontSizePx: number,
  maxLines: number,
  letterSpacingPx: number = 0
): number {
  if (maxLines <= 1) return 1;
  const trimmed = text.trim();
  if (trimmed.length === 0) return 1;

  const charWidthPx = fontSizePx * 1.1 + letterSpacingPx;
  const maxCharsPerLine = Math.max(1, Math.floor(containerWidthPx / charWidthPx));

  const paragraphs = text.split(/\r?\n/);
  let totalLines = 0;

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      totalLines += 1;
    } else {
      let lineChars = 0;
      let paraLines = 1;

      for (const word of words) {
        if (lineChars === 0) {
          if (word.length <= maxCharsPerLine) {
            lineChars = word.length;
          } else {
            paraLines += Math.ceil(word.length / maxCharsPerLine) - 1;
            const rem = word.length % maxCharsPerLine;
            lineChars = rem === 0 ? maxCharsPerLine : rem;
          }
        } else if (lineChars + 1 + word.length <= maxCharsPerLine) {
          lineChars += 1 + word.length;
        } else {
          paraLines += 1;
          if (word.length <= maxCharsPerLine) {
            lineChars = word.length;
          } else {
            paraLines += Math.ceil(word.length / maxCharsPerLine) - 1;
            const rem = word.length % maxCharsPerLine;
            lineChars = rem === 0 ? maxCharsPerLine : rem;
          }
        }
      }

      totalLines += paraLines;
    }

    if (totalLines >= maxLines) return maxLines;
  }

  return Math.min(maxLines, Math.max(1, totalLines));
}

function estimateHeaderHeightPx(options: {
  headerTitle?: string;
  headerSubtitle?: string;
  dayLabel?: string | null;
}): number {
  const titleLines =
    options.headerTitle !== undefined
      ? estimateWrappedLineCount(
          options.headerTitle,
          CONTENT_WIDTH_PX,
          SHARE_LAYOUT.headerTitleFontSize,
          SHARE_LAYOUT.headerTitleMaxLines,
          SHARE_LAYOUT.headerTitleLetterSpacing
        )
      : SHARE_LAYOUT.headerTitleMaxLines;

  const subtitleLines =
    options.headerSubtitle !== undefined
      ? estimateWrappedLineCount(
          options.headerSubtitle,
          CONTENT_WIDTH_PX,
          SHARE_LAYOUT.headerSubtitleFontSize,
          SHARE_LAYOUT.headerSubtitleMaxLines
        )
      : SHARE_LAYOUT.headerSubtitleMaxLines;

  const hasDayLabel =
    options.dayLabel !== undefined ? Boolean(options.dayLabel) : true;

  return (
    titleLines * SHARE_LAYOUT.headerTitleLineHeight +
    SHARE_LAYOUT.headerSubtitleMarginTop +
    subtitleLines * SHARE_LAYOUT.headerSubtitleLineHeight +
    (hasDayLabel
      ? SHARE_LAYOUT.headerDayMarginTop +
        SHARE_LAYOUT.headerDayMaxLines * SHARE_LAYOUT.headerDayLineHeight
      : 0) +
    SHARE_LAYOUT.headerDividerMarginTop +
    SHARE_LAYOUT.headerDividerHeight +
    SHARE_LAYOUT.headerLabelMarginTop +
    SHARE_LAYOUT.headerLabelMaxLines * SHARE_LAYOUT.headerLabelLineHeight +
    SHARE_LAYOUT.headerMarginBottom
  );
}

function estimateTruncationBannerHeightPx(canFilterByDay: boolean): number {
  return (
    SHARE_LAYOUT.truncationPaddingVertical * 2 +
    SHARE_LAYOUT.truncationBorderWidth * 2 +
    SHARE_LAYOUT.truncationMarginBottom +
    SHARE_LAYOUT.truncationTextMaxLines * SHARE_LAYOUT.truncationTextLineHeight +
    (canFilterByDay
      ? SHARE_LAYOUT.truncationSubtextMarginTop +
        SHARE_LAYOUT.truncationSubtextMaxLines *
          SHARE_LAYOUT.truncationSubtextLineHeight
      : 0)
  );
}

function estimateFooterHeightPx(): number {
  return (
    SHARE_LAYOUT.footerMarginTop +
    SHARE_LAYOUT.footerPaddingTop +
    SHARE_LAYOUT.footerDividerHeight +
    SHARE_LAYOUT.footerDividerMarginBottom +
    SHARE_LAYOUT.footerTextMaxLines * SHARE_LAYOUT.footerTextLineHeight
  );
}

function estimateSectionHeaderHeightPx(title: string): number {
  const titleLines = estimateWrappedLineCount(
    title,
    CONTENT_WIDTH_PX,
    SHARE_LAYOUT.sectionTitleFontSize,
    SHARE_LAYOUT.sectionTitleMaxLines
  );

  return (
    titleLines * SHARE_LAYOUT.sectionTitleLineHeight +
    SHARE_LAYOUT.sectionTitlePaddingBottom +
    SHARE_LAYOUT.sectionTitleBorderBottomWidth +
    SHARE_LAYOUT.sectionTitleMarginBottom +
    SHARE_LAYOUT.sectionMarginBottom +
    SHARE_LAYOUT.sectionRoundingBufferPx
  );
}

/**
 * Estimates the upper-bound vertical height (in 1080px-canvas pixels) of a
 * single schedule row, accounting for wrapped artist and stage names.
 */
export function estimateShowRowHeightPx(show: ShareShowText): number {
  const artistLines = estimateWrappedLineCount(
    show.artist,
    SHOW_DETAILS_WIDTH_PX,
    SHARE_LAYOUT.artistFontSize,
    SHARE_LAYOUT.artistMaxLines
  );
  const stageLines = estimateWrappedLineCount(
    show.stageName ?? 'Stage TBA',
    SHOW_DETAILS_WIDTH_PX,
    SHARE_LAYOUT.stageFontSize,
    SHARE_LAYOUT.stageMaxLines
  );

  const detailsHeight =
    artistLines * SHARE_LAYOUT.artistLineHeight +
    SHARE_LAYOUT.artistMarginBottom +
    stageLines * SHARE_LAYOUT.stageLineHeight;

  const timeHeight = show.startTime
    ? SHARE_LAYOUT.timeTextLineHeight * 2 +
      SHARE_LAYOUT.timeDividerLineHeight +
      SHARE_LAYOUT.timeDividerMarginVertical * 2
    : SHARE_LAYOUT.timeTextLineHeight;

  return (
    SHARE_LAYOUT.showRowPadding * 2 +
    SHARE_LAYOUT.showRowBorderWidth * 2 +
    Math.max(detailsHeight, timeHeight) +
    SHARE_LAYOUT.showRowMarginBottom +
    SHARE_LAYOUT.rowRoundingBufferPx
  );
}

function extractShowText<T>(
  item: T,
  getShowText?: (item: T) => ShareShowText
): ShareShowText {
  if (getShowText) return getShowText(item);
  if (typeof item === 'object' && item !== null && 'artist' in item) {
    const candidate = item as {
      artist?: unknown;
      stageName?: unknown;
      startTime?: unknown;
    };
    return {
      artist: typeof candidate.artist === 'string' ? candidate.artist : '',
      stageName:
        typeof candidate.stageName === 'string' ? candidate.stageName : null,
      startTime:
        typeof candidate.startTime === 'string' ? candidate.startTime : null,
    };
  }
  return {
    artist: String(item ?? ''),
    stageName: null,
    // Assume timed row conservatively when caller passes non-ScheduleEntry items
    startTime: '12:00',
  };
}

/**
 * Caps grouped schedule sections by both `maxShows` and `maxHeightPx`,
 * preserving section order, dropping trailing empty sections, and reserving
 * space for the omission banner whenever any show is excluded so neither rows,
 * the omission notice, nor the footer are clipped.
 */
export function limitShareSections<T>(
  sections: ShareSection<T>[],
  maxShowsOrOptions: number | LimitShareSectionsOptions<T> = MAX_SHARE_SHOWS
): LimitedShareSections<T> {
  const options: LimitShareSectionsOptions<T> =
    typeof maxShowsOrOptions === 'number'
      ? { maxShows: maxShowsOrOptions }
      : maxShowsOrOptions;

  const limit = Math.max(0, Math.floor(options.maxShows ?? MAX_SHARE_SHOWS));
  const maxHeightPx =
    options.maxHeightPx !== undefined &&
    Number.isFinite(options.maxHeightPx) &&
    options.maxHeightPx > 0
      ? options.maxHeightPx
      : MAX_SHARE_IMAGE_HEIGHT_PX;
  const canFilterByDay = options.canFilterByDay ?? sections.length > 1;

  const totalCount = sections.reduce((sum, s) => sum + s.data.length, 0);
  const baseChromeHeightPx =
    SHARE_LAYOUT.containerPadding * 2 +
    estimateHeaderHeightPx(options) +
    estimateFooterHeightPx() +
    SHARE_LAYOUT.heightSafetyBufferPx;

  if (totalCount === 0) {
    return {
      sections: [],
      includedCount: 0,
      omittedCount: 0,
      totalCount: 0,
      estimatedHeightPx: baseChromeHeightPx,
    };
  }

  const pack = (heightBudgetPx: number, showLimit: number) => {
    const limited: ShareSection<T>[] = [];
    let includedCount = 0;
    let usedHeightPx = 0;
    let heightExceeded = false;

    for (const section of sections) {
      if (includedCount >= showLimit || heightExceeded) break;
      if (section.data.length === 0) continue;

      const sectionOverheadPx = estimateSectionHeaderHeightPx(section.title);
      const picked: T[] = [];
      let sectionHeightPx = sectionOverheadPx;

      for (const item of section.data) {
        if (includedCount + picked.length >= showLimit) break;

        const rowHeightPx = estimateShowRowHeightPx(
          extractShowText(item, options.getShowText)
        );
        if (usedHeightPx + sectionHeightPx + rowHeightPx > heightBudgetPx) {
          heightExceeded = true;
          break;
        }

        picked.push(item);
        sectionHeightPx += rowHeightPx;
      }

      if (picked.length > 0) {
        limited.push({ title: section.title, data: picked });
        includedCount += picked.length;
        usedHeightPx += sectionHeightPx;
      }
    }

    return {
      sections: limited,
      includedCount,
      contentHeightPx: usedHeightPx,
    };
  };

  // First check whether every show fits without needing an omission banner.
  if (totalCount <= limit) {
    const fullBudgetPx = Math.max(0, maxHeightPx - baseChromeHeightPx);
    const fullPack = pack(fullBudgetPx, limit);
    if (fullPack.includedCount === totalCount) {
      return {
        sections: fullPack.sections,
        includedCount: totalCount,
        omittedCount: 0,
        totalCount,
        estimatedHeightPx: baseChromeHeightPx + fullPack.contentHeightPx,
      };
    }
  }

  // At least one show will be omitted; reserve space for the omission banner
  // so it and the footer remain fully visible within maxHeightPx.
  const bannerHeightPx = estimateTruncationBannerHeightPx(canFilterByDay);
  const truncatedBudgetPx = Math.max(
    0,
    maxHeightPx - baseChromeHeightPx - bannerHeightPx
  );
  const truncatedPack = pack(truncatedBudgetPx, limit);

  return {
    sections: truncatedPack.sections,
    includedCount: truncatedPack.includedCount,
    omittedCount: totalCount - truncatedPack.includedCount,
    totalCount,
    estimatedHeightPx:
      baseChromeHeightPx + bannerHeightPx + truncatedPack.contentHeightPx,
  };
}
