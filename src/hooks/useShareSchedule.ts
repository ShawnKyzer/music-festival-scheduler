import { useRef, useCallback, useState } from 'react';
import {
  Alert,
  PixelRatio,
  Platform,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { addShareHistory } from '../db/queries';
import { computeCaptureDimensions } from '../utils/shareImage';

interface LayoutSize {
  width: number;
  height: number;
}

const MEASURE_TIMEOUT_MS = 250;

function isValidLayout(layout: LayoutSize | null): layout is LayoutSize {
  return (
    layout !== null &&
    Number.isFinite(layout.width) &&
    layout.width > 0 &&
    Number.isFinite(layout.height) &&
    layout.height > 0
  );
}

function resolveViewLayout(
  view: View,
  fallbackLayout: LayoutSize | null
): Promise<LayoutSize | null> {
  if (typeof view.measure !== 'function') {
    return Promise.resolve(fallbackLayout);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (layout: LayoutSize | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(layout);
    };

    const timer = setTimeout(() => {
      finish(fallbackLayout);
    }, MEASURE_TIMEOUT_MS);

    try {
      view.measure((_x, _y, width, height) => {
        const measured = { width, height };
        finish(isValidLayout(measured) ? measured : fallbackLayout);
      });
    } catch {
      finish(fallbackLayout);
    }
  });
}

interface UseShareScheduleResult {
  viewRef: React.RefObject<View | null>;
  isCapturing: boolean;
  isSending: boolean;
  previewUri: string | null;
  previewVisible: boolean;
  handleViewLayout: (event: LayoutChangeEvent) => void;
  capturePreview: (dayFilter: string | null, showCount: number) => Promise<void>;
  confirmShare: () => Promise<void>;
  cancelPreview: () => void;
}

export function useShareSchedule(festivalName: string): UseShareScheduleResult {
  const viewRef = useRef<View | null>(null);
  const layoutRef = useRef<LayoutSize | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const pendingRef = useRef<{ dayFilter: string | null; showCount: number } | null>(null);

  const handleViewLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (isValidLayout({ width, height })) {
      layoutRef.current = { width, height };
    }
  }, []);

  const capturePreview = useCallback(
    async (dayFilter: string | null, showCount: number): Promise<void> => {
      if (isCapturing) return;
      setIsCapturing(true);

      try {
        const available = await Sharing.isAvailableAsync();
        if (!available) {
          Alert.alert(
            'Sharing Not Available',
            'Sharing is not available on this device.'
          );
          return;
        }

        if (!viewRef.current) {
          Alert.alert('Error', 'Could not capture the schedule image.');
          return;
        }

        const layout = await resolveViewLayout(viewRef.current, layoutRef.current);
        if (!isValidLayout(layout)) {
          Alert.alert('Error', 'Could not capture the schedule image.');
          return;
        }

        const captureDimensions = computeCaptureDimensions({
          layoutWidth: layout.width,
          layoutHeight: layout.height,
          pixelRatio: PixelRatio.get(),
          platform: Platform.OS,
        });

        const uri = await captureRef(viewRef, {
          format: 'png',
          quality: 1.0,
          result: 'tmpfile',
          width: captureDimensions.width,
          height: captureDimensions.height,
        });

        pendingRef.current = { dayFilter, showCount };
        setPreviewUri(uri);
        setPreviewVisible(true);
      } catch (error) {
        Alert.alert(
          'Capture Failed',
          'Something went wrong while generating the image. Please try again.'
        );
      } finally {
        setIsCapturing(false);
      }
    },
    [isCapturing]
  );

  const confirmShare = useCallback(async (): Promise<void> => {
    if (!previewUri || isSending) return;
    setIsSending(true);

    try {
      await Sharing.shareAsync(previewUri, {
        mimeType: 'image/png',
        dialogTitle: `Share your ${festivalName} schedule`,
      });

      if (pendingRef.current) {
        await addShareHistory(
          pendingRef.current.dayFilter,
          pendingRef.current.showCount
        );
      }
    } catch (error) {
      Alert.alert(
        'Share Failed',
        'Something went wrong while sharing. Please try again.'
      );
    } finally {
      setIsSending(false);
      setPreviewVisible(false);
      setPreviewUri(null);
      pendingRef.current = null;
    }
  }, [previewUri, isSending, festivalName]);

  const cancelPreview = useCallback(() => {
    setPreviewVisible(false);
    setPreviewUri(null);
    pendingRef.current = null;
  }, []);

  return {
    viewRef,
    isCapturing,
    isSending,
    previewUri,
    previewVisible,
    handleViewLayout,
    capturePreview,
    confirmShare,
    cancelPreview,
  };
}
