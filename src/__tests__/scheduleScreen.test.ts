import React from 'react';
import { Colors } from '../constants/theme';
import type { Festival, ScheduleEntry } from '../types';

const mockGetSchedule = jest.fn<Promise<ScheduleEntry[]>, [number]>();
const mockRemoveFromSchedule = jest.fn<Promise<void>, [number]>();
let focusEffectCallback: (() => void) | null = null;

const stateValues: unknown[] = [];
let stateCursor = 0;

jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)) => {
      const idx = stateCursor++;
      if (!(idx in stateValues)) {
        stateValues[idx] = typeof initial === 'function' ? (initial as () => T)() : initial;
      }
      const setter = (next: T | ((prev: T) => T)) => {
        stateValues[idx] =
          typeof next === 'function'
            ? (next as (prev: T) => T)(stateValues[idx] as T)
            : next;
      };
      return [stateValues[idx] as T, setter];
    },
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    useMemo: <T,>(factory: () => T) => factory(),
    useEffect: () => {},
  };
});

jest.mock('react-native', () => {
  const actualReact = jest.requireActual<typeof import('react')>('react');
  const createHost = (name: string) => {
    const Component = (props: Record<string, unknown>) =>
      actualReact.createElement(name, props, props.children as React.ReactNode);
    Component.displayName = name;
    return Component;
  };

  return {
    View: createHost('View'),
    Text: createHost('Text'),
    Pressable: createHost('Pressable'),
    ActivityIndicator: createHost('ActivityIndicator'),
    SectionList: createHost('SectionList'),
    Linking: { openURL: jest.fn() },
    StyleSheet: {
      create: <T,>(styles: T) => styles,
    },
  };
});

jest.mock('@expo/vector-icons', () => {
  const actualReact = jest.requireActual<typeof import('react')>('react');
  return {
    Ionicons: (props: Record<string, unknown>) =>
      actualReact.createElement('Ionicons', props),
  };
});

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void) => {
    focusEffectCallback = cb;
  },
}));

const mockFestival: Festival = {
  id: 1,
  slug: 'mad-cool-2026',
  name: 'Mad Cool 2026',
  venue: 'Iberdrola Music',
  city: 'Madrid',
  startDate: '2026-07-08',
  endDate: '2026-07-11',
};

jest.mock('../context/FestivalContext', () => ({
  useFestival: () => ({ festival: mockFestival }),
}));

jest.mock('../db/queries', () => ({
  getSchedule: (festivalId: number) => mockGetSchedule(festivalId),
  removeFromSchedule: (showId: number) => mockRemoveFromSchedule(showId),
}));

jest.mock('../hooks/useShareSchedule', () => ({
  useShareSchedule: () => ({
    viewRef: { current: null },
    isCapturing: false,
    isSending: false,
    previewUri: null,
    previewVisible: false,
    capturePreview: jest.fn(),
    confirmShare: jest.fn(),
    cancelPreview: jest.fn(),
  }),
}));

jest.mock('../components/ShareableSchedule', () => ({
  ShareableSchedule: () => null,
}));

jest.mock('../components/SharePreviewModal', () => ({
  SharePreviewModal: () => null,
}));

import ScheduleScreen from '../../app/(tabs)/schedule';

function resetState() {
  stateValues.length = 0;
  stateCursor = 0;
  focusEffectCallback = null;
}

function renderScreen() {
  stateCursor = 0;
  return ScheduleScreen() as React.ReactElement<Record<string, unknown>>;
}

function findElement(
  node: React.ReactNode,
  predicate: (el: React.ReactElement<Record<string, unknown>>) => boolean
): React.ReactElement<Record<string, unknown>> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  const el = node as React.ReactElement<Record<string, unknown>>;
  if (predicate(el)) return el;
  return findElement(el.props?.children as React.ReactNode, predicate);
}

function collectText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (typeof node === 'object' && 'props' in node) {
    return collectText((node as React.ReactElement<{ children?: React.ReactNode }>).props.children);
  }
  return '';
}

function flattenStyle(style: unknown): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) {
    return style.reduce<Record<string, unknown>>(
      (acc, item) => ({ ...acc, ...flattenStyle(item) }),
      {}
    );
  }
  if (typeof style === 'object') return style as Record<string, unknown>;
  return {};
}

describe('ScheduleScreen overlap warnings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetState();
  });

  it('marks overlapping shows with a warning border and conflicting artist name, while leaving back-to-back and TBA shows unmarked', async () => {
    const entries: ScheduleEntry[] = [
      {
        id: 1,
        showId: 101,
        artist: 'WOLF ALICE',
        description: '',
        stageName: 'Stage 1',
        stageLocation: 'Main Area',
        startTime: '2026-07-08T20:20:00',
        endTime: '2026-07-08T22:00:00',
      },
      {
        id: 2,
        showId: 102,
        artist: 'FOO FIGHTERS',
        description: '',
        stageName: 'Stage 1',
        stageLocation: 'Main Area',
        startTime: '2026-07-08T22:00:00',
        endTime: '2026-07-09T00:30:00',
      },
      {
        id: 3,
        showId: 103,
        artist: 'MOBY',
        description: '',
        stageName: 'Stage 2',
        stageLocation: 'North Area',
        startTime: '2026-07-08T22:40:00',
        endTime: '2026-07-09T00:30:00',
      },
      {
        id: 4,
        showId: 104,
        artist: 'TBA ARTIST',
        description: '',
        stageName: null,
        stageLocation: null,
        startTime: null,
        endTime: null,
      },
    ];

    mockGetSchedule.mockResolvedValue(entries);

    renderScreen();
    expect(focusEffectCallback).not.toBeNull();
    focusEffectCallback!();
    await Promise.resolve();
    await Promise.resolve();

    const tree = renderScreen();
    const sectionList = findElement(
      tree,
      (el) => (el.type as { displayName?: string })?.displayName === 'SectionList'
    );
    expect(sectionList).not.toBeNull();

    const sections = sectionList!.props.sections as Array<{
      title: string;
      data: ScheduleEntry[];
    }>;
    const renderItem = sectionList!.props.renderItem as (info: {
      item: ScheduleEntry;
    }) => React.ReactElement<Record<string, unknown>>;

    const cardsByArtist = new Map<
      string,
      { text: string; borderColor: unknown }
    >();
    for (const section of sections) {
      for (const item of section.data) {
        const card = renderItem({ item });
        const style = flattenStyle(card.props.style);
        cardsByArtist.set(item.artist, {
          text: collectText(card),
          borderColor: style.borderColor,
        });
      }
    }

    // Back-to-back show (ends at 22:00 when FOO FIGHTERS starts): unmarked
    expect(cardsByArtist.get('WOLF ALICE')!.text).not.toContain('Overlaps with');
    expect(cardsByArtist.get('WOLF ALICE')!.borderColor).toBe(Colors.border);

    // Overlapping shows across midnight: both marked and name each other
    expect(cardsByArtist.get('FOO FIGHTERS')!.text).toContain('Overlaps with MOBY');
    expect(cardsByArtist.get('FOO FIGHTERS')!.borderColor).toBe(Colors.warning);

    expect(cardsByArtist.get('MOBY')!.text).toContain('Overlaps with FOO FIGHTERS');
    expect(cardsByArtist.get('MOBY')!.borderColor).toBe(Colors.warning);

    // Show without set times: unmarked
    expect(cardsByArtist.get('TBA ARTIST')!.text).not.toContain('Overlaps with');
    expect(cardsByArtist.get('TBA ARTIST')!.borderColor).toBe(Colors.border);
  });
});
