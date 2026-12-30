const mockPlatform = { OS: 'android' as string };
const mockCheckForUpdate = jest.fn();

const stateValues: unknown[] = [];
const refValues: Array<{ current: unknown }> = [];
let stateCursor = 0;
let refCursor = 0;

jest.mock('react', () => ({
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
  useRef: <T,>(initial: T) => {
    const idx = refCursor++;
    if (!(idx in refValues)) {
      refValues[idx] = { current: initial };
    }
    return refValues[idx] as { current: T };
  },
  useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));

jest.mock('react-native', () => ({
  Platform: mockPlatform,
}));

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  createDownloadResumable: jest.fn(),
  getContentUriAsync: jest.fn(),
}));

jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn(),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.1.0' } },
}));

jest.mock('../../services/updateService', () => ({
  checkForUpdate: (...args: unknown[]) => mockCheckForUpdate(...args),
}));

import { isAppUpdateSupported, useAppUpdate } from '../useAppUpdate';

function renderUseAppUpdate() {
  stateCursor = 0;
  refCursor = 0;
  return useAppUpdate();
}

function resetHookState() {
  stateValues.length = 0;
  refValues.length = 0;
  stateCursor = 0;
  refCursor = 0;
}

describe('isAppUpdateSupported', () => {
  it('returns true only on android', () => {
    expect(isAppUpdateSupported('android')).toBe(true);
    expect(isAppUpdateSupported('ios')).toBe(false);
    expect(isAppUpdateSupported('web')).toBe(false);
  });

  it('defaults to Platform.OS', () => {
    mockPlatform.OS = 'android';
    expect(isAppUpdateSupported()).toBe(true);

    mockPlatform.OS = 'ios';
    expect(isAppUpdateSupported()).toBe(false);
  });
});

describe('useAppUpdate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetHookState();
    mockPlatform.OS = 'android';
  });

  it('reports isSupported as true on Android and false on iOS', () => {
    mockPlatform.OS = 'android';
    expect(renderUseAppUpdate().isSupported).toBe(true);

    resetHookState();
    mockPlatform.OS = 'ios';
    expect(renderUseAppUpdate().isSupported).toBe(false);
  });

  it('rejects checkForUpdates immediately on iOS without calling updateService', async () => {
    mockPlatform.OS = 'ios';
    const hook = renderUseAppUpdate();

    await hook.checkForUpdates();

    const updated = renderUseAppUpdate();
    expect(mockCheckForUpdate).not.toHaveBeenCalled();
    expect(updated.phase).toBe('error');
    expect(updated.errorMessage).toBe('Automatic updates are only supported on Android.');
  });

  it('checks for updates normally on Android', async () => {
    mockPlatform.OS = 'android';
    mockCheckForUpdate.mockResolvedValue({
      status: 'update_available',
      latestVersion: '1.2.0',
      downloadUrl: 'https://example.com/app.apk',
      error: null,
    });

    const hook = renderUseAppUpdate();
    await hook.checkForUpdates();

    const updated = renderUseAppUpdate();
    expect(mockCheckForUpdate).toHaveBeenCalledWith('1.1.0');
    expect(updated.phase).toBe('update_available');
    expect(updated.latestVersion).toBe('1.2.0');
  });
});
