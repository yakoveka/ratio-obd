/**
 * Storage of the trip summary: ended trips are filled once, open and empty trips stay without one, and the Trips tab
 * gets back exactly what `summarize` computed.
 */

import type { SummaryRow } from '../../core/analysis/summary';
import { summarize } from '../../core/analysis/summary';
import { tripPrint } from '../../core/analysis/tripPrint';
import { GENERIC } from '../../core/vehicles/generic';
import { GP5 } from '../../core/vehicles/gp5';
import { openNodeDb } from '../../../test/nodeSqlite';
import { createTrip, endTrip, migrate, type SqlDb } from './Database';
import { listTrips, loadTrips, type TripListItem } from './Export';
import { clearCachedTripAnalysis, fillSummaries, parseSummary } from './summaries';

const STARTED = '2026-11-17T09:00:00.000Z';
const ENDED = '2026-11-17T09:10:00.000Z';

const TRIP = '2c1f0c9e-1a4b-4f7d-9c2e-0b3a5d6e7f80';
const OPEN = '8f14e45f-ceea-467f-aab9-9b1c1e2b7c31';
const EMPTY = '4d5e6f70-8192-4a3b-8c4d-5e6f708192a3';

/** Rows for one PID: `values` from `tStart`, one second apart. */
const series = (name: string, values: readonly number[], ecu = '0E', tStart = 0): SummaryRow[] =>
  values.map((value: number, i: number): SummaryRow => ({ t: tStart + i, ecu, name, value }));

/** The same synthetic drive the `summarize` unit tests use. */
const drive = (): SummaryRow[] => [
  ...series('speed', [0, 0, 10, 10, 10, 10, 10, 10, 10, 10]),
  ...series('rpm', [0, 0, 0, 0, 1000, 1000, 0, 0, 0, 1000]),
  ...series('coolant_temp', [58, 58, 58, 61, 61, 71, 71, 71, 71, 81]),
  ...series('hv_battery_charge', [50, 60, 55]),
  ...series('ltft_b1', [0.78, 1.56]),
  ...series('stft_b1', [-12.5, 6.25]),
  ...series('module_voltage', [14.3, 14.5]),
  ...series('absolute_load', [0, 4000, 50]),
  ...series('distance_since_clear', [100, 105], '0E', 0),
];

const insertRows = async (db: SqlDb, tripId: string, rows: readonly SummaryRow[]): Promise<void> => {
  for (const row of rows) {
    await db.runAsync(
      'INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [tripId, row.t, row.ecu, '00', row.name, row.value, ''],
    );
  }
};

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

describe('fillSummaries', () => {
  it('fills an ended trip and lists it with that summary', async () => {
    const db = await openDb();
    await createTrip(db, TRIP, STARTED);
    await insertRows(db, TRIP, drive());
    await endTrip(db, TRIP, ENDED);

    expect(await fillSummaries(db, GP5)).toBe(1);
    const [item] = await listTrips(db);
    expect(item?.summary).toEqual(summarize(drive(), GP5));
    expect(item?.print).toEqual(tripPrint(drive(), GP5));
    expect(item?.print).toHaveLength(3);
  });

  it('adds the print to a trip summarised by an older build', async () => {
    const db = await openDb();
    await createTrip(db, TRIP, STARTED);
    await insertRows(db, TRIP, drive());
    await endTrip(db, TRIP, ENDED);
    await db.runAsync('UPDATE trips SET summary = ? WHERE id = ?', [JSON.stringify(summarize(drive(), GP5)), TRIP]);

    expect(await fillSummaries(db, GP5)).toBe(1);
    const [item] = await listTrips(db);
    expect(item?.print).toHaveLength(3);
  });

  it('leaves an open trip alone', async () => {
    const db = await openDb();
    await createTrip(db, OPEN, STARTED);
    await insertRows(db, OPEN, drive());

    expect(await fillSummaries(db, GP5)).toBe(0);
    const [item] = await listTrips(db);
    expect(item?.summary).toBeNull();
  });

  it('fills nothing a second time', async () => {
    const db = await openDb();
    await createTrip(db, TRIP, STARTED);
    await insertRows(db, TRIP, drive());
    await endTrip(db, TRIP, ENDED);

    expect(await fillSummaries(db, GP5)).toBe(1);
    expect(await fillSummaries(db, GP5)).toBe(0);
  });

  it('leaves an ended trip without readings null', async () => {
    const db = await openDb();
    await createTrip(db, EMPTY, STARTED);
    await endTrip(db, EMPTY, ENDED);

    expect(await fillSummaries(db, GP5)).toBe(0);
    const [item] = await listTrips(db);
    expect(item?.summary).toBeNull();
  });

  it('recomputes cached summaries and prints after clearCachedTripAnalysis', async () => {
    const db = await openDb();
    await createTrip(db, TRIP, STARTED);
    await insertRows(db, TRIP, drive());
    await endTrip(db, TRIP, ENDED);

    expect(await fillSummaries(db, GENERIC)).toBe(1);
    const [before] = await listTrips(db);
    expect(before?.summary?.absoluteLoadOutliers).toBe(0);

    await clearCachedTripAnalysis(db);
    const [cleared] = await listTrips(db);
    expect(cleared?.summary).toBeNull();
    expect(cleared?.print).toBeNull();

    expect(await fillSummaries(db, GP5)).toBe(1);
    const [after] = await listTrips(db);
    expect(after?.summary?.absoluteLoadOutliers).toBe(1);
  });
});

describe('loadTrips', () => {
  it('hands over the list before backfilling it, then again filled', async () => {
    const db = await openDb();
    await createTrip(db, TRIP, STARTED);
    await insertRows(db, TRIP, drive());
    await endTrip(db, TRIP, ENDED);
    const lists: TripListItem[][] = [];

    await loadTrips(db, GP5, (list: TripListItem[]): void => void lists.push(list));

    expect(lists.map((list) => list.map((trip) => trip.summary))).toEqual([[null], [summarize(drive(), GP5)]]);
  });

  it('hands over the list once when there is nothing to fill', async () => {
    const db = await openDb();
    const lists: TripListItem[][] = [];

    await loadTrips(db, GP5, (list: TripListItem[]): void => void lists.push(list));

    expect(lists).toEqual([[]]);
  });
});

describe('parseSummary', () => {
  it('reads null as no summary', () => {
    expect(parseSummary(null)).toBeNull();
  });

  it('rejects JSON that is not a summary', () => {
    expect((): unknown => parseSummary('{"bad":1}')).toThrow();
  });});
