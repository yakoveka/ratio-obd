/**
 * Acceptance: a 40-minute simulated trip written through the recorder's timer, and the fixture's real readings
 * round-tripping through the schema unchanged.
 */

import { rawLine } from '../../core/obd/rawLog';
import type { Row } from '../../core/obd/scheduler';
import { loadReadings } from '../../../test/fixtures';
import { openNodeDb } from '../../../test/nodeSqlite';
import { createTrip, migrate, TripRecorder, type SqlDb } from './Database';

const RUN = 'sample-drive';
const TRIP = '2c1f0c9e-1a4b-4f7d-9c2e-0b3a5d6e7f80';
const STARTED = '2026-11-17T09:00:00.000Z';

/** The methods {@link openNodeDb} implements, loose enough for a test to patch one of them. */
interface NodeDb {
  execAsync: (sql: string) => Promise<void>;
  runAsync: (sql: string, ...params: unknown[]) => Promise<{ lastInsertRowId: number; changes: number }>;
  getAllAsync: <T>(sql: string, ...params: unknown[]) => Promise<T[]>;
  getFirstAsync: <T>(sql: string, ...params: unknown[]) => Promise<T | null>;
  withTransactionAsync: (task: () => Promise<void>) => Promise<void>;
}

/** What one transaction wrote. */
interface TxStats {
  rows: number;
  lines: number;
}

/** Counts the rows and raw lines each transaction inserts, by the table its statements name. */
const instrument = (db: SqlDb): { db: SqlDb; stats: TxStats[] } => {
  const node = db as unknown as NodeDb;
  const stats: TxStats[] = [];
  const originalRun = node.runAsync.bind(node);
  const originalTransaction = node.withTransactionAsync.bind(node);
  let current: TxStats | null = null;
  node.runAsync = async (sql: string, ...params: unknown[]): Promise<{ lastInsertRowId: number; changes: number }> => {
    const result = await originalRun(sql, ...params);
    if (current !== null && sql.startsWith('INSERT INTO readings')) current.rows += result.changes;
    else if (current !== null && sql.startsWith('INSERT INTO raw_log')) current.lines += result.changes;
    return result;
  };
  node.withTransactionAsync = async (task: () => Promise<void>): Promise<void> => {
    const counted: TxStats = { rows: 0, lines: 0 };
    current = counted;
    try {
      await originalTransaction(task);
    } finally {
      current = null;
    }
    stats.push(counted);
  };
  return { db, stats };
};

/** The five PIDs of the simulated trip, cycling one per row. */
interface PidSpec {
  pid: number;
  name: string;
  unit: string;
}

const SPECS: readonly PidSpec[] = [
  { pid: 0x0c, name: 'rpm', unit: 'rpm' },
  { pid: 0x0d, name: 'speed', unit: 'km/h' },
  { pid: 0x05, name: 'coolant', unit: '°C' },
  { pid: 0x04, name: 'engine_load', unit: '%' },
  { pid: 0x11, name: 'throttle', unit: '%' },
];

const spec = (k: number): PidSpec => {
  const found = SPECS[k % SPECS.length];
  if (found === undefined) throw new Error('the PID cycle is empty');
  return found;
};

const openTrip = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  await createTrip(db, TRIP, STARTED);
  return db;
};

describe('a 40-minute trip', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it(
    'writes 72 000 readings and 96 000 raw lines one second at a time',
    async () => {
      jest.useFakeTimers();
      const { db, stats } = instrument(await openTrip());
      const rec = new TripRecorder(db, TRIP, { flushMs: 1000 });
      const lines: string[] = [];
      for (let s = 0; s < 2400; s += 1) {
        for (let k = 0; k < 30; k += 1) {
          const pid = spec(k);
          rec.addRow({
            ecu: s % 2 === 0 ? '0E' : '05',
            pid: pid.pid,
            name: pid.name,
            unit: pid.unit,
            value: s * 30 + k,
            t: 1794650000 + s + k / 30,
          });
        }
        for (let k = 0; k < 40; k += 1) {
          const line = rawLine(1794650000 + s + k / 40, '>>', `010C0D1 ${s}-${k}`);
          lines.push(line);
          rec.addRawLine(line);
        }
        await jest.advanceTimersByTimeAsync(1000);
      }
      await rec.close();

      const counts = await db.getFirstAsync<{ readings: number; lines: number }>(
        'SELECT (SELECT count(*) FROM readings WHERE trip_id = ?) AS readings, (SELECT count(*) FROM raw_log WHERE trip_id = ?) AS lines',
        [TRIP, TRIP],
      );
      expect(counts).toEqual({ readings: 72000, lines: 96000 });

      const values = (
        await db.getAllAsync<{ value: number }>('SELECT value FROM readings ORDER BY rowid')
      ).map((r: { value: number }): number => r.value);
      expect(values).toEqual(Array.from({ length: 72000 }, (_v: unknown, i: number): number => i));

      const stored = (await db.getAllAsync<{ line: string }>('SELECT line FROM raw_log ORDER BY seq')).map(
        (r: { line: string }): string => r.line,
      );
      expect(stored).toEqual(lines);

      expect(stats.length).toBeGreaterThanOrEqual(2400);
      expect(Math.max(...stats.map((t: TxStats): number => t.rows))).toBeLessThanOrEqual(30);
      expect(Math.max(...stats.map((t: TxStats): number => t.lines))).toBeLessThanOrEqual(40);
    },
    60_000,
  );
});

describe('the fixture run', () => {
  it('reads back the logged readings unchanged', async () => {
    const db = await openTrip();
    const loaded = loadReadings(`${RUN}/head.readings.csv`);
    const rec = new TripRecorder(db, TRIP, { flushMs: 60_000 });
    for (const r of loaded) {
      rec.addRow({ ecu: r.ecu, pid: parseInt(r.pid, 16), name: r.name, value: r.value, unit: r.unit, t: r.t });
    }
    await rec.close();
    const stored = await db.getAllAsync<{
      t: number;
      ecu: string;
      pid: string;
      name: string;
      value: number;
      unit: string;
    }>('SELECT t, ecu, pid, name, value, unit FROM readings ORDER BY rowid');
    expect(stored).toHaveLength(loaded.length);
    for (const [i, back] of stored.entries()) {
      const original = loaded[i];
      if (original === undefined) throw new Error(`no loaded row ${i}`);
      expect(back.t).toBe(original.t);
      expect(back.value).toBe(original.value);
      expect(back.ecu).toBe(original.ecu);
      expect(back.pid).toBe(original.pid);
      expect(back.name).toBe(original.name);
      expect(back.unit).toBe(original.unit);
    }
  });
});
