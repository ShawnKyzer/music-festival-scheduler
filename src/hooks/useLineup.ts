import { useCallback, useEffect, useRef, useState } from 'react';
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
  isRefreshingScheduledIds: boolean;
  handleToggle: (showId: number) => Promise<void>;
}

export function useLineup(festivalId: number, allDays: string = 'all'): UseLineupResult {
  const [days, setDays] = useState<string[]>([]);
  const [selectedDay, setSelectedDay] = useState<string>(allDays);
  const [shows, setShows] = useState<Show[]>([]);
  const [scheduledIds, setScheduledIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [isRefreshingScheduledIds, setIsRefreshingScheduledIds] = useState(true);

  const festivalIdRef = useRef(festivalId);
  festivalIdRef.current = festivalId;

  const scheduledIdsRef = useRef<Set<number>>(scheduledIds);
  const isFocusedRef = useRef(false);
  const isRefreshingRef = useRef(true);
  const refreshSeqRef = useRef(0);
  const mutationSeqRef = useRef(0);
  const pendingTogglesRef = useRef<Set<number>>(new Set());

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

  const refreshScheduledIds = useCallback(async (targetFestivalId: number) => {
    const refreshSeq = ++refreshSeqRef.current;
    isRefreshingRef.current = true;
    setIsRefreshingScheduledIds(true);

    try {
      while (true) {
        const startMutationSeq = mutationSeqRef.current;
        const ids = await getScheduledShowIds(targetFestivalId);
        if (refreshSeq !== refreshSeqRef.current || !isFocusedRef.current) {
          return;
        }
        if (mutationSeqRef.current !== startMutationSeq) {
          continue;
        }
        scheduledIdsRef.current = ids;
        setScheduledIds(ids);
        return;
      }
    } finally {
      if (refreshSeq === refreshSeqRef.current) {
        isRefreshingRef.current = false;
        setIsRefreshingScheduledIds(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      void refreshScheduledIds(festivalId);

      return () => {
        isFocusedRef.current = false;
        refreshSeqRef.current += 1;
      };
    }, [festivalId, refreshScheduledIds])
  );

  const handleToggle = useCallback(async (showId: number) => {
    if (isRefreshingRef.current || pendingTogglesRef.current.has(showId)) {
      return;
    }

    const activeFestivalId = festivalIdRef.current;
    const startRefreshSeq = refreshSeqRef.current;
    const wasScheduled = scheduledIdsRef.current.has(showId);
    pendingTogglesRef.current.add(showId);
    mutationSeqRef.current += 1;

    try {
      if (wasScheduled) {
        await removeFromSchedule(showId);
      } else {
        await addToSchedule(showId);
      }

      if (festivalIdRef.current !== activeFestivalId) {
        return;
      }

      mutationSeqRef.current += 1;
      const next = new Set(scheduledIdsRef.current);
      if (wasScheduled) {
        next.delete(showId);
      } else {
        next.add(showId);
      }
      scheduledIdsRef.current = next;
      setScheduledIds(next);

      if (
        refreshSeqRef.current !== startRefreshSeq &&
        isFocusedRef.current &&
        !isRefreshingRef.current
      ) {
        await refreshScheduledIds(activeFestivalId);
      }
    } finally {
      pendingTogglesRef.current.delete(showId);
    }
  }, [refreshScheduledIds]);

  return {
    days,
    selectedDay,
    setSelectedDay,
    shows,
    scheduledIds,
    loading,
    isRefreshingScheduledIds,
    handleToggle,
  };
}
