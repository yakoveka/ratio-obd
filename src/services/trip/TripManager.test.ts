/**
 * Trip lifecycle helpers against a real SQLite (`test/nodeSqlite.ts`).
 */

import { openNodeDb } from '../../../test/nodeSqlite';
import { createTrip, endTrip, migrate, type SqlDb } from '../storage/Database';
import { closeOpenTrips } from './TripManager';

const A = 'trip-a';
const B = 'trip-b';
const C = 'trip-c';
const STARTED = '2025-11-17T09:00:00.000Z';

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

/** Trip A is open with two readings and two raw lines, B is open with none, C already ended. */
const seed = async (db: SqlDb): Promise<void> => {
  await createTrip(db, A, STARTED);
  for (const t of [1763372400.25, 1763372460.5]) {
    await db.runAsync('INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      A,
      t,
      '0E',
      '0C',
      'rpm',
      800,
      'rpm',
    ]);
  }
  await db.runAsync('INSERT INTO raw_log (trip_id, line) VALUES (?, ?)', [A, '1763372400.250 >> ATZ']);
  await db.runAsync('INSERT INTO raw_log (trip_id, line) VALUES (?, ?)', [A, "1763372400.500 << '\\r\\rELM327 v2.3\\r\\r'"]);
  await createTrip(db, B, STARTED);
  await createTrip(db, C, STARTED);
  await endTrip(db, C, '2025-11-17T10:00:00.000Z');
};

const endedAt = async (db: SqlDb, id: string): Promise<string | null> => {
  const row = await db.getFirstAsync<{ ended_at: string | null }>('SELECT ended_at FROM trips WHERE id = ?', [id]);
  return row === null ? null : row.ended_at;
};

const count = async (db: SqlDb, table: 'readings' | 'raw_log', id: string): Promise<number> => {
  const row = await db.getFirstAsync<{ n: number }>(`SELECT count(*) AS n FROM ${table} WHERE trip_id = ?`, [id]);
  return row?.n ?? -1;
};

describe('closeOpenTrips', () => {
  it('ends an open trip at its last reading and keeps its rows', async () => {
    const db = await openDb();
    await seed(db);

    await closeOpenTrips(db);

    expect(await endedAt(db, A)).toBe(new Date(1763372460.5 * 1000).toISOString());
    expect(await count(db, 'readings', A)).toBe(2);
    expect(await count(db, 'raw_log', A)).toBe(2);
    expect(await db.getAllAsync('SELECT line FROM raw_log WHERE trip_id = ? ORDER BY seq', [A])).toEqual([
      { line: '1763372400.250 >> ATZ' },
      { line: "1763372400.500 << '\\r\\rELM327 v2.3\\r\\r'" },
    ]);
  });

  it('ends an open trip with no readings at its start', async () => {
    const db = await openDb();
    await seed(db);

    await closeOpenTrips(db);

    expect(await endedAt(db, B)).toBe(STARTED);
  });

  it('leaves an ended trip alone', async () => {
    const db = await openDb();
    await seed(db);

    await closeOpenTrips(db);

    expect(await endedAt(db, C)).toBe('2025-11-17T10:00:00.000Z');
  });

  it('returns the number of trips it closed', async () => {
    const db = await openDb();
    await seed(db);

    expect(await closeOpenTrips(db)).toBe(2);
    expect(await closeOpenTrips(db)).toBe(0);
  });
});
