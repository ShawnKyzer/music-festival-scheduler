import React from 'react';
import type { Festival, Show } from '../types';

const mockFestivalState: { festival: Festival } = {
  festival: {
    id: 2,
    slug: 'primavera-sound-2027',
    name: 'Primavera Sound 2027',
    venue: 'Parc del Fòrum',
    city: 'Barcelona',
    startDate: '2027-06-03',
    endDate: '2027-06-05',
  },
};

const mockGetFestivalDays = jest.fn<Promise<string[]>, [number]>();
const mockGetAllShows = jest.fn<Promise<Show[]>, [number]>();
const mockGetShowsByDay = jest.fn<Promise<Show[]>, [number, string]>();
const mockGetScheduledShowIds = jest.fn<Promise<Set<number>>, [number]>();
const mockAddToSchedule = jest.fn<Promise<void>, [number]>();
const mockRemoveFromSchedule = jest.fn<Promise<void>, [number]>();

// Minimal synchronous hook harness so we can drive LineupScreen state and effects in node.
const stateValues: unknown[] = [];
const effectDeps: Array<readonly unknown[] | undefined> = [];
const effectCleanups: Array<(() => void) | void> = [];
const pendingEffects: Array<{ idx: number; fn: () => void | (() => void) }> = [];
let stateCursor = 0;
let effectCursor = 0;

function resetHookState() {
  for (const cleanup of effectCleanups) {
    if (typeof cleanup === 'function') cleanup();
  }
  stateValues.length = 0;
  effectDeps.length = 0;
  effectCleanups.length = 0;
  pendingEffects.length = 0;
  stateCursor = 0;
  effectCursor = 0;
}

function depsChanged(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined) {
  if (!prev || !next || prev.length !== next.length) return true;
  return next.some((dep, i) => !Object.is(dep, prev[i]));
}

jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useState: <T,>(initial: T) => {
      const idx = stateCursor++;
      if (!(idx in stateValues)) {
        stateValues[idx] = initial;
      }
      const setter = (next: T | ((prev: T) => T)) => {
        stateValues[idx] =
          typeof next === 'function'
            ? (next as (prev: T) => T)(stateValues[idx] as T)
            : next;
      };
      return [stateValues[idx] as T, setter];
    },
    useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
      const idx = effectCursor++;
      if (depsChanged(effectDeps[idx], deps)) {
        effectDeps[idx] = deps;
        pendingEffects.push({ idx, fn });
      }
    },
    useMemo: <T,>(fn: () => T) => fn(),
    useRef: <T,>(initial: T) => {
      const idx = stateCursor++;
      if (!(idx in stateValues)) {
        stateValues[idx] = { current: initial };
      }
      return stateValues[idx] as { current: T };
    },
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

jest.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  FlatList: 'FlatList',
  ActivityIndicator: 'ActivityIndicator',
  Linking: { openURL: jest.fn() },
  StyleSheet: { create: <T,>(styles: T) => styles },
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: () => null,
}));

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    (jest.requireMock('react') as typeof import('react')).useEffect(effect, [effect]),
}));

jest.mock('../context/FestivalContext', () => ({
  useFestival: () => mockFestivalState,
}));

jest.mock('../db/queries', () => ({
  getFestivalDays: (festivalId: number) => mockGetFestivalDays(festivalId),
  getAllShows: (festivalId: number) => mockGetAllShows(festivalId),
  getShowsByDay: (festivalId: number, day: string) => mockGetShowsByDay(festivalId, day),
  getScheduledShowIds: (festivalId: number) => mockGetScheduledShowIds(festivalId),
  addToSchedule: (showId: number) => mockAddToSchedule(showId),
  removeFromSchedule: (showId: number) => mockRemoveFromSchedule(showId),
}));

import { SearchBar } from '../components/SearchBar';
import LineupScreen from '../../app/(tabs)/index';

type ElementNode = React.ReactElement<Record<string, unknown>>;

function isElement(node: unknown): node is ElementNode {
  return React.isValidElement(node);
}

function findAll(
  node: React.ReactNode,
  predicate: (el: ElementNode) => boolean
): ElementNode[] {
  const results: ElementNode[] = [];
  const visit = (current: unknown): void => {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!isElement(current)) return;
    if (predicate(current)) {
      results.push(current);
    }
    if (typeof current.type === 'function') {
      const rendered = (current.type as (props: Record<string, unknown>) => React.ReactNode)(
        current.props
      );
      visit(rendered);
      return;
    }
    visit(current.props.children);
    if (current.props.ListEmptyComponent) {
      visit(current.props.ListEmptyComponent);
    }
  };
  visit(node);
  return results;
}

function extractText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (!isElement(node)) return '';
  return extractText(node.props.children as React.ReactNode);
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

async function renderLineup(): Promise<ElementNode> {
  stateCursor = 0;
  effectCursor = 0;
  const tree = LineupScreen() as ElementNode;
  const effectsToRun = pendingEffects.splice(0, pendingEffects.length);
  for (const { idx, fn } of effectsToRun) {
    if (typeof effectCleanups[idx] === 'function') {
      effectCleanups[idx]!();
    }
    effectCleanups[idx] = fn();
  }
  await flushPromises();
  if (effectsToRun.length > 0) {
    stateCursor = 0;
    effectCursor = 0;
    return LineupScreen() as ElementNode;
  }
  return tree;
}

function makeShow(id: number, artist: string, startTime: string | null = null): Show {
  return {
    id,
    artist,
    description: '',
    stageId: startTime ? 1 : null,
    stageName: startTime ? 'Main Stage' : null,
    stageLocation: startTime ? 'North' : null,
    startTime,
    endTime: startTime,
  };
}

describe('SearchBar', () => {
  it('hides the clear button when value is empty', () => {
    const onChangeText = jest.fn();
    const tree = SearchBar({ value: '', onChangeText });

    const inputs = findAll(tree, (el) => el.type === 'TextInput');
    expect(inputs).toHaveLength(1);
    expect(inputs[0].props.placeholder).toBe('Search artists...');

    const clearButtons = findAll(tree, (el) => el.props.accessibilityLabel === 'Clear search');
    expect(clearButtons).toHaveLength(0);
  });

  it('shows the clear button when value is non-empty and clears in one tap', () => {
    const onChangeText = jest.fn();
    const tree = SearchBar({ value: 'adela', onChangeText });

    const clearButtons = findAll(tree, (el) => el.props.accessibilityLabel === 'Clear search');
    expect(clearButtons).toHaveLength(1);

    (clearButtons[0].props.onPress as () => void)();
    expect(onChangeText).toHaveBeenCalledTimes(1);
    expect(onChangeText).toHaveBeenCalledWith('');
  });
});

describe('LineupScreen artist search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetHookState();
    mockGetScheduledShowIds.mockResolvedValue(new Set());
  });

  it('filters artists ignoring case and accents, updates TBA count, and clears in one tap', async () => {
    mockFestivalState.festival = {
      id: 2,
      slug: 'primavera-sound-2027',
      name: 'Primavera Sound 2027',
      venue: 'Parc del Fòrum',
      city: 'Barcelona',
      startDate: '2027-06-03',
      endDate: '2027-06-05',
    };
    const shows = [
      makeShow(1, 'ADÉLA'),
      makeShow(2, 'Alcalá Norte'),
      makeShow(3, 'Turnstile'),
    ];
    mockGetFestivalDays.mockResolvedValue([]);
    mockGetAllShows.mockResolvedValue(shows);

    let tree = await renderLineup();

    // Initially shows all 3 artists
    let list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect((list.props.data as Show[]).map((s) => s.artist)).toEqual([
      'ADÉLA',
      'Alcalá Norte',
      'Turnstile',
    ]);

    // Type "adela" into the SearchBar
    const input = findAll(tree, (el) => el.type === 'TextInput')[0];
    (input.props.onChangeText as (text: string) => void)('adela');

    tree = await renderLineup();
    list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect((list.props.data as Show[]).map((s) => s.artist)).toEqual(['ADÉLA']);

    // TBA note reflects filtered count
    const texts = findAll(tree, (el) => el.type === 'Text').map(extractText);
    expect(texts).toContain('1 of 3 artists · stages and set times TBA');

    // Clear in one tap
    const clearButton = findAll(tree, (el) => el.props.accessibilityLabel === 'Clear search')[0];
    (clearButton.props.onPress as () => void)();

    tree = await renderLineup();
    list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect((list.props.data as Show[]).map((s) => s.artist)).toEqual([
      'ADÉLA',
      'Alcalá Norte',
      'Turnstile',
    ]);
  });

  it('combines search with the day filter and shows a specific no-matches message', async () => {
    mockFestivalState.festival = {
      id: 1,
      slug: 'mad-cool-2026',
      name: 'Mad Cool 2026',
      venue: 'Iberdrola Music',
      city: 'Madrid',
      startDate: '2026-07-08',
      endDate: '2026-07-11',
    };
    const wedShows = [
      makeShow(10, 'FOO FIGHTERS', '2026-07-08T22:00:00'),
      makeShow(11, 'MOBY', '2026-07-08T22:40:00'),
    ];
    const thuShows = [makeShow(12, 'LORDE', '2026-07-09T21:00:00')];

    mockGetFestivalDays.mockResolvedValue(['2026-07-08', '2026-07-09']);
    mockGetAllShows.mockResolvedValue([...wedShows, ...thuShows]);
    mockGetShowsByDay.mockImplementation(async (_fid, day) =>
      day === '2026-07-08' ? wedShows : thuShows
    );

    let tree = await renderLineup();

    // Search for "foo" on All days
    let input = findAll(tree, (el) => el.type === 'TextInput')[0];
    (input.props.onChangeText as (text: string) => void)('foo');
    tree = await renderLineup();

    let list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect((list.props.data as Show[]).map((s) => s.artist)).toEqual(['FOO FIGHTERS']);

    // Switch day filter to 2026-07-09 (where only LORDE plays) — search stays active
    const dayButtons = findAll(
      tree,
      (el) => el.type === 'Pressable' && el.props.accessibilityLabel !== 'Clear search'
    );
    // dayButtons: [All, 2026-07-08, 2026-07-09]
    (dayButtons[2].props.onPress as () => void)();
    tree = await renderLineup();

    expect(mockGetShowsByDay).toHaveBeenCalledWith(1, '2026-07-09');
    list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect(list.props.data).toEqual([]);

    const emptyText = extractText(list.props.ListEmptyComponent as React.ReactNode);
    expect(emptyText).toBe('No artists matching "foo" on this day.');
    expect(emptyText).not.toBe('No shows on this day.');

    // Clear search in one tap — LORDE appears for the selected day
    const clearButton = findAll(tree, (el) => el.props.accessibilityLabel === 'Clear search')[0];
    (clearButton.props.onPress as () => void)();
    tree = await renderLineup();

    list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect((list.props.data as Show[]).map((s) => s.artist)).toEqual(['LORDE']);
  });

  it('shows the default empty message when there is no search query and no shows', async () => {
    mockFestivalState.festival = {
      id: 1,
      slug: 'mad-cool-2026',
      name: 'Mad Cool 2026',
      venue: 'Iberdrola Music',
      city: 'Madrid',
      startDate: '2026-07-08',
      endDate: '2026-07-11',
    };
    mockGetFestivalDays.mockResolvedValue(['2026-07-08']);
    mockGetAllShows.mockResolvedValue([]);

    const tree = await renderLineup();
    const list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect(extractText(list.props.ListEmptyComponent as React.ReactNode)).toBe(
      'No shows on this day.'
    );
  });

  it('resets the search query when switching festivals', async () => {
    mockFestivalState.festival = {
      id: 2,
      slug: 'primavera-sound-2027',
      name: 'Primavera Sound 2027',
      venue: 'Parc del Fòrum',
      city: 'Barcelona',
      startDate: '2027-06-03',
      endDate: '2027-06-05',
    };
    mockGetFestivalDays.mockResolvedValue([]);
    mockGetAllShows.mockResolvedValue([makeShow(1, 'ADÉLA'), makeShow(2, 'Turnstile')]);

    let tree = await renderLineup();
    const input = findAll(tree, (el) => el.type === 'TextInput')[0];
    (input.props.onChangeText as (text: string) => void)('adela');
    tree = await renderLineup();

    // Switch festival
    mockFestivalState.festival = {
      id: 1,
      slug: 'mad-cool-2026',
      name: 'Mad Cool 2026',
      venue: 'Iberdrola Music',
      city: 'Madrid',
      startDate: '2026-07-08',
      endDate: '2026-07-11',
    };
    mockGetFestivalDays.mockResolvedValue(['2026-07-08']);
    mockGetAllShows.mockResolvedValue([makeShow(10, 'FOO FIGHTERS', '2026-07-08T22:00:00')]);

    tree = await renderLineup();
    // Run one more render after festival-switch effect settles state
    tree = await renderLineup();

    const updatedInput = findAll(tree, (el) => el.type === 'TextInput')[0];
    expect(updatedInput.props.value).toBe('');

    const list = findAll(tree, (el) => el.type === 'FlatList')[0];
    expect((list.props.data as Show[]).map((s) => s.artist)).toEqual(['FOO FIGHTERS']);
  });
});
