import { DatabaseSync } from 'node:sqlite';
import {
  findOverlappingArtists,
  formatOverlapWarning,
  type TimedEntry,
} from '../scheduleOverlaps';
import type * as QueriesModule from '../../db/queries';

function makeEntry(
  showId: number,
  artist: string,
  startTime: string | null,
  endTime: string | null
): TimedEntry {
  return { showId, artist, startTime, endTime };
}

describe('findOverlappingArtists', () => {
  it('detects overlapping shows across midnight (FOO FIGHTERS & MOBY on July 8)', () => {
    const entries = [
      makeEntry(1, 'FOO FIGHTERS', '2026-07-08T22:00:00', '2026-07-09T00:30:00'),
      makeEntry(2, 'MOBY', '2026-07-08T22:40:00', '2026-07-09T00:30:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.get(1)).toEqual(['MOBY']);
    expect(conflicts.get(2)).toEqual(['FOO FIGHTERS']);
  });

  it('detects overlap when one show crosses midnight and another starts after midnight', () => {
    const entries = [
      makeEntry(10, 'NICK CAVE & THE BAD SEEDS', '2026-07-11T22:00:00', '2026-07-12T00:40:00'),
      makeEntry(11, 'DAVID BYRNE', '2026-07-12T00:05:00', '2026-07-12T02:00:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.get(10)).toEqual(['DAVID BYRNE']);
    expect(conflicts.get(11)).toEqual(['NICK CAVE & THE BAD SEEDS']);
  });

  it('handles midnight-crossing shows whose endTime kept the same calendar date', () => {
    const entries = [
      makeEntry(1, 'FOO FIGHTERS', '2026-07-08T22:00:00', '2026-07-08T00:30:00'),
      makeEntry(2, 'LATE SET', '2026-07-09T00:10:00', '2026-07-09T01:00:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.get(1)).toEqual(['LATE SET']);
    expect(conflicts.get(2)).toEqual(['FOO FIGHTERS']);
  });

  it('does not mark back-to-back shows where one ends as the next starts', () => {
    const entries = [
      makeEntry(1, 'WOLF ALICE', '2026-07-08T20:20:00', '2026-07-08T22:00:00'),
      makeEntry(2, 'FOO FIGHTERS', '2026-07-08T22:00:00', '2026-07-09T00:30:00'),
      makeEntry(3, 'LATE CLOSER', '2026-07-09T00:30:00', '2026-07-09T02:00:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.size).toBe(0);
  });

  it('ignores shows without set times or with incomplete set times', () => {
    const entries = [
      makeEntry(1, 'FOO FIGHTERS', '2026-07-08T22:00:00', '2026-07-09T00:30:00'),
      makeEntry(2, 'TBA ACT 1', null, null),
      makeEntry(3, 'TBA ACT 2', null, null),
      makeEntry(4, 'PARTIAL START', '2026-07-08T22:30:00', null),
      makeEntry(5, 'PARTIAL END', null, '2026-07-08T23:30:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.size).toBe(0);
  });

  it('lists all conflicting artists in chronological order for three-way overlaps', () => {
    // Passed in unsorted order intentionally
    const entries = [
      makeEntry(3, 'THE VACCINES', '2026-07-08T23:10:00', '2026-07-09T00:30:00'),
      makeEntry(2, 'MOBY', '2026-07-08T22:40:00', '2026-07-09T00:30:00'),
      makeEntry(1, 'FOO FIGHTERS', '2026-07-08T22:00:00', '2026-07-09T00:30:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.get(1)).toEqual(['MOBY', 'THE VACCINES']);
    expect(conflicts.get(2)).toEqual(['FOO FIGHTERS', 'THE VACCINES']);
    expect(conflicts.get(3)).toEqual(['FOO FIGHTERS', 'MOBY']);
  });

  it('handles partial chains where one long set overlaps two non-overlapping sets', () => {
    const entries = [
      makeEntry(1, 'LONG SET', '2026-07-08T21:00:00', '2026-07-08T23:30:00'),
      makeEntry(2, 'EARLY ACT', '2026-07-08T21:30:00', '2026-07-08T22:00:00'),
      makeEntry(3, 'LATE ACT', '2026-07-08T22:15:00', '2026-07-08T23:00:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.get(1)).toEqual(['EARLY ACT', 'LATE ACT']);
    expect(conflicts.get(2)).toEqual(['LONG SET']);
    expect(conflicts.get(3)).toEqual(['LONG SET']);
  });

  it('detects shows with identical start and end times', () => {
    const entries = [
      makeEntry(1, 'JEHNNY BETH', '2026-07-08T18:55:00', '2026-07-08T20:10:00'),
      makeEntry(2, 'THE WARNING', '2026-07-08T18:55:00', '2026-07-08T20:10:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.get(1)).toEqual(['THE WARNING']);
    expect(conflicts.get(2)).toEqual(['JEHNNY BETH']);
  });

  it('does not flag shows at the same wall-clock time on different days', () => {
    const entries = [
      makeEntry(1, 'FOO FIGHTERS', '2026-07-08T22:00:00', '2026-07-09T00:30:00'),
      makeEntry(2, 'JENNIE', '2026-07-09T22:45:00', '2026-07-10T00:30:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.size).toBe(0);
  });

  it('ignores invalid timestamps and zero-duration entries', () => {
    const entries = [
      makeEntry(1, 'VALID', '2026-07-08T22:00:00', '2026-07-08T23:00:00'),
      makeEntry(2, 'ZERO', '2026-07-08T22:30:00', '2026-07-08T22:30:00'),
      makeEntry(3, 'INVALID', 'not-a-date', '2026-07-08T23:00:00'),
      makeEntry(4, 'OVERFLOW', '2026-02-30T22:00:00', '2026-02-30T23:00:00'),
    ];

    const conflicts = findOverlappingArtists(entries);
    expect(conflicts.size).toBe(0);
  });
});

describe('formatOverlapWarning', () => {
  it('returns null when there are no conflicts', () => {
    expect(formatOverlapWarning(undefined)).toBeNull();
    expect(formatOverlapWarning([])).toBeNull();
  });

  it('formats a single conflicting artist', () => {
    expect(formatOverlapWarning(['MOBY'])).toBe('Overlaps with MOBY');
  });

  it('joins multiple conflicting artists with commas', () => {
    expect(formatOverlapWarning(['MOBY', 'THE VACCINES'])).toBe(
      'Overlaps with MOBY, THE VACCINES'
    );
  });
});

describe('saving overlapping shows in SQLite', () => {
  type Params = Array<string | number | null>;
  let mockDb: DatabaseSync;

  beforeEach(() => {
    mockDb = new DatabaseSync(':memory:');
  });

  afterEach(() => {
    mockDb.close();
  });

  it('allows saving overlapping shows and detects the clash on seeded Mad Cool data', async () => {
    let queries!: typeof QueriesModule;
    jest.isolateModules(() => {
      jest.doMock('expo-sqlite', () => ({
        openDatabaseAsync: jest.fn(async () => ({
          execAsync: async (sql: string): Promise<void> => {
            mockDb.exec(sql);
          },
          runAsync: async (sql: string, params: Params = []) => {
            const r = mockDb.prepare(sql).run(...params);
            return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
          },
          getFirstAsync: async <T,>(sql: string, params: Params = []): Promise<T | null> =>
            (mockDb.prepare(sql).get(...params) as T | undefined) ?? null,
          getAllAsync: async <T,>(sql: string, params: Params = []): Promise<T[]> =>
            mockDb.prepare(sql).all(...params) as T[],
          withTransactionAsync: async (task: () => Promise<void>): Promise<void> => {
            mockDb.exec('BEGIN');
            try {
              await task();
              mockDb.exec('COMMIT');
            } catch (error) {
              mockDb.exec('ROLLBACK');
              throw error;
            }
          },
        })),
      }));
      queries = require('../../db/queries');
    });

    const festivals = await queries.getFestivals();
    const madCool = festivals.find((f) => f.slug === 'mad-cool-2026')!;
    const shows = await queries.getAllShows(madCool.id);

    const fooFighters = shows.find((s) => s.artist === 'FOO FIGHTERS')!;
    const moby = shows.find((s) => s.artist === 'MOBY')!;
    const wolfAlice = shows.find((s) => s.artist === 'WOLF ALICE')!;

    // Saving overlapping shows is allowed
    await queries.addToSchedule(wolfAlice.id);
    await queries.addToSchedule(fooFighters.id);
    await queries.addToSchedule(moby.id);

    const schedule = await queries.getSchedule(madCool.id);
    expect(schedule.map((e) => e.artist)).toEqual(['WOLF ALICE', 'FOO FIGHTERS', 'MOBY']);

    const conflicts = findOverlappingArtists(schedule);
    expect(conflicts.has(wolfAlice.id)).toBe(false);
    expect(conflicts.get(fooFighters.id)).toEqual(['MOBY']);
    expect(conflicts.get(moby.id)).toEqual(['FOO FIGHTERS']);
  });
});
