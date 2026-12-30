import React from 'react';

type MockElement = {
  type: unknown;
  props: Record<string, unknown>;
};

const mockGetSize = jest.fn();

jest.mock('react-native', () => {
  const createComponent = (name: string) => {
    const Component = (props: Record<string, unknown>) => ({ type: name, props });
    Component.displayName = name;
    return Component;
  };

  const Image = Object.assign(createComponent('Image'), {
    getSize: (...args: unknown[]) => mockGetSize(...args),
  });

  return {
    Modal: createComponent('Modal'),
    View: createComponent('View'),
    Image,
    Text: createComponent('Text'),
    Pressable: createComponent('Pressable'),
    ScrollView: createComponent('ScrollView'),
    ActivityIndicator: createComponent('ActivityIndicator'),
    StyleSheet: {
      create: <T extends Record<string, unknown>>(styles: T): T => styles,
      flatten: (style: unknown): Record<string, unknown> => {
        if (!style) return {};
        if (Array.isArray(style)) {
          return Object.assign({}, ...style.filter(Boolean).map((s) =>
            Array.isArray(s) ? Object.assign({}, ...s.filter(Boolean)) : s
          ));
        }
        return style as Record<string, unknown>;
      },
    },
  };
});

// Minimal React hook harness for running functional components in Jest's node environment.
function createHookHarness() {
  let states: unknown[] = [];
  let effects: Array<{
    deps: readonly unknown[] | undefined;
    cleanup?: (() => void) | void;
  }> = [];
  let callbacks: Array<{
    fn: unknown;
    deps: readonly unknown[] | undefined;
  }> = [];
  let pendingEffects: Array<{ index: number; create: () => void | (() => void) }> = [];
  let stateCursor = 0;
  let effectCursor = 0;
  let callbackCursor = 0;

  const depsChanged = (
    prev: readonly unknown[] | undefined,
    next: readonly unknown[] | undefined
  ) => {
    if (!prev || !next || prev.length !== next.length) return true;
    return next.some((dep, i) => !Object.is(dep, prev[i]));
  };

  const spies = [
    jest.spyOn(React, 'useState').mockImplementation((initial?: unknown) => {
      const idx = stateCursor++;
      if (!(idx in states)) {
        states[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setState = (next: unknown) => {
        states[idx] =
          typeof next === 'function' ? (next as (prev: unknown) => unknown)(states[idx]) : next;
      };
      return [states[idx], setState] as [unknown, React.Dispatch<unknown>];
    }),
    jest.spyOn(React, 'useEffect').mockImplementation((create, deps) => {
      const idx = effectCursor++;
      const prev = effects[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        effects[idx] = { deps, cleanup: prev?.cleanup };
        pendingEffects.push({ index: idx, create });
      }
    }),
    jest.spyOn(React, 'useCallback').mockImplementation(((fn: unknown, deps: readonly unknown[]) => {
      const idx = callbackCursor++;
      const prev = callbacks[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        callbacks[idx] = { fn, deps };
      }
      return callbacks[idx].fn;
    }) as typeof React.useCallback),
  ];

  function render<P>(Component: (props: P) => React.ReactNode, props: P): React.ReactNode {
    stateCursor = 0;
    effectCursor = 0;
    callbackCursor = 0;
    pendingEffects = [];

    const tree = Component(props);

    const toRun = pendingEffects;
    pendingEffects = [];
    for (const eff of toRun) {
      effects[eff.index].cleanup?.();
      effects[eff.index].cleanup = eff.create();
    }

    return tree;
  }

  function unmount() {
    for (const eff of effects) {
      eff?.cleanup?.();
    }
    states = [];
    effects = [];
    callbacks = [];
    pendingEffects = [];
    spies.forEach((s) => s.mockRestore());
  }

  return { render, unmount };
}

function findElements(
  node: unknown,
  predicate: (el: MockElement) => boolean,
  results: MockElement[] = []
): MockElement[] {
  if (!node || typeof node !== 'object') return results;
  if (Array.isArray(node)) {
    for (const child of node) {
      findElements(child, predicate, results);
    }
    return results;
  }

  const el = node as MockElement;
  if (predicate(el)) {
    results.push(el);
  }
  const children = el.props?.children;
  if (children !== undefined) {
    findElements(children, predicate, results);
  }
  return results;
}

function flattenStyle(style: unknown): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.filter(Boolean).map(flattenStyle));
  }
  return style as Record<string, unknown>;
}

import { Image, ScrollView, ActivityIndicator } from 'react-native';
import {
  SharePreviewModal,
  DEFAULT_PREVIEW_ASPECT_RATIO,
  calculateAspectRatio,
} from '../SharePreviewModal';

const baseProps = {
  visible: true,
  isSharing: false,
  onShare: jest.fn(),
  onCancel: jest.fn(),
};

describe('calculateAspectRatio', () => {
  it('computes width / height for positive finite dimensions', () => {
    expect(calculateAspectRatio(1080, 3600)).toBeCloseTo(0.3);
    expect(calculateAspectRatio(1080, 720)).toBeCloseTo(1.5);
  });

  it('returns null for missing, zero, negative, or non-finite dimensions', () => {
    expect(calculateAspectRatio(undefined, 1000)).toBeNull();
    expect(calculateAspectRatio(1080, undefined)).toBeNull();
    expect(calculateAspectRatio(0, 1000)).toBeNull();
    expect(calculateAspectRatio(1080, 0)).toBeNull();
    expect(calculateAspectRatio(-1080, 1000)).toBeNull();
    expect(calculateAspectRatio(1080, NaN)).toBeNull();
    expect(calculateAspectRatio(Infinity, 1000)).toBeNull();
  });
});

describe('SharePreviewModal', () => {
  let harness: ReturnType<typeof createHookHarness>;

  beforeEach(() => {
    jest.clearAllMocks();
    harness = createHookHarness();
  });

  afterEach(() => {
    harness.unmount();
  });

  it('shows the loading state and skips Image.getSize when imageUri is null', () => {
    const tree = harness.render(SharePreviewModal, { ...baseProps, imageUri: null });

    expect(mockGetSize).not.toHaveBeenCalled();
    expect(findElements(tree, (el) => el.type === Image)).toHaveLength(0);
    expect(findElements(tree, (el) => el.type === ActivityIndicator)).toHaveLength(1);
  });

  it('renders long schedules at full width with their real aspect ratio inside a vertical ScrollView', () => {
    mockGetSize.mockImplementation(
      (_uri: string, onSuccess: (w: number, h: number) => void) => {
        onSuccess(1080, 3600);
      }
    );

    const props = { ...baseProps, imageUri: 'file:///tmp/long-schedule.png' };
    harness.render(SharePreviewModal, props);
    const tree = harness.render(SharePreviewModal, props);

    expect(mockGetSize).toHaveBeenCalledWith(
      'file:///tmp/long-schedule.png',
      expect.any(Function),
      expect.any(Function)
    );

    const images = findElements(tree, (el) => el.type === Image);
    expect(images).toHaveLength(1);
    const imageStyle = flattenStyle(images[0].props.style);
    expect(imageStyle.width).toBe('100%');
    expect(imageStyle.aspectRatio).toBeCloseTo(1080 / 3600);

    const scrollViews = findElements(tree, (el) => el.type === ScrollView);
    expect(scrollViews).toHaveLength(1);
    const scrollStyle = flattenStyle(scrollViews[0].props.style);
    expect(scrollStyle.maxHeight).toBeGreaterThan(0);
    expect(scrollStyle.flexGrow).toBe(0);
    expect(scrollStyle.flexShrink).toBe(1);
  });

  it('renders short schedules at their real aspect ratio without leaving a 9:16 blank box', () => {
    mockGetSize.mockImplementation(
      (_uri: string, onSuccess: (w: number, h: number) => void) => {
        onSuccess(1080, 720);
      }
    );

    const props = { ...baseProps, imageUri: 'file:///tmp/short-schedule.png' };
    harness.render(SharePreviewModal, props);
    const tree = harness.render(SharePreviewModal, props);

    const images = findElements(tree, (el) => el.type === Image);
    expect(images).toHaveLength(1);
    const imageStyle = flattenStyle(images[0].props.style);
    expect(imageStyle.width).toBe('100%');
    expect(imageStyle.aspectRatio).toBeCloseTo(1080 / 720);
  });

  it('waits for Image.getSize before showing the image to avoid a wrong-ratio flash', () => {
    let resolveSize: ((w: number, h: number) => void) | null = null;
    mockGetSize.mockImplementation(
      (_uri: string, onSuccess: (w: number, h: number) => void) => {
        resolveSize = onSuccess;
      }
    );

    const props = { ...baseProps, imageUri: 'file:///tmp/pending.png' };
    const pendingTree = harness.render(SharePreviewModal, props);

    expect(findElements(pendingTree, (el) => el.type === Image)).toHaveLength(0);
    expect(findElements(pendingTree, (el) => el.type === ActivityIndicator)).toHaveLength(1);

    resolveSize!(1080, 2160);
    const resolvedTree = harness.render(SharePreviewModal, props);

    const images = findElements(resolvedTree, (el) => el.type === Image);
    expect(images).toHaveLength(1);
    expect(flattenStyle(images[0].props.style).aspectRatio).toBeCloseTo(0.5);
  });

  it('falls back to default aspect ratio when Image.getSize fails and refines on Image onLoad', () => {
    mockGetSize.mockImplementation(
      (_uri: string, _onSuccess: unknown, onError: (err: Error) => void) => {
        onError(new Error('getSize failed'));
      }
    );

    const props = { ...baseProps, imageUri: 'file:///tmp/fallback.png' };
    harness.render(SharePreviewModal, props);
    const fallbackTree = harness.render(SharePreviewModal, props);

    const images = findElements(fallbackTree, (el) => el.type === Image);
    expect(images).toHaveLength(1);
    expect(flattenStyle(images[0].props.style).aspectRatio).toBe(DEFAULT_PREVIEW_ASPECT_RATIO);

    const onLoad = images[0].props.onLoad as (event: {
      nativeEvent: { source: { width: number; height: number; uri: string } };
    }) => void;
    onLoad({
      nativeEvent: {
        source: { width: 1080, height: 2700, uri: 'file:///tmp/fallback.png' },
      },
    });

    const updatedTree = harness.render(SharePreviewModal, props);
    const updatedImages = findElements(updatedTree, (el) => el.type === Image);
    expect(flattenStyle(updatedImages[0].props.style).aspectRatio).toBeCloseTo(1080 / 2700);
  });

  it('ignores stale Image.getSize results after imageUri changes', () => {
    const callbacks = new Map<string, (w: number, h: number) => void>();
    mockGetSize.mockImplementation(
      (uri: string, onSuccess: (w: number, h: number) => void) => {
        callbacks.set(uri, onSuccess);
      }
    );

    const longProps = { ...baseProps, imageUri: 'file:///tmp/long.png' };
    const shortProps = { ...baseProps, imageUri: 'file:///tmp/short.png' };

    harness.render(SharePreviewModal, longProps);
    harness.render(SharePreviewModal, shortProps);

    // Resolve the newer short image first
    callbacks.get('file:///tmp/short.png')!(1080, 600);
    // Then fire the stale callback for the previous long image
    callbacks.get('file:///tmp/long.png')!(1080, 4000);

    const tree = harness.render(SharePreviewModal, shortProps);
    const images = findElements(tree, (el) => el.type === Image);
    expect(images).toHaveLength(1);
    expect(flattenStyle(images[0].props.style).aspectRatio).toBeCloseTo(1080 / 600);
  });

  it('does not reuse a previous image aspect ratio while a new imageUri is measuring', () => {
    const callbacks = new Map<string, (w: number, h: number) => void>();
    mockGetSize.mockImplementation(
      (uri: string, onSuccess: (w: number, h: number) => void) => {
        callbacks.set(uri, onSuccess);
      }
    );

    const firstProps = { ...baseProps, imageUri: 'file:///tmp/first.png' };
    harness.render(SharePreviewModal, firstProps);
    callbacks.get('file:///tmp/first.png')!(1080, 720);
    const firstTree = harness.render(SharePreviewModal, firstProps);
    expect(findElements(firstTree, (el) => el.type === Image)).toHaveLength(1);

    // Switch directly to a second image whose dimensions are still pending
    const secondProps = { ...baseProps, imageUri: 'file:///tmp/second.png' };
    const transitionTree = harness.render(SharePreviewModal, secondProps);
    expect(findElements(transitionTree, (el) => el.type === Image)).toHaveLength(0);
    expect(findElements(transitionTree, (el) => el.type === ActivityIndicator)).toHaveLength(1);

    callbacks.get('file:///tmp/second.png')!(1080, 3240);
    const secondTree = harness.render(SharePreviewModal, secondProps);
    const images = findElements(secondTree, (el) => el.type === Image);
    expect(images).toHaveLength(1);
    expect(flattenStyle(images[0].props.style).aspectRatio).toBeCloseTo(1080 / 3240);
  });

  it('falls back safely when Image.getSize returns invalid dimensions or throws synchronously', () => {
    mockGetSize.mockImplementationOnce(
      (_uri: string, onSuccess: (w: number, h: number) => void) => {
        onSuccess(0, 0);
      }
    );

    const zeroProps = { ...baseProps, imageUri: 'file:///tmp/zero.png' };
    harness.render(SharePreviewModal, zeroProps);
    const zeroTree = harness.render(SharePreviewModal, zeroProps);
    const zeroImages = findElements(zeroTree, (el) => el.type === Image);
    expect(zeroImages).toHaveLength(1);
    expect(flattenStyle(zeroImages[0].props.style).aspectRatio).toBe(DEFAULT_PREVIEW_ASPECT_RATIO);

    mockGetSize.mockImplementationOnce(() => {
      throw new Error('native error');
    });

    const throwProps = { ...baseProps, imageUri: 'file:///tmp/throw.png' };
    harness.render(SharePreviewModal, throwProps);
    const throwTree = harness.render(SharePreviewModal, throwProps);
    const throwImages = findElements(throwTree, (el) => el.type === Image);
    expect(throwImages).toHaveLength(1);
    expect(flattenStyle(throwImages[0].props.style).aspectRatio).toBe(DEFAULT_PREVIEW_ASPECT_RATIO);
  });
});
