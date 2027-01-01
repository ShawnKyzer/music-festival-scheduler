const mockCheckForUpdate = jest.fn();
const mockDownloadAsync = jest.fn();
const mockCreateDownloadResumable = jest.fn();
const mockGetContentUriAsync = jest.fn();
const mockDeleteAsync = jest.fn();
const mockStartActivityAsync = jest.fn();

const mockPlatform = { OS: 'android' };
const mockFileSystem: {
  cacheDirectory: string | null;
  createDownloadResumable: jest.Mock;
  getContentUriAsync: jest.Mock;
  deleteAsync: jest.Mock;
} = {
  cacheDirectory: 'file:///data/user/0/app/cache/',
  createDownloadResumable: mockCreateDownloadResumable,
  getContentUriAsync: mockGetContentUriAsync,
  deleteAsync: mockDeleteAsync,
};

// Minimal stateful React hook runtime for testing hooks in Jest's node environment.
const hookStates: unknown[] = [];
const hookRefs: Array<{ current: unknown }> = [];
const hookCallbacks: Array<{ fn: Function; deps: unknown[] | undefined }> = [];
let stateIdx = 0;
let refIdx = 0;
let cbIdx = 0;
let activeRender: (() => void) | null = null;
let isRendering = false;

function depsEqual(a: unknown[] | undefined, b: unknown[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return a.every((v, i) => Object.is(v, b[i]));
}

jest.mock('react', () => ({
  useState: <T,>(initial: T | (() => T)) => {
    const idx = stateIdx++;
    if (!(idx in hookStates)) {
      hookStates[idx] = typeof initial === 'function' ? (initial as () => T)() : initial;
    }
    const setState = (next: T | ((prev: T) => T)) => {
      hookStates[idx] =
        typeof next === 'function'
          ? (next as (prev: T) => T)(hookStates[idx] as T)
          : next;
      if (activeRender && !isRendering) {
        activeRender();
      }
    };
    return [hookStates[idx] as T, setState];
  },
  useRef: <T,>(initial: T) => {
    const idx = refIdx++;
    if (!(idx in hookRefs)) {
      hookRefs[idx] = { current: initial };
    }
    return hookRefs[idx] as { current: T };
  },
  useCallback: <T extends Function>(fn: T, deps?: unknown[]) => {
    const idx = cbIdx++;
    const prev = hookCallbacks[idx];
    if (!prev || !depsEqual(prev.deps, deps)) {
      hookCallbacks[idx] = { fn, deps };
    }
    return hookCallbacks[idx].fn as T;
  },
}));

jest.mock('react-native', () => ({
  Platform: mockPlatform,
}));

jest.mock('expo-file-system/legacy', () => mockFileSystem);

jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: mockStartActivityAsync,
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
}));

jest.mock('../../services/updateService', () => ({
  checkForUpdate: (...args: unknown[]) => mockCheckForUpdate(...args),
}));

import { cleanupUpdateApk, isAppUpdateSupported, useAppUpdate } from '../useAppUpdate';
import type { UseAppUpdateReturn } from '../useAppUpdate';

const EXPECTED_APK_URI = 'file:///data/user/0/app/cache/update.apk';

function renderUseAppUpdate() {
  hookStates.length = 0;
  hookRefs.length = 0;
  hookCallbacks.length = 0;

  const container: { current: UseAppUpdateReturn } = {
    current: null as unknown as UseAppUpdateReturn,
  };

  const render = () => {
    isRendering = true;
    stateIdx = 0;
    refIdx = 0;
    cbIdx = 0;
    try {
      container.current = useAppUpdate();
    } finally {
      isRendering = false;
    }
  };

  activeRender = render;
  render();
  return container;
}

async function prepareUpdateAvailable() {
  mockCheckForUpdate.mockResolvedValue({
    status: 'update_available',
    latestVersion: '1.1.0',
    downloadUrl: 'https://github.com/example/releases/download/v1.1.0/app-release.apk',
    error: null,
  });

  const hook = renderUseAppUpdate();
  await hook.current.checkForUpdates();
  expect(hook.current.phase).toBe('update_available');
  mockDeleteAsync.mockClear();
  return hook;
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
    mockPlatform.OS = 'android';
    mockFileSystem.cacheDirectory = 'file:///data/user/0/app/cache/';
    mockDeleteAsync.mockResolvedValue(undefined);
    mockCreateDownloadResumable.mockReturnValue({
      downloadAsync: mockDownloadAsync,
    });
    mockGetContentUriAsync.mockResolvedValue('content://app.provider/cache/update.apk');
    mockStartActivityAsync.mockResolvedValue({ resultCode: 0 });
  });

  afterEach(() => {
    activeRender = null;
  });

  describe('platform support', () => {
    it('reports isSupported as true on Android and false on iOS', () => {
      expect(renderUseAppUpdate().current.isSupported).toBe(true);

      mockPlatform.OS = 'ios';
      expect(renderUseAppUpdate().current.isSupported).toBe(false);
    });

    it('rejects checkForUpdates on iOS without calling updateService or touching the APK cache', async () => {
      mockPlatform.OS = 'ios';
      const hook = renderUseAppUpdate();

      await hook.current.checkForUpdates();

      expect(mockCheckForUpdate).not.toHaveBeenCalled();
      expect(mockDeleteAsync).not.toHaveBeenCalled();
      expect(hook.current.phase).toBe('error');
      expect(hook.current.errorMessage).toBe('Automatic updates are only supported on Android.');
    });

    it('checks for updates normally on Android', async () => {
      const hook = await prepareUpdateAvailable();

      expect(mockCheckForUpdate).toHaveBeenCalledWith('1.0.0');
      expect(hook.current.latestVersion).toBe('1.1.0');
    });
  });

  describe('download HTTP status validation', () => {
    it.each([404, 500, 503, 204, 304])(
      'shows a download error, never launches installer, and deletes update.apk when HTTP status is %i',
      async (status) => {
        const hook = await prepareUpdateAvailable();
        mockDownloadAsync.mockResolvedValue({
          uri: EXPECTED_APK_URI,
          status,
          headers: {},
          mimeType: 'text/html',
        });

        await hook.current.downloadAndInstall();

        expect(hook.current.phase).toBe('error');
        expect(hook.current.errorMessage).toMatch(/download failed/i);
        expect(mockGetContentUriAsync).not.toHaveBeenCalled();
        expect(mockStartActivityAsync).not.toHaveBeenCalled();
        expect(mockDeleteAsync).toHaveBeenCalledWith(EXPECTED_APK_URI, { idempotent: true });
      }
    );

    it('shows a download error and deletes partial update.apk when downloadAsync returns undefined', async () => {
      const hook = await prepareUpdateAvailable();
      mockDownloadAsync.mockResolvedValue(undefined);

      await hook.current.downloadAndInstall();

      expect(hook.current.phase).toBe('error');
      expect(hook.current.errorMessage).toMatch(/download failed/i);
      expect(mockGetContentUriAsync).not.toHaveBeenCalled();
      expect(mockStartActivityAsync).not.toHaveBeenCalled();
      expect(mockDeleteAsync).toHaveBeenCalledWith(EXPECTED_APK_URI, { idempotent: true });
    });

    it('shows a download error and deletes partial update.apk when downloadAsync rejects', async () => {
      const hook = await prepareUpdateAvailable();
      mockDownloadAsync.mockRejectedValue(new Error('Network dropped'));

      await hook.current.downloadAndInstall();

      expect(hook.current.phase).toBe('error');
      expect(hook.current.errorMessage).toMatch(/download failed/i);
      expect(hook.current.downloadProgress).toBeNull();
      expect(mockGetContentUriAsync).not.toHaveBeenCalled();
      expect(mockStartActivityAsync).not.toHaveBeenCalled();
      expect(mockDeleteAsync).toHaveBeenCalledWith(EXPECTED_APK_URI, { idempotent: true });

      // Ensures in-flight lock was released so user can check for updates again.
      await hook.current.checkForUpdates();
      expect(hook.current.phase).toBe('update_available');
    });

    it('shows a download error when cacheDirectory is unavailable', async () => {
      const hook = await prepareUpdateAvailable();
      mockFileSystem.cacheDirectory = null;

      await hook.current.downloadAndInstall();

      expect(hook.current.phase).toBe('error');
      expect(hook.current.errorMessage).toMatch(/download failed/i);
      expect(mockCreateDownloadResumable).not.toHaveBeenCalled();
      expect(mockStartActivityAsync).not.toHaveBeenCalled();
    });
  });

  describe('installer failure handling', () => {
    it('shows an installer-specific error message distinct from download failure and deletes update.apk when startActivityAsync rejects', async () => {
      const downloadFailHook = await prepareUpdateAvailable();
      mockDownloadAsync.mockRejectedValueOnce(new Error('Network error'));
      await downloadFailHook.current.downloadAndInstall();
      const downloadErrorMsg = downloadFailHook.current.errorMessage;

      const installFailHook = await prepareUpdateAvailable();
      mockDownloadAsync.mockResolvedValueOnce({
        uri: EXPECTED_APK_URI,
        status: 200,
        headers: {},
        mimeType: 'application/vnd.android.package-archive',
      });
      mockStartActivityAsync.mockRejectedValueOnce(new Error('No activity found'));

      await installFailHook.current.downloadAndInstall();

      expect(installFailHook.current.phase).toBe('error');
      expect(installFailHook.current.errorMessage).toBeTruthy();
      expect(installFailHook.current.errorMessage).not.toBe(downloadErrorMsg);
      expect(installFailHook.current.errorMessage).toMatch(/install/i);
      expect(mockDeleteAsync).toHaveBeenCalledWith(EXPECTED_APK_URI, { idempotent: true });
    });

    it('shows an installer-specific error message and deletes update.apk when getContentUriAsync rejects', async () => {
      const hook = await prepareUpdateAvailable();
      mockDownloadAsync.mockResolvedValueOnce({
        uri: EXPECTED_APK_URI,
        status: 200,
        headers: {},
        mimeType: 'application/vnd.android.package-archive',
      });
      mockGetContentUriAsync.mockRejectedValueOnce(new Error('FileProvider failure'));

      await hook.current.downloadAndInstall();

      expect(hook.current.phase).toBe('error');
      expect(hook.current.errorMessage).toMatch(/install/i);
      expect(hook.current.errorMessage).not.toMatch(/download failed/i);
      expect(mockStartActivityAsync).not.toHaveBeenCalled();
      expect(mockDeleteAsync).toHaveBeenCalledWith(EXPECTED_APK_URI, { idempotent: true });
    });
  });

  describe('successful download and install', () => {
    it('launches Android package installer on HTTP 200 without deleting update.apk mid-install', async () => {
      const hook = await prepareUpdateAvailable();
      mockDownloadAsync.mockResolvedValueOnce({
        uri: EXPECTED_APK_URI,
        status: 200,
        headers: {},
        mimeType: 'application/vnd.android.package-archive',
      });

      await hook.current.downloadAndInstall();

      expect(mockGetContentUriAsync).toHaveBeenCalledWith(EXPECTED_APK_URI);
      expect(mockStartActivityAsync).toHaveBeenCalledWith('android.intent.action.VIEW', {
        data: 'content://app.provider/cache/update.apk',
        type: 'application/vnd.android.package-archive',
        flags: 1 | 268435456,
      });
      expect(mockDeleteAsync).not.toHaveBeenCalled();
      expect(hook.current.phase).toBe('idle');
    });
  });

  describe('leftover APK cleanup', () => {
    it('cleans up leftover update.apk when checking for updates on Android', async () => {
      mockCheckForUpdate.mockResolvedValue({
        status: 'up_to_date',
        latestVersion: '1.0.0',
        downloadUrl: null,
        error: null,
      });

      const hook = renderUseAppUpdate();
      await hook.current.checkForUpdates();

      expect(mockDeleteAsync).toHaveBeenCalledWith(EXPECTED_APK_URI, { idempotent: true });
      expect(hook.current.phase).toBe('up_to_date');
    });

    it('exports cleanupUpdateApk to remove leftover cached APK on startup and tolerates errors', async () => {
      await cleanupUpdateApk();
      expect(mockDeleteAsync).toHaveBeenCalledWith(EXPECTED_APK_URI, { idempotent: true });

      mockDeleteAsync.mockRejectedValueOnce(new Error('Permission denied'));
      await expect(cleanupUpdateApk()).resolves.toBeUndefined();

      mockDeleteAsync.mockClear();
      mockFileSystem.cacheDirectory = null;
      await expect(cleanupUpdateApk()).resolves.toBeUndefined();
      expect(mockDeleteAsync).not.toHaveBeenCalled();
    });
  });
});
