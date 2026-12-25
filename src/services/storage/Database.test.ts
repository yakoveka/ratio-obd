/**
 * Storage against a real SQLite (`test/nodeSqlite.ts`): migrations and their versioning, the trip row, and the
 * recorder's buffering, chunking and flush ordering.
 */

import type { Diagnostics } from '../../core/obd/diagnostics';
import type { Row } from '../../core/obd/scheduler';
import { loadSupported } from '../../../test/fixtures';
import { openNodeDb } from '../../../test/nodeSqlite';
import {
  createTrip,
  deleteAllTrips,
  deleteTrip,
  endTrip,
  getTripStorageStats,
  MIGRATIONS,
  migrate,
  setTripInfo,
  TripRecorder,
  type SqlDb,
} from './Database';

const RUN = 'sample-drive';
const TRIP = '8f14e45f-ceea-467f-aab9-9b1c1e2b7c31';
const STARTED = '2026-11-17T09:00:00.000Z';

/** The methods {@link openNodeDb} implements, loose enough for a test to patch one of them. */
interface NodeDb {
  execAsync: (sql: string) => Promise<void>;
  runAsync: (sql: string, ...params: unknown[]) => Promise<{ lastInsertRowId: number; changes: number }>;
  getAllAsync: <T>(sql: string, ...params: unknown[]) => Promise<T[]>;
  getFirstAsync: <T>(sql: string, ...params: unknown[]) => Promise<T | null>;
  withTransactionAsync: (task: () => Promise<void>) => Promise<void>;
}

const patchable = (db: SqlDb): NodeDb => db as unknown as NodeDb;

const row = (t: number, pid: number, value: number): Row => ({
  ecu: '0E',
  pid,
  name: 'rpm',
  value,
  unit: 'rpm',
  t,
});

const openTrip = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  await createTrip(db, TRIP, STARTED);
  return db;
};

const userVersion = async (db: SqlDb): Promise<number> =>
  (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? -1;

const tables = async (db: SqlDb): Promise<string[]> =>
  (
    await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
  ).map((r: { name: string }): string => r.name);

const readingValues = async (db: SqlDb): Promise<number[]> =>
  (await db.getAllAsync<{ value: number }>('SELECT value FROM readings ORDER BY rowid')).map(
    (r: { value: number }): number => r.value,
  );

describe('migrate', () => {
  it('creates the schema and stamps the version', async () => {
    const db = openNodeDb();
    await migrate(db);
    expect(await tables(db)).toEqual(['raw_log', 'readings', 'settings', 'trips']);
    expect(await userVersion(db)).toBe(MIGRATIONS.length);
  });

  it('does nothing on an up-to-date database', async () => {
    const db = openNodeDb();
    await migrate(db);
    await migrate(db);
    expect(await userVersion(db)).toBe(MIGRATIONS.length);
  });

  it('runs only the entries the database has not seen', async () => {
    const db = openNodeDb();
    await migrate(db);
    await migrate(db, [...MIGRATIONS, 'CREATE TABLE extra (x INTEGER);']);
    expect(await userVersion(db)).toBe(MIGRATIONS.length + 1);
    expect(await tables(db)).toEqual(['extra', 'raw_log', 'readings', 'settings', 'trips']);
  });

  it('leaves the version and the schema alone when a migration fails', async () => {
    const db = openNodeDb();
    await expect(migrate(db, ['CREATE TABLE a (x); NOT SQL'])).rejects.toThrow();
    expect(await userVersion(db)).toBe(0);
    expect(await tables(db)).toEqual([]);
  });
});

describe('trip row', () => {
  const diagnostics: Diagnostics = {
    '0E': { mil: false, dtc_count: 0, stored: [], pending: [], permanent: [] },
  };

  it('round-trips supported, diagnostics and the end time', async () => {
    const db = await openTrip();
    const loaded = loadSupported(`${RUN}/supported.json`);
    const supported = new Map<string, Set<number>>(
      Object.entries(loaded).map(([ecu, pids]): [string, Set<number>] => [
        ecu,
        new Set(pids.map((hex: string): number => parseInt(hex, 16))),
      ]),
    );
    await setTripInfo(db, TRIP, supported, diagnostics);
    await endTrip(db, TRIP, '2026-11-17T09:40:00.000Z');
    const stored = await db.getFirstAsync<{
      started_at: string;
      ended_at: string | null;
      supported: string | null;
      diagnostics: string | null;
    }>('SELECT started_at, ended_at, supported, diagnostics FROM trips WHERE id = ?', [TRIP]);
    if (stored === null) throw new Error('the trip row is missing');
    expect(stored.started_at).toBe(STARTED);
    expect(stored.ended_at).toBe('2026-11-17T09:40:00.000Z');
    if (stored.supported === null) throw new Error('supported is null');
    const back = JSON.parse(stored.supported) as Record<string, string[]>;
    expect(back).toEqual(loaded);
    expect(Object.keys(back)).toEqual(Object.keys(loaded));
    expect(JSON.parse(stored.diagnostics ?? 'null')).toEqual(diagnostics);
  });
});

describe('TripRecorder', () => {
  it('writes rows and raw lines with the trip id, in insertion order', async () => {
    const db = await openTrip();
    const rec = new TripRecorder(db, TRIP, { flushMs: 60_000 });
    rec.addRow(row(1794650238.155, 0x0c, 1918));
    rec.addRow(row(1794650238.155, 0x0d, 51));
    rec.addRawLine('1794650234.330 >> ATZ');
    rec.addRawLine("1794650235.590 << '\\r\\rELM327 v2.3\\r\\r'");
    await rec.close();
    expect(
      await db.getAllAsync('SELECT trip_id, t, ecu, pid, name, value, unit FROM readings ORDER BY rowid'),
    ).toEqual([
      { trip_id: TRIP, t: 1794650238.155, ecu: '0E', pid: '0C', name: 'rpm', value: 1918, unit: 'rpm' },
      { trip_id: TRIP, t: 1794650238.155, ecu: '0E', pid: '0D', name: 'rpm', value: 51, unit: 'rpm' },
    ]);
    expect(await db.getAllAsync('SELECT trip_id, line FROM raw_log ORDER BY seq')).toEqual([
      { trip_id: TRIP, line: '1794650234.330 >> ATZ' },
      { trip_id: TRIP, line: "1794650235.590 << '\\r\\rELM327 v2.3\\r\\r'" },
    ]);
  });

  it('stores more than one chunk of rows in one flush, in order', async () => {
    const db = await openTrip();
    const rec = new TripRecorder(db, TRIP, { flushMs: 60_000 });
    for (let i = 0; i < 250; i += 1) rec.addRow(row(1794650000 + i, 0x0c, i));
    await rec.close();
    expect(await readingValues(db)).toEqual(Array.from({ length: 250 }, (_v: unknown, i: number): number => i));
  });

  it('keeps a failed flush buffered for the next one', async () => {
    const db = await openTrip();
    const node = patchable(db);
    const original = node.withTransactionAsync.bind(node);
    let failures = 1;
    node.withTransactionAsync = async (task: () => Promise<void>): Promise<void> => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('disk full');
      }
      return original(task);
    };
    const rec = new TripRecorder(db, TRIP, { flushMs: 60_000 });
    rec.addRow(row(1794650000, 0x0c, 0));
    rec.addRow(row(1794650001, 0x0c, 1));
    await expect(rec.flush()).rejects.toThrow('disk full');
    expect(await readingValues(db)).toEqual([]);
    rec.addRow(row(1794650002, 0x0c, 2));
    await rec.flush();
    await rec.close();
    expect(await readingValues(db)).toEqual([0, 1, 2]);
  });

  it('never runs two flushes at once', async () => {
    const db = await openTrip();
    const node = patchable(db);
    const original = node.withTransactionAsync.bind(node);
    let active = 0;
    let peak = 0;
    node.withTransactionAsync = async (task: () => Promise<void>): Promise<void> => {
      active += 1;
      peak = Math.max(peak, active);
      try {
        await new Promise<void>((resolve: () => void): void => {
          setTimeout(resolve, 5);
        });
        return await original(task);
      } finally {
        active -= 1;
      }
    };
    const rec = new TripRecorder(db, TRIP, { flushMs: 60_000 });
    rec.addRow(row(1794650000, 0x0c, 0));
    const first = rec.flush();
    rec.addRow(row(1794650001, 0x0c, 1));
    const second = rec.flush();
    rec.addRow(row(1794650002, 0x0c, 2));
    const third = rec.flush();
    await Promise.all([first, second, third]);
    await rec.close();
    expect(peak).toBe(1);
    expect(await readingValues(db)).toEqual([0, 1, 2]);
  });

  it('flushes on its timer', async () => {
    jest.useFakeTimers();
    const db = await openTrip();
    const rec = new TripRecorder(db, TRIP, { flushMs: 1000 });
    rec.addRow(row(1794650000, 0x0c, 0));
    await jest.advanceTimersByTimeAsync(1000);
    expect(await readingValues(db)).toEqual([0]);
    await rec.close();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('buffers without touching the database', async () => {
    const db = await openTrip();
    const node = patchable(db);
    const original = node.withTransactionAsync.bind(node);
    let calls = 0;
    node.withTransactionAsync = async (task: () => Promise<void>): Promise<void> => {
      calls += 1;
      return original(task);
    };
    const rec = new TripRecorder(db, TRIP, { flushMs: 60_000 });
    expect(rec.addRow(row(1794650000, 0x0c, 0))).toBeUndefined();
    expect(rec.addRawLine('1794650234.330 >> ATZ')).toBeUndefined();
    expect(calls).toBe(0);
    await rec.close();
    expect(calls).toBe(1);
  });
});

describe('trip deletion and storage stats', () => {
  const TRIP_2 = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const ENDED = '2026-11-17T09:40:00.000Z';

  const populateTrip = async (db: SqlDb, id: string, startedAt: string, endedAt: string | null): Promise<void> => {
    await createTrip(db, id, startedAt);
    const rec = new TripRecorder(db, id, { flushMs: 60_000 });
    for (let i = 0; i < 50; i += 1) {
      rec.addRow(row(1794650000 + i, 0x0c, 1000 + i));
      rec.addRawLine(`1794650000.${i} >> 010C`);
    }
    await rec.close();
    if (endedAt !== null) await endTrip(db, id, endedAt);
  };

  it('deleteTrip removes readings, raw_log, and the trip row while preserving other trips and settings', async () => {
    const db = openNodeDb();
    await migrate(db);
    await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?)', ['unit_system', 'metric']);
    await populateTrip(db, TRIP, STARTED, ENDED);
    await populateTrip(db, TRIP_2, '2026-11-18T09:00:00.000Z', '2026-11-18T09:30:00.000Z');

    expect(await deleteTrip(db, TRIP)).toBe(true);
    expect(await deleteTrip(db, 'nonexistent-id')).toBe(false);

    const remainingTrips = await db.getAllAsync<{ id: string }>('SELECT id FROM trips');
    expect(remainingTrips).toEqual([{ id: TRIP_2 }]);
    expect(
      await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM readings WHERE trip_id = ?', [TRIP]),
    ).toEqual({ count: 0 });
    expect(
      await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM raw_log WHERE trip_id = ?', [TRIP]),
    ).toEqual({ count: 0 });
    expect(
      await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM readings WHERE trip_id = ?', [TRIP_2]),
    ).toEqual({ count: 50 });
    expect(
      await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['unit_system']),
    ).toEqual({ value: 'metric' });
  });

  it('deleteTrip refuses to delete an active open trip', async () => {
    const db = openNodeDb();
    await migrate(db);
    await populateTrip(db, TRIP, STARTED, null);

    await expect(deleteTrip(db, TRIP)).rejects.toThrow('active');
    expect(await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM trips')).toEqual({ count: 1 });
    expect(await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM readings')).toEqual({ count: 50 });
  });

  it('deleteAllTrips clears all trips, readings, and raw_log while keeping settings', async () => {
    const db = openNodeDb();
    await migrate(db);
    await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?)', ['vehicle_profile', 'gp5']);
    await populateTrip(db, TRIP, STARTED, ENDED);
    await populateTrip(db, TRIP_2, '2026-11-18T09:00:00.000Z', '2026-11-18T09:30:00.000Z');

    expect(await deleteAllTrips(db)).toBe(2);
    expect(await deleteAllTrips(db)).toBe(0);

    expect(await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM trips')).toEqual({ count: 0 });
    expect(await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM readings')).toEqual({ count: 0 });
    expect(await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM raw_log')).toEqual({ count: 0 });
    expect(
      await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['vehicle_profile']),
    ).toEqual({ value: 'gp5' });
  });

  it('deleteAllTrips refuses when an active open trip exists', async () => {
    const db = openNodeDb();
    await migrate(db);
    await populateTrip(db, TRIP, STARTED, ENDED);
    await populateTrip(db, TRIP_2, '2026-11-18T09:00:00.000Z', null);

    await expect(deleteAllTrips(db)).rejects.toThrow('active');
    expect(await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM trips')).toEqual({ count: 2 });
  });

  it('getTripStorageStats reports counts and approximate used bytes before and after deletion', async () => {
    const db = openNodeDb();
    await migrate(db);
    const empty = await getTripStorageStats(db);
    expect(empty.trips).toBe(0);
    expect(empty.readings).toBe(0);
    expect(empty.approxBytes).toBeGreaterThanOrEqual(0);

    await populateTrip(db, TRIP, STARTED, ENDED);
    await populateTrip(db, TRIP_2, '2026-11-18T09:00:00.000Z', '2026-11-18T09:30:00.000Z');
    const full = await getTripStorageStats(db);
    expect(full.trips).toBe(2);
    expect(full.readings).toBe(100);
    expect(full.approxBytes).toBeGreaterThan(empty.approxBytes);

    await deleteAllTrips(db);
    const afterClear = await getTripStorageStats(db);
    expect(afterClear.trips).toBe(0);
    expect(afterClear.readings).toBe(0);
    expect(afterClear.approxBytes).toBeLessThan(full.approxBytes);
  });
});
