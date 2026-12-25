/**
 * Trends across trips: the few values of each stored trip that are worth comparing over weeks.
 *
 * Values only, no verdicts: no threshold for a trend is proven on this car.
 */

import type { Diagnostics } from '../obd/diagnostics';
import type { VehicleProfile } from '../vehicles/generic';
import { COLD_START_MAX_C, lastCycleMisfires } from './health';
import type { TripSummary } from './summary';

/** One ended trip as stored. */
export interface TrendTrip {
  id: string;
  startedAt: string;
  summary: TripSummary | null;
  diagnostics: Diagnostics | null;
}

/** What one trip adds to the trends; `null` where it has nothing comparable. */
export interface TrendPoint {
  tripId: string;
  startedAt: string;
  /** Long-term fuel trim over the trip, %. */
  ltft: { min: number; max: number } | null;
  /** Last-cycle misfire counts per cylinder, read at trip start: they count the drive before this one. */
  misfires: number[] | null;
  /** A cold start: engine-running seconds to the baseline's target, `null` when the trip never got there. */
  warmup: { startC: number; engineS: number | null } | null;
}

const ltftOf = (summary: TripSummary): TrendPoint['ltft'] =>
  summary.ltftMin === null || summary.ltftMax === null ? null : { min: summary.ltftMin, max: summary.ltftMax };

const warmupOf = (summary: TripSummary, profile: VehicleProfile): TrendPoint['warmup'] => {
  const baseline = profile.health.warmup;
  if (baseline === null || summary.coolantStart === null || summary.coolantStart > COLD_START_MAX_C) return null;
  const reached = summary.warmup.find((p): boolean => p.targetC === baseline.targetC);
  return { startC: summary.coolantStart, engineS: reached?.engineS ?? null };
};

/** One point per trip, oldest first. */
export const tripTrends = (trips: readonly TrendTrip[], profile: VehicleProfile): TrendPoint[] =>
  trips
    .map(({ id, startedAt, summary, diagnostics }: TrendTrip): TrendPoint => {
      // With the engine off all trip, the fuel trim is a 0% placeholder and there was no warm-up.
      const ran = summary !== null && summary.engineOnFraction !== 0 ? summary : null;
      return {
        tripId: id,
        startedAt,
        ltft: ran === null ? null : ltftOf(ran),
        misfires: lastCycleMisfires(diagnostics),
        warmup: ran === null ? null : warmupOf(ran, profile),
      };
    })
    .sort((a, b): number => Date.parse(a.startedAt) - Date.parse(b.startedAt));

/** The item closest in time to `atMs`, or `null` when there is none. */
export const nearestByTime = <T extends { atMs: number }>(items: readonly T[], atMs: number): T | null =>
  items.reduce<T | null>(
    (best, item): T => (best === null || Math.abs(item.atMs - atMs) < Math.abs(best.atMs - atMs) ? item : best),
    null,
  );

const MAX_AXIS_STEPS = 5;

/** Round axis values from 0 up to at least `max`, in at most five steps of 1, 2 or 5 times a power of ten. */
export const axisTicks = (max: number): number[] => {
  let step = 1;
  for (let i = 0; max / step > MAX_AXIS_STEPS; i += 1) step = [1, 2, 5][i % 3]! * 10 ** Math.floor(i / 3);
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i): number => i * step);
};
