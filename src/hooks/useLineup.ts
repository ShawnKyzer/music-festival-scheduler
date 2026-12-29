import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  getFestivalDays,
  getAllShows,
  getShowsByDay,
  getScheduledShowIds,
  addToSchedule,
  removeFromSchedule,
} from '../db/queries';
import type { Show } from '../types';

export interface UseLineupResult {
  days: string[];
  selectedDay: string;
  setSelectedDay: (day: string) => void;
  shows: Show[];
  scheduledIds: Set<number>;
  loading: boolean;
  handleToggle: (showId: number) => Promise<void>;
}

export function useLineup(festivalId: number, allDays: string = 'all'): UseLineupResult {
  const [days, setDays] = useState<string[]>([]);
  const [selectedDay, setSelectedDay] = useState<string>(allDays);
  const [shows, setShows] = useState<Show[]>([]);
  const [scheduledIds, setScheduledIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSelectedDay(allDays);
    (async () => {
      const festivalDays = await getFestivalDays(festivalId);
      if (cancelled) return;
      setDays(festivalDays);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [festivalId, allDays]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const dayShows =
        selectedDay === allDays
          ? await getAllShows(festivalId)
          : await getShowsByDay(festivalId, selectedDay);
      if (cancelled) return;
      setShows(dayShows);
    })();
    return () => {
      cancelled = true;
    };
  }, [festivalId, selectedDay, allDays]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const ids = await getScheduledShowIds(festivalId);
        if (cancelled) return;
        setScheduledIds(ids);
      })();
      return () => {
        cancelled = true;
      };
    }, [festivalId])
  );

  const handleToggle = useCallback(
    async (showId: number) => {
      if (scheduledIds.has(showId)) {
        await removeFromSchedule(showId);
        setScheduledIds((prev) => {
          const next = new Set(prev);
          next.delete(showId);
          return next;
        });
      } else {
        await addToSchedule(showId);
        setScheduledIds((prev) => new Set(prev).add(showId));
      }
    },
    [scheduledIds]
  );

  return {
    days,
    selectedDay,
    setSelectedDay,
    shows,
    scheduledIds,
    loading,
    handleToggle,
  };
}
