/**
 * The Health tab's data: the newest ended trip read back from storage with its eight health checks, and the trends
 * across all ended trips.
 *
 * The `trips.diagnostics` column holds the JSON of a `diagnostics.json`; it is parsed back through
 * {@link DiagnosticsSchema}, so a row written by an older build cannot reach the screen unchecked.
 */

import { z } from 'zod';
import { healthChecks, type HealthCheck } from '../../core/analysis/health';
import type { SummaryRow } from '../../core/analysis/summary';
import { tripTrends, type TrendPoint } from '../../core/analysis/trends';
import type { Messages } from '../../core/i18n/en';
import { DEFAULT_UNIT_SYSTEM, type UnitSystem } from '../../core/i18n/units';
import type { Diagnostics, EcuDiagnostics } from '../../core/obd/diagnostics';
import type { VehicleProfile } from '../../core/vehicles/generic';
import type { SqlDb } from './Database';
import { fillSummaries, parseSummary } from './summaries';

const MonitorSchema = z.object({ available: z.boolean(), complete: z.boolean() });

const FreezeFrameSchema = z.object({ dtc: z.string().nullable(), values: z.record(z.string(), z.number()) });

const EcuDiagnosticsSchema: z.ZodType<EcuDiagnostics> = z.object({
  stored: z.array(z.string()),
  pending: z.array(z.string()),
  permanent: z.array(z.string()),
  mil: z.boolean().optional(),
  dtc_count: z.number().optional(),
  ignition: z.enum(['spark', 'compression']).optional(),
  readiness: z.record(z.string(), MonitorSchema).optional(),
  freeze_frame: FreezeFrameSchema.optional(),
  mode06: z.record(z.string(), z.string()).optional(),
});

/** The stored JSON of a `diagnostics.json`, annotated so it cannot drift from the type. */
export const DiagnosticsSchema: z.ZodType<Diagnostics> = z.record(z.string(), EcuDiagnosticsSchema);

/** One ended trip with its health checks, as the Health tab shows it. */
export interface TripHealth {
  tripId: string;
  startedAt: string;
  checks: HealthCheck[];
  isDemo: boolean;
}

/** The columns {@link latestTripHealth} reads from the newest ended trip. */
interface LatestTripRow {
  id: string;
  startedAt: string;
  diagnostics: string | null;
  isDemo: number;
}

/** The stored diagnostics of a trip, or `null` when the column is empty. */
const parseDiagnostics = (text: string | null): Diagnostics | null =>
  text === null ? null : DiagnosticsSchema.parse(JSON.parse(text) as unknown);

/**
 * Highest `distance_since_clear` per ECU across earlier ended trips (excluding `tripId`), scoped to real trips or
 * demo trips matching `isDemo` so sample data never affects real baselines.
 */
const priorDistanceSinceClear = async (
  db: SqlDb,
  tripId: string,
  isDemo: number,
): Promise<Record<string, number>> => {
  const priorRows = await db.getAllAsync<{ ecu: string; maxKm: number }>(
    `SELECT COALESCE(r.ecu, '?') AS ecu, MAX(r.value) AS maxKm
     FROM readings r
     INNER JOIN trips t ON t.id = r.trip_id
     WHERE t.ended_at IS NOT NULL
       AND t.id != ?
       AND t.is_demo = ?
       AND r.name = 'distance_since_clear'
     GROUP BY COALESCE(r.ecu, '?')`,
    [tripId, isDemo],
  );
  const out: Record<string, number> = {};
  for (const row of priorRows) out[row.ecu] = row.maxKm;
  return out;
};

/** The health checks of the newest ended trip, or `null` when no trip has ended yet. */
export const latestTripHealth = async (
  db: SqlDb,
  profile: VehicleProfile,
  m: Messages,
  units: UnitSystem = DEFAULT_UNIT_SYSTEM,
): Promise<TripHealth | null> => {
  const trip = await db.getFirstAsync<LatestTripRow>(
    'SELECT id, started_at AS startedAt, diagnostics, is_demo AS isDemo FROM trips WHERE ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 1',
  );
  if (trip === null) return null;
  const [rows, prior] = await Promise.all([
    db.getAllAsync<SummaryRow>('SELECT t, ecu, name, value FROM readings WHERE trip_id = ? ORDER BY rowid', [trip.id]),
    priorDistanceSinceClear(db, trip.id, trip.isDemo),
  ]);
  const diagnostics = parseDiagnostics(trip.diagnostics);
  return {
    tripId: trip.id,
    startedAt: trip.startedAt,
    checks: healthChecks({ rows, diagnostics, priorDistanceSinceClear: prior }, profile, m, units),
    isDemo: trip.isDemo === 1,
  };
};

/** The columns {@link loadTrends} reads: never the readings, only what is stored per trip. */
interface TrendRow {
  id: string;
  startedAt: string;
  summary: string | null;
  diagnostics: string | null;
}

const listTrends = async (db: SqlDb, profile: VehicleProfile): Promise<TrendPoint[]> => {
  const rows = await db.getAllAsync<TrendRow>(
    'SELECT id, started_at AS startedAt, summary, diagnostics FROM trips WHERE ended_at IS NOT NULL',
  );
  return tripTrends(
    rows.map((row: TrendRow) => ({
      id: row.id,
      startedAt: row.startedAt,
      summary: parseSummary(row.summary),
      diagnostics: parseDiagnostics(row.diagnostics),
    })),
    profile,
  );
};

/** Hands `onTrends` the stored trends at once, then again if a trip lacked a summary that could be filled. */
export const loadTrends = async (
  db: SqlDb,
  profile: VehicleProfile,
  onTrends: (trends: TrendPoint[]) => void,
): Promise<void> => {
  onTrends(await listTrends(db, profile));
  if ((await fillSummaries(db, profile)) > 0) onTrends(await listTrends(db, profile));
};
