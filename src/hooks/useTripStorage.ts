import { useCallback, useState } from 'react';
import {
  deleteAllTrips,
  getTripStorageStats,
  type SqlDb,
  type TripStorageStats,
} from '../services/storage/Database';
import { getLiveSessionStore, getTripDb, isLiveStatusBusy } from './useLiveSession';
import { getScanStore } from './useScan';

/** Local trip storage counts and clear-all action for Settings. */
export interface TripStorageState {
  /** `null` until the first read completes. */
  stats: TripStorageStats | null;
  deleting: boolean;
  error: string | null;
  refresh: () => void;
  /** Deletes all recorded trips and refreshes stats; returns `false` if busy or deletion fails. */
  clearAll: () => Promise<boolean>;
}

/** Reads local trip storage stats and clears all trips when no live session or scan is active. */
export const useTripStorage = (): TripStorageState => {
  const [stats, setStats] = useState<TripStorageStats | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback((): void => {
    getTripDb()
      .then((db: SqlDb): Promise<TripStorageStats> => getTripStorageStats(db))
      .then((next: TripStorageStats): void => {
        setStats(next);
        setError(null);
      })
      .catch((e: unknown): void => setError(String(e)));
  }, []);

  const clearAll = useCallback(async (): Promise<boolean> => {
    const live = getLiveSessionStore().getState();
    if (isLiveStatusBusy(live.status) || live.tripId !== null || getScanStore().getState().status === 'scanning') {
      return false;
    }
    setDeleting(true);
    try {
      const db = await getTripDb();
      await deleteAllTrips(db);
      const next = await getTripStorageStats(db);
      setStats(next);
      setError(null);
      return true;
    } catch (e: unknown) {
      setError(String(e));
      return false;
    } finally {
      setDeleting(false);
    }
  }, []);

  return { stats, deleting, error, refresh, clearAll };
};
