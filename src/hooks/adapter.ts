/**
 * Saved BLE adapter store: loads, persists and updates the selected OBD-II adapter in SQLite.
 */

import { createStore, type StoreApi } from 'zustand/vanilla';
import type { SqlDb } from '../services/storage/Database';
import {
  clearSavedAdapter,
  loadSavedAdapter,
  saveAdapter,
  type SavedAdapter,
} from '../services/storage/Settings';

export interface AdapterState {
  adapter: SavedAdapter | null;
  loaded: boolean;
  /** Loads the saved adapter from SQLite; concurrent calls share one load. */
  load: () => Promise<SavedAdapter | null>;
  /** Saves and activates the chosen adapter. */
  select: (adapter: SavedAdapter) => Promise<void>;
  /** Clears the saved adapter. */
  clear: () => Promise<void>;
}

/** Creates a vanilla store for the persisted BLE adapter backed by `getDb`. */
export const createAdapterStore = (getDb: () => Promise<SqlDb>): StoreApi<AdapterState> =>
  createStore<AdapterState>()((set, get) => {
    let loading: Promise<SavedAdapter | null> | null = null;

    const load = async (): Promise<SavedAdapter | null> => {
      if (get().loaded) return get().adapter;
      if (loading !== null) return loading;
      loading = (async (): Promise<SavedAdapter | null> => {
        try {
          const db = await getDb();
          const saved = await loadSavedAdapter(db);
          // Do not overwrite an adapter selected while the initial load was in flight.
          if (!get().loaded) set({ adapter: saved, loaded: true });
          return get().adapter;
        } finally {
          loading = null;
        }
      })();
      return loading;
    };

    const select = async (adapter: SavedAdapter): Promise<void> => {
      set({ adapter, loaded: true });
      const db = await getDb();
      await saveAdapter(db, adapter);
    };

    const clear = async (): Promise<void> => {
      set({ adapter: null, loaded: true });
      const db = await getDb();
      await clearSavedAdapter(db);
    };

    return {
      adapter: null,
      loaded: false,
      load,
      select,
      clear,
    };
  });
