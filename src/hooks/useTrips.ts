import { useCallback, useState } from 'react';
import type { TripListItem } from '../services/storage/Export';
import { loadTrips } from '../services/storage/Export';
import { deleteTrip, type SqlDb } from '../services/storage/Database';
import { shareTrip } from '../services/storage/shareTrip';
import { getLiveSessionStore, getTripDb } from './useLiveSession';
import { useVehicleProfile } from './useVehicleProfile';

/** The Trips tab's state: the stored trips, the last failure, and its actions. */
export interface TripsState {
  /** `null` until the first list is read. */
  trips: TripListItem[] | null;
  error: string | null;
  refresh: () => void;
  share: (trip: TripListItem) => void;
  /** Deletes one ended trip; returns `false` if the trip is still active or deletion fails. */
  remove: (trip: TripListItem) => Promise<boolean>;
}

/**
 * Lists the stored trips with their summaries filled in, shares one as a logger-format folder, and deletes ended trips,
 * keeping failures in `error`.
 */
export const useTrips = (): TripsState => {
  const { profile } = useVehicleProfile();
  const [trips, setTrips] = useState<TripListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback((): void => {
    getTripDb()
      .then(
        (db: SqlDb): Promise<void> =>
          loadTrips(db, profile, (list: TripListItem[]): void => {
            setTrips(list);
            setError(null);
          }),
      )
      .catch((e: unknown): void => setError(String(e)));
  }, [profile]);
  const share = useCallback((trip: TripListItem): void => {
    getTripDb()
      .then((db: SqlDb): Promise<void> => shareTrip(db, trip.id, trip.startedAt))
      .catch((e: unknown): void => setError(String(e)));
  }, []);
  const remove = useCallback(async (trip: TripListItem): Promise<boolean> => {
    if (trip.endedAt === null || getLiveSessionStore().getState().tripId === trip.id) return false;
    try {
      const db = await getTripDb();
      const deleted = await deleteTrip(db, trip.id);
      if (deleted) {
        setTrips((prev: TripListItem[] | null): TripListItem[] | null =>
          prev === null ? null : prev.filter((item: TripListItem): boolean => item.id !== trip.id),
        );
        setError(null);
      }
      return deleted;
    } catch (e: unknown) {
      setError(String(e));
      return false;
    }
  }, []);
  return { trips, error, refresh, share, remove };
};
