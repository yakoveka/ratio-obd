import { useCallback, useState } from 'react';
import { M } from '../i18n';
import type { SqlDb } from '../services/storage/Database';
import { latestTripHealth, type TripHealth } from '../services/storage/health';
import { getTripDb } from './useLiveSession';
import { useUnitSystem } from './useUnitSystem';
import { useVehicleProfile } from './useVehicleProfile';

/** The Health tab's state: the newest ended trip's checks, the last failure, and a refresh. */
export interface HealthState {
  health: TripHealth | null;
  error: string | null;
  refresh: () => void;
}

/** Loads the newest ended trip's health checks, keeping failures in `error`. */
export const useHealth = (): HealthState => {
  const { profile } = useVehicleProfile();
  const { units } = useUnitSystem();
  const [health, setHealth] = useState<TripHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback((): void => {
    getTripDb()
      .then((db: SqlDb): Promise<TripHealth | null> => latestTripHealth(db, profile, M, units))
      .then((result: TripHealth | null): void => {
        setHealth(result);
        setError(null);
      })
      .catch((e: unknown): void => setError(String(e)));
  }, [profile, units]);
  return { health, error, refresh };
};
