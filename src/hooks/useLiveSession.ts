import { randomUUID } from 'expo-crypto';
import { BleManager } from 'react-native-ble-plx';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { LinkLost, type ClosableLink } from '../core/obd/session';
import { GP5 } from '../core/vehicles/gp5';
import { connectDongle } from '../services/ble/Transport';
import type { SqlDb } from '../services/storage/Database';
import { openTripDb } from '../services/storage/openTripDb';
import { closeOpenTrips } from '../services/trip/TripManager';
import { createAdapterStore, type AdapterState } from './adapter';
import { createLiveSession } from './liveSession';
import type { LiveSessionState } from './liveSession';

/**
 * The app's one live session; the BLE manager is created with it and lives as long as the app. Opening the store
 * closes trips a killed app left open.
 */
let store: StoreApi<LiveSessionState> | null = null;

let tripDb: Promise<SqlDb> | null = null;

let bleManager: BleManager | null = null;

let adapterStore: StoreApi<AdapterState> | null = null;

/** The app's one BLE manager, shared by the live session and the scan. */
export const getBleManager = (): BleManager => {
  if (bleManager === null) bleManager = new BleManager();
  return bleManager;
};

/** The app's trip database, opened once; opening it closes trips a killed app left open. */
export const getTripDb = (): Promise<SqlDb> => {
  if (tripDb === null) {
    tripDb = openTripDb().then(async (d: SqlDb): Promise<SqlDb> => {
      await closeOpenTrips(d);
      return d;
    });
    tripDb.catch((): undefined => undefined);
  }
  return tripDb;
};

/** The app's saved BLE adapter store. */
export const getAdapterStore = (): StoreApi<AdapterState> => {
  if (adapterStore === null) adapterStore = createAdapterStore(getTripDb);
  return adapterStore;
};

/** Connects to the currently saved BLE adapter, throwing `LinkLost` if none is selected. */
export const connectSavedAdapter = async (signal?: AbortSignal): Promise<ClosableLink> => {
  const adapter = await getAdapterStore().getState().load();
  if (adapter === null) throw new LinkLost({ code: 'no-adapter' });
  return connectDongle(getBleManager(), adapter, signal);
};

const getStore = (): StoreApi<LiveSessionState> => {
  if (store === null) {
    getTripDb();
    store = createLiveSession((signal?: AbortSignal) => connectSavedAdapter(signal), GP5, {
      trips: getTripDb,
      newId: randomUUID,
    });
  }
  return store;
};

/** The live session state; connect it with {@link LiveSessionState.start}. */
export const useLiveSession = (): LiveSessionState => useStore(getStore());
