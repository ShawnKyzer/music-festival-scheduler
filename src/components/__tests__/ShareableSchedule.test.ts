import React from 'react';
import type { Festival, ScheduleEntry } from '../../types';
import {
  MAX_SHARE_IMAGE_HEIGHT_PX,
  MAX_SHARE_SHOWS,
  getShareLayoutWidth,
} from '../../utils/shareImage';

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useMemo: <T,>(fn: () => T) => fn(),
  };
});

jest.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  PixelRatio: { get: () => 3 },
  StyleSheet: {
    create: <T extends Record<string, unknown>>(styles: T) => styles,
  },
}));

import { ShareableSchedule } from '../ShareableSchedule';

const TEST_FESTIVAL: Festival = {
  id: 1,
  slug: 'mad-cool-2026',
  name: 'Mad Cool Festival 2026',
  venue: 'Iberdrola Music',
  city: 'Madrid',
  startDate: '2026-07-08',
  endDate: '2026-07-11',
};

interface ElementNode {
  type: unknown;
  props: Record<string, unknown>;
}

function collectElements(node: unknown, out: ElementNode[] = []): ElementNode[] {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (React.isValidElement(node)) {
    const el = node as unknown as ElementNode;
    out.push(el);
    if (el.props && 'children' in el.props) {
      collectElements(el.props.children, out);
    }
  }
  return out;
}

function extractTextContent(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(extractTextContent).join('');
  }
  return '';
}

function renderShareableSchedule(
  props: React.ComponentProps<typeof ShareableSchedule>
): ElementNode {
  const renderFn = (
    ShareableSchedule as unknown as {
      render: (
        p: React.ComponentProps<typeof ShareableSchedule>,
        ref: null
      ) => ElementNode;
    }
  ).render;
  return renderFn(props, null);
}

describe('ShareableSchedule', () => {
  it('bounds content by height without independent overflow clipping and shows an accurate omission notice for long wrapped names', () => {
    const longArtist =
      'Extremely Long Collaborative Artist Name Featuring Orchestral Ensemble And Special Guests';
    const longStage =
      'Iberdrola Music Main Outdoor Amphitheater Stage North Pavilion Arena';

    const makeEntries = (dayOffset: number, count: number): ScheduleEntry[] =>
      Array.from({ length: count }, (_, idx) => ({
        id: dayOffset * 100 + idx + 1,
        showId: dayOffset * 100 + idx + 1,
        festivalId: 1,
        artist: `${longArtist} #${idx + 1}`,
        description: '',
        stageId: 1,
        stageName: longStage,
        stageLocation: 'North',
        startTime: `2026-07-0${8 + dayOffset}T20:00:00`,
        endTime: `2026-07-0${8 + dayOffset}T21:00:00`,
        addedAt: '2026-07-01T00:00:00',
      }));

    // 39 shows (< MAX_SHARE_SHOWS = 40), all with long wrapped artist & stage names
    const sections = [
      { title: 'Wednesday, July 8', data: makeEntries(0, 10) },
      { title: 'Thursday, July 9', data: makeEntries(1, 10) },
      { title: 'Friday, July 10', data: makeEntries(2, 10) },
      { title: 'Saturday, July 11', data: makeEntries(3, 9) },
    ];

    const root = renderShareableSchedule({
      festival: TEST_FESTIVAL,
      sections,
      pixelRatio: 3,
      maxShows: MAX_SHARE_SHOWS,
      maxHeightPx: MAX_SHARE_IMAGE_HEIGHT_PX,
    });

    // Container must lay out at 1080 / 3 dp and not rely on independent overflow clipping
    const containerStyle = root.props.style as Record<string, unknown>;
    expect(containerStyle.width).toBeCloseTo(getShareLayoutWidth(3), 5);
    expect(containerStyle.maxHeight).toBeUndefined();
    expect(containerStyle.overflow).toBeUndefined();

    const elements = collectElements(root);
    const textElements = elements.filter((el) => el.type === 'Text');
    const texts = textElements.map((el) => extractTextContent(el.props.children));

    // Every Text element must disable font scaling and have explicit line bounds
    for (const textEl of textElements) {
      expect(textEl.props.allowFontScaling).toBe(false);
      expect(typeof textEl.props.numberOfLines).toBe('number');
      expect(textEl.props.numberOfLines as number).toBeGreaterThanOrEqual(1);
      const style = textEl.props.style as Record<string, unknown>;
      expect(typeof style.lineHeight).toBe('number');
      expect(style.lineHeight as number).toBeGreaterThan(0);
    }

    // Count actually rendered show rows by matching artist text prefix
    const renderedArtistCount = texts.filter((t) =>
      t.startsWith(longArtist)
    ).length;
    expect(renderedArtistCount).toBeLessThan(39);
    expect(renderedArtistCount).toBeGreaterThan(0);

    // Omission banner must accurately report every excluded show and stay visible with the footer
    const expectedOmitted = 39 - renderedArtistCount;
    expect(texts).toContain(
      `+${expectedOmitted} more ${expectedOmitted === 1 ? 'show' : 'shows'} not shown`
    );
    expect(texts).toContain('Filter by day to share your full schedule');
    expect(texts).toContain('Shared from Festival Scheduler');
  });

  it('omits the truncation banner when all shows fit within both show and height limits', () => {
    const sections = [
      {
        title: 'Wednesday, July 8',
        data: [
          {
            id: 1,
            showId: 1,
            festivalId: 1,
            artist: 'Muse',
            description: '',
            stageId: 1,
            stageName: 'Main Stage',
            stageLocation: 'North',
            startTime: '2026-07-08T21:00:00',
            endTime: '2026-07-08T22:30:00',
            addedAt: '2026-07-01T00:00:00',
          },
        ],
      },
    ];

    const root = renderShareableSchedule({
      festival: TEST_FESTIVAL,
      sections,
      pixelRatio: 3,
    });

    const texts = collectElements(root)
      .filter((el) => el.type === 'Text')
      .map((el) => extractTextContent(el.props.children));

    expect(texts).toContain('Muse');
    expect(texts.some((t) => t.includes('not shown'))).toBe(false);
    expect(texts).toContain('Shared from Festival Scheduler');
  });
});
