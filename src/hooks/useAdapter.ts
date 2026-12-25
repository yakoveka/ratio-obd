import { useEffect } from 'react';
import { useStore } from 'zustand';
import type { AdapterState } from './adapter';
import { getAdapterStore } from './useLiveSession';

/** Loads and subscribes to the persisted BLE adapter. */
export const useAdapter = (): AdapterState => {
  const state = useStore(getAdapterStore());
  useEffect((): void => {
    if (!state.loaded) void state.load().catch((): undefined => undefined);
  }, [state.loaded, state.load]);
  return state;
};
