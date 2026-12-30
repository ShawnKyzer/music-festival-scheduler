import {
  SHARE_IMAGE_WIDTH_PX,
  MAX_SHARE_IMAGE_HEIGHT_PX,
  MAX_SHARE_SHOWS,
  normalizePixelRatio,
  scaleShareDimension,
  getShareLayoutWidth,
  getShareMaxLayoutHeight,
  computeCaptureDimensions,
  limitShareSections,
} from '../shareImage';

describe('shareImage density scaling', () => {
  it('lays out the share view so its native backing width is 1080 physical pixels on every density', () => {
    for (const dpr of [1, 1.5, 2, 2.625, 2.75, 3, 3.5, 4]) {
      const layoutWidth = getShareLayoutWidth(dpr);
      expect(layoutWidth * dpr).toBeCloseTo(SHARE_IMAGE_WIDTH_PX, 5);
    }
  });

  it('caps the logical maxHeight so the native view never exceeds MAX_SHARE_IMAGE_HEIGHT_PX physical pixels', () => {
    for (const dpr of [1, 2, 2.625, 3, 3.5]) {
      const maxHeight = getShareMaxLayoutHeight(dpr);
      expect(maxHeight * dpr).toBeCloseTo(MAX_SHARE_IMAGE_HEIGHT_PX, 5);
    }
  });

  it('falls back to pixel ratio 1 for invalid values', () => {
    expect(normalizePixelRatio(0)).toBe(1);
    expect(normalizePixelRatio(-3)).toBe(1);
    expect(normalizePixelRatio(Number.NaN)).toBe(1);
    expect(scaleShareDimension(48, 0)).toBe(48);
  });
});

describe('computeCaptureDimensions', () => {
  it('returns both width and height in physical pixels on Android across densities', () => {
    for (const dpr of [1, 2, 2.625, 3, 3.5]) {
      const layoutWidth = getShareLayoutWidth(dpr);
      const layoutHeight = 2400 / dpr; // 2400 physical px tall

      const dims = computeCaptureDimensions({
        layoutWidth,
        layoutHeight,
        pixelRatio: dpr,
        platform: 'android',
      });

      expect(dims.width).toBe(1080);
      expect(dims.height).toBe(2400);
      expect(dims.physicalWidth).toBe(1080);
      expect(dims.physicalHeight).toBe(2400);
    }
  });

  it('returns both width and height in points on iOS so screen-scale rendering outputs 1080 physical pixels wide', () => {
    for (const dpr of [1, 2, 3]) {
      const layoutWidth = getShareLayoutWidth(dpr);
      const layoutHeight = 2400 / dpr;

      const dims = computeCaptureDimensions({
        layoutWidth,
        layoutHeight,
        pixelRatio: dpr,
        platform: 'ios',
      });

      expect(dims.width * dpr).toBe(1080);
      expect(dims.height * dpr).toBe(2400);
      expect(dims.physicalWidth).toBe(1080);
      expect(dims.physicalHeight).toBe(2400);
    }
  });

  it('scales fractional-density views to exact 1080px physical width on Android', () => {
    // Even if native Yoga rounding produces a slightly different dp width
    const dims = computeCaptureDimensions({
      layoutWidth: 411,
      layoutHeight: 822,
      pixelRatio: 2.625,
      platform: 'android',
    });

    expect(dims.width).toBe(1080);
    expect(dims.height).toBe(2160);
  });

  it('caps physical height at MAX_SHARE_IMAGE_HEIGHT_PX to bound bitmap memory', () => {
    // Simulate an oversized 3x Android view (~20,000 physical px tall)
    const dims = computeCaptureDimensions({
      layoutWidth: 360,
      layoutHeight: 7000,
      pixelRatio: 3,
      platform: 'android',
    });

    expect(dims.width).toBe(1080);
    expect(dims.height).toBe(MAX_SHARE_IMAGE_HEIGHT_PX);
    expect(dims.physicalHeight).toBe(MAX_SHARE_IMAGE_HEIGHT_PX);
    // Uncompressed RGBA bitmap stays well below 40 MiB (vs ~90+ MiB at 3240px wide)
    const rgbaBytes = dims.physicalWidth * dims.physicalHeight * 4;
    expect(rgbaBytes).toBeLessThanOrEqual(1080 * MAX_SHARE_IMAGE_HEIGHT_PX * 4);
  });

  it('caps iOS point height so scaled physical height never exceeds MAX_SHARE_IMAGE_HEIGHT_PX', () => {
    const dims = computeCaptureDimensions({
      layoutWidth: 360,
      layoutHeight: 7000,
      pixelRatio: 3,
      platform: 'ios',
    });

    expect(dims.physicalWidth).toBe(1080);
    expect(dims.physicalHeight).toBe(MAX_SHARE_IMAGE_HEIGHT_PX);
    expect(dims.width * 3).toBeCloseTo(1080, 5);
    expect(dims.height * 3).toBeCloseTo(MAX_SHARE_IMAGE_HEIGHT_PX, 5);
  });

  it('throws when layout dimensions are zero, negative, or non-finite', () => {
    for (const [layoutWidth, layoutHeight] of [
      [0, 500],
      [360, 0],
      [-360, 500],
      [Number.NaN, 500],
    ]) {
      expect(() =>
        computeCaptureDimensions({
          layoutWidth,
          layoutHeight,
          pixelRatio: 3,
          platform: 'android',
        })
      ).toThrow(/Invalid share view layout dimensions/);
    }
  });
});

describe('limitShareSections', () => {
  const makeItems = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => `${prefix}-${i + 1}`);

  it('returns all sections unchanged when total shows are within the limit', () => {
    const input = [
      { title: 'Day 1', data: makeItems('d1', 10) },
      { title: 'Day 2', data: makeItems('d2', 15) },
    ];

    const result = limitShareSections(input, MAX_SHARE_SHOWS);
    expect(result.includedCount).toBe(25);
    expect(result.omittedCount).toBe(0);
    expect(result.totalCount).toBe(25);
    expect(result.sections).toEqual(input);
  });

  it('caps a large single-section schedule (e.g. 152 Primavera shows) to MAX_SHARE_SHOWS', () => {
    const input = [{ title: 'Set Time TBA', data: makeItems('artist', 152) }];

    const result = limitShareSections(input);
    expect(result.includedCount).toBe(MAX_SHARE_SHOWS);
    expect(result.omittedCount).toBe(152 - MAX_SHARE_SHOWS);
    expect(result.totalCount).toBe(152);
    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].data).toHaveLength(MAX_SHARE_SHOWS);
    expect(result.sections[0].data[0]).toBe('artist-1');
    expect(result.sections[0].data[MAX_SHARE_SHOWS - 1]).toBe(
      `artist-${MAX_SHARE_SHOWS}`
    );
  });

  it('truncates mid-section across multiple days and drops trailing empty sections', () => {
    const input = [
      { title: 'Wednesday', data: makeItems('wed', 20) },
      { title: 'Thursday', data: makeItems('thu', 25) },
      { title: 'Friday', data: makeItems('fri', 15) },
    ];

    const result = limitShareSections(input, 40);
    expect(result.includedCount).toBe(40);
    expect(result.omittedCount).toBe(20);
    expect(result.totalCount).toBe(60);
    expect(result.sections).toHaveLength(2);
    expect(result.sections[0]).toEqual({
      title: 'Wednesday',
      data: makeItems('wed', 20),
    });
    expect(result.sections[1]).toEqual({
      title: 'Thursday',
      data: makeItems('thu', 20),
    });
  });

  it('handles exact section boundary without adding an empty next section', () => {
    const input = [
      { title: 'Day 1', data: makeItems('d1', 20) },
      { title: 'Day 2', data: makeItems('d2', 20) },
      { title: 'Day 3', data: makeItems('d3', 10) },
    ];

    const result = limitShareSections(input, 40);
    expect(result.sections.map((s) => s.title)).toEqual(['Day 1', 'Day 2']);
    expect(result.includedCount).toBe(40);
    expect(result.omittedCount).toBe(10);
  });

  it('handles a zero limit cleanly', () => {
    const input = [{ title: 'Day 1', data: makeItems('d1', 5) }];
    const result = limitShareSections(input, 0);
    expect(result.sections).toEqual([]);
    expect(result.includedCount).toBe(0);
    expect(result.omittedCount).toBe(5);
    expect(result.totalCount).toBe(5);
  });
});
