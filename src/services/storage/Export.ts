/**
 * A finished trip as the Mac logger's folder: `readings.csv`, `raw.log` and, when the trip stored them, the two JSON
 * files, byte for byte what `tools/obd-logger` writes so `obd-logger report <folder>` reads an export unchanged.
 */

import type { FanPoint } from '../../core/analysis/gearFan';
import type { TripSummary } from '../../core/analysis/summary';
import type { VehicleProfile } from '../../core/vehicles/generic';
import type { SqlDb } from './Database';
import { fillSummaries, parsePrint, parseSummary } from './summaries';

/** Formats like Python's f"{x:.3f}": toFixed(3), except exact binary ties round half to even. */
export const fixed3 = (x: number): string => {
  const scaled = Math.abs(x) * 1000;
  const floor = Math.floor(scaled);
  // A 3-decimal tie is x = odd / 16; times 16 is exact, so this catches only real ties (not 0.0005, a hair above one).
  const sixteenths = Math.abs(x) * 16;
  const tie = Number.isInteger(sixteenths) && sixteenths % 2 === 1;
  if (tie && floor % 2 === 0) return (x < 0 ? '-' : '') + (floor / 1000).toFixed(3);
  return x.toFixed(3);
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

const JSON_INDENT = 2;

/** The logger's folder name for a trip: `YYYY-MM-DD_HH-MM-SS` in local time. */
export const folderName = (startedAt: string): string => {
  const d = new Date(startedAt);
  return [
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
    `${pad2(d.getHours())}-${pad2(d.getMinutes())}-${pad2(d.getSeconds())}`,
  ].join('_');
};

/** One row of the Trips tab. */
export interface TripListItem {
  id: string;
  startedAt: string;
  endedAt: string | null;
  readings: number;
  summary: TripSummary | null;
  /** The drive's points on the gear fan. */
  print: FanPoint[] | null;
  /** True when the trip was loaded from bundled synthetic demo data. */
  isDemo: boolean;
}

/** One trip row as stored: the summary and the print still JSON text. */
interface TripListRow {
  id: string;
  startedAt: string;
  endedAt: string | null;
  readings: number;
  summary: string | null;
  print: string | null;
  isDemo: number;
}

/** Every trip, newest first, with its reading count, its cached summary and its print. */
export const listTrips = async (db: SqlDb): Promise<TripListItem[]> => {
  const rows = await db.getAllAsync<TripListRow>(
    'SELECT id, started_at AS startedAt, ended_at AS endedAt, (SELECT count(*) FROM readings r WHERE r.trip_id = trips.id) AS readings, summary, print, is_demo AS isDemo FROM trips ORDER BY started_at DESC',
  );
  return rows.map(
    (row: TripListRow): TripListItem => ({
      id: row.id,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      readings: row.readings,
      summary: parseSummary(row.summary),
      print: parsePrint(row.print),
      isDemo: row.isDemo === 1,
    }),
  );
};

/**
 * Hands `onList` the stored trips at once, then again if any lacked a summary or print that could be filled. Filling
 * reads every such trip's readings, so the list must not wait for it.
 */
export const loadTrips = async (
  db: SqlDb,
  profile: VehicleProfile,
  onList: (trips: TripListItem[]) => void,
): Promise<void> => {
  onList(await listTrips(db));
  if ((await fillSummaries(db, profile)) > 0) onList(await listTrips(db));
};

/** A file name → its content, ready to be written. */
export type TripFiles = Record<string, string>;

/** The columns of a trip row the export reads. */
interface TripInfoRow {
  supported: string | null;
  diagnostics: string | null;
}

/** One reading as stored: `pid` already 2-digit uppercase hex, `t`/`value` unrounded. */
interface ReadingRow {
  t: number;
  ecu: string | null;
  pid: string;
  name: string;
  value: number;
  unit: string;
}

const CSV_HEADER = 't,ecu,pid,name,value,unit\r\n';

const readingLine = (r: ReadingRow): string =>
  [fixed3(r.t), r.ecu ?? '', r.pid, r.name, fixed3(r.value), r.unit].join(',') + '\r\n';

const prettyJson = (text: string): string => JSON.stringify(JSON.parse(text) as unknown, null, JSON_INDENT);

/** The trip's logger-format files; the JSON ones only when the trip stored them. */
export const tripFiles = async (db: SqlDb, id: string): Promise<TripFiles> => {
  const trip = await db.getFirstAsync<TripInfoRow>(
    'SELECT supported, diagnostics FROM trips WHERE id = ?',
    [id],
  );
  if (trip === null) throw new Error(`no trip ${id}`);
  const rows = await db.getAllAsync<ReadingRow>(
    'SELECT t, ecu, pid, name, value, unit FROM readings WHERE trip_id = ? ORDER BY rowid',
    [id],
  );
  const lines = await db.getAllAsync<{ line: string }>(
    'SELECT line FROM raw_log WHERE trip_id = ? ORDER BY seq',
    [id],
  );
  const files: TripFiles = {
    'readings.csv': CSV_HEADER + rows.map(readingLine).join(''),
    'raw.log': lines.map((r: { line: string }): string => r.line + '\n').join(''),
  };
  if (trip.supported !== null) files['supported.json'] = prettyJson(trip.supported);
  if (trip.diagnostics !== null) files['diagnostics.json'] = prettyJson(trip.diagnostics);
  return files;
};
