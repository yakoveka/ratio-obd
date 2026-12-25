/**
 * Display unit system store: loads, persists and updates the user's metric/imperial preference in SQLite.
 */

import { createStore, type StoreApi } from 'zustand/vanilla';
import { DEFAULT_UNIT_SYSTEM, type UnitSystem } from '../core/i18n/units';
import type { SqlDb } from '../services/storage/Database';
import { loadUnitSystem, saveUnitSystem } from '../services/storage/Settings';

export interface UnitSystemState {
  units: UnitSystem;
  loaded: boolean;
  /** Loads the saved unit system from SQLite; concurrent calls share one load. */
  load: () => Promise<UnitSystem>;
  /** Saves and activates the chosen unit system. */
  select: (units: UnitSystem) => Promise<void>;
}

/** Creates a vanilla store for the preferred display unit system backed by `getDb`. */
export const createUnitSystemStore = (getDb: () => Promise<SqlDb>): StoreApi<UnitSystemState> =>
  createStore<UnitSystemState>()((set, get) => {
    let loading: Promise<UnitSystem> | null = null;

    const load = async (): Promise<UnitSystem> => {
      if (get().loaded) return get().units;
      if (loading !== null) return loading;
      loading = (async (): Promise<UnitSystem> => {
        try {
          const db = await getDb();
          const saved = await loadUnitSystem(db);
          // Do not overwrite a unit system selected while the initial load was in flight.
          if (!get().loaded) set({ units: saved, loaded: true });
          return get().units;
        } finally {
          loading = null;
        }
      })();
      return loading;
    };

    const select = async (units: UnitSystem): Promise<void> => {
      set({ units, loaded: true });
      const db = await getDb();
      await saveUnitSystem(db, units);
    };

    return {
      units: DEFAULT_UNIT_SYSTEM,
      loaded: false,
      load,
      select,
    };
  });
