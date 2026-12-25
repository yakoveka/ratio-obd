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
import { GP5 } from '../../core/vehicles/gp5';
import { openNodeDb } from '../../../test/nodeSqlite';
import { createTrip, endTrip, migrate, setTripInfo, type SqlDb } from './Database';
import { latestTripHealth, loadTrends } from './health';

const OLD = '2c1f0c9e-1a4b-4f7d-9c2e-0b3a5d6e7f80';
const NEW = '8f14e45f-ceea-467f-aab9-9b1c1e2b7c31';
const OPEN = '4d5e6f70-8192-4a3b-8c4d-5e6f708192a3';

/** Rows for one PID: `values` from `tStart`, one second apart. */
const series = (name: string, values: readonly number[], ecu = '0E', tStart = 0): SummaryRow[] =>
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
