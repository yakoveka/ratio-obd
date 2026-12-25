/**
 * Trip summaries and gear-fan prints cached in `trips.summary` and `trips.print`: computed once a trip has ended and
 * read back by the Trips tab.
 *
 * Both columns hold JSON and are parsed back through Zod, so a row written by an older build cannot reach the screens
 * unchecked.
 */

import { z } from 'zod';
import type { FanPoint } from '../../core/analysis/gearFan';
import { summarize, type TripSummary } from '../../core/analysis/summary';
import { tripPrint } from '../../core/analysis/tripPrint';
import type { VehicleProfile } from '../../core/vehicles/generic';
import type { SqlDb } from './Database';

const WarmupPointSchema = z.object({ targetC: z.number(), atS: z.number(), engineS: z.number() });

const GearPeakSchema = z.object({ rpmPerKmh: z.number(), spread: z.number(), n: z.number() });

/** The stored JSON of a {@link TripSummary}, annotated so it cannot drift from the type. */
export const TripSummarySchema: z.ZodType<TripSummary> = z.object({
  durationS: z.number(),
  speedHz: z.number().nullable(),
  distanceKm: z.number().nullable(),
  evWhileMoving: z.number().nullable(),
  engineOnFraction: z.number().nullable(),
  engineTransitions: z.number(),
  coolantStart: z.number().nullable(),
  coolantEnd: z.number().nullable(),
  warmup: z.array(WarmupPointSchema),
  hvStart: z.number().nullable(),
  hvMin: z.number().nullable(),
  hvMax: z.number().nullable(),
  hvEnd: z.number().nullable(),
  ltftMin: z.number().nullable(),
  ltftMax: z.number().nullable(),
  stftMin: z.number().nullable(),
  stftMax: z.number().nullable(),
  voltageMin: z.number().nullable(),
  voltageMax: z.number().nullable(),
  absoluteLoadMax: z.number().nullable(),
  absoluteLoadOutliers: z.number(),
  rpmHz: z.number().nullable(),
  rpmMaxGapS: z.number().nullable(),
  distancePid31Km: z.number().nullable(),
  gearPeaks: z.array(GearPeakSchema),
});

/** A stored summary, or `null` when the trip has none. */
export const parseSummary = (text: string | null): TripSummary | null =>
  text === null ? null : TripSummarySchema.parse(JSON.parse(text) as unknown);

const TripPrintSchema: z.ZodType<FanPoint[]> = z.array(z.object({ speed: z.number(), rpm: z.number() }));

/** A stored gear-fan print, or `null` when the trip has none. */
export const parsePrint = (text: string | null): FanPoint[] | null =>
  text === null ? null : TripPrintSchema.parse(JSON.parse(text) as unknown);

/** Ids of ended trips whose summary or print is still missing. */
interface TripIdRow {
  id: string;
}

/**
 * Computes and stores the summary and the print of every ended trip that lacks either, and returns how many it filled.
 *
 * Plain statements, no transaction: a trip may still be flushing readings on the same connection.
 */
export const fillSummaries = async (db: SqlDb, profile: VehicleProfile): Promise<number> => {
  const trips = await db.getAllAsync<TripIdRow>(
    'SELECT id FROM trips WHERE ended_at IS NOT NULL AND (summary IS NULL OR print IS NULL)',
  );
  let filled = 0;
  for (const { id } of trips) {
    const rows = await db.getAllAsync<{ t: number; ecu: string | null; name: string; value: number }>(
      'SELECT t, ecu, name, value FROM readings WHERE trip_id = ? ORDER BY rowid',
      [id],
    );
    const summary = summarize(rows, profile);
    if (summary === null) continue;
    await db.runAsync('UPDATE trips SET summary = ?, print = ? WHERE id = ?', [
      JSON.stringify(summary),
      JSON.stringify(tripPrint(rows, profile)),
      id,
    ]);
    filled += 1;
  }
  return filled;
};

/** Clears cached trip summaries and gear-fan prints so they recompute under a newly selected profile. */
export const clearCachedTripAnalysis = async (db: SqlDb): Promise<void> => {
  await db.runAsync('UPDATE trips SET summary = NULL, print = NULL');
};
