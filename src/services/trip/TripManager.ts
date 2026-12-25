/**
 * Trip lifecycle helpers (APP-15).
 */

import type { SqlDb } from '../storage/Database';

/**
 * Closes every trip a killed app left open (`ended_at` null): it ends at its last reading, or at its start when it
 * has none. Readings and raw lines stay. Returns how many trips it closed.
 */
export const closeOpenTrips = async (db: SqlDb): Promise<number> => {
  const result = await db.runAsync(
    `UPDATE trips SET ended_at = COALESCE(
       (SELECT strftime('%Y-%m-%dT%H:%M:%fZ', max(t), 'unixepoch') FROM readings WHERE trip_id = trips.id),
       started_at)
     WHERE ended_at IS NULL`,
  );
  return result.changes;
};
