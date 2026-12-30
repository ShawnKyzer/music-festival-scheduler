/**
 * Database initialization caching and failure recovery tests.
 *
 * Covers concurrent startup sharing one in-flight initialization attempt,
 * clearing the cached promise on failure, and recovering on a subsequent call.
 */
import { DatabaseSync } from 'node:sqlite';
import PRIMAVERA_2027_SHOWS from '../seeds/primavera2027';
import type * as DatabaseModule from '../database';
import type * as QueriesModule from '../queries';

type Params = Array<string | number | null>;

function adapt(db: DatabaseSync, hooks?: { onExec?: (sql: string) => void; onClose?: () => void }) {
  return {
    execAsync: async (sql: string): Promise<void> => {
      hooks?.onExec?.(sql);
      db.exec(sql);
    },
    runAsync: async (sql: string, params: Params = []) => {
      const r = db.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    getFirstAsync: async <T>(sql: string, params: Params = []): Promise<T | null> =>
      (db.prepare(sql).get(...params) as T | undefined) ?? null,
    getAllAsync: async <T>(sql: string, params: Params = []): Promise<T[]> =>
      db.prepare(sql).all(...params) as T[],
    withTransactionAsync: async (task: () => Promise<void>): Promise<void> => {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    closeAsync: async (): Promise<void> => {
      hooks?.onClose?.();
    },
  };
}

const mockOpenDatabaseAsync = jest.fn();

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: (...args: unknown[]) => mockOpenDatabaseAsync(...args),
}));

function loadFreshModules(): { database: typeof DatabaseModule; queries: typeof QueriesModule } {
  let database!: typeof DatabaseModule;
  let queries!: typeof QueriesModule;
  jest.isolateModules(() => {
    database = require('../database');
    queries = require('../queries');
  });
  return { database, queries };
}

const openDbs: DatabaseSync[] = [];

function createMemoryDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  openDbs.push(db);
  return db;
}

beforeEach(() => {
  mockOpenDatabaseAsync.mockReset();
});

afterEach(() => {
  while (openDbs.length > 0) {
    openDbs.pop()?.close();
  }
});

describe('getDatabase', () => {
  it('shares a single in-flight initialization across concurrent callers', async () => {
    let resolveOpen!: (value: ReturnType<typeof adapt>) => void;
    mockOpenDatabaseAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOpen = resolve;
        })
    );

    const { database } = loadFreshModules();
    const p1 = database.getDatabase();
    const p2 = database.getDatabase();
    expect(p1).toBe(p2);
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);

    resolveOpen(adapt(createMemoryDb()));
    const [db1, db2] = await Promise.all([p1, p2]);
    expect(db1).toBe(db2);
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);

    // Subsequent call returns the cached handle without reopening.
    const db3 = await database.getDatabase();
    expect(db3).toBe(db1);
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);
  });

  it('clears the cached promise after a one-time open failure and recovers on retry', async () => {
    let rejectOpen!: (reason: Error) => void;
    mockOpenDatabaseAsync
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectOpen = reject;
          })
      )
      .mockImplementationOnce(async () => adapt(createMemoryDb()));

    const { database, queries } = loadFreshModules();

    // Concurrent callers during the failing attempt share the same in-flight promise.
    const p1 = database.getDatabase();
    const p2 = database.getDatabase();
    expect(p1).toBe(p2);
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);

    rejectOpen(new Error('transient open failure'));
    await expect(p1).rejects.toThrow('transient open failure');
    await expect(p2).rejects.toThrow('transient open failure');

    // Next call starts a fresh attempt and succeeds.
    const festivals = await queries.getFestivals();
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(2);
    expect(festivals.map((f) => f.slug)).toEqual(['primavera-sound-2027', 'mad-cool-2026']);
  });

  it('clears the cached promise and closes the handle after a schema init failure', async () => {
    const closeSpy = jest.fn();
    mockOpenDatabaseAsync
      .mockImplementationOnce(async () =>
        adapt(createMemoryDb(), {
          onExec: (sql) => {
            if (sql.includes('CREATE TABLE')) {
              throw new Error('disk full during schema init');
            }
          },
          onClose: closeSpy,
        })
      )
      .mockImplementationOnce(async () => adapt(createMemoryDb()));

    const { database, queries } = loadFreshModules();

    await expect(database.getDatabase()).rejects.toThrow('disk full during schema init');
    expect(closeSpy).toHaveBeenCalledTimes(1);

    // Retry opens cleanly and completes schema initialization.
    const festivals = await queries.getFestivals();
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(2);
    expect(festivals).toHaveLength(2);
  });

  it('rolls back baseline seeding when show inserts fail after stages are inserted and retries cleanly on the same database', async () => {
    const sharedDb = createMemoryDb();
    const closeSpy = jest.fn();
    let stagesInserted = false;

    mockOpenDatabaseAsync
      .mockImplementationOnce(async () =>
        adapt(sharedDb, {
          onExec: (sql) => {
            if (sql.includes('INSERT INTO stages')) {
              stagesInserted = true;
            }
            if (sql.includes('INSERT INTO shows')) {
              throw new Error('disk full during show seed');
            }
          },
          onClose: closeSpy,
        })
      )
      .mockImplementationOnce(async () => adapt(sharedDb));

    const { database, queries } = loadFreshModules();

    await expect(database.getDatabase()).rejects.toThrow('disk full during show seed');
    expect(stagesInserted).toBe(true);
    expect(closeSpy).toHaveBeenCalledTimes(1);

    // Partial seed must have rolled back completely so retry performs a full seed.
    expect(sharedDb.prepare('SELECT COUNT(*) as count FROM stages').get()).toEqual({ count: 0 });
    expect(sharedDb.prepare('SELECT COUNT(*) as count FROM shows').get()).toEqual({ count: 0 });
    expect(sharedDb.prepare('PRAGMA user_version').get()).toEqual({ user_version: 0 });

    // Retry against the exact same database should seed the complete Mad Cool
    // lineup (83 shows across 5 stages) and migrate cleanly to V2.
    const festivals = await queries.getFestivals();
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(2);
    expect(festivals.map((f) => f.slug)).toEqual(['primavera-sound-2027', 'mad-cool-2026']);

    const [primavera, madCool] = festivals;
    const madCoolStages = await queries.getAllStages(madCool.id);
    const madCoolShows = await queries.getAllShows(madCool.id);
    const primaveraShows = await queries.getAllShows(primavera.id);

    expect(madCoolStages.map((s) => s.id)).toEqual([1, 2, 3, 4, 5]);
    expect(madCoolShows).toHaveLength(83);
    expect(madCoolShows.every((s) => s.stageName !== null && s.startTime !== null)).toBe(true);
    expect(primaveraShows).toHaveLength(PRIMAVERA_2027_SHOWS.length);
    expect(sharedDb.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
    expect(sharedDb.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('rolls back baseline seeding when setting user_version fails and retries without duplicating shows', async () => {
    const sharedDb = createMemoryDb();

    mockOpenDatabaseAsync
      .mockImplementationOnce(async () =>
        adapt(sharedDb, {
          onExec: (sql) => {
            if (sql.includes('PRAGMA user_version = 1')) {
              throw new Error('disk full updating baseline user_version');
            }
          },
        })
      )
      .mockImplementationOnce(async () => adapt(sharedDb));

    const { database, queries } = loadFreshModules();

    await expect(database.getDatabase()).rejects.toThrow(
      'disk full updating baseline user_version'
    );
    expect(sharedDb.prepare('SELECT COUNT(*) as count FROM stages').get()).toEqual({ count: 0 });
    expect(sharedDb.prepare('SELECT COUNT(*) as count FROM shows').get()).toEqual({ count: 0 });
    expect(sharedDb.prepare('PRAGMA user_version').get()).toEqual({ user_version: 0 });

    const [, madCool] = await queries.getFestivals();
    const madCoolShows = await queries.getAllShows(madCool.id);
    expect(madCoolShows).toHaveLength(83);
    expect(sharedDb.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
  });

  it('makes migration 1 atomic and retry-safe on a V0 database', async () => {
    const sharedDb = createMemoryDb();
    sharedDb.exec(`
      CREATE TABLE stages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        location TEXT NOT NULL
      );
      CREATE TABLE shows (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        artist TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        stage_id INTEGER NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        FOREIGN KEY (stage_id) REFERENCES stages(id)
      );
      INSERT INTO stages (name, location) VALUES
        ('Stage 1', 'Main'),
        ('Stage 2', 'North'),
        ('Stage 3', 'East'),
        ('Stage 4', 'South'),
        ('Stage 5', 'West');
      INSERT INTO shows (artist, description, stage_id, start_time, end_time) VALUES
        ('THE WAR ON DRUGS', 'Rock', 2, '2026-07-08T21:00:00', '2026-07-08T22:30:00'),
        ('THE VACCINES', 'Indie', 2, '2026-07-11T21:00:00', '2026-07-11T22:00:00');
      PRAGMA user_version = 0;
    `);

    mockOpenDatabaseAsync
      .mockImplementationOnce(async () =>
        adapt(sharedDb, {
          onExec: (sql) => {
            if (sql.includes('PRAGMA user_version = 1')) {
              throw new Error('disk full updating v1 user_version');
            }
          },
        })
      )
      .mockImplementationOnce(async () => adapt(sharedDb));

    const { database, queries } = loadFreshModules();

    await expect(database.getDatabase()).rejects.toThrow('disk full updating v1 user_version');

    // Migration 1 updates and newly inserted acts must all be rolled back.
    expect(sharedDb.prepare('PRAGMA user_version').get()).toEqual({ user_version: 0 });
    expect(sharedDb.prepare('SELECT COUNT(*) as count FROM shows').get()).toEqual({ count: 2 });
    expect(
      sharedDb.prepare("SELECT stage_id FROM shows WHERE artist = 'THE VACCINES'").get()
    ).toEqual({ stage_id: 2 });

    // Retrying on the same DB applies migration 1 once (no duplicate acts) and migrates to V2.
    const [, madCool] = await queries.getFestivals();
    const madCoolShows = await queries.getAllShows(madCool.id);
    expect(madCoolShows).toHaveLength(13); // 2 original + 11 newly announced acts
    expect(madCoolShows.filter((s) => s.artist === 'LIENS TRES DANGEREUX')).toHaveLength(1);
    expect(madCoolShows.find((s) => s.artist === 'THE VACCINES')).toMatchObject({
      stageId: 3,
      startTime: '2026-07-08T23:10:00',
      endTime: '2026-07-09T00:30:00',
    });
    expect(madCoolShows.find((s) => s.artist === 'THE WAR ON DRUGS')?.endTime).toBe(
      '2026-07-08T22:40:00'
    );
    expect(sharedDb.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
    expect(sharedDb.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });
});
