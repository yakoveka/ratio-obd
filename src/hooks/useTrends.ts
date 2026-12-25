import { useCallback, useState } from 'react';
import type { TrendPoint } from '../core/analysis/trends';
import { GP5 } from '../core/vehicles/gp5';
import type { SqlDb } from '../services/storage/Database';
import { loadTrends } from '../services/storage/health';
import { getTripDb } from './useLiveSession';

/** The Health tab's trends: one point per ended trip, the last failure, and a refresh. */
export interface TrendsState {
  /** `null` until the first read. */
  trends: TrendPoint[] | null;
  error: string | null;
  refresh: () => void;
}

/** Loads the trends across trips. Its `error` is its own, so a failure here leaves the health checks on screen. */
export const useTrends = (): TrendsState => {
  const [trends, setTrends] = useState<TrendPoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback((): void => {
    getTripDb()
      .then(
        (db: SqlDb): Promise<void> =>
          loadTrends(db, GP5, (points: TrendPoint[]): void => {
            setTrends(points);
            setError(null);
          }),
      )
      .catch((e: unknown): void => setError(String(e)));
  }, []);
  return { trends, error, refresh };
};
