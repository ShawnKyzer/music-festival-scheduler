import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  View,
  Image,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  type ImageLoadEvent,
} from 'react-native';
import { Colors } from '../constants/theme';

export const DEFAULT_PREVIEW_ASPECT_RATIO = 9 / 16;

export function calculateAspectRatio(
  width: number | undefined,
  height: number | undefined
): number | null {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return width / height;
}

interface SharePreviewModalProps {
  visible: boolean;
  imageUri: string | null;
  isSharing: boolean;
  onShare: () => void;
  onCancel: () => void;
}

export function SharePreviewModal({
  visible,
  imageUri,
  isSharing,
  onShare,
  onCancel,
}: SharePreviewModalProps) {
  const [measuredImage, setMeasuredImage] = useState<{
    uri: string;
    aspectRatio: number;
  } | null>(null);

  useEffect(() => {
    if (!imageUri) {
      setMeasuredImage(null);
      return;
    }

    let cancelled = false;

    const handleSizeSuccess = (width: number, height: number) => {
      if (cancelled) return;
      const ratio = calculateAspectRatio(width, height);
      setMeasuredImage({
        uri: imageUri,
        aspectRatio: ratio ?? DEFAULT_PREVIEW_ASPECT_RATIO,
      });
    };

    const handleSizeFailure = () => {
      if (cancelled) return;
      setMeasuredImage({
        uri: imageUri,
        aspectRatio: DEFAULT_PREVIEW_ASPECT_RATIO,
      });
    };

    try {
      Image.getSize(imageUri, handleSizeSuccess, handleSizeFailure);
    } catch {
      handleSizeFailure();
    }

    return () => {
      cancelled = true;
    };
  }, [imageUri]);

  const handleImageLoad = useCallback(
    (event: ImageLoadEvent) => {
      if (!imageUri) return;
      const source = event.nativeEvent?.source;
      const ratio = calculateAspectRatio(source?.width, source?.height);
      if (ratio === null) return;
      setMeasuredImage((prev) =>
        prev?.uri === imageUri && prev.aspectRatio === ratio
          ? prev
          : { uri: imageUri, aspectRatio: ratio }
      );
    },
    [imageUri]
  );

  const imageAspectRatio =
    imageUri && measuredImage?.uri === imageUri
      ? measuredImage.aspectRatio
      : null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <Text style={styles.title}>Preview</Text>

          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator
          >
            {imageUri && imageAspectRatio !== null ? (
              <Image
                source={{ uri: imageUri }}
                style={[styles.image, { aspectRatio: imageAspectRatio }]}
                resizeMode="contain"
                onLoad={handleImageLoad}
              />
            ) : (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.loadingText}>Generating image…</Text>
              </View>
            )}
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              style={styles.cancelButton}
              onPress={onCancel}
              disabled={isSharing}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.shareButton, (isSharing || !imageUri) && styles.shareButtonDisabled]}
              onPress={onShare}
              disabled={isSharing || !imageUri}
            >
              {isSharing ? (
                <ActivityIndicator size="small" color={Colors.text} />
              ) : (
                <Text style={styles.shareText}>Share</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  container: {
    width: '100%',
    maxHeight: '90%',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    overflow: 'hidden',
  },
  title: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  scrollArea: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 500,
  },
  scrollContent: {
    padding: 12,
    alignItems: 'center',
  },
  image: {
    width: '100%',
    borderRadius: 8,
  },
  loadingContainer: {
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: Colors.textSecondary,
    fontSize: 14,
  },
  actions: {
    flexDirection: 'row',
    padding: 16,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  cancelText: {
    color: Colors.textSecondary,
    fontSize: 16,
    fontWeight: '600',
  },
  shareButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
  },
  shareButtonDisabled: {
    opacity: 0.5,
  },
  shareText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
});
