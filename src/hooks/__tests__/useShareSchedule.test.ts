import type { LayoutChangeEvent, View } from 'react-native';
import { MAX_SHARE_IMAGE_HEIGHT_PX } from '../../utils/shareImage';

const mockAlert = jest.fn();
const mockCaptureRef = jest.fn();
const mockIsAvailableAsync = jest.fn();
const mockShareAsync = jest.fn();
const mockAddShareHistory = jest.fn();

let mockPixelRatio = 3;
let mockPlatformOS: 'android' | 'ios' = 'android';

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useRef: <T,>(initial: T) => ({ current: initial }),
    useState: <T,>(initial: T) => {
      let value = initial;
      const setValue = (next: T | ((prev: T) => T)) => {
        value = typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
      };
      return [value, setValue] as const;
    },
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

jest.mock('react-native', () => ({
  Alert: { alert: (...args: unknown[]) => mockAlert(...args) },
  PixelRatio: { get: () => mockPixelRatio },
  Platform: {
    get OS() {
      return mockPlatformOS;
    },
  },
  View: class {},
}));

jest.mock('react-native-view-shot', () => ({
  captureRef: (...args: unknown[]) => mockCaptureRef(...args),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: (...args: unknown[]) => mockIsAvailableAsync(...args),
  shareAsync: (...args: unknown[]) => mockShareAsync(...args),
}));

jest.mock('../../db/queries', () => ({
  addShareHistory: (...args: unknown[]) => mockAddShareHistory(...args),
}));

import { useShareSchedule } from '../useShareSchedule';

describe('useShareSchedule', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPixelRatio = 3;
    mockPlatformOS = 'android';
    mockIsAvailableAsync.mockResolvedValue(true);
    mockCaptureRef.mockResolvedValue('file:///tmp/schedule.png');
  });

  it('passes both width and height in physical pixels to captureRef on 3x Android', async () => {
    const hook = useShareSchedule('Mad Cool 2026');
    hook.viewRef.current = {
      measure: (cb: (x: number, y: number, w: number, h: number) => void) => {
        cb(0, 0, 360, 800);
      },
    } as unknown as View;

    await hook.capturePreview(null, 12);

    expect(mockCaptureRef).toHaveBeenCalledTimes(1);
    expect(mockCaptureRef).toHaveBeenCalledWith(hook.viewRef, {
      format: 'png',
      quality: 1.0,
      result: 'tmpfile',
      width: 1080,
      height: 2400,
    });
  });

  it('passes both width and height in points to captureRef on 3x iOS', async () => {
    mockPlatformOS = 'ios';
    mockPixelRatio = 3;

    const hook = useShareSchedule('Mad Cool 2026');
    hook.viewRef.current = {
      measure: (cb: (x: number, y: number, w: number, h: number) => void) => {
        cb(0, 0, 360, 800);
      },
    } as unknown as View;

    await hook.capturePreview('2026-07-08', 8);

    expect(mockCaptureRef).toHaveBeenCalledTimes(1);
    expect(mockCaptureRef).toHaveBeenCalledWith(hook.viewRef, {
      format: 'png',
      quality: 1.0,
      result: 'tmpfile',
      width: 360,
      height: 800,
    });
  });

  it('caps capture height at MAX_SHARE_IMAGE_HEIGHT_PX for oversized layouts', async () => {
    const hook = useShareSchedule('Primavera Sound 2027');
    hook.viewRef.current = {
      measure: (cb: (x: number, y: number, w: number, h: number) => void) => {
        cb(0, 0, 360, 5000);
      },
    } as unknown as View;

    await hook.capturePreview(null, 152);

    expect(mockCaptureRef).toHaveBeenCalledWith(hook.viewRef, {
      format: 'png',
      quality: 1.0,
      result: 'tmpfile',
      width: 1080,
      height: MAX_SHARE_IMAGE_HEIGHT_PX,
    });
  });

  it('falls back to handleViewLayout dimensions when measure is unavailable', async () => {
    const hook = useShareSchedule('Mad Cool 2026');
    hook.handleViewLayout({
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 600 } },
    } as LayoutChangeEvent);
    hook.viewRef.current = {} as unknown as View;

    await hook.capturePreview(null, 6);

    expect(mockCaptureRef).toHaveBeenCalledWith(hook.viewRef, {
      format: 'png',
      quality: 1.0,
      result: 'tmpfile',
      width: 1080,
      height: 1800,
    });
  });

  it('alerts and skips captureRef when view layout dimensions are missing', async () => {
    const hook = useShareSchedule('Mad Cool 2026');
    hook.viewRef.current = {} as unknown as View;

    await hook.capturePreview(null, 6);

    expect(mockCaptureRef).not.toHaveBeenCalled();
    expect(mockAlert).toHaveBeenCalledWith(
      'Error',
      'Could not capture the schedule image.'
    );
  });
});
