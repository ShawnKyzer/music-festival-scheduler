import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import Constants from 'expo-constants';
import { checkForUpdate } from '../services/updateService';
import type { DownloadProgress } from '../types';

export const UPDATE_APK_FILENAME = 'update.apk';

export function getUpdateApkUri(): string | null {
  if (!FileSystem.cacheDirectory) return null;
  return `${FileSystem.cacheDirectory}${UPDATE_APK_FILENAME}`;
}

export async function cleanupUpdateApk(uri?: string | null): Promise<void> {
  const targetUri = uri ?? getUpdateApkUri();
  if (!targetUri) return;
  try {
    await FileSystem.deleteAsync(targetUri, { idempotent: true });
  } catch {
    // Best-effort cleanup so filesystem errors never mask update flow or errors.
  }
}

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'update_available'
  | 'up_to_date'
  | 'downloading'
  | 'installing'
  | 'error';

export function isAppUpdateSupported(platformOS: string = Platform.OS): boolean {
  return platformOS === 'android';
}

export interface UseAppUpdateReturn {
  isSupported: boolean;
  phase: UpdatePhase;
  latestVersion: string | null;
  downloadProgress: DownloadProgress | null;
  errorMessage: string | null;
  checkForUpdates: () => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  reset: () => void;
}

export function useAppUpdate(): UseAppUpdateReturn {
  const isSupported = isAppUpdateSupported();
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const downloadUrlRef = useRef<string | null>(null);
  const isInFlight = useRef(false);

  const reset = useCallback(() => {
    setPhase('idle');
    setLatestVersion(null);
    setDownloadProgress(null);
    setErrorMessage(null);
    downloadUrlRef.current = null;
    isInFlight.current = false;
  }, []);

  const checkForUpdates = useCallback(async () => {
    if (isInFlight.current) return;

    if (!isAppUpdateSupported()) {
      setErrorMessage('Automatic updates are only supported on Android.');
      setPhase('error');
      return;
    }

    isInFlight.current = true;
    setPhase('checking');
    setErrorMessage(null);

    if (Platform.OS === 'android') {
      await cleanupUpdateApk();
    }

    const currentVersion = Constants.expoConfig?.version ?? '0.0.0';
    const result = await checkForUpdate(currentVersion);

    if (result.status === 'error') {
      setErrorMessage(result.error);
      setPhase('error');
      isInFlight.current = false;
      return;
    }

    setLatestVersion(result.latestVersion);

    if (result.status === 'up_to_date') {
      setPhase('up_to_date');
      isInFlight.current = false;
      return;
    }

    downloadUrlRef.current = result.downloadUrl;
    setPhase('update_available');
    isInFlight.current = false;
  }, []);

  const downloadAndInstall = useCallback(async () => {
    if (isInFlight.current || !downloadUrlRef.current) return;

    if (!isAppUpdateSupported()) {
      setErrorMessage('Automatic install is only supported on Android.');
      setPhase('error');
      return;
    }

    const localUri = getUpdateApkUri();
    if (!localUri) {
      setErrorMessage('Download failed. Please try again.');
      setPhase('error');
      return;
    }

    isInFlight.current = true;
    setPhase('downloading');
    setErrorMessage(null);
    setDownloadProgress({ totalBytes: 0, downloadedBytes: 0, fraction: 0 });

    let downloadedUri: string;
    try {
      const downloadResumable = FileSystem.createDownloadResumable(
        downloadUrlRef.current,
        localUri,
        {},
        (progress) => {
          const { totalBytesWritten, totalBytesExpectedToWrite } = progress;
          const fraction =
            totalBytesExpectedToWrite > 0
              ? totalBytesWritten / totalBytesExpectedToWrite
              : 0;
          setDownloadProgress({
            totalBytes: totalBytesExpectedToWrite,
            downloadedBytes: totalBytesWritten,
            fraction,
          });
        }
      );

      const result = await downloadResumable.downloadAsync();
      if (!result || !result.uri) {
        await cleanupUpdateApk(localUri);
        setDownloadProgress(null);
        setErrorMessage('Download failed. Please try again.');
        setPhase('error');
        isInFlight.current = false;
        return;
      }

      if (result.status !== 200) {
        await cleanupUpdateApk(result.uri);
        if (result.uri !== localUri) {
          await cleanupUpdateApk(localUri);
        }
        setDownloadProgress(null);
        setErrorMessage(`Download failed (HTTP ${result.status}). Please try again.`);
        setPhase('error');
        isInFlight.current = false;
        return;
      }

      downloadedUri = result.uri;
    } catch {
      await cleanupUpdateApk(localUri);
      setDownloadProgress(null);
      setErrorMessage('Download failed. Please try again.');
      setPhase('error');
      isInFlight.current = false;
      return;
    }

    setPhase('installing');
    try {
      const contentUri = await FileSystem.getContentUriAsync(downloadedUri);
      // ACTION_VIEW with the APK MIME type fires the OS package installer on Android 7+.
      // Flags: FLAG_GRANT_READ_URI_PERMISSION (1) | FLAG_ACTIVITY_NEW_TASK (268435456)
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: contentUri,
        type: 'application/vnd.android.package-archive',
        flags: 1 | 268435456,
      });
    } catch {
      await cleanupUpdateApk(downloadedUri);
      if (downloadedUri !== localUri) {
        await cleanupUpdateApk(localUri);
      }
      setDownloadProgress(null);
      setErrorMessage('Could not launch the installer. Please try again.');
      setPhase('error');
      isInFlight.current = false;
      return;
    }

    reset();
  }, [reset]);

  return {
    isSupported,
    phase,
    latestVersion,
    downloadProgress,
    errorMessage,
    checkForUpdates,
    downloadAndInstall,
    reset,
  };
}
