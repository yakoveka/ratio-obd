import { useCallback, useState } from 'react';
import { GP5 } from '../core/vehicles/gp5';
import type { TripListItem } from '../services/storage/Export';
import { loadTrips } from '../services/storage/Export';
import type { SqlDb } from '../services/storage/Database';
import { shareTrip } from '../services/storage/shareTrip';
import { getTripDb } from './useLiveSession';

/** The Trips tab's state: the stored trips, the last failure, and the two actions. */
export interface TripsState {
  /** `null` until the first list is read. */
  trips: TripListItem[] | null;
  error: string | null;
  refresh: () => void;
  share: (trip: TripListItem) => void;
}

/**
 * Lists the stored trips with their summaries filled in, and shares one as a logger-format folder, keeping failures in
 * `error`.
 */
export const useTrips = (): TripsState => {
  const [trips, setTrips] = useState<TripListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback((): void => {
    getTripDb()
      .then(
        (db: SqlDb): Promise<void> =>
          loadTrips(db, GP5, (list: TripListItem[]): void => {
            setTrips(list);
            setError(null);
          }),
      )
      .catch((e: unknown): void => setError(String(e)));
  }, []);
  const share = useCallback((trip: TripListItem): void => {
    getTripDb()
      .then((db: SqlDb): Promise<void> => shareTrip(db, trip.id, trip.startedAt))
      .catch((e: unknown): void => setError(String(e)));
  }, []);
  return { trips, error, refresh, share };
};
