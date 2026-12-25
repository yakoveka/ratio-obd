/**
 * Scan store: one read-only scan off the screen, keeping its result, its failure and whether it is running.
 *
 * The store owns the link: it connects, scans and closes again, so the Connect tab's session and a scan never share a
 * connection.
 */

import { createStore, type StoreApi } from 'zustand/vanilla';
import { toFault, type Fault } from '../core/obd/fault';
import { runScan, type ScanResult } from '../core/obd/scan';
import type { ClosableLink } from '../core/obd/session';
import type { VehicleProfile } from '../core/vehicles/generic';
import type { ProfileSource } from './liveSession';

/** Where the scan is. */
export type ScanStatus = 'idle' | 'scanning' | 'done' | 'error';

export interface ScanState {
  status: ScanStatus;
  result: ScanResult | null;
  error: Fault | null;
  /** True when `result` came from bundled synthetic demo data rather than a real adapter scan. */
  isDemo: boolean;
  /** Connects, scans, closes the link. Never rejects; no-op while scanning. */
  run: () => Promise<void>;
  /** Loads a synthetic demo scan without touching BLE; no-op while scanning. */
  loadDemo: (result: ScanResult) => void;
  /** Clears the current scan only if it is demo data; never clears a real scan. */
  clearDemo: () => void;
}

/**
 * A scan store reading `profile` over links from `connect`, as a vanilla store.
 *
 * @param connect - Opens the dongle link; the scan closes it again.
 * @param profile - The car the app is set to.
 * @param now - Clock for the scan's `readAt` (default `Date`).
 */
export const createScanStore = (
  connect: () => Promise<ClosableLink>,
  profile: ProfileSource,
  now?: () => Date,
): StoreApi<ScanState> =>
  createStore<ScanState>()((set, get) => {
    const run = async (): Promise<void> => {
      if (get().status === 'scanning') return;

      set({ status: 'scanning', result: null, error: null, isDemo: false });
      let link: ClosableLink | null = null;
      try {
        const activeProfile = typeof profile === 'function' ? await profile() : profile;
        link = await connect();
        const result = await runScan(link, activeProfile, now);
        set({ status: 'done', result, isDemo: false });
      } catch (e: unknown) {
        set({ status: 'error', error: toFault(e), isDemo: false });
      } finally {
        if (link !== null) await link.close().catch((): undefined => undefined);
      }
    };

    const loadDemo = (result: ScanResult): void => {
      if (get().status === 'scanning') return;
      set({ status: 'done', result, error: null, isDemo: true });
    };

    const clearDemo = (): void => {
      if (!get().isDemo) return;
      set({ status: 'idle', result: null, error: null, isDemo: false });
    };

    return { status: 'idle', result: null, error: null, isDemo: false, run, loadDemo, clearDemo };
  });
