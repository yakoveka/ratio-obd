/** A stored trip read back as a timeline, for the charts and the replay of an opened trip. */

import type { SummaryRow } from '../../core/analysis/summary';
import { TIMELINE_NAMES, tripTimeline, type TripTimeline } from '../../core/analysis/timeline';
import type { VehicleProfile } from '../../core/vehicles/generic';
import type { SqlDb } from './Database';

/** The timeline of one trip, computed from its readings on each call; `null` when it has too few. */
export const loadTimeline = async (
  db: SqlDb,
  tripId: string,
  profile: VehicleProfile,
): Promise<TripTimeline | null> => {
  const marks = TIMELINE_NAMES.map((): string => '?').join(', ');
  const rows = await db.getAllAsync<SummaryRow>(
    `SELECT t, ecu, name, value FROM readings WHERE trip_id = ? AND name IN (${marks}) ORDER BY rowid`,
    [tripId, ...TIMELINE_NAMES],
  );
  return tripTimeline(rows, profile);
};
