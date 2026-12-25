import { useCallback, useState } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import type { ScanResult } from '../core/obd/scan';
import { M } from '../i18n';
import { shareScan } from '../services/scan/shareScan';
import { createScanStore } from './scan';
import type { ScanState } from './scan';
import { connectSavedAdapter, getUnitSystemStore, getVehicleProfileStore } from './useLiveSession';

/** The Scan tab's state: the scan store plus the share action and its last failure. */
export interface ScanView extends ScanState {
  share: () => void;
  shareError: string | null;
}

let store: StoreApi<ScanState> | null = null;

/** The app's scan store. */
export const getScanStore = (): StoreApi<ScanState> => {
  if (store === null) {
    store = createScanStore(
      () => connectSavedAdapter(),
      () => getVehicleProfileStore().getState().load(),
    );
  }
  return store;
};

/** The scan state and the two actions the Scan tab calls. */
export const useScan = (): ScanView => {
  const state = useStore(getScanStore());
  // Kept with the result it failed on: a new attempt clears it, and a new scan hides it.
  const [shareError, setShareError] = useState<{ result: ScanResult; message: string } | null>(null);
  const share = useCallback((): void => {
    const result = getScanStore().getState().result;
    if (result === null) return;
    setShareError(null);
    const profile = getVehicleProfileStore().getState().profile;
    const units = getUnitSystemStore().getState().units;
    shareScan(result, profile, M, units).catch((e: unknown): void => setShareError({ result, message: String(e) }));
  }, []);
  return { ...state, share, shareError: shareError?.result === state.result ? shareError.message : null };
};
