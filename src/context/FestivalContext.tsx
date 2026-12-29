import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { Colors } from '../constants/theme';
import { getFestivals } from '../db/queries';
import type { Festival } from '../types';

interface FestivalContextValue {
  festivals: Festival[];   // most recently added first
  festival: Festival;      // currently selected
  selectFestival: (festivalId: number) => void;
}

const FestivalContext = createContext<FestivalContextValue | null>(null);

// Loads the festival list once and tracks the selection in memory. Every
// launch starts on the most recently added festival.
export function FestivalProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [festivals, setFestivals] = useState<Festival[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    (async () => {
      try {
        const list = await getFestivals();
        if (cancelled) return;
        if (list.length === 0) {
          setError('No festival data was found in the local database.');
          return;
        }
        setFestivals(list);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to initialize the local database.';
        setError(message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const handleRetry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  const festival = festivals.find((f) => f.id === selectedId) ?? festivals[0];

  const value = useMemo<FestivalContextValue | null>(
    () => (festival ? { festivals, festival, selectFestival: setSelectedId } : null),
    [festivals, festival]
  );

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Failed to load festival data</Text>
        <Text style={styles.errorMessage}>{error}</Text>
        <Pressable
          style={styles.retryButton}
          onPress={handleRetry}
          accessibilityRole="button"
          accessibilityLabel="Retry loading festival data"
        >
          <Text style={styles.retryButtonText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!value) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return <FestivalContext.Provider value={value}>{children}</FestivalContext.Provider>;
}

export function useFestival(): FestivalContextValue {
  const value = useContext(FestivalContext);
  if (!value) throw new Error('useFestival must be used inside <FestivalProvider>');
  return value;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    paddingHorizontal: 24,
  },
  errorTitle: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  errorMessage: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
  },
  retryButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
  },
  retryButtonText: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
});
