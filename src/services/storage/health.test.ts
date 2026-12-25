/**
 * The Health tab's reads: the newest ended trip with its stored diagnostics parsed back into checks, and the trends across
 * all ended trips.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import type { SummaryRow } from '../../core/analysis/summary';
import type { TrendPoint } from '../../core/analysis/trends';
import { EN } from '../../core/i18n/en';
import type { Diagnostics } from '../../core/obd/diagnostics';
import { GENERIC } from '../../core/vehicles/generic';
import { GP5 } from '../../core/vehicles/gp5';
import { openNodeDb } from '../../../test/nodeSqlite';
import { createTrip, endTrip, migrate, setTripInfo, type SqlDb } from './Database';
import { latestTripHealth, loadTrends } from './health';

const OLD = '2c1f0c9e-1a4b-4f7d-9c2e-0b3a5d6e7f80';
const MID = '5e2a1d3c-9b8f-4a6e-8d1c-2f3a4b5c6d7e';
const NEW = '8f14e45f-ceea-467f-aab9-9b1c1e2b7c31';
const OPEN = '4d5e6f70-8192-4a3b-8c4d-5e6f708192a3';

/** Rows for one PID: `values` from `tStart`, one second apart. */
const series = (name: string, values: readonly number[], ecu: string | null = '0E', tStart = 0): SummaryRow[] =>
  values.map((value: number, i: number): SummaryRow => ({ t: tStart + i, ecu, name, value }));

const insertRows = async (db: SqlDb, tripId: string, rows: readonly SummaryRow[]): Promise<void> => {
  for (const row of rows) {
    await db.runAsync(
      'INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [tripId, row.t, row.ecu, '00', row.name, row.value, ''],
    );
  }
};

/** The diagnostics stored with the sample drive. */
const FIXTURE: Diagnostics = JSON.parse(
  readFileSync(join(__dirname, '../../../test/fixtures/sample-drive/diagnostics.json'), 'utf8'),
) as Diagnostics;

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

describe('latestTripHealth', () => {
  it('is null with no trips at all', async () => {
    expect(await latestTripHealth(await openDb(), GP5, EN)).toBeNull();
  });

  it('is null while the only trip is still open', async () => {
    const db = await openDb();
    await createTrip(db, OPEN, '2026-11-17T09:00:00.000Z');
    await insertRows(db, OPEN, series('coolant_temp', [58, 60]));

    expect(await latestTripHealth(db, GP5, EN)).toBeNull();
  });

  it('reads the newer of two ended trips with its stored diagnostics', async () => {
    const db = await openDb();
    await createTrip(db, OLD, '2026-11-16T09:00:00.000Z');
    await endTrip(db, OLD, '2026-11-16T09:10:00.000Z');
    await createTrip(db, NEW, '2026-11-17T09:00:00.000Z');
    await insertRows(db, NEW, series('coolant_temp', [58, 60, 82]));
    await setTripInfo(db, NEW, new Map(), FIXTURE);
    await endTrip(db, NEW, '2026-11-17T09:10:00.000Z');

    const health = await latestTripHealth(db, GP5, EN);
    expect(health?.tripId).toBe(NEW);
    expect(health?.startedAt).toBe('2026-11-17T09:00:00.000Z');
    expect(health?.checks).toHaveLength(8);
    expect(health?.checks.find((check): boolean => check.id === 'faults')?.status).toBe('green');
  });

  it('rejects diagnostics that do not match the schema', async () => {
    const db = await openDb();
    await createTrip(db, NEW, '2026-11-17T09:00:00.000Z');
    await db.runAsync('UPDATE trips SET diagnostics = ? WHERE id = ?', ['{"0E": {"stored": 5}}', NEW]);
    await endTrip(db, NEW, '2026-11-17T09:10:00.000Z');

    await expect(latestTripHealth(db, GP5, EN)).rejects.toThrow();
  });

  it('reports distance as unknown on the first ended trip with no prior history', async () => {
    const db = await openDb();
    await createTrip(db, NEW, '2026-11-17T09:00:00.000Z');
    await insertRows(db, NEW, series('distance_since_clear', [1000, 1020]));
    await endTrip(db, NEW, '2026-11-17T09:20:00.000Z');

    for (const profile of [GENERIC, GP5]) {
      const health = await latestTripHealth(db, profile, EN);
      const distance = health?.checks.find((check): boolean => check.id === 'distance');
      expect(distance?.status).toBe('unknown');
      expect(distance?.line).toContain('0E 1020 km');
    }
  });

  it('reports distance as green when equal or higher than earlier ended trips on GENERIC and GP5', async () => {
    const db = await openDb();
    await createTrip(db, OLD, '2026-11-16T09:00:00.000Z');
    await insertRows(db, OLD, series('distance_since_clear', [1000, 1050]));
    await endTrip(db, OLD, '2026-11-16T09:20:00.000Z');

    await createTrip(db, NEW, '2026-11-17T09:00:00.000Z');
    await insertRows(db, NEW, series('distance_since_clear', [1050]));
    await endTrip(db, NEW, '2026-11-17T09:20:00.000Z');

    for (const profile of [GENERIC, GP5]) {
      const health = await latestTripHealth(db, profile, EN);
      const distance = health?.checks.find((check): boolean => check.id === 'distance');
      expect(distance?.status).toBe('green');
      expect(distance?.line).toBe('0E 1050 km (previous high: 0E 1050 km)');
    }
  });

  it('compares against the highest value across all earlier ended trips and ignores open trips', async () => {
    const db = await openDb();
    await createTrip(db, OLD, '2026-11-15T09:00:00.000Z');
    await insertRows(db, OLD, series('distance_since_clear', [1500]));
    await endTrip(db, OLD, '2026-11-15T09:20:00.000Z');

    await createTrip(db, MID, '2026-11-16T09:00:00.000Z');
    await insertRows(db, MID, series('distance_since_clear', [1200]));
    await endTrip(db, MID, '2026-11-16T09:20:00.000Z');

    await createTrip(db, NEW, '2026-11-17T09:00:00.000Z');
    await insertRows(db, NEW, series('distance_since_clear', [1300]));
    await endTrip(db, NEW, '2026-11-17T09:20:00.000Z');

    // An open trip with a huge value must not affect prior maximums.
    await createTrip(db, OPEN, '2026-11-18T09:00:00.000Z');
    await insertRows(db, OPEN, series('distance_since_clear', [9999]));

    const health = await latestTripHealth(db, GENERIC, EN);
    const distance = health?.checks.find((check): boolean => check.id === 'distance');
    expect(distance?.status).toBe('watch');
    expect(distance?.line).toContain('0E 1500 km');
    expect(distance?.line).not.toContain('9999');
  });

  it('tracks multiple ECUs independently and coalesces null ECU to ?', async () => {
    const db = await openDb();
    await createTrip(db, OLD, '2026-11-16T09:00:00.000Z');
    await insertRows(db, OLD, [
      ...series('distance_since_clear', [1000], '0E'),
      ...series('distance_since_clear', [2500], '05'),
      ...series('distance_since_clear', [400], null),
    ]);
    await endTrip(db, OLD, '2026-11-16T09:20:00.000Z');

    await createTrip(db, NEW, '2026-11-17T09:00:00.000Z');
    await insertRows(db, NEW, [
      ...series('distance_since_clear', [1100], '0E'),
      ...series('distance_since_clear', [50], '05'),
      ...series('distance_since_clear', [420], null),
    ]);
    await endTrip(db, NEW, '2026-11-17T09:20:00.000Z');

    const health = await latestTripHealth(db, GP5, EN);
    const distance = health?.checks.find((check): boolean => check.id === 'distance');
    expect(distance?.status).toBe('watch');
    expect(distance?.line).toContain('05 2500 km');
    expect(distance?.line).not.toContain('0E 1000');
  });
});

describe('loadTrends', () => {
  const load = async (db: SqlDb): Promise<TrendPoint[][]> => {
    const calls: TrendPoint[][] = [];
    await loadTrends(db, GP5, (trends: TrendPoint[]): void => void calls.push(trends));
    return calls;
  };

  it('lists ended trips oldest first, and again only when a summary was filled', async () => {
    const db = await openDb();
    await createTrip(db, NEW, '2026-11-17T09:00:00.000Z');
    await insertRows(db, NEW, [...series('rpm', [900, 900]), ...series('ltft_b1', [-1.5, 0.75])]);
    await setTripInfo(db, NEW, new Map(), FIXTURE);
    await endTrip(db, NEW, '2026-11-17T09:10:00.000Z');
    await createTrip(db, OLD, '2026-11-16T09:00:00.000Z');
    await endTrip(db, OLD, '2026-11-16T09:10:00.000Z');
    await createTrip(db, OPEN, '2026-11-18T09:00:00.000Z');

    const [stored, filled, ...rest] = await load(db);
    expect(stored?.map((p): string => p.tripId)).toEqual([OLD, NEW]);
    expect(stored?.[1]).toMatchObject({ ltft: null, misfires: [2, 3, 4, 0] });
    expect(filled?.[1]?.ltft).toEqual({ min: -1.5, max: 0.75 });
    expect(rest).toHaveLength(0);
    expect(await load(db)).toHaveLength(1);
  });
});
