import type { ScheduleEntry } from '../types';

export type TimedEntry = Pick<ScheduleEntry, 'showId' | 'artist' | 'startTime' | 'endTime'>;

const WALL_CLOCK_ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Parses an ISO 8601 timestamp into epoch milliseconds.
 *
 * Wall-clock timestamps without a timezone offset (the format stored in SQLite)
 * are parsed in UTC so overlap checks are deterministic and unaffected by
 * device timezones or DST transitions. Timestamps with an explicit timezone
 * designator fall back to `Date.parse`.
 */
function parseTimeMs(isoString: string | null): number | null {
  if (!isoString) return null;

  const match = WALL_CLOCK_ISO_RE.exec(isoString);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = match[6] ? Number(match[6]) : 0;
    const ms = match[7] ? Number(match[7].padEnd(3, '0').slice(0, 3)) : 0;

    const timestamp = Date.UTC(year, month - 1, day, hour, minute, second, ms);
    const check = new Date(timestamp);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day ||
      check.getUTCHours() !== hour ||
      check.getUTCMinutes() !== minute ||
      check.getUTCSeconds() !== second
    ) {
      return null;
    }
    return timestamp;
  }

  const parsed = Date.parse(isoString);
  return Number.isNaN(parsed) ? null : parsed;
}

function getInterval(entry: TimedEntry): { startMs: number; endMs: number } | null {
  const startMs = parseTimeMs(entry.startTime);
  let endMs = parseTimeMs(entry.endTime);
  if (startMs === null || endMs === null) return null;

  // Defensive handling if a midnight-crossing entry keeps the same calendar
  // date on endTime (e.g. 2026-07-08T22:00:00 -> 2026-07-08T00:30:00).
  if (
    endMs < startMs &&
    entry.startTime &&
    entry.endTime &&
    entry.startTime.slice(0, 10) === entry.endTime.slice(0, 10)
  ) {
    endMs += MS_PER_DAY;
  }

  if (endMs <= startMs) return null;
  return { startMs, endMs };
}

/**
 * Finds overlapping saved shows.
 *
 * Returns a map from `showId` to the ordered list of conflicting artist names.
 * - Shows missing `startTime` or `endTime` are ignored.
 * - Back-to-back shows (`a.end === b.start`) are not marked as overlapping.
 * - Overlaps across midnight are detected via full timestamp comparison.
 */
export function findOverlappingArtists(
  entries: readonly TimedEntry[]
): Map<number, string[]> {
  const timed: Array<{ entry: TimedEntry; startMs: number; endMs: number }> = [];

  for (const entry of entries) {
    const interval = getInterval(entry);
    if (interval) {
      timed.push({ entry, ...interval });
    }
  }

  // Sort chronologically by start time, then end time, then artist name so
  // conflicting artist names appear in deterministic schedule order.
  timed.sort((a, b) => {
    if (a.startMs !== b.startMs) return a.startMs - b.startMs;
    if (a.endMs !== b.endMs) return a.endMs - b.endMs;
    return a.entry.artist.localeCompare(b.entry.artist);
  });

  const conflicts = new Map<number, string[]>();

  for (let i = 0; i < timed.length; i++) {
    const a = timed[i];
    for (let j = i + 1; j < timed.length; j++) {
      const b = timed[j];
      // Because `timed` is sorted by startMs, once b.startMs >= a.endMs no
      // subsequent entry can overlap `a`.
      if (b.startMs >= a.endMs) break;

      if (a.entry.showId === b.entry.showId) continue;

      if (a.startMs < b.endMs && b.startMs < a.endMs) {
        const aList = conflicts.get(a.entry.showId) ?? [];
        aList.push(b.entry.artist);
        conflicts.set(a.entry.showId, aList);

        const bList = conflicts.get(b.entry.showId) ?? [];
        bList.push(a.entry.artist);
        conflicts.set(b.entry.showId, bList);
      }
    }
  }

  return conflicts;
}

/**
 * Formats a human-readable overlap warning for a show card, or null when the
 * show has no conflicts.
 */
export function formatOverlapWarning(
  conflictingArtists: readonly string[] | undefined
): string | null {
  if (!conflictingArtists || conflictingArtists.length === 0) return null;
  return `Overlaps with ${conflictingArtists.join(', ')}`;
}
