/**
 * Trip storage in the Mac logger's long format: a trip row, one row per reading and every raw.log line, so an export
 * is a straight dump of the tables.
 *
 * The schema moves forward through append-only migrations (`PRAGMA user_version`). Storage talks to the database
 * through {@link SqlDb}, the part of expo-sqlite's async API it uses, so the tests run it on `node:sqlite` through
 * `test/nodeSqlite.ts`.
 */

import type { SQLiteDatabase } from 'expo-sqlite';
import type { Diagnostics } from '../../core/obd/diagnostics';
import type { Row } from '../../core/obd/scheduler';

/** The part of expo-sqlite's async API storage uses, so tests can run it on node:sqlite. */
export type SqlDb = Pick<
  SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync' | 'withTransactionAsync'
>;

/**
 * Schema migrations, append-only: entry `i` takes the schema from version `i` to `i + 1` (`PRAGMA user_version`).
 * Never edit a shipped entry; add a new one.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE trips (
    id TEXT PRIMARY KEY,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    supported TEXT,
    diagnostics TEXT
  );
  CREATE TABLE readings (
    trip_id TEXT NOT NULL REFERENCES trips(id),
    t REAL NOT NULL,
    ecu TEXT,
    pid TEXT NOT NULL,
    name TEXT NOT NULL,
    value REAL NOT NULL,
    unit TEXT NOT NULL
  );
  CREATE INDEX readings_trip_t ON readings (trip_id, t);
  CREATE TABLE raw_log (
    seq INTEGER PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id),
    line TEXT NOT NULL
  );
  CREATE INDEX raw_log_trip ON raw_log (trip_id, seq);
  `,
  `
  ALTER TABLE trips ADD COLUMN summary TEXT;
  `,
  `
  ALTER TABLE trips ADD COLUMN print TEXT;
  `,
  `
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  `
  CREATE INDEX readings_distance_since_clear ON readings (trip_id, ecu, value) WHERE name = 'distance_since_clear';
  `,
  `
  ALTER TABLE trips ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
  `,
];

/**
 * Turns on WAL and foreign keys and runs every migration the database has not seen yet, each in its own transaction
 * together with its `user_version` bump. Running it on an up-to-date database does nothing.
 */
export const migrate = async (db: SqlDb, migrations: readonly string[] = MIGRATIONS): Promise<void> => {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  for (let i = version; i < migrations.length; i += 1) {
    const sql = migrations[i];
    if (sql === undefined) continue;
    await db.withTransactionAsync(async (): Promise<void> => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${i + 1}`);
    });
  }
};

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

/** Inserts a trip that is still open, with the phone's UUID and the ISO 8601 start time. */
export const createTrip = async (db: SqlDb, id: string, startedAt: string): Promise<void> => {
  await db.runAsync('INSERT INTO trips (id, started_at) VALUES (?, ?)', [id, startedAt]);
};

/**
 * Stores what was discovered and read at trip start: the supported PIDs per ECU in the `supported.json` shape
 * (`{"0E": ["01", …]}`) and the `diagnostics.json` object, both as JSON text.
 */
export const setTripInfo = async (
  db: SqlDb,
  id: string,
  supported: ReadonlyMap<string, ReadonlySet<number>>,
  diagnostics: Diagnostics,
): Promise<void> => {
  const json: Record<string, string[]> = {};
  for (const [ecu, pids] of supported) {
    json[ecu] = [...pids].sort((a: number, b: number): number => a - b).map(hex2);
  }
  await db.runAsync('UPDATE trips SET supported = ?, diagnostics = ? WHERE id = ?', [
    JSON.stringify(json),
    JSON.stringify(diagnostics),
    id,
  ]);
};

/** Closes a trip with the ISO 8601 time it ended. */
export const endTrip = async (db: SqlDb, id: string, endedAt: string): Promise<void> => {
  await db.runAsync('UPDATE trips SET ended_at = ? WHERE id = ?', [endedAt, id]);
};

/** Approximate counts and used SQLite bytes for stored trips. */
export interface TripStorageStats {
  trips: number;
  demoTrips: number;
  readings: number;
  approxBytes: number;
}

/**
 * Deletes one ended trip together with its `readings` and `raw_log` rows in one transaction. Returns `false` if the
 * trip does not exist, and throws if the trip is still open (`ended_at` is null).
 */
export const deleteTrip = async (db: SqlDb, id: string): Promise<boolean> => {
  let deleted = false;
  await db.withTransactionAsync(async (): Promise<void> => {
    const trip = await db.getFirstAsync<{ ended_at: string | null }>('SELECT ended_at FROM trips WHERE id = ?', [id]);
    if (trip === null) return;
    if (trip.ended_at === null) throw new Error('Cannot delete an active trip');
    await db.runAsync('DELETE FROM readings WHERE trip_id = ?', [id]);
    await db.runAsync('DELETE FROM raw_log WHERE trip_id = ?', [id]);
    await db.runAsync('DELETE FROM trips WHERE id = ?', [id]);
    deleted = true;
  });
  return deleted;
};

/**
 * Deletes every recorded trip together with all `readings` and `raw_log` rows while preserving `settings`, then
 * vacuums the database to reclaim disk space. Throws if any trip is still open (`ended_at` is null).
 */
export const deleteAllTrips = async (db: SqlDb): Promise<number> => {
  let deleted = 0;
  await db.withTransactionAsync(async (): Promise<void> => {
    const open = await db.getFirstAsync<{ count: number }>(
      'SELECT count(*) AS count FROM trips WHERE ended_at IS NULL',
    );
    if ((open?.count ?? 0) > 0) throw new Error('Cannot delete trips while a trip is active');
    await db.runAsync('DELETE FROM readings');
    await db.runAsync('DELETE FROM raw_log');
    const result = await db.runAsync('DELETE FROM trips');
    deleted = result.changes;
  });
  if (deleted > 0) await db.execAsync('VACUUM');
  return deleted;
};

/** Counts stored trips and readings and estimates active SQLite storage size in bytes. */
export const getTripStorageStats = async (db: SqlDb): Promise<TripStorageStats> => {
  const counts = await db.getFirstAsync<{ trips: number; demoTrips: number; readings: number }>(
    'SELECT (SELECT count(*) FROM trips) AS trips, (SELECT count(*) FROM trips WHERE is_demo = 1) AS demoTrips, (SELECT count(*) FROM readings) AS readings',
  );
  const pageCount = (await db.getFirstAsync<{ page_count: number }>('PRAGMA page_count'))?.page_count ?? 0;
  const freelistCount =
    (await db.getFirstAsync<{ freelist_count: number }>('PRAGMA freelist_count'))?.freelist_count ?? 0;
  const pageSize = (await db.getFirstAsync<{ page_size: number }>('PRAGMA page_size'))?.page_size ?? 0;
  return {
    trips: counts?.trips ?? 0,
    demoTrips: counts?.demoTrips ?? 0,
    readings: counts?.readings ?? 0,
    approxBytes: Math.max(0, (pageCount - freelistCount) * pageSize),
  };
};

/** Rows per multi-row INSERT statement. */
const CHUNK = 100;

/** Options for {@link TripRecorder}. */
export interface RecorderOptions {
  /** Flush period, ms (default 1000). */
  flushMs?: number;
  /** Called when a timer flush fails; the rows stay buffered and the next flush retries them. */
  onError?: (e: unknown) => void;
}

const chunks = <T>(items: readonly T[]): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
};

const readingsSql = (n: number): string =>
  `INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES ${Array.from(
    { length: n },
    (): string => '(?, ?, ?, ?, ?, ?, ?)',
  ).join(', ')}`;

const linesSql = (n: number): string =>
  `INSERT INTO raw_log (trip_id, line) VALUES ${Array.from({ length: n }, (): string => '(?, ?)').join(', ')}`;

/** Buffers a trip's rows and raw.log lines in memory and writes them in one transaction per flush. */
export class TripRecorder {
  private readonly db: SqlDb;
  private readonly tripId: string;
  private readonly onError: (e: unknown) => void;
  private readonly timer: ReturnType<typeof setInterval>;
  private rows: Row[] = [];
  private lines: string[] = [];
  private pending: Promise<void> = Promise.resolve();

  constructor(
    db: SqlDb,
    tripId: string,
    { flushMs = 1000, onError = (): void => {} }: RecorderOptions = {},
  ) {
    this.db = db;
    this.tripId = tripId;
    this.onError = onError;
    this.timer = setInterval((): void => {
      this.flush().catch(this.onError);
    }, flushMs);
  }

  /** Buffers one reading of the trip. Synchronous: the write happens on the next flush. */
  addRow(row: Row): void {
    this.rows.push(row);
  }

  /** Buffers one raw.log line of the trip. Synchronous: the write happens on the next flush. */
  addRawLine(line: string): void {
    this.lines.push(line);
  }

  /** Writes everything buffered so far. Flushes never overlap; the next one waits for the previous write. */
  flush(): Promise<void> {
    this.pending = this.pending.catch((): undefined => undefined).then((): Promise<void> => this.write());
    return this.pending;
  }

  /** Stops the timer and writes the last buffer. */
  close(): Promise<void> {
    clearInterval(this.timer);
    return this.flush();
  }

  private async write(): Promise<void> {
    const rows = this.rows;
    const lines = this.lines;
    this.rows = [];
    this.lines = [];
    if (rows.length === 0 && lines.length === 0) return;
    try {
      await this.db.withTransactionAsync(async (): Promise<void> => {
        for (const chunk of chunks(rows)) {
          const params = chunk.flatMap((row: Row): (string | number | null)[] => [
            this.tripId,
            row.t,
            row.ecu,
            hex2(row.pid),
            row.name,
            row.value,
            row.unit,
          ]);
          await this.db.runAsync(readingsSql(chunk.length), params);
        }
        for (const chunk of chunks(lines)) {
          const params = chunk.flatMap((line: string): string[] => [this.tripId, line]);
          await this.db.runAsync(linesSql(chunk.length), params);
        }
      });
    } catch (e: unknown) {
      this.rows = rows.concat(this.rows);
      this.lines = lines.concat(this.lines);
      throw e;
    }
  }
}
