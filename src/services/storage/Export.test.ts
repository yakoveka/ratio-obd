/**
 * Acceptance: the fixture's head run written through the schema exports as the logger's own folder, byte for byte,
 * with Python's tie rounding and the local-time folder name.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import type { Diagnostics } from '../../core/obd/diagnostics';
import { loadReadings, loadSupported } from '../../../test/fixtures';
import { openNodeDb } from '../../../test/nodeSqlite';
import { createTrip, endTrip, migrate, setTripInfo, TripRecorder, type SqlDb } from './Database';
import { fixed3, folderName, listTrips, tripFiles } from './Export';

const RUN = 'sample-drive';
const TRIP = '2c1f0c9e-1a4b-4f7d-9c2e-0b3a5d6e7f80';
const STARTED = '2026-11-17T09:00:00.000Z';

const fixture = (name: string): string =>
  readFileSync(join(__dirname, '../../../test/fixtures', RUN, name), 'utf8');

const openTrip = async (id: string, startedAt: string): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  await createTrip(db, id, startedAt);
  return db;
};

describe('fixed3', () => {
  it('formats like Python', () => {
    expect(fixed3(1.5625)).toBe('1.562');
    expect(fixed3(-1.5625)).toBe('-1.562');
    expect(fixed3(0.0625)).toBe('0.062');
    expect(fixed3(0.3125)).toBe('0.312');
    expect(fixed3(0.1875)).toBe('0.188');
    expect(fixed3(4.6875)).toBe('4.688');
    expect(fixed3(-10.9375)).toBe('-10.938');
    expect(fixed3(0.0005)).toBe('0.001');
    expect(fixed3(1794650234.3305)).toBe('1794650234.330');
    expect(fixed3(12)).toBe('12.000');
    expect(fixed3(0)).toBe('0.000');
    expect(fixed3(3.14159)).toBe('3.142');
  });
});

describe('folderName', () => {
  it('uses local time in the logger shape', () => {
    expect(folderName(new Date(2025, 0, 15, 10, 0, 0).toISOString())).toBe('2025-01-15_10-00-00');
  });
});

describe('tripFiles', () => {
  it('reproduces the fixture head run', async () => {
    const db = await openTrip(TRIP, STARTED);
    const supported: Map<string, Set<number>> = new Map();
    for (const [ecu, pids] of Object.entries(loadSupported(`${RUN}/supported.json`))) {
      supported.set(ecu, new Set(pids.map((p: string): number => parseInt(p, 16))));
    }
    await setTripInfo(db, TRIP, supported, JSON.parse(fixture('diagnostics.json')) as Diagnostics);

    const rec = new TripRecorder(db, TRIP, { flushMs: 60_000 });
    for (const r of loadReadings(`${RUN}/head.readings.csv`)) {
      rec.addRow({ ecu: r.ecu, pid: parseInt(r.pid, 16), name: r.name, value: r.value, unit: r.unit, t: r.t });
    }
    const lines = fixture('head.raw.log').split('\n');
    lines.pop();
    for (const line of lines) rec.addRawLine(line);
    await rec.close();

    const files = await tripFiles(db, TRIP);
    expect(Object.keys(files)).toEqual(['readings.csv', 'raw.log', 'supported.json', 'diagnostics.json']);
    expect(files['readings.csv']).toBe(fixture('head.readings.csv'));
    expect(files['raw.log']).toBe(fixture('head.raw.log'));
    expect(files['supported.json']).toBe(fixture('supported.json'));
    expect(files['diagnostics.json']).toBe(JSON.stringify(JSON.parse(fixture('diagnostics.json')) as unknown, null, 2));
  });

  it('gives an empty trip just the header and an empty log', async () => {
    const db = await openTrip(TRIP, STARTED);
    const files = await tripFiles(db, TRIP);
    expect(files).toEqual({ 'readings.csv': 't,ecu,pid,name,value,unit\r\n', 'raw.log': '' });
    expect(Object.keys(files)).toHaveLength(2);
  });

  it('leaves the ecu field empty when a reading has none', async () => {
    const db = await openTrip(TRIP, STARTED);
    // `Row.ecu` is a string; only the column is nullable, so this row goes in directly.
    await db.runAsync(
      'INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [TRIP, 1794650238.155, null, '0C', 'rpm', 750.5, 'rpm'],
    );
    const files = await tripFiles(db, TRIP);
    expect(files['readings.csv']).toBe('t,ecu,pid,name,value,unit\r\n1794650238.155,,0C,rpm,750.500,rpm\r\n');
  });

  it('rejects an unknown trip', async () => {
    const db = await openTrip(TRIP, STARTED);
    await expect(tripFiles(db, 'nope')).rejects.toThrow('no trip nope');
  });
});

describe('listTrips', () => {
  it('lists newest first with the end time and reading count', async () => {
    const open = '2c1f0c9e-1a4b-4f7d-9c2e-0b3a5d6e7f80';
    const ended = '8f14e45f-ceea-467f-aab9-9b1c1e2b7c31';
    const db = await openTrip(ended, '2026-11-16T09:00:00.000Z');
    await endTrip(db, ended, '2026-11-16T10:00:00.000Z');
    await createTrip(db, open, '2026-11-17T09:00:00.000Z');
    const rec = new TripRecorder(db, open, { flushMs: 60_000 });
    rec.addRow({ ecu: '0E', pid: 0x0c, name: 'rpm', value: 750, unit: 'rpm', t: 1794650238.155 });
    rec.addRow({ ecu: '0E', pid: 0x0d, name: 'speed', value: 0, unit: 'km/h', t: 1794650238.155 });
    await rec.close();

    expect(await listTrips(db)).toEqual([
      { id: open, startedAt: '2026-11-17T09:00:00.000Z', endedAt: null, readings: 2, summary: null, print: null, isDemo: false },
      { id: ended, startedAt: '2026-11-16T09:00:00.000Z', endedAt: '2026-11-16T10:00:00.000Z', readings: 0, summary: null, print: null, isDemo: false },
    ]);
  });
});
