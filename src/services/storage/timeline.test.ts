/** Reading a trip back as a timeline: only that trip's rows, and the same result as from the rows themselves. */

import { openNodeDb } from '../../../test/nodeSqlite';
import type { SummaryRow } from '../../core/analysis/summary';
import { tripTimeline } from '../../core/analysis/timeline';
import { GP5 } from '../../core/vehicles/gp5';
import { createTrip, migrate, type SqlDb } from './Database';
import { loadTimeline } from './timeline';

const row = (t: number, name: string, value: number): SummaryRow => ({ t, ecu: '0E', name, value });

const insert = async (db: SqlDb, tripId: string, rows: readonly SummaryRow[]): Promise<void> => {
  for (const r of rows) {
    await db.runAsync(
      'INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [tripId, r.t, r.ecu, '00', r.name, r.value, ''],
    );
  }
};

describe('loadTimeline', () => {
  it('reads one trip only', async () => {
    const db = openNodeDb();
    await migrate(db);
    await createTrip(db, 'a', '2026-11-17T09:00:00.000Z');
    await createTrip(db, 'b', '2026-11-17T10:00:00.000Z');
    const rows = [row(0, 'rpm', 0), row(0, 'speed', 20), row(1, 'module_voltage', 14.4), row(2, 'rpm', 1500)];
    await insert(db, 'a', [...rows, row(2, 'ltft_b1', 0.78)]);
    await insert(db, 'b', [row(50, 'rpm', 900)]);

    const timeline = await loadTimeline(db, 'a', GP5);
    expect(timeline).not.toBeNull();
    expect(timeline).toEqual(tripTimeline(rows, GP5));
    expect(await loadTimeline(db, 'b', GP5)).toBeNull();
  });
});
