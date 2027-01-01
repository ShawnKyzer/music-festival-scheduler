import type { Show } from '../../types';
import type { UseLineupResult } from '../useLineup';

type EffectCleanup = void | (() => void);
type EffectCallback = () => EffectCleanup;

interface EffectSlot {
  deps: unknown[] | undefined;
  cleanup: EffectCleanup;
}

interface CallbackSlot {
  fn: Function;
  deps: unknown[] | undefined;
}

function depsChanged(prev: unknown[] | undefined, next: unknown[] | undefined): boolean {
  if (prev === undefined || next === undefined) return true;
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

/**
 * Minimal React hooks + expo-router useFocusEffect harness for Node-only Jest.
 * Mirrors React's hook ordering/dependency semantics and @react-navigation/core's
 * useFocusEffect focus/blur lifecycle.
 */
function createHookRuntime() {
  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  const callbacks: CallbackSlot[] = [];
  const effects: EffectSlot[] = [];
  let cursor = 0;
  let pendingEffects: Array<{ index: number; cb: EffectCallback; deps: unknown[] | undefined }> = [];
  let isRendering = false;
  let needsRerender = false;
  let renderFn: (() => void) | null = null;

  let focused = true;
  const focusListeners = new Set<() => void>();
  const blurListeners = new Set<() => void>();

  function runRenderCycle() {
    if (!renderFn) return;
    if (isRendering) {
      needsRerender = true;
      return;
    }

    do {
      needsRerender = false;
      isRendering = true;
      cursor = 0;
      pendingEffects = [];
      try {
        renderFn();
        const effectsToRun = pendingEffects;
        pendingEffects = [];
        for (const eff of effectsToRun) {
          const prev = effects[eff.index];
          if (prev?.cleanup) {
            prev.cleanup();
          }
          const cleanup = eff.cb();
          effects[eff.index] = { deps: eff.deps, cleanup };
        }
      } finally {
        isRendering = false;
      }
    } while (needsRerender);
  }

  function useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
    const idx = cursor++;
    if (!(idx in states)) {
      states[idx] = typeof initial === 'function' ? (initial as () => T)() : initial;
    }
    const setState = (next: T | ((prev: T) => T)) => {
      const prev = states[idx] as T;
      const value = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      if (Object.is(prev, value)) return;
      states[idx] = value;
      runRenderCycle();
    };
    return [states[idx] as T, setState];
  }

  function useRef<T>(initial: T): { current: T } {
    const idx = cursor++;
    if (!(idx in refs)) {
      refs[idx] = { current: initial };
    }
    return refs[idx] as { current: T };
  }

  function useCallback<T extends Function>(fn: T, deps: unknown[]): T {
    const idx = cursor++;
    const prev = callbacks[idx];
    if (!prev || depsChanged(prev.deps, deps)) {
      callbacks[idx] = { fn, deps };
    }
    return callbacks[idx].fn as T;
  }

  function useEffect(cb: EffectCallback, deps?: unknown[]): void {
    const idx = cursor++;
    const prev = effects[idx];
    if (!prev || depsChanged(prev.deps, deps)) {
      pendingEffects.push({ index: idx, cb, deps });
    }
  }

  // Matches @react-navigation/core's useFocusEffect implementation
  function useFocusEffect(effect: EffectCallback): void {
    useEffect(() => {
      let isFocused = false;
      let cleanup: EffectCleanup;

      if (focused) {
        cleanup = effect();
        isFocused = true;
      }

      const onFocus = () => {
        if (isFocused) return;
        if (cleanup) cleanup();
        cleanup = effect();
        isFocused = true;
      };

      const onBlur = () => {
        if (cleanup) cleanup();
        cleanup = undefined;
        isFocused = false;
      };

      focusListeners.add(onFocus);
      blurListeners.add(onBlur);

      return () => {
        if (cleanup) cleanup();
        focusListeners.delete(onFocus);
        blurListeners.delete(onBlur);
      };
    }, [effect]);
  }

  return {
    reactMock: { useState, useRef, useCallback, useEffect },
    expoRouterMock: { useFocusEffect },
    mount<T>(fn: () => T) {
      let latest!: T;
      renderFn = () => {
        latest = fn();
      };
      runRenderCycle();
      return {
        get current(): T {
          return latest;
        },
        rerender(nextFn: () => T) {
          renderFn = () => {
            latest = nextFn();
          };
          runRenderCycle();
        },
        focus() {
          focused = true;
          for (const listener of [...focusListeners]) {
            listener();
          }
        },
        blur() {
          focused = false;
          for (const listener of [...blurListeners]) {
            listener();
          }
        },
        unmount() {
          renderFn = null;
          for (const slot of effects) {
            if (slot?.cleanup) slot.cleanup();
          }
        },
      };
    },
  };
}

let runtime = createHookRuntime();

jest.mock('react', () => ({
  useState: (...args: unknown[]) => (runtime.reactMock.useState as Function)(...args),
  useRef: (...args: unknown[]) => (runtime.reactMock.useRef as Function)(...args),
  useCallback: (...args: unknown[]) => (runtime.reactMock.useCallback as Function)(...args),
  useEffect: (...args: unknown[]) => (runtime.reactMock.useEffect as Function)(...args),
}));

jest.mock('expo-router', () => ({
  useFocusEffect: (...args: unknown[]) =>
    (runtime.expoRouterMock.useFocusEffect as Function)(...args),
}));

const mockGetFestivalDays = jest.fn<Promise<string[]>, [number]>();
const mockGetAllShows = jest.fn<Promise<Show[]>, [number]>();
const mockGetShowsByDay = jest.fn<Promise<Show[]>, [number, string]>();
const mockGetScheduledShowIds = jest.fn<Promise<Set<number>>, [number]>();
const mockAddToSchedule = jest.fn<Promise<void>, [number]>();
const mockRemoveFromSchedule = jest.fn<Promise<void>, [number]>();

jest.mock('../../db/queries', () => ({
  getFestivalDays: (festivalId: number) => mockGetFestivalDays(festivalId),
  getAllShows: (festivalId: number) => mockGetAllShows(festivalId),
  getShowsByDay: (festivalId: number, dateStr: string) =>
    mockGetShowsByDay(festivalId, dateStr),
  getScheduledShowIds: (festivalId: number) => mockGetScheduledShowIds(festivalId),
  addToSchedule: (showId: number) => mockAddToSchedule(showId),
  removeFromSchedule: (showId: number) => mockRemoveFromSchedule(showId),
}));

import { useLineup } from '../useLineup';

const SHOW_1: Show = {
  id: 1,
  artist: 'FOO FIGHTERS',
  description: 'Rock',
  stageId: 1,
  stageName: 'Stage 1',
  stageLocation: 'Main Area',
  startTime: '2026-07-08T22:00:00',
  endTime: '2026-07-09T00:30:00',
};

const SHOW_2: Show = {
  id: 2,
  artist: 'FLORENCE + THE MACHINE',
  description: 'Indie',
  stageId: 1,
  stageName: 'Stage 1',
  stageLocation: 'Main Area',
  startTime: '2026-07-09T23:00:00',
  endTime: '2026-07-10T00:30:00',
};

const SHOW_FESTIVAL_2: Show = {
  id: 101,
  artist: 'Massive Attack',
  description: '',
  stageId: null,
  stageName: null,
  stageLocation: null,
  startTime: null,
  endTime: null,
};

async function flushPromises(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

describe('useLineup', () => {
  let scheduledInDb: Map<number, Set<number>>;

  beforeEach(() => {
    runtime = createHookRuntime();
    jest.resetAllMocks();

    scheduledInDb = new Map([
      [1, new Set<number>()],
      [2, new Set<number>([SHOW_FESTIVAL_2.id])],
    ]);

    mockGetFestivalDays.mockImplementation(async (festivalId) =>
      festivalId === 1 ? ['2026-07-08', '2026-07-09'] : []
    );
    mockGetAllShows.mockImplementation(async (festivalId) =>
      festivalId === 1 ? [SHOW_1, SHOW_2] : [SHOW_FESTIVAL_2]
    );
    mockGetShowsByDay.mockImplementation(async (_festivalId, dateStr) =>
      dateStr === '2026-07-08' ? [SHOW_1] : [SHOW_2]
    );
    mockGetScheduledShowIds.mockImplementation(async (festivalId) => {
      return new Set(scheduledInDb.get(festivalId) ?? []);
    });
    mockAddToSchedule.mockImplementation(async (showId) => {
      const fid = showId >= 100 ? 2 : 1;
      scheduledInDb.get(fid)!.add(showId);
    });
    mockRemoveFromSchedule.mockImplementation(async (showId) => {
      const fid = showId >= 100 ? 2 : 1;
      scheduledInDb.get(fid)!.delete(showId);
    });
  });

  it('reloads scheduledIds when returning to Lineup after removing a show in My Schedule', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();

    // 1. Add show on Lineup tab
    await hook.current.handleToggle(SHOW_1.id);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);
    expect(mockAddToSchedule).toHaveBeenCalledWith(SHOW_1.id);

    // 2. Switch to My Schedule (Lineup loses focus) and remove the show externally
    hook.blur();
    scheduledInDb.get(1)!.delete(SHOW_1.id);

    // 3. Return to Lineup (Lineup regains focus)
    hook.focus();
    await flushPromises();

    // Checkmark should be cleared immediately
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(false);

    // First tap adds the show again instead of running a no-op delete
    mockAddToSchedule.mockClear();
    mockRemoveFromSchedule.mockClear();
    await hook.current.handleToggle(SHOW_1.id);
    expect(mockRemoveFromSchedule).not.toHaveBeenCalled();
    expect(mockAddToSchedule).toHaveBeenCalledWith(SHOW_1.id);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);

    hook.unmount();
  });

  it('reloads shows when changing the selected day', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();
    expect(hook.current.shows).toEqual([SHOW_1, SHOW_2]);

    hook.current.setSelectedDay('2026-07-08');
    await flushPromises();

    expect(mockGetShowsByDay).toHaveBeenCalledWith(1, '2026-07-08');
    expect(hook.current.shows).toEqual([SHOW_1]);

    hook.current.setSelectedDay('all');
    await flushPromises();

    expect(hook.current.shows).toEqual([SHOW_1, SHOW_2]);
    hook.unmount();
  });

  it('reloads days, shows, and scheduledIds when switching festivals', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();
    hook.current.setSelectedDay('2026-07-08');
    await flushPromises();
    expect(hook.current.shows).toEqual([SHOW_1]);

    hook.rerender(() => useLineup(2));
    await flushPromises();

    expect(hook.current.selectedDay).toBe('all');
    expect(hook.current.days).toEqual([]);
    expect(hook.current.shows).toEqual([SHOW_FESTIVAL_2]);
    expect(hook.current.scheduledIds.has(SHOW_FESTIVAL_2.id)).toBe(true);
    hook.unmount();
  });

  it('ignores stale scheduledIds if focus is lost before the query resolves', async () => {
    let resolveIds!: (ids: Set<number>) => void;
    mockGetScheduledShowIds.mockImplementationOnce(
      () =>
        new Promise<Set<number>>((resolve) => {
          resolveIds = resolve;
        })
    );

    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    hook.blur();
    resolveIds(new Set([SHOW_1.id]));
    await flushPromises();

    expect(hook.current.scheduledIds.size).toBe(0);
    hook.unmount();
  });

  it('loads the new festival scheduledIds when regaining focus after a background festival switch', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();
    expect(hook.current.scheduledIds.size).toBe(0);

    hook.blur();
    mockGetScheduledShowIds.mockClear();

    hook.rerender(() => useLineup(2));
    await flushPromises();
    expect(mockGetScheduledShowIds).not.toHaveBeenCalled();
    expect(hook.current.shows).toEqual([SHOW_FESTIVAL_2]);

    hook.focus();
    await flushPromises();
    expect(mockGetScheduledShowIds).toHaveBeenCalledWith(2);
    expect(hook.current.scheduledIds.has(SHOW_FESTIVAL_2.id)).toBe(true);
    hook.unmount();
  });

  it('gates handleToggle while a deferred focus refresh is pending and allows re-adding after it resolves', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();
    expect(hook.current.isRefreshingScheduledIds).toBe(false);

    // Add SHOW_1, then remove it externally while Lineup is blurred
    await hook.current.handleToggle(SHOW_1.id);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);
    const staleToggle = hook.current.handleToggle;

    hook.blur();
    scheduledInDb.get(1)!.delete(SHOW_1.id);

    // Defer the focus refresh query
    let resolveRefresh!: (ids: Set<number>) => void;
    mockGetScheduledShowIds.mockImplementationOnce(
      () =>
        new Promise<Set<number>>((resolve) => {
          resolveRefresh = resolve;
        })
    );

    hook.focus();
    expect(hook.current.isRefreshingScheduledIds).toBe(true);

    // Tapping before the refresh resolves must be ignored (no redundant delete)
    mockAddToSchedule.mockClear();
    mockRemoveFromSchedule.mockClear();
    await staleToggle(SHOW_1.id);
    await hook.current.handleToggle(SHOW_1.id);
    expect(mockRemoveFromSchedule).not.toHaveBeenCalled();
    expect(mockAddToSchedule).not.toHaveBeenCalled();

    // Once the refresh resolves, the stale checkmark clears and toggling re-adds SHOW_1
    resolveRefresh(new Set(scheduledInDb.get(1)));
    await flushPromises();

    expect(hook.current.isRefreshingScheduledIds).toBe(false);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(false);

    await hook.current.handleToggle(SHOW_1.id);
    expect(mockRemoveFromSchedule).not.toHaveBeenCalled();
    expect(mockAddToSchedule).toHaveBeenCalledWith(SHOW_1.id);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);
    hook.unmount();
  });

  it('prevents an older in-flight focus read from overwriting a completed toggle', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();
    expect(hook.current.isRefreshingScheduledIds).toBe(false);

    // Start an in-flight toggle mutation before refocus
    let resolveAdd!: () => void;
    mockAddToSchedule.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAdd = () => {
            scheduledInDb.get(1)!.add(SHOW_1.id);
            resolve();
          };
        })
    );
    const togglePromise = hook.current.handleToggle(SHOW_1.id);

    // Focus refresh starts while the toggle write is still pending and reads stale data
    let resolveStaleRead!: (ids: Set<number>) => void;
    mockGetScheduledShowIds.mockImplementationOnce(
      () =>
        new Promise<Set<number>>((resolve) => {
          resolveStaleRead = resolve;
        })
    );

    hook.blur();
    hook.focus();
    expect(hook.current.isRefreshingScheduledIds).toBe(true);

    // Toggle completes before the stale read resolves
    resolveAdd();
    await togglePromise;
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);

    // Stale read resolves with pre-mutation snapshot and must not overwrite the toggle
    resolveStaleRead(new Set());
    await flushPromises();

    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);
    expect(hook.current.isRefreshingScheduledIds).toBe(false);
    hook.unmount();
  });

  it('prevents a superseded deferred read from overwriting a later completed toggle', async () => {
    let resolveFirstRead!: (ids: Set<number>) => void;
    mockGetScheduledShowIds.mockImplementationOnce(
      () =>
        new Promise<Set<number>>((resolve) => {
          resolveFirstRead = resolve;
        })
    );

    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    expect(hook.current.isRefreshingScheduledIds).toBe(true);

    // Blur cancels the first read; refocus runs a second read that resolves immediately
    hook.blur();
    hook.focus();
    await flushPromises();
    expect(hook.current.isRefreshingScheduledIds).toBe(false);

    // User toggles SHOW_1 after the second read settles
    await hook.current.handleToggle(SHOW_1.id);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);

    // First (older) in-flight read resolves late with stale empty set
    resolveFirstRead(new Set());
    await flushPromises();

    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);
    expect(hook.current.isRefreshingScheduledIds).toBe(false);
    hook.unmount();
  });

  it('re-reads scheduledIds when an earlier toggle completes during a pending focus refresh after another show was removed externally', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();

    // Start with SHOW_2 scheduled
    await hook.current.handleToggle(SHOW_2.id);
    expect(hook.current.scheduledIds.has(SHOW_2.id)).toBe(true);

    // Start an in-flight toggle adding SHOW_1 before blurring
    let resolveAdd!: () => void;
    mockAddToSchedule.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAdd = () => {
            scheduledInDb.get(1)!.add(SHOW_1.id);
            resolve();
          };
        })
    );
    const togglePromise = hook.current.handleToggle(SHOW_1.id);

    // Blur to My Schedule and remove SHOW_2 externally while SHOW_1 toggle is still pending
    hook.blur();
    scheduledInDb.get(1)!.delete(SHOW_2.id);

    // Defer both the initial focus read (stale pre-toggle snapshot) and the follow-up re-read
    let resolveStaleRead!: (ids: Set<number>) => void;
    let resolveReread!: (ids: Set<number>) => void;
    mockGetScheduledShowIds
      .mockImplementationOnce(
        () =>
          new Promise<Set<number>>((resolve) => {
            resolveStaleRead = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Set<number>>((resolve) => {
            resolveReread = resolve;
          })
      );

    hook.focus();
    expect(hook.current.isRefreshingScheduledIds).toBe(true);

    // Earlier toggle for SHOW_1 completes while the focus refresh read is still pending
    resolveAdd();
    await togglePromise;
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);
    expect(hook.current.isRefreshingScheduledIds).toBe(true);

    // Stale focus read resolves; hook must keep refreshing and trigger a re-read
    resolveStaleRead(new Set());
    await flushPromises();
    expect(hook.current.isRefreshingScheduledIds).toBe(true);

    // Tapping SHOW_2 before the re-read finishes must still be gated (no no-op delete)
    mockAddToSchedule.mockClear();
    mockRemoveFromSchedule.mockClear();
    await hook.current.handleToggle(SHOW_2.id);
    expect(mockRemoveFromSchedule).not.toHaveBeenCalled();
    expect(mockAddToSchedule).not.toHaveBeenCalled();

    // Follow-up re-read resolves with authoritative DB state ({SHOW_1})
    resolveReread(new Set(scheduledInDb.get(1)));
    await flushPromises();

    expect(hook.current.isRefreshingScheduledIds).toBe(false);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(true);
    expect(hook.current.scheduledIds.has(SHOW_2.id)).toBe(false);

    // First tap on SHOW_2 adds it instead of performing a no-op delete
    await hook.current.handleToggle(SHOW_2.id);
    expect(mockRemoveFromSchedule).not.toHaveBeenCalled();
    expect(mockAddToSchedule).toHaveBeenCalledWith(SHOW_2.id);
    expect(hook.current.scheduledIds.has(SHOW_2.id)).toBe(true);
    hook.unmount();
  });

  it('reconciles with DB when an earlier toggle settles after a focus refresh already completed', async () => {
    const hook = runtime.mount<UseLineupResult>(() => useLineup(1));
    await flushPromises();

    // Start an in-flight toggle adding SHOW_1 before blurring
    let resolveAdd!: () => void;
    mockAddToSchedule.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAdd = resolve;
        })
    );
    const togglePromise = hook.current.handleToggle(SHOW_1.id);

    // Blur, update DB externally (SHOW_2 present, SHOW_1 absent), and refocus
    hook.blur();
    scheduledInDb.get(1)!.add(SHOW_2.id);
    hook.focus();
    await flushPromises();

    expect(hook.current.isRefreshingScheduledIds).toBe(false);
    expect(hook.current.scheduledIds.has(SHOW_2.id)).toBe(true);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(false);

    // Pre-blur toggle resolves late; hook reconciles with authoritative DB state
    resolveAdd();
    await togglePromise;
    await flushPromises();

    expect(hook.current.isRefreshingScheduledIds).toBe(false);
    expect(hook.current.scheduledIds.has(SHOW_1.id)).toBe(false);
    expect(hook.current.scheduledIds.has(SHOW_2.id)).toBe(true);
    hook.unmount();
  });
});
