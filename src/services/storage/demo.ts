/**
 * SQLite persistence for synthetic demo trips (`trips.is_demo = 1`).
 *
 * Loading demo trips is idempotent (replaces any prior demo rows) and clearing removes only `is_demo = 1` rows,
 * leaving real recorded trips untouched.
 */

import { summarize } from '../../core/analysis/summary';
import { tripPrint } from '../../core/analysis/tripPrint';
import { buildDemoTrips } from '../../core/demo/sampleData';
import type { Row } from '../../core/obd/scheduler';
import type { VehicleProfile } from '../../core/vehicles/generic';
import type { SqlDb } from './Database';

const CHUNK = 100;

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

const readingsSql = (n: number): string =>
  `INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES ${Array.from(
    { length: n },
    (): string => '(?, ?, ?, ?, ?, ?, ?)',
  ).join(', ')}`;

const supportedJson = (supported: ReadonlyMap<string, ReadonlySet<number>>): string => {
  const out: Record<string, string[]> = {};
  for (const [ecu, pids] of supported) {
    out[ecu] = [...pids].sort((a: number, b: number): number => a - b).map(hex2);
  }
  return JSON.stringify(out);
};

/** Counts currently stored demo trips (`is_demo = 1`). */
export const countDemoTrips = async (db: SqlDb): Promise<number> => {
  const row = await db.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM trips WHERE is_demo = 1');
  return row?.count ?? 0;
};

/**
 * Replaces any existing demo trips with a fresh synthetic set for `profile`, precomputing summaries and gear-fan
 * prints so Trips, Health, and Trends render immediately. Real trips (`is_demo = 0`) are never modified.
 */
export const loadDemoTrips = async (
  db: SqlDb,
  profile: VehicleProfile,
  now?: () => Date,
): Promise<number> => {
  const trips = buildDemoTrips(profile, now);
  await db.withTransactionAsync(async (): Promise<void> => {
    await db.runAsync('DELETE FROM readings WHERE trip_id IN (SELECT id FROM trips WHERE is_demo = 1)');
    await db.runAsync('DELETE FROM raw_log WHERE trip_id IN (SELECT id FROM trips WHERE is_demo = 1)');
    await db.runAsync('DELETE FROM trips WHERE is_demo = 1');

    for (const trip of trips) {
      const summary = summarize(trip.rows, profile);
      const print = tripPrint(trip.rows, profile);
      await db.runAsync(
        'INSERT INTO trips (id, started_at, ended_at, supported, diagnostics, summary, print, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
        [
          trip.id,
          trip.startedAt,
          trip.endedAt,
          supportedJson(trip.supported),
          JSON.stringify(trip.diagnostics),
          summary === null ? null : JSON.stringify(summary),
          JSON.stringify(print),
        ],
      );

      for (let i = 0; i < trip.rows.length; i += CHUNK) {
        const slice = trip.rows.slice(i, i + CHUNK);
        const params = slice.flatMap((row: Row): (string | number | null)[] => [
          trip.id,
          row.t,
          row.ecu,
          hex2(row.pid),
          row.name,
          row.value,
          row.unit,
        ]);
        await db.runAsync(readingsSql(slice.length), params);
      }

      for (const line of trip.rawLines) {
        await db.runAsync('INSERT INTO raw_log (trip_id, line) VALUES (?, ?)', [trip.id, line]);
      }
    }
  });
  return trips.length;
};

/**
 * Deletes every demo trip (`is_demo = 1`) together with its readings and raw_log rows while preserving real trips
 * and settings. Returns the number of demo trips removed.
 */
export const clearDemoTrips = async (db: SqlDb): Promise<number> => {
  let deleted = 0;
  await db.withTransactionAsync(async (): Promise<void> => {
    await db.runAsync('DELETE FROM readings WHERE trip_id IN (SELECT id FROM trips WHERE is_demo = 1)');
    await db.runAsync('DELETE FROM raw_log WHERE trip_id IN (SELECT id FROM trips WHERE is_demo = 1)');
    const res = await db.runAsync('DELETE FROM trips WHERE is_demo = 1');
    deleted = res.changes;
  });
  return deleted;
};
