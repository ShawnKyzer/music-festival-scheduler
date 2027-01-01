/**
 * Tests for FestivalProvider startup loading, error display, and retry recovery.
 *
 * Uses a minimal React hooks harness so we can test the real FestivalProvider
 * component in Node without adding extra test-renderer dependencies.
 */
import type React from 'react';
import type { Festival } from '../../types';

interface HookState {
  value: unknown;
}

interface EffectEntry {
  deps?: unknown[];
  cleanup?: (() => void) | void;
  callback?: () => (() => void) | void;
  pending: boolean;
}

type ElementNode = {
  type: unknown;
  props?: Record<string, unknown>;
};

const mockGetFestivals = jest.fn<Promise<Festival[]>, []>();

jest.mock('../../db/queries', () => ({
  getFestivals: () => mockGetFestivals(),
}));

const ActivityIndicator = 'ActivityIndicator';
const View = 'View';
const Text = 'Text';
const Pressable = 'Pressable';

jest.mock('react-native', () => ({
  View,
  Text,
  Pressable,
  ActivityIndicator,
  StyleSheet: {
    create: <T extends Record<string, unknown>>(styles: T): T => styles,
  },
}));

// Minimal React hooks harness supporting useState, useEffect, useMemo, useCallback, createContext, useContext.
let hookIndex = 0;
let hooks: unknown[] = [];
let effects: Array<EffectEntry | undefined> = [];
let rerenderScheduled = false;
let currentRenderFn: (() => ElementNode) | null = null;
let latestTree: ElementNode | null = null;
const contextValues = new Map<symbol, unknown>();

function depsChanged(prev?: unknown[], next?: unknown[]): boolean {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  return next.some((item, i) => !Object.is(item, prev[i]));
}

function flushEffects(): void {
  for (let i = 0; i < effects.length; i++) {
    const entry = effects[i];
    if (entry && entry.pending) {
      entry.pending = false;
      if (typeof entry.cleanup === 'function') {
        entry.cleanup();
      }
      entry.cleanup = entry.callback?.();
    }
  }
}

function renderComponent(): ElementNode {
  if (!currentRenderFn) throw new Error('No component mounted');
  hookIndex = 0;
  rerenderScheduled = false;
  latestTree = currentRenderFn();
  flushEffects();
  if (rerenderScheduled) {
    return renderComponent();
  }
  return latestTree;
}

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    createContext: (defaultValue: unknown) => {
      const id = Symbol('context');
      contextValues.set(id, defaultValue);
      const Provider = ({ value, children }: { value: unknown; children: unknown }) => {
        contextValues.set(id, value);
        return { type: 'ContextProvider', props: { value, children } };
      };
      return { id, Provider };
    },
    useContext: (ctx: { id: symbol }) => contextValues.get(ctx.id),
    useState: (initial: unknown) => {
      const idx = hookIndex++;
      if (!(idx in hooks)) {
        hooks[idx] = {
          value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
        } satisfies HookState;
      }
      const state = hooks[idx] as HookState;
      const setState = (next: unknown) => {
        const nextVal = typeof next === 'function' ? (next as (prev: unknown) => unknown)(state.value) : next;
        if (!Object.is(state.value, nextVal)) {
          state.value = nextVal;
          rerenderScheduled = true;
          if (currentRenderFn) {
            renderComponent();
          }
        }
      };
      return [state.value, setState];
    },
    useMemo: (factory: () => unknown, deps?: unknown[]) => {
      const idx = hookIndex++;
      const prev = hooks[idx] as { value: unknown; deps?: unknown[] } | undefined;
      if (!prev || depsChanged(prev.deps, deps)) {
        const value = factory();
        hooks[idx] = { value, deps };
        return value;
      }
      return prev.value;
    },
    useCallback: (fn: unknown, deps?: unknown[]) => {
      const idx = hookIndex++;
      const prev = hooks[idx] as { value: unknown; deps?: unknown[] } | undefined;
      if (!prev || depsChanged(prev.deps, deps)) {
        hooks[idx] = { value: fn, deps };
        return fn;
      }
      return prev.value;
    },
    useEffect: (callback: () => (() => void) | void, deps?: unknown[]) => {
      const idx = hookIndex++;
      const prev = effects[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        effects[idx] = {
          deps,
          cleanup: prev?.cleanup,
          callback,
          pending: true,
        };
      }
    },
  };
});

import { FestivalProvider } from '../FestivalContext';

function mount(elementFn: () => ElementNode): { unmount: () => void } {
  hooks = [];
  effects = [];
  hookIndex = 0;
  rerenderScheduled = false;
  latestTree = null;
  currentRenderFn = elementFn;
  renderComponent();
  return {
    unmount: () => {
      for (const entry of effects) {
        if (typeof entry?.cleanup === 'function') {
          entry.cleanup();
        }
      }
      currentRenderFn = null;
    },
  };
}

function findNodes(node: unknown, predicate: (el: ElementNode) => boolean): ElementNode[] {
  const results: ElementNode[] = [];
  function visit(n: unknown): void {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      n.forEach(visit);
      return;
    }
    const el = n as ElementNode;
    if (predicate(el)) {
      results.push(el);
    }
    if (el.props && 'children' in el.props) {
      visit(el.props.children);
    }
  }
  visit(node);
  return results;
}

function getTextContent(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(getTextContent).join('');
  if (node && typeof node === 'object') {
    const el = node as ElementNode;
    return getTextContent(el.props?.children);
  }
  return '';
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

const SAMPLE_FESTIVALS: Festival[] = [
  {
    id: 2,
    slug: 'primavera-sound-2027',
    name: 'Primavera Sound 2027',
    venue: 'Parc del Fòrum',
    city: 'Barcelona',
    startDate: '2027-06-02',
    endDate: '2027-06-06',
  },
  {
    id: 1,
    slug: 'mad-cool-2026',
    name: 'Mad Cool 2026',
    venue: 'Iberdrola Music',
    city: 'Madrid',
    startDate: '2026-07-08',
    endDate: '2026-07-11',
  },
];

beforeEach(() => {
  mockGetFestivals.mockReset();
});

describe('FestivalProvider', () => {
  it('shows an error with a Retry button on startup failure and recovers on retry', async () => {
    let rejectFirst!: (err: Error) => void;
    let resolveSecond!: (list: Festival[]) => void;

    mockGetFestivals
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirst = reject;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          })
      );

    const child = { type: 'AppContent', props: {} } as unknown as React.ReactNode;
    const { unmount } = mount(
      () => FestivalProvider({ children: child }) as unknown as ElementNode
    );

    // Initially displays a loading spinner.
    expect(findNodes(latestTree, (el) => el.type === ActivityIndicator)).toHaveLength(1);
    expect(findNodes(latestTree, (el) => el.type === 'AppContent')).toHaveLength(0);

    // Startup fails -> replaces spinner with error message and Retry button.
    rejectFirst(new Error('SQLite open failed'));
    await flushMicrotasks();

    expect(findNodes(latestTree, (el) => el.type === ActivityIndicator)).toHaveLength(0);
    expect(getTextContent(latestTree)).toContain('SQLite open failed');

    const retryButtons = findNodes(
      latestTree,
      (el) => el.type === Pressable && getTextContent(el).toLowerCase().includes('retry')
    );
    expect(retryButtons).toHaveLength(1);

    // Tap Retry -> shows spinner while reloading, then renders children on success.
    const onPress = retryButtons[0].props?.onPress as () => void;
    onPress();

    expect(mockGetFestivals).toHaveBeenCalledTimes(2);
    expect(findNodes(latestTree, (el) => el.type === ActivityIndicator)).toHaveLength(1);

    resolveSecond(SAMPLE_FESTIVALS);
    await flushMicrotasks();

    expect(findNodes(latestTree, (el) => el.type === ActivityIndicator)).toHaveLength(0);
    expect(findNodes(latestTree, (el) => el.type === 'AppContent')).toHaveLength(1);
    const provider = latestTree as ElementNode;
    const ctxValue = provider.props?.value as { festival: Festival; festivals: Festival[] };
    expect(ctxValue.festival.slug).toBe('primavera-sound-2027');
    expect(ctxValue.festivals).toHaveLength(2);

    unmount();
  });

  it('shows an error with a Retry button when the database returns no festivals', async () => {
    mockGetFestivals
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(SAMPLE_FESTIVALS);

    const child = { type: 'AppContent', props: {} } as unknown as React.ReactNode;
    const { unmount } = mount(
      () => FestivalProvider({ children: child }) as unknown as ElementNode
    );

    await flushMicrotasks();

    expect(findNodes(latestTree, (el) => el.type === ActivityIndicator)).toHaveLength(0);
    const retryButtons = findNodes(
      latestTree,
      (el) => el.type === Pressable && getTextContent(el).toLowerCase().includes('retry')
    );
    expect(retryButtons).toHaveLength(1);

    (retryButtons[0].props?.onPress as () => void)();
    await flushMicrotasks();

    expect(findNodes(latestTree, (el) => el.type === 'AppContent')).toHaveLength(1);
    unmount();
  });

  it('ignores rejection after unmount', async () => {
    let rejectLoad!: (err: Error) => void;
    mockGetFestivals.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectLoad = reject;
        })
    );

    const child = { type: 'AppContent', props: {} } as unknown as React.ReactNode;
    const { unmount } = mount(
      () => FestivalProvider({ children: child }) as unknown as ElementNode
    );

    unmount();
    rejectLoad(new Error('late error'));
    await flushMicrotasks();

    // Still showing the last tree before unmount, no unhandled rejection.
    expect(findNodes(latestTree, (el) => el.type === ActivityIndicator)).toHaveLength(1);
  });
});
