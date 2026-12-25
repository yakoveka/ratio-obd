/**
 * Active vehicle profile store: loads, persists and switches the selected car profile in SQLite.
 *
 * Defaults to {@link DEFAULT_VEHICLE_PROFILE} (`Generic OBD-II`) on fresh installs and blocks switching while a live
 * session or scan is active.
 */

import { createStore, type StoreApi } from 'zustand/vanilla';
import type { VehicleProfile } from '../core/vehicles/generic';
import {
  DEFAULT_VEHICLE_PROFILE,
  findVehicleProfile,
  resolveVehicleProfile,
} from '../core/vehicles/registry';
import type { SqlDb } from '../services/storage/Database';
import { loadSavedVehicleProfileId, saveVehicleProfileId } from '../services/storage/Settings';
import { clearCachedTripAnalysis } from '../services/storage/summaries';

export interface VehicleProfileState {
  profile: VehicleProfile;
  loaded: boolean;
  /** Loads the saved profile from SQLite; concurrent calls share one load. */
  load: () => Promise<VehicleProfile>;
  /** Switches and persists the active profile; returns `false` if blocked (busy) or unknown. */
  select: (profileId: string) => Promise<boolean>;
}

export interface VehicleProfileStoreOptions {
  /** Returns `true` when switching profiles must be blocked (live session or scan active). */
  isBusy?: () => boolean;
}

/** Creates a vanilla store for the active vehicle profile backed by `getDb`. */
export const createVehicleProfileStore = (
  getDb: () => Promise<SqlDb>,
  { isBusy = (): boolean => false }: VehicleProfileStoreOptions = {},
): StoreApi<VehicleProfileState> =>
  createStore<VehicleProfileState>()((set, get) => {
    let loading: Promise<VehicleProfile> | null = null;

    const load = async (): Promise<VehicleProfile> => {
      if (get().loaded) return get().profile;
      if (loading !== null) return loading;
      loading = (async (): Promise<VehicleProfile> => {
        try {
          const db = await getDb();
          const savedId = await loadSavedVehicleProfileId(db);
          const resolved = resolveVehicleProfile(savedId);
          // Do not overwrite a profile selected while the initial load was in flight.
          if (!get().loaded) set({ profile: resolved, loaded: true });
          return get().profile;
        } finally {
          loading = null;
        }
      })();
      return loading;
    };

    const select = async (profileId: string): Promise<boolean> => {
      if (isBusy()) return false;
      const next = findVehicleProfile(profileId);
      if (next === null) return false;
      const changed = get().profile.id !== next.id;
      set({ profile: next, loaded: true });
      const db = await getDb();
      await saveVehicleProfileId(db, next.id);
      if (changed) await clearCachedTripAnalysis(db);
      return true;
    };

    return {
      profile: DEFAULT_VEHICLE_PROFILE,
      loaded: false,
      load,
      select,
    };
  });
