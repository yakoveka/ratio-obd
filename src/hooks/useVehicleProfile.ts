import { useCallback, useEffect } from 'react';
import { useStore } from 'zustand';
import type { VehicleProfile } from '../core/vehicles/generic';
import {
  getLiveSessionStore,
  getVehicleProfileStore,
  isLiveStatusBusy,
} from './useLiveSession';
import { getScanStore } from './useScan';

export interface ActiveVehicleProfile {
  profile: VehicleProfile;
  loaded: boolean;
  /** Switches and persists the active profile; returns `false` if a live session or scan is active. */
  select: (profileId: string) => Promise<boolean>;
}

/** Loads and subscribes to the active vehicle profile without re-rendering on live telemetry ticks. */
export const useVehicleProfile = (): ActiveVehicleProfile => {
  const store = getVehicleProfileStore();
  const profile = useStore(store, (s): VehicleProfile => s.profile);
  const loaded = useStore(store, (s): boolean => s.loaded);

  useEffect((): void => {
    if (!loaded) void store.getState().load().catch((): undefined => undefined);
  }, [loaded, store]);

  const select = useCallback(
    (profileId: string): Promise<boolean> => {
      if (
        isLiveStatusBusy(getLiveSessionStore().getState().status) ||
        getScanStore().getState().status === 'scanning'
      ) {
        return Promise.resolve(false);
      }
      return store.getState().select(profileId);
    },
    [store],
  );

  return { profile, loaded, select };
};

/** Whether a live session or scan is currently active and must block switching vehicle profiles. */
export const useVehicleProfileBusy = (): boolean => {
  const liveBusy = useStore(getLiveSessionStore(), (s): boolean => isLiveStatusBusy(s.status));
  const scanBusy = useStore(getScanStore(), (s): boolean => s.status === 'scanning');
  return liveBusy || scanBusy;
};
