import type { Show } from '../types';

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function filterShowsByArtist<T extends Pick<Show, 'artist'>>(
  shows: T[],
  query: string
): T[] {
  const normalizedQuery = normalizeSearchText(query).trim();
  if (normalizedQuery === '') {
    return shows;
  }
  return shows.filter((show) =>
    normalizeSearchText(show.artist).includes(normalizedQuery)
  );
}

export function getLineupEmptyMessage(
  query: string,
  isDayFiltered = false
): string {
  const trimmed = query.trim();
  if (trimmed === '') {
    return 'No shows on this day.';
  }
  if (isDayFiltered) {
    return `No artists matching "${trimmed}" on this day.`;
  }
  return `No artists matching "${trimmed}".`;
}
