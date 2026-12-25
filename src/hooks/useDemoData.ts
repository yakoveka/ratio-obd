import { useCallback, useState } from 'react';
import { useStore } from 'zustand';
import { buildDemoScan } from '../core/demo/sampleData';
import { clearDemoTrips, countDemoTrips, loadDemoTrips } from '../services/storage/demo';
import type { SqlDb } from '../services/storage/Database';
import {
  getLiveSessionStore,
  getTripDb,
  getVehicleProfileStore,
  isLiveStatusBusy,
} from './useLiveSession';
import { getScanStore } from './useScan';

/** Demo data status and load/clear actions shared across empty states and Settings. */
export interface DemoDataState {
  /** Number of demo trips currently stored (`null` until first read). */
  demoTrips: number | null;
  /** True when either demo trips or a demo scan are currently loaded. */
  hasDemo: boolean;
  /** True while a live session, scan, or demo write is in progress. */
  busy: boolean;
  working: boolean;
  error: string | null;
  refresh: () => void;
  /** Loads synthetic sample trips and sample scan without touching BLE. */
  loadDemo: () => Promise<boolean>;
  /** Clears sample trips and sample scan without affecting real recorded trips or real scans. */
  clearDemo: () => Promise<boolean>;
}

/** Loads and clears bundled synthetic demo data cleanly without touching BLE. */
export const useDemoData = (): DemoDataState => {
  const liveStatus = useStore(getLiveSessionStore(), (s) => s.status);
  const activeTripId = useStore(getLiveSessionStore(), (s) => s.tripId);
  const scanStatus = useStore(getScanStore(), (s) => s.status);
  const scanIsDemo = useStore(getScanStore(), (s) => s.isDemo);
  const [demoTrips, setDemoTrips] = useState<number | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = isLiveStatusBusy(liveStatus) || activeTripId !== null || scanStatus === 'scanning' || working;
  const hasDemo = (demoTrips ?? 0) > 0 || scanIsDemo;

  const refresh = useCallback((): void => {
    getTripDb()
      .then((db: SqlDb): Promise<number> => countDemoTrips(db))
      .then((count: number): void => {
        setDemoTrips(count);
        setError(null);
      })
      .catch((e: unknown): void => setError(String(e)));
  }, []);

  const loadDemo = useCallback(async (): Promise<boolean> => {
    const live = getLiveSessionStore().getState();
    if (isLiveStatusBusy(live.status) || live.tripId !== null || getScanStore().getState().status === 'scanning') {
      return false;
    }
    setWorking(true);
    try {
      const db = await getTripDb();
      const profile = await getVehicleProfileStore().getState().load();
      const inserted = await loadDemoTrips(db, profile);
      getScanStore().getState().loadDemo(buildDemoScan(profile));
      setDemoTrips(inserted);
      setError(null);
      return true;
    } catch (e: unknown) {
      setError(String(e));
      return false;
    } finally {
      setWorking(false);
    }
  }, []);

  const clearDemo = useCallback(async (): Promise<boolean> => {
    const live = getLiveSessionStore().getState();
    if (isLiveStatusBusy(live.status) || live.tripId !== null || getScanStore().getState().status === 'scanning') {
      return false;
    }
    setWorking(true);
    try {
      const db = await getTripDb();
      await clearDemoTrips(db);
      getScanStore().getState().clearDemo();
      setDemoTrips(0);
      setError(null);
      return true;
    } catch (e: unknown) {
      setError(String(e));
      return false;
    } finally {
      setWorking(false);
    }
  }, []);

  return { demoTrips, hasDemo, busy, working, error, refresh, loadDemo, clearDemo };
};
