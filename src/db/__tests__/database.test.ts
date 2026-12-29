/**
 * Database initialization caching and failure recovery tests.
 *
 * Covers concurrent startup sharing one in-flight initialization attempt,
 * clearing the cached promise on failure, and recovering on a subsequent call.
 */
import { DatabaseSync } from 'node:sqlite';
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
});
